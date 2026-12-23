from tools.routines import init_routines
import time
import sqlite3
import asyncio
import logging
import re
from datetime import datetime, timedelta
from typing import Optional

logger = logging.getLogger("salieri.reminders")


class ReminderStore:
    """SQLite-backed reminder store using the same DB pattern as MemoryStore."""

    def __init__(self, db_path: str):
        self.db_path = db_path
        self.conn = sqlite3.connect(db_path, check_same_thread=False)
        self.changed = asyncio.Event()
        self.pending = None
        self._init_db()

    def _init_db(self):
        """Create reminders table if it doesn't exist."""
        self.conn.execute("""
            CREATE TABLE IF NOT EXISTS reminders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                message TEXT NOT NULL,
                fire_at INTEGER NOT NULL,
                recurring TEXT,
                created_at INTEGER NOT NULL
            )
        """)
        fields = {row[1] for row in self.conn.execute("PRAGMA table_info(reminders)")}
        for name, declaration in (("kind", "TEXT NOT NULL DEFAULT 'reminder'"),
                                  ("paused", "REAL"), ("label", "TEXT NOT NULL DEFAULT ''")):
            if name not in fields:
                self.conn.execute(f"ALTER TABLE reminders ADD COLUMN {name} {declaration}")
        self.conn.execute("""CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, day TEXT NOT NULL,
            done INTEGER NOT NULL DEFAULT 0)""")
        self.conn.execute("""CREATE TABLE IF NOT EXISTS recent_alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, fired_at INTEGER NOT NULL)""")
        init_routines(self.conn)
        self.conn.commit()

    def add_reminder(self, message: str, fire_at: float, recurring: Optional[str] = None, *, kind="reminder", label="") -> int:
        """Add a new reminder. Returns the reminder ID."""
        created_at = int(datetime.now().timestamp())
        cursor = self.conn.execute(
            "INSERT INTO reminders (message, fire_at, recurring, created_at, kind, label) VALUES (?, ?, ?, ?, ?, ?)",
            (message, fire_at, recurring, created_at, kind, label),
        )
        self.conn.commit()
        self.changed.set()
        return cursor.lastrowid

    def list_reminders(self) -> list[dict]:
        """Return all pending reminders."""
        rows = self.conn.execute(
            "SELECT id, message, fire_at, recurring, kind, paused, label FROM reminders ORDER BY paused IS NOT NULL, fire_at ASC"
        ).fetchall()
        return [
            {
                "id": row[0],
                "message": row[1],
                "fire_at": row[2],
                "recurring": row[3],
                "kind": row[4],
                "paused": row[5],
                "label": row[6],
            }
            for row in rows
        ]

    def cancel_reminder(self, query: str) -> int:
        """Cancel a reminder by id (numeric) or message text. Returns count removed."""
        if query.isdigit():
            cursor = self.conn.execute("DELETE FROM reminders WHERE id = ?", (int(query),))
        else:
            cursor = self.conn.execute(
                "DELETE FROM reminders WHERE lower(message) = lower(?)",
                (query.strip(),),
            )
        self.conn.commit()
        self.changed.set()
        return cursor.rowcount or 0

    def get_due_reminders(self) -> list[dict]:
        """Return reminders that are due (fire_at <= now)."""
        now = time.time()
        rows = self.conn.execute(
            "SELECT id, message, fire_at, recurring, kind FROM reminders WHERE paused IS NULL AND fire_at <= ?",
            (now,),
        ).fetchall()
        return [
            {
                "id": row[0],
                "message": row[1],
                "fire_at": row[2],
                "recurring": row[3],
                "kind": row[4],
            }
            for row in rows
        ]

    def delete_reminder(self, reminder_id: int):
        """Delete a reminder by ID."""
        self.conn.execute("DELETE FROM reminders WHERE id = ?", (reminder_id,))
        self.conn.commit()

    def update_reminder(self, reminder_id: int, fire_at: int):
        """Update fire_at for a recurring reminder."""
        self.conn.execute(
            "UPDATE reminders SET fire_at = ? WHERE id = ?",
            (fire_at, reminder_id),
        )
        self.conn.commit()

    def close(self):
        self.conn.close()


