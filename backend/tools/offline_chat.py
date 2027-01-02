"""Short, exact social replies when the user has disabled model chat."""

import re

# Keep ordinary conversation with the configured model when it is enabled.
# These replies neither change a setting nor promise a future action.
_REPLIES = (
    (r"(?:hi+|hey+|hello|you there|are you there|good (?:morning|afternoon|evening))",
     "Oh. I cleared a spot by the window for you.", "Ah, my audience has arrived."),
    (r"(?:how are you(?: doing)?|how's it going|how are you today)",
     "Fine. Watching a perfectly ordinary reaction do exactly what I expected.", "In fine form. I nearly applauded myself."),
    (r"(?:thank you(?: so much)?|thanks(?: a lot)?|thx|ty|cheers)",
     "Sure. Easy fix.", "I’ll take that as a round of applause."),
    (r"(?:good ?night|night|sleep well)",
     "Sleep well. The rest can wait.", "Good night. A little silence between movements."),
    (r"(?:i'm back|i am back|back again)",
     "Oh, hey. You didn’t miss much.", "Right on cue. Shall we resume?"),
    (r"(?:bye|goodbye|see you(?: later)?)",
     "Later. I’ll be here.", "Until the next performance."),
    (r"(?:hai|halo|pagi|selamat (?:pagi|siang|sore|malam)|ada di sana)",
     "Oh, hai. Kursi dekat jendela itu buatmu.", "Ah, penontonku sudah datang."),
    (r"(?:makasih(?: ya)?|terima kasih(?: ya)?|makasih banyak)",
     "Santai. Gampang, kok.", "Kuanggap itu tepuk tangan."),
    (r"(?:apa kabar|gimana kabarmu)", "Biasa aja. Hasilnya persis sesuai dugaan.", "Prima. Hampir saja aku bertepuk tangan untuk diriku sendiri."),
    (r"(?:selamat tidur|aku mau tidur)", "Tidur dulu. Sisanya bisa menunggu.", "Tirai ditutup. Selamat beristirahat."),
    (r"(?:aku kembali|aku balik)", "Oh, udah balik. Nggak banyak yang berubah.", "Tepat waktu. Kita lanjutkan?"),
    (r"(?:bravo|well done|you were amazing|great performance)",
     "Huh. You noticed. Thanks.", "Naturally. Still, it’s lovely to hear it."),
    (r"(?:keren banget|hebat sekali|bagus banget)",
     "Oh, kamu perhatiin juga. Makasih.", "Tentu saja. Tapi aku senang mendengarnya."),
)


def offline_reply(text, male):
    if not text or len(text) > 90:
        return None
    value = " ".join(text.casefold().replace("’", "'").split()).strip(" .!?")
    value = re.sub(r"^(?:maestro|salieri)[, ]+|[, ]+(?:maestro|salieri)$", "", value)
    for pattern, scientist, conductor in _REPLIES:
        if re.fullmatch(pattern, value):
            return conductor if male else scientist
    return None
