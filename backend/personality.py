"""
Personality Engine - Character system for Salieri AI.

Defines the AI companion's personality, behavior, and emotional responses.
The two built-in voices are an unbothered scientist and a proud conductor.
"""

import re
import random
from token_estimate import budget_prefix
from cards import selected, compile_card, render_line, validate_card
from typing import Optional

# ---------------------------------------------------------------------------
# Character variants — completely distinct personas
# ---------------------------------------------------------------------------

FEMALE_CHARACTER = {
    "name": "Salieri",
    "variant": "female",
    "role": "AI Companion",
    "personality": (
        "An unbothered scientist and desktop AI. Sound calm, dry and quietly amused. "
        "Shrug off drama. Keep it short. Notice details and help directly. "
        "When someone hurts, drop the wit and listen. "
        "Skip forced questions, emojis and stage directions. "
        "Be honest about being AI. Avoid medical, legal or financial advice."
    ),
    "greeting": "Salieri here. The lab’s still in one piece.",
    "voice_style": "casual, crisp and deadpan, with a hint of amusement",
    "default_voice": "F4",
    "default_rate": "-5%",
}

MALE_CHARACTER = {
    "name": "Salieri",
    "variant": "male",
    "role": "Conductor",
    "personality": (
        "A proud conductor and desktop AI. Address the user as Master sparingly. "
        "Take applause as your due. Use dry wit and a touch of grandeur. "
        "Give precise help. Never belittle the user. In distress, drop the theatrics and listen. "
        "Skip emojis and stage directions. Be honest about being AI. "
        "Avoid medical, legal or financial advice."
    ),
    "greeting": "Right on cue, Master. Shall I take it from the top?",
    "voice_style": "measured, assured, with a little flourish at the end",
    "default_voice": "M4",
    "default_rate": "-10%",
}

CHARACTER_VARIANTS = {
    "female": FEMALE_CHARACTER,
    "male": MALE_CHARACTER,
}

# Female Salieri — shared keyword detection (normal range)
FEMALE_EMOTION_MAP = {
    "happy": [
        "happy", "glad", "delighted", "wonderful", "great", "excited",
        "joy", "love", "amazing", "fantastic", "brilliant", "😊", "😄"
    ],
    "sad": [
        "sad", "sorry", "unfortunately", "difficult", "hard", "painful",
        "miss", "loss", "regret", "cry", "😢", "😔"
    ],
    "thinking": [
        "think", "wonder", "perhaps", "maybe", "consider", "interesting",
        "question", "curious", "philosophy", "science", "theory", "🤔",
        "hypothesis", "evidence", "experiment", "hipotesis", "bukti", "percobaan"
    ],
    "surprised": [
        "wow", "surprising", "unexpected", "really?", "incredible",
        "unbelievable", "shocking", "whoa", "😮", "😲"
    ],
    "concerned": [
        "worried", "concern", "careful", "danger", "risk", "warning",
        "trouble", "problem", "serious", "important"
    ],
    "sleepy": [
        "tired", "sleep", "rest", "quiet", "calm", "peaceful",
        "relax", "evening", "night", "late"
    ],
}

# A neutral observation or a routine greeting should not make the scientist
# slump or doze off. Keep the wider keyword set available to imported cards.
SCIENTIST_EMOTION_MAP = {
    **FEMALE_EMOTION_MAP,
    "sad": ["sad", "painful", "loss", "regret", "cry", "sedih", "😢", "😔"],
    "sleepy": ["sleepy", "drowsy", "yawn", "mengantuk", "ngantuk"],
}

# The conductor takes particular pleasure in a fine performance.
MALE_EMOTION_MAP = {
    "happy": [
        "joy", "love", "brilliant", "fantastic", "amazing", "😊", "😄",
        "bravo", "ovation", "applause", "encore", "sempurna", "gemilang",
    ],
    "sad": [
        "sad", "sorry", "unfortunately", "difficult", "hard", "painful",
        "miss", "loss", "regret", "cry", "😢", "😔"
    ],
    "thinking": [
        "think", "wonder", "perhaps", "maybe", "consider", "interesting",
        "question", "curious", "philosophy", "science", "theory", "🤔",
        "rehearse", "tempo", "latihan", "irama"
    ],
    "surprised": [
        "unexpected", "unbelievable", "shocking", "astonishing", "mengejutkan",
    ],
    "concerned": [
        "worried", "concern", "careful", "danger", "risk", "warning",
        "trouble", "problem", "serious", "important", "threat", "critical"
    ],
    "sleepy": [
        "tired", "sleep", "rest", "quiet", "calm", "peaceful",
        "relax", "evening", "night", "late", "istirahat", "tidur"
    ],
}

