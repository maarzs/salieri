"""
Settings store - user-editable LLM configuration persisted to disk.

Precedence (highest first):
  1. settings.json (written by the in-app Settings panel)
  2. environment variables / .env
  3. built-in defaults

The file lives next to the memory DB so it survives app updates. When frozen
that is %APPDATA%\\Salieri\\settings.json; in dev it's backend/settings.json.
"""

import json
import base64
from copy import copy
from urllib.parse import urlsplit
import math
import re
import logging
import os
from pathlib import Path
from typing import Any, Optional
from cards import validate_library

logger = logging.getLogger("salieri.settings")

# Keys the UI is allowed to set, mapped to their env-var fallback.
_FIELDS = {
    "provider": "SALIERI_LLM_PROVIDER",
    "model": "SALIERI_LLM_MODEL",
    "base_url": "OPENAI_BASE_URL",
    "api_key": "OPENAI_API_KEY",
    "ollama_host": "OLLAMA_HOST",
    "tts_enabled": "SALIERI_TTS_ENABLED",
    "tts_language": "SALIERI_TTS_LANGUAGE",
    "tts_rate": "SALIERI_TTS_RATE",
    "personality_name": "SALIERI_PERSONALITY_NAME",
    "personality_style": "SALIERI_PERSONALITY_STYLE",
    "response_length": "SALIERI_RESPONSE_LENGTH",
    "mascot_character": "SALIERI_MASCOT_CHARACTER",
    "proactivity_level": "SALIERI_PROACTIVITY_LEVEL",
}

_DEFAULTS = {
    "provider": "ollama",
    "model": "",
    "base_url": "",
    "api_key": "",
    "ollama_host": "http://localhost:11434",
    "tts_enabled": True,
    "tts_language": "en",
    "tts_rate": "-5%",
    "personality_name": "",
    "personality_style": "",
    "response_length": "normal",
    "mascot_character": "female",
    "proactivity_level": "off",
}

_EXTRA = {
    "local_only": False,
    "stt_review": True, "stt_denoise": True, "stt_sensitivity": 50, "stt_silence": 900,
    "quiet_start": "", "quiet_end": "", "sleep_until": 0,
    "mic_input": "", "stt_model": "small", "stt_language": "auto",
    "mascot_size": 184, "motion": "full",
    "theme": "forest",
    "desktop_awareness": False, "context_turns": 10, "memory_model": "", "utility_model": "",
    "stt_vocabulary": "", "eleven_key": "", "eleven_female": "", "eleven_male": "",
    "eleven_model": "eleven_flash_v2_5",
    "tts_engine": "puff", "tts_speaker": 1, "pack_id": "", "pack_voice": "",
    "profile_name": "Default", "monthly_budget": 0.0, "price_input": 0.0, "price_output": 0.0,
}
_FIELDS.update({key: "SALIERI_" + key.upper() for key in _EXTRA})
_DEFAULTS.update(_EXTRA)
_CONNECTION = ("provider", "model", "base_url", "ollama_host", "api_key", "memory_model", "utility_model",
               "price_input", "price_output", "monthly_budget", "context_turns")


def _unlock(record):
    for field in ("api_key", "eleven_key"):
        protected = record.pop(field + "_dpapi", None)
        if protected:
            record[field] = ""
            if os.name == "nt":
                try:
                    record[field] = _windows_key(base64.b64decode(protected), decrypt=True).decode()
                except (ValueError, OSError):
                    logger.warning("Saved key unavailable. Re-enter it in Settings.")


def _protect(record):
    data = dict(record)
    if os.name != "nt" and data.get("eleven_key"):
        raise ValueError("This build can store voice keys only on Windows.")
    for field in ("api_key", "eleven_key"):
        if os.name == "nt" and data.get(field):
            encrypted = _windows_key(data.pop(field).encode())
            data[field + "_dpapi"] = base64.b64encode(encrypted).decode("ascii")
    return data


