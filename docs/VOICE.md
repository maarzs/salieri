# Salieri voice guide

## Speaking voices

Salieri pairs a voice with the selected avatar. Open **Settings → Voice → Speaking voice** to hear either sample without switching characters. Choose English or Bahasa Indonesia and adjust the speaking speed there. **Voice output** controls automatic narration. You can still use **Read aloud** on a message while narration is off.

| Character | Supertonic 3 preset | Delivery |
| --- | --- | --- |
| Female | F4 | Bright, playful chibi with a teasing lilt |
| Male | M4 | Soft chibi with a determined, matter-of-fact delivery |

Character cards follow the chosen avatar. Both voices share one local model. Salieri adjusts pitch and pacing locally for the chibi delivery. The first utterance loads it into memory. Chat, reminders, calls, read-aloud and previews use the same offline synthesis path. If the model is missing, Salieri keeps the text and does not contact a speech provider. Chat requests can still use your configured model provider.

## Companion sounds

Right-click the desktop character and open **Life** to switch **Little voice reactions** on or off. The speaker button in Companion mutes sound effects, including these clips. It leaves spoken replies alone.

Each avatar has four short WAV clips for pats and snacks, pokes, ball play and greetings. The clips were generated offline with VoxCPM2 using synthetic voice designs. They ship inside the desktop app and play locally without loading a speech model. Idle encounters stay silent.

## Model terms

The [Supertonic 3 weights and voice styles](https://huggingface.co/Supertone/supertonic-3) are distributed separately from Salieri’s MIT-licensed code. **Use and distribution of the model and its derivatives are subject to the BigScience Open RAIL-M license, including paragraph 5 and the use restrictions in Attachment A. You must comply with those restrictions.** The unmodified license is included at `backend/speech_model/LICENSE` in the Windows package and [available from Supertone](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE). Keep the license and these notices with any redistributed copy. The [Supertonic SDK](https://pypi.org/project/supertonic/) is MIT licensed.

## Microphone

Choose and test your input in **Settings → Voice**. A mic check shows levels without sending speech to a provider. Hold **Ctrl+Space** to talk, or tap the mic and tap again to finish. With transcript review on, you can edit the result before sending. Calls can listen hands-free after you start them. Cancel or hide the window to pause.

Whisper transcribes audio locally. Download the desired recognition model before enabling Local Only. The speech synthesis model is separate and already included in the Windows build.

## Building from source

Install `backend/requirements-optional.txt` into your development environment and run `python backend/scripts/prepare_speech.py` from the repository root. It verifies SHA-256 hashes for the pinned ONNX assets, F4, M4 and the license. The Windows build runs this step automatically. The assets take about 398 MB on disk.

The backend loads Supertonic with automatic downloads disabled and sends mono PCM WAV audio to the desktop. The desktop uses the waveform for mouth movement. In a development checkout, use `npm run test:daily` in `desktop` with `SALIERI_VOICE_TEST=1` to exercise both previews against the unpacked Windows backend.
