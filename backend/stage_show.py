"""One short-lived encore per connection. Only built-in local audio is playable."""
import base64
from dataclasses import dataclass
from pathlib import Path
import re
import time

from tools.performance import parse_performance
from tools.stage_lines import stage_line


@dataclass
class Show:
    action: str
    text: str
    audio: str = ""
    animation: str = ""


class Stage:
    def __init__(self):
        self.previous = None
        self.counts = {}

    def request(self, text, male, quiet, *, command=None):
        now = time.monotonic()
        previous, self.previous = self.previous, None
        if previous and previous[0] <= now:
            previous = None
        # Only the validated canonical command may select a clip. Keep the
        # user's phrasing for choosing the response language.
        cue = command or text
        action = parse_performance(cue, previous[1] if previous else None)
        if not action:
            return None
        if action == "surprise":
            options = ("spin", "joke", "bow") if quiet else ("dance", "sing", "joke", "spin", "music", "hum", "bow")
            key = (male, action)
            n = self.counts.get(key, 0)
            self.counts[key] = n + 1
            action = options[n % len(options)]

        indo = bool(re.search(r"\b(?:aku|saya|biola|nyanyi\w*|tolong|lagi|yang|joget|tari\w*|menari|musik|"
                              r"ber\w+|lelucon|mendekat|pergi|kemari|putar|cukup|capek|lelah|dong|ulangi)\b", text, re.I))
        repeat = action in ("again", "other")
        different = action == "other"
        track = None
        if repeat:
            track = previous[2]
            if action == "other":
                track = {"chamber": "clockwork", "clockwork": "chamber"}.get(track)
            action = previous[1]
        elif action == "stop":
            return Show(action, stage_line(action, male, 0, indo))

        # Each explicit request advances in the same family. A lullaby gets
        # the gentler second vocal phrase. No generated path uses user text.
        key = (male, action)
        idx = self.counts.get(key, 0)
        if re.search(r"lullaby|bedtime song|lagu tidur", cue, re.I):
            track = "lullaby"
        if track == "lullaby":
            idx = 1
        line = stage_line(action, male, idx, indo)
        clip = None
        if action == "duet" or track == "duet":
            track = "duet"
            clip, action = "duet", "sing"
            line = stage_line("duet", male, idx, indo)
        elif action in ("sing", "hum"):
            number = idx % 3 if action == "sing" else 3 + idx % 2
            clip = ("m" if male else "f") + str(number)
        elif action in ("music", "dance"):
            clip = ("clockwork", "chamber")[(idx + int(male)) % 2]
            if re.search(r"music box|waltz|kotak musik", cue, re.I):
                track = "clockwork"
            elif re.search(r"\b(?:violin|fiddle|biola)\b", cue, re.I):
                track = "chamber"
            selected = track or (clip if action == "music" and not re.search(r"\bconduct\b", cue, re.I) else None)
            if selected in ("clockwork", "chamber"):
                clip = selected
                line = stage_line(selected, male, idx, indo)
        audio = ""
        if clip:
            if quiet:
                return Show("stop", "Mode senyap aktif. Coba lagi nanti." if indo else
                            "Quiet hours are on. Ask me again when sound is back.")
            try:
                raw = (Path(__file__).parent / "stage" / (clip + ".wav")).read_bytes()
                if not raw.startswith(b"RIFF") or len(raw) < 1000:
                    raise ValueError
                audio = base64.b64encode(raw).decode("ascii")
            except (OSError, ValueError):
                return Show("stop", "Klip lokal tidak tersedia." if indo else
                            "I couldn’t open my local audio clip. Check the backend/stage folder.")
            if different and not track:
                line = stage_line("different", male, idx, indo)
            elif (repeat and not different) or (
                    action == "music" and track and previous and previous[1:] == (action, track)):
                line = stage_line("repeat", male, idx, indo)
        if action in ("sing", "hum", "dance", "music", "joke", "bow", "spin"):
            self.previous = now + 90, action, track
            self.counts[key] = idx + 1
        animation = action
        if action == "music" and not re.search(r"\bconduct\b", cue, re.I):
            animation = "violin" if clip == "chamber" else "music_box"
        return Show(action, line, audio, animation)
