"""Tests for settings.py — precedence, persistence, masking, validation.

An autouse fixture strips every settings-related env var first: on a
developer machine backend/.env may have been loaded into os.environ by an
earlier test importing server.py, and CI must behave identically.
"""

import json
import os

import pytest

from settings import SettingsStore

_ENV_KEYS = [
    "SALIERI_LLM_PROVIDER",
    "SALIERI_LLM_MODEL",
    "OPENAI_BASE_URL",
    "OPENAI_API_KEY",
    "OLLAMA_HOST",
    "SALIERI_TTS_ENABLED",
    "SALIERI_TTS_VOICE",
    "SALIERI_TTS_RATE",
    "SALIERI_PERSONALITY_NAME",
    "SALIERI_PERSONALITY_STYLE",
    "SALIERI_RESPONSE_LENGTH",
    "SALIERI_MASCOT_CHARACTER",
]


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for key in _ENV_KEYS:
        monkeypatch.delenv(key, raising=False)


@pytest.fixture
def store(tmp_path):
    return SettingsStore(tmp_path / "settings.json")


# ---------------------------------------------------------------------------
# Defaults
# ---------------------------------------------------------------------------

def test_defaults_without_file(store):
    assert store.get("provider") == "ollama"
    assert store.get("tts_enabled") is True
    assert store.get("tts_voice") == "F4"
    assert store.get("tts_rate") == "-5%"
    assert store.get("response_length") == "normal"
    assert store.get("personality_name") == ""
    assert store.get("mascot_character") == "female"


def test_model_default_follows_provider(store):
    assert store.get("model") == "llama3.2:3b"  # ollama default
    store.update({"provider": "openai"})
    assert store.get("model") == "gpt-4o-mini"
    # An explicitly chosen model always wins.
    store.update({"model": "gpt-4o"})
    assert store.get("model") == "gpt-4o"


def test_effective_contains_all_fields(store):
    eff = store.effective()
    for key in ("provider", "model", "base_url", "ollama_host", "tts_enabled",
                "tts_voice", "tts_rate", "personality_name",
                "personality_style", "response_length"):
        assert key in eff
    assert isinstance(eff["tts_enabled"], bool)


# ---------------------------------------------------------------------------
# Persistence
# ---------------------------------------------------------------------------

def test_update_persists_to_disk(store):
    store.update({"tts_language": "id", "personality_name": "Mozart"})
    on_disk = json.loads(store.path.read_text(encoding="utf-8"))
    assert on_disk["tts_language"] == "id"
    assert on_disk["personality_name"] == "Mozart"


def test_reload_picks_up_saved_values(tmp_path):
    path = tmp_path / "settings.json"
    SettingsStore(path).update({"tts_rate": "-5%"})
    reloaded = SettingsStore(path)
    assert reloaded.get("tts_rate") == "-5%"


def test_unknown_keys_dropped(store):
    store.update({"bogus_key": "value", "tts_rate": "+0%"})
    on_disk = json.loads(store.path.read_text(encoding="utf-8"))
    assert "bogus_key" not in on_disk
    assert on_disk["tts_rate"] == "+0%"


def test_values_are_stripped(store):
    store.update({"personality_name": "  Mozart  "})
    assert store.get("personality_name") == "Mozart"


# ---------------------------------------------------------------------------
# API key handling (never leaked to the UI)
# ---------------------------------------------------------------------------

def test_api_key_set_keep_and_clear(store):
    store.update({"api_key": "sk-abcdef1234"})
    assert store.get("api_key") == "sk-abcdef1234"

    # Empty string = "leave the existing key alone" (form submitted without it).
    store.update({"api_key": ""})
    assert store.get("api_key") == "sk-abcdef1234"

    # Explicit None clears it.
    store.update({"api_key": None})
    assert store.get("api_key") == ""


def test_public_masks_api_key(store):
    store.update({"api_key": "sk-test-987654321"})
    pub = store.public()
    assert "api_key" not in pub
    assert pub["api_key_set"] is True
    assert pub["api_key_hint"] == "...4321"
    assert "model_defaults" in pub
    assert "settings_path" in pub


