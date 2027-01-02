"""Bound the lifetime of local inference models without interrupting a turn."""
from contextlib import contextmanager
import threading
import time


class IdleCache:
    """One outstanding timer per cache, even during streaming speech."""

    def __init__(self, lock, release, seconds=120):
        self.lock = lock
        self.release = release
        self.seconds = seconds
        self.deadline = None

    @contextmanager
    def use(self):
        with self.lock:
            try:
                yield
            finally:
                pending = self.deadline is not None
                self.deadline = time.monotonic() + self.seconds
                if not pending:
                    self._arm(self.seconds)

    def _arm(self, delay):
        timer = threading.Timer(delay, self._expire)
        timer.daemon = True
        timer.start()

    def _expire(self):
        with self.lock:
            remaining = self.deadline - time.monotonic()
            if remaining > 0:
                self._arm(remaining)
            else:
                self.deadline = None
                self.release()
