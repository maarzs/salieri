"""Short, offline dialogue for local performance intents."""

_LINES = {
    "en": {
        "female": {
            "joke": (
                "I tested my patience. Small sample.",
                "My calendar says I have free time. Adorable little fiction.",
                "I asked the computer for a second opinion. It asked me to update first.",
                "I named the control group. They took it personally.",
                "I made a to-do list. Now the list is avoiding me.",
            ),
            "tired": "Rest your eyes for a bit. Shall I set a five-minute break timer?",
            "sing": ("Fine. Just this once. ♪", "A little one, then. ♪", "Listen closely. ♪"),
            "hum": ("Mm, something soft.", "This one gets stuck in my head."),
            "dance": "A brief experiment in coordination.",
            "music": "I wound up the music box.",
            "bow": "That’s the whole show.",
            "duet": "Fine. I’ll take the quiet part. ♪",
            "clockwork": "One spring. All that sound. ♪",
            "chamber": "Four strings. Plenty. ♪",
            "different": "Let’s change one variable. ♪",
            "repeat": "For reproducibility, obviously. ♪",
            "spin": "Hold my coffee.",
            "closer": "Coming over.",
            "away": "I’ll give you some space.",
            "stop": "Okay, stopping.",
        },
        "male": {
            "joke": (
                "I gave the metronome a day off. It was starting to tell me what to do.",
                "I asked for constructive criticism. The audience just kept clapping.",
                "My mirror and I agree. The bow needs no work.",
                "I tried conducting in my sleep. The pillows came in late.",
                "I can keep a secret. It’s the brass section I worry about.",
            ),
            "tired": "Time for an intermission? I can set a five-minute timer.",
            "sing": ("Ahem. From the top. ♪", "A short aria, just for you.", "And now, a change of key. ♪"),
            "hum": ("Pianissimo, then.", "Softly, so we don’t disturb the neighbors."),
            "dance": "Mind the coattails.",
            "music": "Up goes the baton.",
            "bow": "You may continue applauding.",
            "duet": "I’ll share the spotlight. Just this once. ♪",
            "clockwork": "A whole orchestra in the palm of my hand. ♪",
            "chamber": "Allow me to demonstrate proper bowing. ♪",
            "different": "A change of tempo. Follow my lead. ♪",
            "repeat": "An encore. As expected. ♪",
            "spin": "One turn. Precisely.",
            "closer": "On my way.",
            "away": "I’ll leave you in peace.",
            "stop": "Cut.",
        },
    },
    "id": {
        "female": {
            "joke": (
                "Aku menguji kesabaranku. Sampelnya kecil.",
                "Kalender bilang aku punya waktu luang. Lucu juga khayalannya.",
                "Komputer kuminta pendapat kedua. Katanya, perbarui dulu.",
                "Kukatakan hasilnya biasa saja. Ternyata itu temuan penting.",
                "Kubuat daftar tugas. Sekarang daftarnya menghindariku.",
            ),
            "tired": "Istirahat sebentar, yuk. Mau kupasang timer lima menit?",
            "sing": "Oke, sekali saja. ♪",
            "hum": "Hmm, pelan saja.",
            "dance": "Eksperimen kecil soal koordinasi.",
            "music": "Kotak musiknya siap.",
            "bow": "Ya, segitu aja.",
            "duet": "Baiklah. Aku ambil bagian yang pelan. ♪",
            "clockwork": "Cuma satu pegas. Bisa seindah ini. ♪",
            "chamber": "Empat senar. Lebih dari cukup. ♪",
            "different": "Kita ubah satu variabel. ♪",
            "repeat": "Diulang demi akurasi, tentu saja. ♪",
            "spin": "Pegang kopiku dulu.",
            "closer": "Aku ke sana.",
            "away": "Aku minggir, ya.",
            "stop": "Oke, berhenti.",
        },
        "male": {
            "joke": (
                "Metronomku kuliburkan. Dia mulai berani mengaturku.",
                "Aku minta kritik yang membangun. Penonton malah terus bertepuk tangan.",
                "Cerminku dan aku sepakat. Caraku membungkuk sudah sempurna.",
                "Semalam aku memimpin orkestra dalam mimpi. Bantalnya telat satu ketuk.",
                "Aku bisa menjaga rahasia. Yang kukhawatirkan itu pemain trompetnya.",
            ),
            "tired": "Waktunya jeda. Perlu kupasang timer lima menit?",
            "sing": "Ehem. Dari awal. ♪",
            "hum": "Pelan saja.",
            "dance": "Awas ekor jasnya.",
            "music": "Kita mulai.",
            "bow": "Silakan lanjutkan tepuk tangannya.",
            "duet": "Kali ini panggungnya boleh kita bagi. ♪",
            "clockwork": "Satu orkestra dalam genggamanku. ♪",
            "chamber": "Perhatikan teknik gesekanku. ♪",
            "different": "Ganti tempo. Ikuti aba-abaku. ♪",
            "repeat": "Seperti dugaanku, kalian minta lagi. ♪",
            "spin": "Satu putaran.",
            "closer": "Aku mendekat.",
            "away": "Aku pamit dulu.",
            "stop": "Selesai.",
        },
    },
}


def stage_line(action: str, male: bool, index: int, indonesian: bool = False) -> str:
    """Return a short local line for a performance action."""
    language = "id" if indonesian else "en"
    character = "male" if male else "female"
    line = _LINES[language][character].get(action)
    if line is None:
        return ""
    if isinstance(line, tuple):
        return line[index % len(line)]
    return line