def _to_24h(hour: int, ampm: Optional[str]) -> int:
    """Convert a 12-hour clock hour (+am/pm suffix) to 24-hour format."""
    if ampm and not 1 <= hour <= 12:
        return -1
    if not ampm:
        return hour
    ampm = ampm.lower()
    if ampm == "am" and hour == 12:
        return 0
    if ampm == "pm" and hour != 12:
        return hour + 12
    return hour


def parse_time(natural_time: str, *, original: Optional[datetime] = None) -> Optional[float]:
    """Parse natural language time into Unix timestamp.

    Supports:
    - 'in N seconds / minutes' / 'in N hours' / 'in N days'
    - 'at HH:MM' or 'at H(am|pm)' (today, or tomorrow if already past)
    - 'today', 'tomorrow' or 'day after tomorrow' followed by 'at HH:MM'
    - ISO format (YYYY-MM-DDTHH:MM:SS or YYYY-MM-DD HH:MM:SS)
    """
    natural_time = natural_time.strip()

    match = re.fullmatch(r'in\s+(\d{1,9})\s+(second|minute|hour|day)s?', natural_time, re.I)
    if match:
        unit = match.group(2).lower()
        seconds = int(match.group(1)) * {"second": 1, "minute": 60, "hour": 3600, "day": 86400}[unit]
        if not 0 < seconds <= 10 * 366 * 86400:
            return None
        return time.time() + seconds

    match = re.fullmatch(
        r'(?:(today|tomorrow|day after tomorrow)\s+)?at\s+(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*(am|pm)?',
        natural_time, re.I,
    )
    if match:
        day, raw_hour, minutes, seconds, suffix = match.groups()
        hour = _to_24h(int(raw_hour), suffix)
        minute, second = int(minutes or 0), int(seconds or 0)
        if not 0 <= hour <= 23 or minute > 59 or second > 59:
            return None
        now = datetime.now()
        anchor = now
        if day:
            anchor += timedelta(days={"today": 0, "tomorrow": 1, "day after tomorrow": 2}[day.lower()])
        elif original is not None:
            # Clock-only corrections retain the date. "Make it 4" after 3 pm
            # keeps the afternoon. Explicit 04:00, 4 am and 16:00 win.
            anchor = original
            if not suffix and not raw_hour.startswith("0") and original.hour >= 12 and 1 <= hour < 12:
                hour += 12
        fire = anchor.replace(hour=hour, minute=minute, second=second, microsecond=0)
        if fire <= now:
            if day or original is not None:
                return None
            fire += timedelta(days=1)
        # A nonexistent local wall time during the spring transition must
        # not silently change by an hour.
        stamp = int(fire.timestamp())
        return stamp if datetime.fromtimestamp(stamp) == fire else None

    iso_patterns = [
        '%Y-%m-%dT%H:%M:%S',
        '%Y-%m-%d %H:%M:%S',
        '%Y-%m-%dT%H:%M:%S.%f',
        '%Y-%m-%d %H:%M:%S.%f',
    ]
    for pattern in iso_patterns:
        try:
            fire = datetime.strptime(natural_time, pattern)
            return int(fire.timestamp())
        except ValueError:
            continue

    return None


