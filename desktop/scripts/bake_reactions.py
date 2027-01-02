"""Bake the app's own offline chibi voices into short, opt-in interaction clips.

Run after unpacking a Windows build with the embedded Python and host ffmpeg.
No voice service, downloads, or saved profile involved.
"""
import subprocess
import sys
from pathlib import Path

desktop = Path(__file__).resolve().parents[1]
runtime = desktop.parent / "release/win-unpacked/backend"
sys.path[:0] = [str(runtime), str(runtime / "py_modules")]
import numpy as np
import tts

# Six choices per action in each language, plus the four original nonverbal samples.
lines = {
    'f': {
        'pat': ("Hehe, more please!|Oh, that's nice.|My hair!|Right there!|Don't stop!|I like that.",
                "Hehe, lagi dong!|Enak banget!|Rambutku!|Nah, di situ!|Jangan berhenti!|Aku suka!"),
        'poke': ("Hey, my cheeks!|What was that for?|You little sneak!|I'm watching you.|Oh, really?|No poking!",
                 "Hei, pipiku!|Kenapa sih?|Ih, jahil!|Awas kamu!|Oh, gitu?|Jangan dicubit!"),
        'wave': ("Hi, you!|There you are!|Missed me?|Over here!|You're back!|Hello, trouble!",
                 "Hai, kamu!|Itu dia!|Kangen, ya?|Aku di sini!|Kamu kembali!|Halo, usil!"),
        'ball': ("Catch!|One more!|My turn!|Got it!|Watch this!|Higher!",
                 "Tangkap!|Sekali lagi!|Giliranku!|Dapat!|Lihat ini!|Lebih tinggi!"),
        'tea': ("Tea time!|Careful, hot!|Smells lovely!|Just one sip.|So cozy!|Pinkies up!",
                "Waktunya teh!|Awas, panas!|Wangi banget!|Seteguk saja.|Hangat sekali!|Kelingkingnya!"),
        'coffee': ("Coffee? For me?|I'm awake!|Just a splash.|Ooh, foam!|Extra sugar!|Ready to work!",
                   "Kopi buatku?|Aku bangun!|Sedikit saja.|Wah, busa!|Tambah gula!|Siap kerja!"),
        'cake': ("Mine!|Cake first!|Save me a bite!|So fluffy!|More frosting!|Just a crumb!",
                 "Punyaku!|Kue dulu!|Sisakan sedikit!|Lembut banget!|Tambah krim!|Sedikit saja!"),
        'berry': ("So sweet!|A tiny one!|Ooh, sour!|Another berry?|Yummy!|For science!",
                  "Manis banget!|Kecil sekali!|Ih, asam!|Ada lagi?|Enak!|Demi sains!"),
    },
    'm': {
        'pat': ("Oh! Very kind.|A little higher.|My hair, please!|An encore?|One more, then.|Oh, fine.",
                "Baik sekali!|Agak ke atas.|Rambutku!|Lagi, ya?|Sekali lagi.|Baiklah."),
        'poke': ("Excuse me!|Not the face!|How daring!|I felt that!|My dignity!|Objection!",
                 "Permisi!|Jangan wajahku!|Berani sekali!|Terasa, tahu!|Harga diriku!|Aku protes!"),
        'wave': ("Ah, my audience!|Welcome back!|There you are!|Shall we begin?|For you, a bow!|Right on cue!",
                 "Ah, penontonku!|Selamat datang!|Itu dia!|Kita mulai?|Salam hormat!|Tepat waktu!"),
        'ball': ("And, catch!|On the beat!|Perfect timing!|My solo!|From the top!|Bravo!",
                 "Tangkap!|Ikuti irama!|Pas sekali!|Giliran soloku!|Dari awal!|Bravo!"),
        'tea': ("A fine blend!|Tea for two?|Intermission!|Just a sip.|How elegant!|To us!",
                "Teh pilihan!|Teh untuk dua?|Istirahat!|Seteguk saja.|Anggun sekali!|Untuk kita!"),
        'coffee': ("Ah, espresso!|A double, please!|Up tempo!|Now I'm awake!|What an aroma!|Let's rehearse!",
                   "Ah, kopi!|Dua cangkir!|Percepat!|Aku bangun!|Harum sekali!|Ayo latihan!"),
        'cake': ("A masterpiece!|The first slice!|A sweet finale!|For me?|Delightful!|Another slice?",
                 "Karya agung!|Potongan pertama!|Penutup manis!|Untukku?|Nikmat sekali!|Satu lagi?"),
        'berry': ("A sweet note!|Oh, tart!|Quite exquisite!|Berry good!|A little gem!|Magnificent!",
                  "Nada manis!|Wah, asam!|Istimewa!|Enak sekali!|Permata kecil!|Sempurna!"),
    },
}


def bake():
    out = desktop / 'src/assets/reactions'
    for avatar, actions in lines.items():
        for action, pair in actions.items():
            for lang, group in zip(('en', 'id'), pair):
                phrases = group.split('|')
                assert len(phrases) == 6
                for i, words in enumerate(phrases):
                    path = out / f'{avatar}-{lang}-{action}-{i}.ogg'
                    if path.exists() and path.stat().st_size > 500:
                        continue
                    pcm, rate = tts._render(words, avatar.upper()+'4', [.95,.90,.93,.96,.94,.89][i], lang)
                    x = np.frombuffer(pcm, dtype='<i2').astype(float)
                    voiced = np.flatnonzero(abs(x) > 220)
                    assert len(voiced), words
                    x = x[max(0, voiced[0]-rate//25):voiced[-1]+rate//9]
                    x *= min(3, 24400 / max(abs(x)))
                    x[:200] *= np.linspace(0, 1, 200)
                    x[-400:] *= np.linspace(1, 0, 400)
                    assert .16 < len(x)/rate < 4.5, (words, len(x)/rate)
                    data = subprocess.run(['ffmpeg', '-v','error','-f','s16le','-ar',str(rate),
                        '-ac','1','-i','pipe:0','-ar','24000','-c:a','libopus','-b:a','32k','-f','ogg','pipe:1'],
                        input=x.astype('<i2').tobytes(), stdout=subprocess.PIPE, check=True).stdout
                    path.write_bytes(data)
                    print(path.name, round(len(x)/rate,2), words, flush=True)


if __name__ == '__main__':
    bake()
