"""Local, per-character continuity. No timer calls a chat provider."""
import time
from datetime import datetime


class Presence:
    def __init__(self, db):
        self.db = db
        db.execute("""CREATE TABLE IF NOT EXISTS familiarity (
            character TEXT PRIMARY KEY, days INTEGER, last_day TEXT, turns INTEGER)""")
        db.execute("""CREATE TABLE IF NOT EXISTS presence (
            character TEXT PRIMARY KEY, mood TEXT, changed REAL, last_turn REAL, late_days INTEGER)""")

    def _state(self, character):
        return self.db.execute("SELECT mood,changed,last_turn,late_days FROM presence WHERE character=?",
                               (character,)).fetchone() or ("neutral", 0, 0, 0)

    def familiarity(self, character):
        row = self.db.execute("SELECT days, turns FROM familiarity WHERE character=?", (character,)).fetchone()
        days, turns = row or (0, 0)
        return "familiar" if days >= 5 and turns >= 20 else "returning" if days >= 2 else "new"

    def mood(self, character):
        mood, changed, _, _ = self._state(character)
        return mood if time.time() - changed < 4 * 3600 else "neutral"

    def remember(self, character, reaction):
        mood, changed, last, late_days = self._state(character)
        now = time.time()
        today = datetime.fromtimestamp(now)
        self.db.execute("""INSERT INTO familiarity VALUES(?,1,?,1) ON CONFLICT(character)
            DO UPDATE SET days=days+(last_day!=excluded.last_day), last_day=excluded.last_day, turns=turns+1""",
            (character, today.date().isoformat()))
        if reaction in {"happy", "sad", "concerned", "sleepy"}:
            mood, changed = reaction, now
        if last and now - last > 7*86400:
            late_days = 0
        if (today.hour >= 23 or today.hour < 5) and (not last or now-last > 6*3600):
            late_days = min(late_days + 1, 7)
        self.db.execute("INSERT OR REPLACE INTO presence VALUES(?,?,?,?,?)",
                        (character, mood, changed, now, late_days))
        self.db.commit()

    def greeting(self, character, name):
        mood = self.mood(character)
        _, _, last, _ = self._state(character)
        hour = datetime.now().hour
        personal = f", {name}" if name else ""
        if last and time.time() - last >= 48*3600:
            if character == "male":
                return f"Welcome back{personal}. Quite the intermission."
            return f"Welcome back{personal}. You missed very little."
        if mood in ("sad", "concerned"):
            return f"Hey{personal}. How are things now?"
        if self.familiarity(character) == "familiar":
            if character == "male":
                return f"Ah{personal}. My favorite audience."
            return f"Oh, hey{personal}. Your usual seat’s free."
        if character == "male":
            if hour >= 23 or hour < 5:
                return f"A late performance{personal}. Pianissimo, then."
            return f"Right on cue{personal}. Shall we resume?" if last else f"Welcome{personal}. The maestro is ready."
        if hour >= 23 or hour < 5:
            return f"Hey{personal}. Fewer interruptions at this hour."
        greeting = "Morning" if hour < 12 else "Afternoon" if hour < 18 else "Evening"
        return f"{greeting}{personal}. Nothing’s on fire. Good start."

    def cue(self, character):
        _, _, last, late_days = self._state(character)
        now = datetime.now().astimezone()
        hour = now.hour
        period = "late night" if hour >= 23 or hour < 5 else "morning" if hour < 12 else "afternoon" if hour < 18 else "evening"
        notes = [period, self.familiarity(character)]
        mood = self.mood(character)
        if mood != "neutral":
            notes.append("last mood " + mood)
        if last and time.time() - last > 48*3600:
            notes.append("away a few days, welcome gently")
        elif period == "late night" and late_days >= 2:
            notes.append("offer rest if helpful")
        return f"Device clock: {now:%a %Y-%m-%d %H:%M %z}. " + ", ".join(notes) + ". Never invent memories."
