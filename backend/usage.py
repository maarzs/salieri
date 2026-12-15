"""Per-profile monthly estimates. Store aggregates only, never prompt text."""
from datetime import datetime
from functools import wraps
import json
import time
from contextvars import ContextVar

_reported = ContextVar("reported", default=None)


def record_usage(packet):
    """Only replace estimates if the provider supplies both token counts."""
    def field(obj, name):
        return obj.get(name) if isinstance(obj, dict) else getattr(obj, name, None)
    usage = field(packet, "usage")
    pair = ((field(usage, "prompt_tokens"), field(usage, "completion_tokens")) if usage
            else (field(packet, "prompt_eval_count"), field(packet, "eval_count")))
    if all(type(n) is int and 0 <= n < 2**40 for n in pair):
        _reported.set(pair)


def tokens(data):
    if not data:
        return 0
    if isinstance(data, (tuple, list)):
        return sum(tokens(item) for item in data)
    if isinstance(data, dict):
        # Image billing depends on model and resolution. Never count base64
        # characters as prompt text. Charge a flat, explicitly approximate value.
        return sum(1500 if key in ("images", "image_url") else tokens(value)
                   for key, value in data.items()) + 4
    raw = data if isinstance(data, str) else json.dumps(data, ensure_ascii=False)
    return (len(raw.encode("utf-8")) + 3) // 4


class Meter:
    def __init__(self, conn, config):
        self.db = conn
        self.profile = config["profile_name"]
        self.prices = [float(config[key]) if config["provider"] == "openai" else 0
                       for key in ("price_input", "price_output")]
        self.limit = float(config["monthly_budget"])
        self.db.execute("""CREATE TABLE IF NOT EXISTS monthly_usage (
            profile TEXT, month TEXT, prompt INTEGER, completion INTEGER, cost REAL,
            requests INTEGER, latency INTEGER, PRIMARY KEY (profile, month))""")

        if "reported" not in [r[1] for r in self.db.execute("PRAGMA table_info(monthly_usage)")]:
            self.db.execute("ALTER TABLE monthly_usage ADD COLUMN reported INTEGER DEFAULT 0")

    def public(self):
        month = datetime.now().strftime("%Y-%m")
        row = self.db.execute("SELECT prompt,completion,cost,requests,latency,reported FROM monthly_usage "
                              "WHERE profile=? AND month=?", (self.profile, month)).fetchone()
        return dict(zip(("month", "input", "output", "cost", "requests", "latency", "reported"),
                        [month, *(row or (0, 0, 0, 0, None, 0))]))

    def cost(self, prompt, output):
        return (prompt*self.prices[0] + output*self.prices[1]) / 1_000_000

    def begin(self, args):
        _reported.set(None)
        before = self.public()
        count = tokens(args)
        if self.limit and any(self.prices):
            if before["cost"] + self.cost(count, 1024) > self.limit:
                raise ValueError("Estimated monthly budget reached. Adjust the limit in Settings or switch profiles.")
        return before["month"], count, time.monotonic()

    def end(self, ticket, result):
        month, count, start = ticket
        elapsed = round(1000 * (time.monotonic() - start))
        counts = _reported.get()
        count, output = counts or (count, tokens(result))
        self.db.execute("""INSERT INTO monthly_usage VALUES(?,?,?,?,?,1,?,?)
            ON CONFLICT(profile,month) DO UPDATE SET prompt=prompt+excluded.prompt,
            completion=completion+excluded.completion, cost=cost+excluded.cost,
            reported=reported+excluded.reported, requests=requests+1, latency=excluded.latency""",
            (self.profile, month, count, output, self.cost(count, output), elapsed, int(counts is not None)))
        self.db.commit()


def measured(fn):
    @wraps(fn)
    async def request(self, *args, **kwargs):
        meter = getattr(self, "meter", None)
        if not meter or (fn.__name__ == "chat_with_tools" and not (args[1] if len(args)>1 else kwargs.get("tools"))):
            return await fn(self, *args, **kwargs)
        ticket = meter.begin([args, kwargs])
        result = await fn(self, *args, **kwargs)
        meter.end(ticket, result)
        return result
    return request


def measured_stream(fn):
    @wraps(fn)
    async def stream(self, *args, **kwargs):
        meter = getattr(self, "meter", None)
        ticket = meter.begin([args, kwargs]) if meter else None
        chunks = []
        try:
            async for chunk in fn(self, *args, **kwargs):
                chunks.append(chunk)
                yield chunk
        finally:
            if meter and chunks:
                meter.end(ticket, "".join(chunks))
    return stream