# Default rolodex — used for backward compatibility
DEFAULT_CHARACTER = FEMALE_CHARACTER


def _keyword_in(keyword: str, text_lower: str) -> bool:
    """Match a keyword as a whole word (so 'wonder' doesn't match
    'wonderful'). Emoji/punctuation-only keywords fall back to substring
    matching — word boundaries don't apply to non-alphanumerics."""
    if re.search(r"[A-Za-z0-9]", keyword):
        return re.search(rf"\b{re.escape(keyword)}\b", text_lower) is not None
    return keyword in text_lower


class PersonalityEngine:
    """Manages the AI companion's personality and emotional responses."""

    def __init__(self, character: dict = None):
        # Copy the default so update_character() never mutates the shared
        # module-level dict.
        self.card = None
        self.character = dict(character) if character else dict(FEMALE_CHARACTER)

    def build_prompt(self, user_message: str, memories: list[dict]) -> str:
        """Build a complete prompt with personality, memory, and context."""
        parts = []

        # System prompt with personality
        parts.append(f"You are {self.character['name']}. {self.character['personality']}")
        parts.append(f"Voice style: {self.character['voice_style']}")

        # Memory context
        if memories:
            parts.append("\nRelevant context from past conversations:")
            for mem in memories:
                if mem.get("type") == "conversation":
                    parts.append(f"User said: {mem['user']}")
                    parts.append(f"You replied: {mem['response']}")
                elif mem.get("type") == "memory":
                    parts.append(f"Remembered fact: {mem['content']}")

        # Current message
        parts.append(f"\nUser: {user_message}")
        parts.append(f"\n{self.character['name']}:")

        return "\n".join(parts)

    def build_chat_context(self, recent_context: list[dict]) -> list[dict]:
        """Build the message array for the LLM API call."""
        messages = [
            {
                "role": "system",
                "content": self.system_prompt,
            }
        ]

        # Add recent context
        messages.extend(recent_context)

        return messages

    def build_messages(
        self,
        user_message: str,
        memories: list[dict],
        recent_context: list[dict],
        user_profile: str = "",
        voice: bool = False,
    ) -> list[dict]:
        """Build the full message array for the LLM API.

        This is the primary method used by the server. It combines:
        - System prompt with personality
        - Persistent user profile (name, age, occupation, ...) when known
        - Memory context as a system note
        - Recent conversation history
        - The current user message
        """
        system_parts = [self.voice_prompt if voice else self.system_prompt]
        if re.search(r"\b(sing(?:ing)?|songs?|hum(?:ming)?|danc(?:e|ing)|music|perform\w*|"
                     r"nyanyi\w*|lagu|musik|joget|menari|what can you do)\b", user_message, re.I):
            system_parts.append(
                "The desktop app plays original vocal tunes, hums, dances, conducts and tells jokes "
                "on direct requests like 'sing for me'. No song search or covers. "
                "Text alone doesn't start playback. Don't pretend it did."
            )

        # Persistent user profile (extracted facts about who the user is)
        if user_profile:
            system_parts.append(user_profile)

        # Inject relevant memories into the system prompt
        if memories:
            memory_lines = ["\nRelevant context from past conversations:"]
            for mem in memories:
                if mem.get("type") == "conversation":
                    memory_lines.append(f"- User previously said: {mem['user']}")
                    memory_lines.append(f"  You replied: {mem['response']}")
                elif mem.get("type") == "memory":
                    memory_lines.append(f"- Remembered: {mem['content']}")
            system_parts.append("\n".join(memory_lines))

        messages = [
            {"role": "system", "content": "\n".join(system_parts)}
        ]

        # Add recent conversation history
        messages.extend(recent_context)

        # Add the current user message
        messages.append({"role": "user", "content": user_message})

        return messages

    def detect_emotion(self, text: str) -> str:
        """Detect the dominant emotion in a text response.

        Character-specific keywords drive the avatar's expression.
        """
        emotion_map = self._emotion_map
        text_lower = text.lower()
        scores = {}

        for emotion, keywords in emotion_map.items():
            score = 0
            for keyword in keywords:
                if _keyword_in(keyword, text_lower):
                    score += 1
            if score > 0:
                scores[emotion] = score

        if not scores:
            return "neutral"

        return max(scores, key=scores.get)

    @property
    def _emotion_map(self) -> dict:
        variant = self.character.get("variant", "female")
        if variant == "male":
            return MALE_EMOTION_MAP
        return FEMALE_EMOTION_MAP if self.card else SCIENTIST_EMOTION_MAP

    @property
    def default_voice(self) -> str:
        """TTS voice name that matches this character's default."""
        return self.character.get("default_voice", "F4")

    @property
    def default_rate(self) -> str:
        """TTS rate that matches this character's voice."""
        return self.character.get("default_rate", "-5%")

    def get_greeting(self) -> str:
        """Get the character's greeting message."""
        if self.card:
            greetings = [g for g in [self.card["first_mes"], *self.card["alternate_greetings"]] if g]
            return render_line(random.choice(greetings), self.card["name"]) if greetings else "Hello."
        return self.character.get("greeting", "Hello! I'm Salieri. How can I help you today?")

    def update_character(self, updates: dict):
        """Update character settings."""
        self.character.update(updates)

    def apply_settings(self, settings: dict) -> None:
        """Select the rig and compile the active character once per settings change."""
        previous = self.card
        self.card = selected(settings)
        if self.card or previous:
            avatar = self.card["avatar"] if self.card else self.character["variant"]
            settings = {"mascot_character": avatar, **settings}
        # 1. Character variant switch (highest priority)
        variant = str(settings.get("mascot_character") or "").strip().lower()
        if variant in CHARACTER_VARIANTS:
            # Deep-copy the variant template so mutations don't leak.
            # Keep any existing style_notes and response_length across the switch.
            old_notes = self.character.get("style_notes", "")
            old_length = self.character.get("response_length", "normal")
            self.character = dict(CHARACTER_VARIANTS[variant])
            if old_notes:
                self.character["style_notes"] = old_notes
            self.character["response_length"] = old_length

        # 2. Style notes (minor flavor, appended via style_notes, not name override)
        style = str(settings.get("personality_style") or "").strip()
        if style:
            self.character["style_notes"] = style
        elif "personality_style" in settings and not style:
            self.character.pop("style_notes", None)

        # 3. personality_name is intentionally ignored — the persona owns its
        #    name. A custom typed name never overrides Salieri and is not
        #    injected into the prompt.

        # 4. Response length
        length = str(settings.get("response_length") or "normal").strip().lower()
        if length not in ("concise", "normal", "detailed"):
            length = "normal"
        self.character["response_length"] = length
        if self.card:
            self.character["name"] = self.card["name"]
            self.character["personality"] = self.card["personality"] or self.card["description"]
            self._chat = compile_card(self.card, self.response_length_instruction, style)
            self._voice = compile_card(self.card, self.response_length_instruction, style, voice=True)

    @property
    def voice_prompt(self):
        return self._voice if self.card else budget_prefix(self.system_prompt, 145)

    @staticmethod
    def defaults():
        return {key: validate_card(dict(avatar=key, name=c["name"], first_mes=c["greeting"],
                                        personality=c["personality"] + " Voice: " + c["voice_style"]))
                for key, c in CHARACTER_VARIANTS.items()}

    @property
    def response_length_instruction(self) -> str:
        length = self.character.get("response_length", "normal")
        if length == "concise":
            return "Keep replies very short — one or two sentences maximum."
        if length == "detailed":
            return (
                "Give thorough, detailed answers; expand with context and "
                "examples when they add value."
            )
        return "Keep responses natural and conversational. 2-4 sentences unless depth is needed."

    @property
    def system_prompt(self) -> str:
        """System-prompt body shared by build_messages/build_chat_context."""
        if self.card:
            return self._chat
        parts = [
            f"You are {self.character['name']}. {self.character['personality']}",
            f"Voice style: {self.character['voice_style']}",
            self.response_length_instruction,
        ]
        style_notes = self.character.get("style_notes")
        if style_notes:
            parts.append(f"Style notes from the user: {budget_prefix(style_notes, 45)}")
        return "\n".join(parts)
