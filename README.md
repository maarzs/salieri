<p align="center">
  <img src="docs/screenshots/coffee-baton.gif" width="320" alt="Salieri’s scientist sips coffee while the conductor waves his baton">
</p>

<h1 align="center">Salieri AI</h1>

<p align="center">
  A little 3D companion for your Windows desktop.<br>
  Talk hands-free, type a quick reply, or set a reminder without leaving your work.
</p>

<p align="center">
  <strong><a href="https://github.com/maarzs/salieri/releases/download/v0.8.1/Salieri-AI-0.8.1-windows-x64.zip">Download for Windows x64</a></strong>
  &nbsp; · &nbsp; <a href="https://github.com/maarzs/salieri/releases/tag/v0.8.1">Release notes &amp; checksum</a>
  &nbsp; · &nbsp; <a href="desktop/README.md">Setup guide</a>
</p>

<p align="center">
  <a href="https://github.com/maarzs/salieri/actions/workflows/ci.yml"><img src="https://github.com/maarzs/salieri/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build and test status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-347d64" alt="MIT license"></a>
</p>

## What’s new in 0.8.1

Ask Salieri to **“play the violin”** and watch the bow follow the music. Try “sing a duet” to hear both voices, or open **Ctrl+K → Performances** to browse the collection. The recordings work offline.

<p align="center">
  <img src="docs/screenshots/lamplight.png" width="31%" alt="The scientist at her desk at dusk">
  <img src="docs/screenshots/field-notes.png" width="31%" alt="Tasks, reminders and routines in the paper planner">
  <img src="docs/screenshots/night-radio.png" width="31%" alt="A voice call with the microphone listening">
</p>

- **Adjust a timer in conversation.** Start a timer for the eggs, then say “give it another ten seconds”. Direct commands work in Local Only.
- **Pick up where you left off.** Rename chats, search messages with **Ctrl+F**, and switch chats without losing an unsent image.
- **Keep model requests smaller.** Salieri selects relevant controls on your device. A reminder question can use just six commands, while ambiguous requests keep more options open.

