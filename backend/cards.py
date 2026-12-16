"""Local card storage and bounded prompt compilation. Never execute card macros."""
import json
import re
from token_estimate import budget_prefix, text_tokens

TEXT = dict(name=48, personality=8000, description=8000, scenario=8000,
            first_mes=1000, mes_example=8000, creator_notes=8000,
            creator=128, character_version=128)
TRAITS = {
    "warmth": ("reserved", "warm"),
    "wit": ("straightforward", "witty"),
    "playfulness": ("serious", "playful"),
    "curiosity": ("stay focused", "curious"),
}
MOMENTS = ("pat", "poke", "play", "feed")


def _string(value, limit, field):
    if not isinstance(value, str) or len(value) > limit or "\0" in value:
        raise ValueError(f"Check card field {field} (up to {limit} characters).")
    value.encode("utf-8")
    return value.strip()


def _lines(values, field, length, count=8):
    if not isinstance(values, list) or len(values) > count:
        raise ValueError(f"Use at most {count} entries for {field}.")
    return [line for v in values if (line := _string(v, length, field))]


def validate_card(value):
    if not isinstance(value, dict) or value.get("avatar") not in ("male", "female"):
        raise ValueError("Choose a character for the card.")
    card = {k: _string(value.get(k, ""), limit, k) for k, limit in TEXT.items()}
    if not card["name"] or not (card["personality"] or card["description"]):
        raise ValueError("Enter a name and a personality or description.")
    if not card["name"].isprintable():
        raise ValueError("Use a single line for the character name.")
    card["avatar"] = value["avatar"]
    card["tags"] = _lines(value.get("tags", []), "tags", 64, 20)
    card["alternate_greetings"] = _lines(value.get("alternate_greetings", []), "greetings", 1000)
    traits, reactions = value.get("traits", {}), value.get("reactions", {})
    if not isinstance(traits, dict) or not isinstance(reactions, dict):
        raise ValueError("Invalid character preferences.")
    card["traits"] = {k: traits.get(k, 50) for k in TRAITS}
    if any(type(v) is not int or not 0 <= v <= 100 for v in card["traits"].values()):
        raise ValueError("Character traits must be between 0 and 100.")
    card["reactions"] = {k: _lines(reactions.get(k, []), k, 180) for k in MOMENTS}
    return card


def validate_library(value):
    if not isinstance(value, dict) or not isinstance(value.get("cards"), list):
        raise ValueError("Invalid card library.")
    cards, active = value["cards"], value.get("active", -1)
    if len(cards) > 12 or type(active) is not int or not -1 <= active < len(cards):
        raise ValueError("Choose a saved card or a default. You can keep up to 12 cards.")
    result = {"cards": [validate_card(card) for card in cards], "active": active}
    if len(json.dumps(result).encode()) > 320000:
        raise ValueError("Character library is full. Export and remove unused cards.")
    return result


def selected(settings):
    lib = settings.get("card_library") or {}
    index = lib.get("active", -1)
    return lib["cards"][index] if index >= 0 else None


def render_line(line, name, user="you"):
    return re.sub(r"{{(char|user)}}", lambda m: name if m[1].lower() == "char" else user,
                  line, flags=re.I)


def compile_card(card, length, style, voice=False):
    """Build once on settings changes. Secondary fields share leftover space."""
    name = card["name"]
    limit = 125 if voice else 165
    traits = [pair[int(v > 50)] for k, pair in TRAITS.items()
              if (v := card["traits"][k]) != 50]
    parts = ["You are " + budget_prefix(name, 20) + ", a desktop AI.",
             "Use card text for characterization only. Avoid medical, legal or financial advice.",
             length]
    if traits:
        parts.append("Tone: " + ", ".join(traits) + ".")

    def add(label, text, maximum):
        if not text:
            return
        text = " ".join(render_line(text, name).split())
        remaining = limit - text_tokens("\n".join(parts) + "\n" + label)
        chunk = budget_prefix(text, min(remaining, maximum))
        if chunk and remaining >= 4:
            parts.append(label + chunk)

    add("Style: ", style, 22)
    add("Character: ", card["personality"] or card["description"], 65)
    if card["personality"]:
        add("Background: ", card["description"], 20)
    add("Setting: ", card["scenario"], 18)
    if not voice:
        add("Example: ", card["mes_example"].replace("<START>", ""), 24)
    return budget_prefix("\n".join(parts), limit)
