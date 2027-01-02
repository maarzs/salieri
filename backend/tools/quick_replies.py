"""Offer only replies that the active, local conversation can handle."""
import secrets
import time

from tools.local_commands import Reference, RepeatTime
from tools.organizer import tasks, notes
from tools.proposals import Draft, Review


def _options(request, store, memory):
    cancel = ("Cancel", "never mind")
    if isinstance(request, Review):
        return [("Confirm", "go ahead"), ("No thanks", "no thanks")]
    if isinstance(request, Draft):
        if request.kind == "timer":
            return [("Start timer", "go ahead"), ("No thanks", "no thanks")]
        return [("Add it", "go ahead"), ("No thanks", "no thanks")]
    if isinstance(request, RepeatTime):
        return [("8 am", "8 am"), ("Noon", "12 pm"), ("6 pm", "6 pm"), cancel]
    if request == "timer":
        return [("30 sec", "30 seconds"), ("5 min", "5 minutes"), ("25 min", "25 minutes"), cancel]
    if isinstance(request, str) and request.startswith("when:"):
        return [("In 10 min", "in 10 minutes"), ("In an hour", "in an hour"),
                ("Tomorrow 9am", "tomorrow at 9am"), cancel]
    if not isinstance(request, Reference) or not request.ids:
        return []
    if request.action:
        key = {"task": "title", "reminder": "message", "note": "content"}[request.kind]
        rows = (tasks(store) if request.kind == "task" else notes(memory) if request.kind == "note"
                else [r for r in store.list_reminders() if r["kind"] == "reminder"])
        labels = {r["id"]: r[key] for r in rows}
        return [(f"#{i}  {labels[i]}", f"#{i}") for i in request.ids[:5] if i in labels] + [cancel]
    if len(request.ids) != 1:
        return []
    ident = request.ids[0]
    if request.kind == "task":
        task = next((t for t in tasks(store) if t["id"] == ident), None)
        if task:
            if task["done"]:
                return [("Undo", "reopen it")]
            return [("Mark done", "mark it done"), ("Remind me", "remind me about that")]
    if request.kind == "note":
        return [("Make a task", "turn that into a task"), ("Remind me", "remind me about that")]
    return []


class QuickReplies:
    """Bind the UI to one exact pending turn. Never replay a stale shortcut as chat."""

    def __init__(self):
        self.active = None

    def offer(self, store, memory):
        self.active = None
        pending = store.pending
        if not pending:
            return {}
        ttl = int((pending[0] - time.monotonic()) * 1000)
        if ttl <= 0:
            return {}
        options = _options(pending[1], store, memory)
        if not options:
            return {}
        token = secrets.token_hex(12)
        self.active = (pending, token, options)
        return {"followup": {"token": token, "ttl": ttl,
                "items": [{"label": label, "reply": reply} for label, reply in options]}}

    def accept(self, store, memory, token, reply):
        if not self.active:
            return False
        pending, nonce, options = self.active
        if token != nonce or store.pending is not pending or pending[0] <= time.monotonic():
            return False
        if options != _options(pending[1], store, memory):
            return False
        if not any(reply == answer for _, answer in options):
            return False
        self.active = None
        return True
