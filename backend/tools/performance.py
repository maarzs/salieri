"""Conservative, offline recognition of short performance commands."""
import re


_PERFORMANCES = {"sing", "hum", "dance", "music", "joke", "bow", "spin"}

_STRINGS = re.compile(
    r"(?:(?:play(?: me| us)?|let me hear|can (?:i|we) hear|i(?:'d| would) (?:like|love) to hear)"
    r" (?:something on )?(?:(?:a|the|your|some) )?(?:little |short )?(?:violin|fiddle)"
    r"(?: music| piece| solo| tune)?(?: again)?"
    r"|(?:bisa )?(?:mainkan|mainin|main|maen|putar|putarkan|aku mau dengar) (?:musik )?biola(?: lagi)?)"
)

# Patterns consume the whole normalized utterance. Keeping these deliberately
# narrow prevents discussion, quoted requests, and named-song requests from
# being mistaken for commands.
_PATTERNS = {
    "sing": (
        r"(?:sing|sing for me|sing something|sing a song|sing me a song)",
        r"(?:tolong )?(?:bisa |mau )?(?:nyanyi|bernyanyi)(?: dong| untukku| buat aku| sesuatu| sebuah lagu)?",
        r"(?:tolong )?(?:nyanyikan|nyanyi)(?: sesuatu| sebuah lagu)?",
    ),
    "hum": (
        r"(?:hum|hum something|hum a tune)",
        r"(?:tolong )?(?:bisa )?(?:bersenandung|bergumam)(?: dong| sesuatu)?",
    ),
    "dance": (
        r"(?:dance|dance for me)",
        r"(?:tolong )?(?:bisa )?(?:menari|berdansa|joget)(?: dong| untukku| buat aku)?",
    ),
    "music": (
        r"(?:play some music|play music|make some music)",
        r"(?:tolong )?(?:bisa )?(?:putar(?:kan)? musik|mainkan musik)(?: dong)?",
    ),
    "joke": (
        r"(?:make me laugh|tell me a joke|tell a joke|make a joke)",
        r"(?:tolong )?(?:bisa )?(?:buat aku tertawa|bikin aku tertawa|ceritakan lelucon|bercanda)(?: dong)?",
    ),
    "tired": (
        r"(?:i am tired|i'm tired|im tired|i feel tired|i am sleepy|i'm sleepy)",
        r"(?:aku |saya )?(?:lelah|capek|cape|mengantuk)(?: banget)?",
    ),
    "closer": (
        r"(?:please )?(?:come closer|come here|move closer|get closer)",
        r"(?:tolong )?(?:mendekat|kemari|dekat sini)(?: dong)?",
    ),
    "away": (
        r"(?:please )?(?:go away|move away|back off|leave me alone)",
        r"(?:tolong )?(?:pergi|menjauh|jangan dekat-dekat)(?: dong)?",
    ),
    "bow": (
        r"(?:bow|take a bow)",
        r"(?:tolong )?(?:bisa )?(?:membungkuk|beri hormat|hormat)(?: dong)?",
    ),
    "spin": (
        r"(?:spin|spin around|turn around)",
        r"(?:tolong )?(?:bisa )?(?:berputar|putar badan)(?: dong)?",
    ),
}

_AGAIN = re.compile(r"(?:please )?(?:do it again|do that again|again|one more time|sekali lagi|ulangi lagi|ulang lagi)")
_OTHER = re.compile(r"(?:please )?(?:something else|do something else|another one|yang lain|lainnya)")
_STOP = re.compile(r"(?:please )?(?:stop|stop singing|stop singing now|stop humming|stop dancing|stop playing music|stop joking|berhenti|berhenti bernyanyi|berhenti menyanyi|berhenti menari|berhenti bermain musik)")


def parse_performance(text: str, previous: str | None = None) -> str | None:
    """Return a local performance action for a complete, unambiguous command."""
    if not isinstance(text, str):
        return None
    value = re.sub(r"[.!?]+$", "", text.strip().lower())
    value = re.sub(r"\s+", " ", value.replace("’", "'"))
    value = re.sub(r"^(?:(?:hey |hi )?(?:salieri|maestro)[, ]+|(?:please|could you|would you|can you|will you|tolong)[, ]+)+", "", value)
    value = re.sub(r"(?:,? (?:please|dong|for me|buat aku|untukku))+$", "", value)
    if re.fullmatch(r"(?:sing(?: me)? (?:a )?|play (?:a )?)?(?:lullaby|bedtime song)|nyanyi(?:kan)? lagu tidur", value):
        return "sing"
    if value in ("sing something cute", "sing me something", "sing a little song", "sing to me", "nyanyiin lagu", "nyanyi lagu",
                 "sing me something cute", "sing me something nice", "sing us a song", "nyanyiin aku lagu", "nyanyikan lagu"):
        return "sing"
    if value in ("hum a song","hum me a tune","hum a melody","humming"):
        return "hum"
    if value in ("sing together", "sing a duet", "duet", "both of you sing", "nyanyi berdua", "nyanyi bareng"):
        return "duet"
    if previous in _PERFORMANCES and re.fullmatch(
            r"(?:(?:how|what) about )?(?:(?:a|the|some|your) )?(?:violin|fiddle|biola|music box|kotak musik)(?: instead)?", value):
        return "music"
    if previous in _PERFORMANCES and value in ("keep playing", "play it again", "play that again", "putar lagi"):
        return "again"
    if value in ("nyanyiin aku", "nyanyiin aku sesuatu", "nyanyiin dong", "bisa nyanyiin aku"):
        return "sing"
    if re.fullmatch(r"(?:any chance of (?:hearing )?|could i hear )(?:some |a little |a |the )?(?:violin|fiddle|music box)", value):
        return "music"
    if _STRINGS.fullmatch(value) or re.fullmatch(
            r"play a waltz|(?:(?:play|wind up|open|start|let me hear) )?(?:(?:a|the|your) )?music box(?: again)?"
            r"|(?:(?:putar|putarkan|mainkan|buka) )?kotak musik(?: lagi)?", value):
        return "music"
    if re.fullmatch(r"(?:stop (?:playing )?(?:(?:the|your) )?(?:music|violin|music box|performance|song)"
                    r"|hentikan (?:musik|biola|lagu|kotak musik))", value):
        return "stop"
    if value in ("surprise me", "perform", "put on a show", "show me a trick", "beri aku kejutan"):
        return "surprise"
    if value in ("twirl", "do a spin", "pirouette"):
        return "spin"
    if value in ("can i hear some music", "play a tune", "play something", "conduct", "conduct for me"):
        return "music"
    if value in ("i'm exhausted", "i'm so tired", "i'm really tired", "aku ngantuk", "aku capek banget"):
        return "tired"
    if value in ("another song","one more","encore","repeat that","lagi","lagi dong","ulangi"):
        return "again" if previous in _PERFORMANCES else None
    if value in ("stop it", "enough", "that's enough", "hush", "cukup"):
        return "stop" if previous in _PERFORMANCES else None
    if not value:
        return None

    if _AGAIN.fullmatch(value):
        return "again" if previous in _PERFORMANCES else None
    if _OTHER.fullmatch(value):
        return "other" if previous in _PERFORMANCES else None
    if _STOP.fullmatch(value):
        return "stop" if previous in _PERFORMANCES or " " in value else None

    for action, patterns in _PATTERNS.items():
        if any(re.fullmatch(pattern, value) for pattern in patterns):
            return action
    return None