def test_public_without_key(store):
    pub = store.public()
    assert pub["api_key_set"] is False
    assert pub["api_key_hint"] == ""


def test_key_roundtrip_and_removal(store, monkeypatch):
    key = "sample-key-for-tests"
    public = store.update({"api_key": key})
    assert key not in json.dumps(public)
    assert public["api_key_hint"] == "...ests"
    if os.name == "nt":
        raw = store.path.read_text(encoding="utf-8")
        assert key not in raw
        assert json.loads(raw)["api_key_dpapi"]

    saved = SettingsStore(store.path)
    assert saved.get("api_key") == key
    monkeypatch.setenv("OPENAI_API_KEY", "environment-key")
    saved.update({"api_key": None})
    assert not SettingsStore(store.path).public()["api_key_set"]


def test_endpoint_change_requires_fresh_key(store):
    original = "https://first.example/v1"
    second = "https://second.example/v1"
    store.update({"base_url": original, "api_key": "first-key"})
    assert store.preview({"base_url": original + "/", "api_key": ""}).get("api_key") == "first-key"
    assert not store.preview({"base_url": second}).public()["api_key_set"]
    assert store.get("base_url") == original
    assert store.get("api_key") == "first-key"

    store.update({"base_url": second, "api_key": ""})
    assert not SettingsStore(store.path).public()["api_key_set"]
    store.update({"base_url": original, "api_key": "replacement"})
    assert SettingsStore(store.path).get("api_key") == "replacement"


# ---------------------------------------------------------------------------
# Coercion + validation
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("raw,expected", [
    ("false", False), ("0", False), ("no", False),
    ("true", True), ("1", True), ("on", True), (True, True), (False, False),
])
def test_tts_enabled_coercion(store, raw, expected):
    store.update({"tts_enabled": raw})
    assert store.get("tts_enabled") is expected


def test_response_length_enum_validated(store):
    store.update({"response_length": "essay"})
    assert store.get("response_length") == "normal"  # invalid -> default
    store.update({"response_length": "DETAILED"})
    assert store.get("response_length") == "detailed"  # normalized


def test_mascot_character_enum_validated(store):
    store.update({"mascot_character": "robot"})
    assert store.get("mascot_character") == "female"  # invalid -> default
    store.update({"mascot_character": "MALE"})
    assert store.get("mascot_character") == "male"  # normalized



# ---------------------------------------------------------------------------
# Precedence: file > env > defaults
# ---------------------------------------------------------------------------

def test_env_fallback(monkeypatch, tmp_path):
    monkeypatch.setenv("SALIERI_TTS_LANGUAGE", "id")
    store = SettingsStore(tmp_path / "settings.json")
    assert store.get("tts_language") == "id"


def test_file_beats_env(monkeypatch, tmp_path):
    monkeypatch.setenv("SALIERI_TTS_LANGUAGE", "id")
    store = SettingsStore(tmp_path / "settings.json")
    store.update({"tts_language": "en"})
    assert store.get("tts_language") == "en"


def test_old_speech_profile_keeps_language_and_follows_avatar(tmp_path):
    path = tmp_path / "settings.json"
    path.write_text(json.dumps({"tts_voice":"id-ID-GadisNeural", "tts_engine":"edge",
                                "tts_enabled":False, "mascot_character":"male"}))
    store = SettingsStore(path)
    assert store.public()["tts_voice"] == "M4"
    assert store.get("tts_language") == "id" and not store.get("tts_enabled")
    store.update({"mascot_character":"female", "tts_voice":"arbitrary", "tts_engine":"local"})
    assert store.public()["tts_voice"] == "F4"
    assert "tts_engine" not in json.loads(path.read_text())


# ---------------------------------------------------------------------------
# Robustness
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("garbage", ["[1, 2, 3", "[]", "{not json"])
def test_corrupt_settings_file_ignored(tmp_path, garbage):
    path = tmp_path / "settings.json"
    path.write_text(garbage, encoding="utf-8")
    store = SettingsStore(path)
    assert store.get("provider") == "ollama"  # falls back to defaults