[See everything new in 0.8.1](desktop/README.md#new-in-081)

## Explore the desktop companion

Type **“show me your room”** to visit Salieri’s study. Rearrange the furniture, water the plant, or tap the desk to start a 25-minute focus session. Salieri pulls up a chair and writes alongside you. The room, diary and sticker collection work offline.

Open [Character studio](desktop/README.md#character-studio) to change a smile, tune the blink interval or give chat a new palette. Export a pack with your character card, room background, voice choice and reaction sound.

Press **Ctrl+K → Clipboard tools** to read copied text aloud locally. For a translation, summary or explanation, review the text and confirm before sending it to your chosen model. The global shortcut is optional.

With model chat enabled, Salieri tries local commands first. For indirect requests, it uses the message and, for short follow-ups, the latest exchange to choose which controls to offer your model. For example, “try the second one” can refer to a choice between violin and music box. Clear greetings skip the command list. Uncertain requests can still use the full list. This selection runs on your device without an extra model call.

## Make Salieri your own

Create a personality in **Settings → Character** or bring a Character Card V2 JSON or PNG. Preview the compact chat and voice prompts locally, give the character custom greetings and pet reactions, and see an estimated input breakdown after a request. [Read the card guide](desktop/README.md#character-cards-in-061).

## Companion and routines

Right-click Salieri and choose **Care**. Drag a treat over, try on cat ears or play ball. Completed tasks, routines and focus sessions earn stars for the shop. Your inventory and bond stay on this device, and play works without an API key.

<p align="center">
  <img src="docs/screenshots/companion.png" width="31%" alt="Feed Salieri in the moonlit garden">
  <img src="docs/screenshots/wardrobe.png" width="31%" alt="Try on glasses, cat ears and a flower">
  <img src="docs/screenshots/week.png" width="31%" alt="Review seven days of focus sessions and routines">
</p>

Press **Ctrl+K** for quick actions, start a focus session from a task, or check off a daily routine. Open **Planner → Week** to see your last seven days. Type **/today** for a local briefing. **Local Only** pauses chat providers and new model downloads.

## Meet Salieri

Drag Salieri to the corner of your screen. Hover to type a one-line question, click to open the full conversation, or press **Alt + Shift + S** to hide the character until you need it again.

The two characters have different voices and personalities. One is sharp-tongued and quietly concerned. The other speaks in short, mechanical replies. Both blink, react to the conversation and move their mouths with the volume of spoken replies. You can adjust the tone, response length and how often Salieri starts a conversation.

### Three things to try

| When you want to… | Try this |
| --- | --- |
| Think out loud | Open **Voice call**, select **Hands-free** and press **Start hands-free**. Ask “Help me rehearse for an interview. Ask one question at a time.” Use **Interrupt** to jump in. |
| Pick up where you left off | Tell Salieri “My name is Alex.” Close the app, come back later and ask “What do you remember about me?” |
| Take a break | Type “Remind me in 20 minutes to stretch.” You can hide the character while you work. Leave Salieri running so the reminder can fire. |

## Get started

The [portable ZIP](https://github.com/maarzs/salieri/releases/download/v0.8.1/Salieri-AI-0.8.1-windows-x64.zip) includes the app, Python runtime and voice dependencies. You need Windows 10 or 11 x64 with WebView2. Local commands work without a chat model. The Windows build is unsigned.

1. **Extract the entire ZIP** and run `Salieri AI.exe`. Keep the `backend` folder beside it. If you’re upgrading, quit the previous version from the tray first.
2. **Choose a provider** in Settings. Bring your own API key or run an installed model on your PC.
3. **Test** the connection, then **Save**. Close Settings and click the character to start chatting.

| Provider | What to enter |
| --- | --- |
| OpenAI-compatible API | Your provider’s base URL, API key and model ID. Include `/v1` if required. Use **Load models** or type the ID directly. A blank base URL selects OpenAI. |
| Ollama (local) | Start Ollama, enter its host and select a model you already have installed. No cloud API key is needed. |

Testing a connection sends a short prompt. Your API provider may charge for that request and subsequent conversations.

## Voice and privacy

- **Microphone** · Opening a call leaves the mic off. Start it explicitly. Hands-free mode listens again after each reply and pauses after 12 seconds without speech. Hiding or minimizing the window pauses capture.
- **Transcription** · Whisper downloads its model on first use and processes microphone audio locally in memory. Your chat provider receives the transcript and relevant conversation context.
- **Spoken replies** · The [two character voices](docs/VOICE.md) run on your CPU. The Windows download includes the shared speech model, so playback works without a speech API key or an extra download.
- **Saved data** · The portable app keeps settings, conversations, remembered facts and reminders in `%APPDATA%\Salieri`. Windows protects saved API keys for your account. Clearing chat history leaves remembered facts and reminders intact.

See the [desktop guide](desktop/README.md) for microphone controls, key removal and profile storage.

## Build from source

The current Windows app uses [Tauri and Rust](desktop/src-tauri), [React and TypeScript](desktop/src) and a [Python backend](backend). The desktop client communicates with the backend over a local WebSocket. SQLite stores conversation history and reminders.

- [Set up development, run tests and package a Windows build](desktop/README.md#build-and-test)
- [Browse the backend tests](backend/tests) and [desktop voice tests](desktop/scripts/test_voice.cjs)
- [Report an issue](https://github.com/maarzs/salieri/issues) with your app version, Windows version and steps to reproduce. Remove API keys and private messages from logs or screenshots.

The root Electron project is the legacy client. For that version, see the [0.3.1 documentation](https://github.com/maarzs/salieri/blob/v0.3.1/README.md).

---

Inspired by the Amadeus system in *Steins;Gate 0*. Salieri’s code uses the [MIT License](LICENSE). The bundled speech model has [separate terms](docs/VOICE.md#model-terms).