# Fields restricted to a fixed set of values: {key: (allowed, ...)}
_ENUM_FIELDS = {
    "stt_language": ("auto", "en", "id", "ja", "zh", "ko", "es", "fr", "de", "pt"),

    "tts_engine": ("puff", "bundled", "voicevox", "aivis", "qwen", "elevenlabs"),
    "eleven_model": ("eleven_flash_v2_5", "eleven_v3"),
    "motion": ("full", "calm", "still"),
    "theme": ("forest", "paper", "twilight", "character"),
    "tts_language": ("en", "id"),
    "response_length": ("concise", "normal", "detailed"),
    "mascot_character": ("male", "female"),
    "proactivity_level": ("off", "low", "medium", "high"),
}

# Model name used when the user hasn't picked one, per provider.
_MODEL_DEFAULTS = {
    "openai": "gpt-4o-mini",
    "ollama": "llama3.2:3b",
}


def _as_bool(value: Any, fallback: bool) -> bool:
    if isinstance(value, bool):
        return value
    if value is None:
        return fallback
    return str(value).strip().lower() in ("1", "true", "yes", "on")


def _windows_key(data: bytes, *, decrypt=False) -> bytes:
    """Protect a saved key for the current Windows user via DPAPI."""
    import ctypes
    from ctypes import wintypes

    class Blob(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("data", ctypes.c_void_p)]

    buffer = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.addressof(buffer))
    result = Blob()
    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    fn = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    if not fn(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(result.data))