def parse_reminder_intent(text: str) -> Optional[dict]:
    """Detect 'remind me...' patterns and extract message/time/recurring.

    Patterns supported:
    - 'remind me in N seconds / minutes to <message>'
    - 'remind me at HH:MM to <message>'
    - 'remind me tomorrow at HH:MM to <message>'
    - 'remind me every day at HH:MM to <message>'
    - 'remind me every weekday at HH:MM to <message>'
    - 'remind me every week at HH:MM to <message>'
    """
    text = text.strip()

    recurring_map = {
        "every day": "daily",
        "every weekday": "weekdays",
        "every week": "weekly",
    }

    recurring = None
    for pattern, value in recurring_map.items():
        prefix = re.match(rf"^(remind me\s+){pattern}\s+", text, re.I)
        if prefix:
            recurring = value
            text = prefix.group(1) + text[prefix.end():]
            break

    pattern_defs = [
        (r'remind me\s+(in\s+\d+\s+(?:seconds?|minutes?|hours?|days?))\s+to\s+(.+)', None),
        (r'remind me\s+(at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s+to\s+(.+)', None),
        (r'remind me\s+(tomorrow\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s+to\s+(.+)', None),
    ]

    for pattern, _ in pattern_defs:
        match = re.match(pattern, text, re.I)
        if match:
            time_str = match.group(1).strip()
            message = match.group(2).strip()
            fire_at = parse_time(time_str)
            if fire_at:
                return {
                    "message": message,
                    "fire_at": time_str,
                    "recurring": recurring,
                }
    return None


def _next_occurrence(fire_at, recurrence, now):
    """Coalesce missed alerts. Preserve the local clock time across DST changes."""
    if recurrence not in ("daily", "weekdays", "weekly"):
        return None
    start = datetime.fromtimestamp(fire_at)
    today = datetime.fromtimestamp(now).date()
    interval = 7 if recurrence == "weekly" else 1
    days = max(0, (today - start.date()).days)
    target = start + timedelta(days=(days // interval) * interval)
    if target.timestamp() <= now:
        target += timedelta(days=interval)
    if recurrence == "weekdays" and target.weekday() >= 5:
        target += timedelta(days=7 - target.weekday())
    return target.timestamp()


async def reminder_scheduler(store: ReminderStore, on_fire, interval: float = 5.0):
    """Scheduler loop: every ``interval`` seconds fire due reminders.

    ``on_fire`` is an async callback receiving the reminder dict
    ({id, message, fire_at, recurring}). Recurring reminders are rescheduled,
    one-shot reminders deleted. Runs until cancelled.
    """
    while True:
        store.changed.clear()
        deadline = store.conn.execute("SELECT min(fire_at) FROM reminders WHERE paused IS NULL").fetchone()[0]
        delay = interval if deadline is None else min(interval, deadline - time.time())
        if delay > 0:
            # wait_for can swallow task cancellation when a snooze or a new
            # deadline wakes its child at the same instant on Python 3.10.
            wake = asyncio.create_task(store.changed.wait())
            try:
                ready, _ = await asyncio.wait({wake}, timeout=delay)
                if ready:
                    continue
            finally:
                wake.cancel()
                await asyncio.gather(wake, return_exceptions=True)
        try:
            for reminder in store.get_due_reminders():
                # Another connected client can share this SQLite database.
                # Claim this deadline before yielding to any delivery callback.
                deadline = reminder["fire_at"]
                next_fire = _next_occurrence(deadline, reminder["recurring"], time.time())
                with store.conn:
                    if next_fire is None:
                        result = store.conn.execute(
                            "DELETE FROM reminders WHERE id=? AND fire_at=? AND paused IS NULL",
                            (reminder["id"], deadline))
                    else:
                        result = store.conn.execute(
                            "UPDATE reminders SET fire_at=? WHERE id=? AND fire_at=? AND paused IS NULL",
                            (next_fire, reminder["id"], deadline))
                    if result.rowcount and reminder["kind"] == "reminder":
                        reminder["alert_id"] = store.conn.execute(
                            "INSERT INTO recent_alerts (message,fired_at) VALUES (?,?)",
                            (reminder["message"], int(time.time()))).lastrowid
                        store.conn.execute("DELETE FROM recent_alerts WHERE id NOT IN "
                                           "(SELECT id FROM recent_alerts ORDER BY id DESC LIMIT 5)")
                if not result.rowcount:
                    continue

                logger.info(f"Reminder fired: {reminder['message']}")
                await on_fire(reminder)
        except asyncio.CancelledError:
            raise
        except Exception as e:
            logger.error(f"Reminder scheduler error: {e}")
            await asyncio.sleep(interval)
