# Salieri voice guide

## Speaking voices

**Puff · character chatter** is the default. Open **Settings → Voice → Speaking voice** to preview either character. Puff turns a reply into a short, wordless sound with mouth movements timed to its syllables. It runs on the desktop without loading a speech model. The text remains in chat.

| Character | Voice Studio preset | Delivery |
| --- | --- | --- |
| Salieri | Puff 2074 | Dry, even delivery with short, matter-of-fact endings |
| Maestro | Puff 250 | Neutral, lower and quicker |

**Voice output** controls automatic replies. **Read aloud** works independently and uses Supertonic when Puff is selected. Its speed and language controls apply to spoken words. Pick English or Bahasa Indonesia.

The first time an older profile opens with the previous bundled default, it switches to Puff. Existing mute settings and alternate engines are preserved. To hear spoken replies again, choose **Supertonic · spoken replies** and save.

## Choosing a speech engine

Voice output works independently of the chat provider. Local commands and reminders use on-device narration even when ElevenLabs is selected. **Local Only** blocks model downloads, online chat and cloud speech previews. Turn it on after installing any optional models.

- **Supertonic · spoken replies** uses the bundled F4 and M4 voices. The first spoken line loads one shared model. Between 10 pm and 6 am both characters speak more softly.
- **Qwen3 · enhanced offline** adds [Qwen3 TTS CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice) for English. Install Python 3.10–3.12 with the Windows `py` launcher, select the engine, choose **Install enhanced voice** and confirm. Allow several GB for the isolated runtime and weights under `%APPDATA%\Salieri\voice\qwen`. Wait for **Ready offline** before switching to Local Only. The first sentence can take a while on CPU. The separate process starts on demand and exits after two minutes of inactivity. Indonesian uses the bundled voices.
- **ElevenLabs** is optional and online. Enter your own ElevenLabs key and the voice ID for each avatar. Select Flash v2.5 or Eleven v3. Previewing and speaking can cost credits. The app sends the text to speak to ElevenLabs, including text you explicitly select for **Read aloud**. It stores the key separately from your chat key using your Windows account. Check **Remove saved ElevenLabs key on save** to forget it. With Local Only on, automatic narration uses the bundled voices instead.

Chat replies can start playing sentence by sentence. The mouth follows speech timings when available and audio levels otherwise. Use **Interrupt** during a call to speak again. For hands-free interruption, use headphones and enable **Interrupt by speaking**.

## Companion sounds

Right-click the desktop character and open **Life** to switch **Little voice reactions** on or off. The speaker button in Companion mutes sound effects, including these clips. It leaves spoken replies alone.

With Puff, pet interactions use the same character presets as chat. A custom pack sound takes priority. With other engines, each avatar has 100 local recordings. There are six short lines in each language for each of eight actions, plus four nonverbal reactions. The spoken lines use the bundled voices. The original nonverbal clips use synthetic VoxCPM2 voices. The desktop decodes a clip when you interact and keeps up to four decoded reactions. No speech model or chat request is needed. Idle encounters stay silent.

## Model terms

The [Supertonic 3 weights and voice styles](https://huggingface.co/Supertone/supertonic-3) are distributed separately from Salieri’s MIT-licensed code. **Use and distribution of the model and its derivatives are subject to the BigScience Open RAIL-M license, including paragraph 5 and the use restrictions in Attachment A. You must comply with those restrictions.** The unmodified license is included at `backend/speech_model/LICENSE` in the Windows package and [available from Supertone](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE). Keep the license and these notices with any redistributed copy. The [Supertonic SDK](https://pypi.org/project/supertonic/) is MIT licensed.

## Microphone

Choose and test your input in **Settings → Voice**. A mic check shows levels without sending speech to a provider. Hold **Ctrl+Space** to talk, or tap the mic and tap again to finish. With transcript review on, you can edit the result before sending. Calls can listen hands-free after you start them. Cancel or hide the window to pause.

Whisper transcribes audio locally. Start with **Balanced · small**. Try **Lightweight · base** for less memory or **Accurate · large-v3-turbo** if recognition needs work and the machine has room. Add names and uncommon terms to **Custom vocabulary**. The noise gate reduces background sound in pauses. Local commands run first. With Local Only off, a submitted transcript that needs a chat reply can go to the configured chat provider.

## Local performances

Open **Actions → Performances** to browse the repertoire. Search works in English and Indonesian. Try “biola” or “kotak musik”. The playback row in chat lets you pause, seek and replay the same take with **Encore**. Replaying from this button uses no additional chat requests.

Try “play a violin”, “could you play the violin for me?” or “mainkan biola dong” for the bundled chamber piece. Both Salieri and Maestro play a 3D violin. The bow follows the recording’s playback position. With motion set to Still, they hold the instrument in a fixed pose. “Again” repeats the performance and “something else” switches to a music box. Both characters wind up the box and lift its lid as the music begins.

Direct requests run locally. With Local Only off, a model that supports streaming tools can choose a performance during an ordinary chat reply. It can use recent conversation to understand “try that” after an offer or “the latter” after two choices. Salieri validates one built-in action, labels it **AI-assisted** and plays it locally. Quiet hours still apply.

The same tool can request a local lookup, calculation, focus session, companion interaction or app panel. Changes to planner items, timers, routines, check-ins, voice and sleep settings need local confirmation when the model proposes them. Check the item and time before you confirm. The app rejects expired proposals and changes to items that have been edited since the proposal. Opening clipboard tools this way starts with an empty editor.

The tool definition adds tokens to eligible chat requests. The model uses the normal chat context to choose an action. The tool definition contains no copy of your planner. If the provider rejects tools, Salieri retries without them. Direct commands and **Actions → Performances** stay available offline.

“Sing for me” uses short wordless melodies made with vowel samples from the bundled F4 and M4 voices. “Sing a duet” alternates voices and ends in harmony. “Play some music” uses two original instrumental clips created with Sound. All 13 recordings live in `backend/stage`. They use the existing playback and mouth animation system and need no model or network at playback time.

When spoken replies are disabled, an explicit request to sing, hum, play music or dance can still play sound. Quiet hours suppress these recordings. Stop playback or type “stop” to interrupt. With a call open, use **Interrupt** before speaking. For hands-free testing, wait for listening to resume after playback.

## Building from source

Install `backend/requirements-optional.txt` into your development environment and run `python backend/scripts/prepare_speech.py` from the repository root. It verifies SHA-256 hashes for the pinned ONNX assets, F4, M4 and the license. The Windows build runs this step automatically. The assets take about 398 MB on disk.

The backend loads Supertonic with automatic downloads disabled and sends mono PCM WAV audio to the desktop. In a development checkout, use `npm run test:daily` in `desktop` with `SALIERI_VOICE_TEST=1` to exercise both previews, Local Only controls and reaction decoding against the unpacked Windows backend.