class SettingsStore:
    """Load, merge, and persist user LLM settings."""

    def __init__(self, path: Path):
        self.path = Path(path)
        self._data: dict = {}
        self.load()

    def load(self) -> dict:
        """Read settings.json if present. Corrupt files are ignored, not fatal."""
        if self.path.exists():
            try:
                self._data = json.loads(self.path.read_text(encoding="utf-8"))
                if not isinstance(self._data, dict):
                    raise ValueError("settings.json is not an object")
                logger.info(f"Loaded settings from {self.path}")
                if "card_library" in self._data:
                    try:
                        self._data["card_library"] = validate_library(self._data["card_library"])
                    except ValueError:
                        logger.warning("Skipping invalid character library")
                        self._data.pop("card_library")
                # Preserve Indonesian output when retiring the legacy voice IDs.
                old_voice = self._data.pop("tts_voice", "")
                if str(old_voice).startswith("id-ID-"):
                    self._data.setdefault("tts_language", "id")
                if self._data.get("tts_engine") not in _ENUM_FIELDS["tts_engine"]:
                    self._data.pop("tts_engine", None)
                # Older settings forms saved "bundled" even when the default
                # was never changed. Preserve subsequent explicit selections.
                if self._data.get("tts_engine") == "bundled" and not self._data.get("_puff_available"):
                    self._data["tts_engine"] = "puff"
                self._data.pop("tts_pitch", None)
                if "tts_rate" in self._data:
                    rate = str(self._data["tts_rate"])
                    if re.fullmatch(r"[+-]?\d{1,3}%", rate):
                        self._data["tts_rate"] = f"{max(-30, min(75, int(rate[:-1]))):+d}%"
                    else:
                        self._data.pop("tts_rate")
                _unlock(self._data)
                for profile in self._data.get("_profiles", {}).values():
                    _unlock(profile)
            except Exception as e:
                logger.warning(f"Ignoring unreadable settings.json ({e})")
                self._data = {}
        return self._data

    def save(self) -> None:
        """Write settings atomically so a crash can't leave a truncated file."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        data = _protect(self._data)
        data["_puff_available"] = True
        if "_profiles" in data:
            data["_profiles"] = {name: _protect(record) for name, record in data["_profiles"].items()}
        tmp.write_text(
            json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        os.replace(tmp, self.path)
        logger.info(f"Saved settings to {self.path}")

    def get(self, key: str) -> Any:
        """Resolve one key through the precedence chain."""
        if key == "tts_voice":
            if self.get("pack_id") and self.get("pack_voice") in ("F4", "M4"):
                return self.get("pack_voice")
            return "M4" if self.get("mascot_character") == "male" else "F4"
        if key in self._data and self._data[key] not in (None, ""):
            return self._data[key]

        if key in ("base_url", "api_key", "eleven_key") and key in self._data:
            return ""
        env_val = os.getenv(_FIELDS.get(key, ""), "")
        if env_val != "":
            if key in ("local_only", "tts_enabled", "desktop_awareness", "stt_review", "stt_denoise"):
                return _as_bool(env_val, _DEFAULTS[key])
            return env_val

        if key == "model":
            return _MODEL_DEFAULTS.get(self.get("provider"), "")
        return _DEFAULTS.get(key)

    def effective(self) -> dict:
        """All resolved settings, for the LLM/TTS engines."""
        out = {k: self.get(k) for k in _FIELDS}
        out["tts_voice"] = self.get("tts_voice")
        out["card_library"] = self._data.get("card_library", {"active": -1, "cards": []})
        out["tts_enabled"] = _as_bool(out.get("tts_enabled"), True)
        out["desktop_awareness"] = _as_bool(out["desktop_awareness"], False)
        for key in ("stt_review", "stt_denoise"):
            out[key] = _as_bool(out[key], True)
        return out

    def public(self) -> dict:
        """Resolved settings safe to send to the UI (API key masked).

        `api_key_set` lets the UI show whether a key exists without ever
        receiving the secret itself.
        """
        eff = self.effective()
        eff["eleven_key_set"] = bool(eff.pop("eleven_key", ""))
        key = eff.pop("api_key", "") or ""
        eff["first_run"] = not self.path.exists() and not key and not os.getenv("SALIERI_LLM_PROVIDER")
        eff["api_key_set"] = bool(key)
        eff["api_key_hint"] = f"...{key[-4:]}" if len(key) > 4 else ""
        eff["model_defaults"] = _MODEL_DEFAULTS
        eff["settings_path"] = str(self.path)
        eff["profiles"] = [{"name": eff["profile_name"], "model": eff["model"]}]
        eff["profiles"].extend({"name": name, "model": record["model"]}
                               for name, record in self._data.get("_profiles", {}).items())
        return eff

    def preview(self, patch: dict) -> "SettingsStore":
        """Resolve an unsaved form without mutating the running configuration."""
        candidate = copy(self)
        candidate._data = self._data.copy()
        current = self.get("profile_name")
        profiles = dict(self._data.get("_profiles", {}))
        switch = patch.get("switch_profile")
        remove = patch.get("remove_profile")
        if remove:
            if remove not in profiles:
                raise ValueError("Select an inactive profile to remove.")
            del profiles[remove]
        if switch:
            if switch not in profiles:
                raise ValueError("Select a saved profile.")
            candidate._data["utility_model"] = ""
            candidate._data.update(profiles.pop(switch))
            candidate._data["profile_name"] = switch
        else:
            candidate._apply(patch)
            if "pack_id" not in patch and patch.get("mascot_character", self.get("mascot_character")) != self.get("mascot_character"):
                candidate._data.update(pack_id="", pack_voice="")
            library = candidate._data.get("card_library")
            if library and library["active"] >= 0:
                if "card_library" in patch:
                    candidate._data["mascot_character"] = library["cards"][library["active"]]["avatar"]
                elif "mascot_character" in patch and patch["mascot_character"] != self.get("mascot_character"):
                    candidate._data["card_library"] = {**library, "active": -1}
        name = candidate.get("profile_name")
        if name != current and not switch and not str(patch.get("api_key") or "").strip():
            candidate._data["api_key"] = ""
        if name != current:
            if name in profiles:
                raise ValueError("That name is taken. Switch to the existing profile instead.")
            if self.path.exists() or self.get("api_key"):
                profiles[current] = {field: self.get(field) for field in _CONNECTION}
        if candidate.get("monthly_budget") and candidate.get("provider") == "openai" and not (
                candidate.get("price_input") or candidate.get("price_output")):
            raise ValueError("Set an input or output rate before enabling the monthly limit.")
        if profiles or "_profiles" in self._data:
            candidate._data["_profiles"] = profiles
        endpoint = candidate.get("base_url").rstrip("/")
        if endpoint:
            url = urlsplit(endpoint)
            if url.scheme not in ("http", "https") or not url.hostname or url.username or url.password:
                raise ValueError("Enter a valid API base URL, including https://")
        if not switch and endpoint != self.get("base_url").rstrip("/") and not str(patch.get("api_key") or "").strip():
            # Never transfer a stored key to another service implicitly.
            candidate._data["api_key"] = ""
        return candidate

    def update(self, patch: dict) -> dict:
        candidate = self.preview(patch)
        candidate.save()
        self._data = candidate._data
        return self.public()

    def _apply(self, patch: dict) -> None:
        for key, value in patch.items():
            if key == "card_library":
                self._data[key] = validate_library(value)
                continue
            if key not in _FIELDS:
                continue

            if key == "stt_vocabulary":
                self._data[key] = " ".join(str(value or "").split())[:320]
                continue
            if key in ("eleven_female", "eleven_male"):
                value = str(value or "").strip()
                if value and not re.fullmatch(r"[a-zA-Z0-9_-]{5,80}", value):
                    raise ValueError("Enter the ElevenLabs voice ID, without a URL.")
                self._data[key] = value
                continue
            if key == "eleven_key" and value is not None:
                if not isinstance(value, str) or not re.fullmatch(r"[!-~]{0,256}", value.strip()):
                    raise ValueError("Check the ElevenLabs key.")
            if key in ("api_key", "eleven_key"):
                if value is None:
                    self._data[key] = ""
                elif str(value).strip() != "":
                    self._data[key] = str(value).strip()
                continue

            if key == "stt_model" and value not in ("base", "small", "medium", "large-v3-turbo", "large-v3"):
                if value == self.get(key):
                    continue  # Preserve custom environment overrides.
                raise ValueError("Choose a supported Whisper model.")
            if key == "profile_name":
                value = str(value).strip()
                if not 1 <= len(value) <= 40:
                    raise ValueError("Enter a profile name of 1 to 40 characters.")
            if key in ("stt_review", "stt_denoise"):
                self._data[key] = _as_bool(value, True)
                continue
            if key in ("stt_silence", "stt_sensitivity", "sleep_until"):
                low, high = {"stt_silence": (400, 2500), "stt_sensitivity": (0, 100),
                             "sleep_until": (0, 2**40)}[key]
                self._data[key] = max(low, min(high, int(value)))
                continue
            if key in ("quiet_start", "quiet_end") and value and not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", str(value)):
                raise ValueError("Use 24-hour time for quiet hours.")
            if key == "tts_speaker":
                if type(value) is not int or not 0 <= value <= 2147483647:
                    raise ValueError("Enter a valid numeric speaker style ID.")
                self._data[key] = value
                continue
            if key == "pack_voice" and value not in ("F4", "M4", ""):
                raise ValueError("Choose a bundled pack voice.")
            if key == "pack_id" and value and not re.fullmatch(r"[0-9a-f-]{36}", str(value)):
                raise ValueError("Invalid character pack ID.")
            if key == "mascot_size":
                self._data[key] = min(300, max(120, int(value)))
                continue
            if key == "context_turns":
                self._data[key] = min(50, max(0, int(value)))
                continue
            if key in ("monthly_budget", "price_input", "price_output"):
                price = float(value)
                if not math.isfinite(price) or not 0 <= price <= 1_000_000:
                    raise ValueError("Enter a non-negative price or limit.")
                self._data[key] = price
                continue
            if key == "tts_rate" and value:
                if not re.fullmatch(r"[+-]?\d{1,3}%", str(value)) or not -30 <= int(str(value)[:-1]) <= 75:
                    raise ValueError("Speech speed must be between -30% and +75%.")
            if key in ("local_only", "tts_enabled", "desktop_awareness"):
                self._data[key] = _as_bool(value, _DEFAULTS[key])
                continue

            if key in _ENUM_FIELDS:
                normalized = str(value).strip().lower()
                if normalized not in _ENUM_FIELDS[key]:
                    if key == "tts_engine":
                        continue
                    normalized = _DEFAULTS[key]
                self._data[key] = normalized
                continue

            self._data[key] = str(value).strip()
