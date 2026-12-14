# Salieri AI for Windows

## Start the portable app

1. Extract the entire `Salieri-AI-0.4.0-windows-x64.zip` archive on Windows 10 or 11 x64 with WebView2. Keep the `backend` folder beside `Salieri AI.exe`.
2. Close any earlier Salieri instance. Both versions use local port 9876. Run `Salieri AI.exe` and wait for Settings.
3. For an OpenAI-compatible API, enter your provider's base URL, key and model ID. A blank base URL selects the OpenAI API. **Load models** requests the endpoint's model list. You can always type the ID yourself. For Ollama, select the local provider, enter the host and choose an installed model.
4. **Test** sends a short prompt to the entered endpoint and may be billed by your provider. **Save** applies the form. Close Settings and click the mascot to chat.

## Everyday controls

- Hover over the character to reveal quick reply. Click the character to open chat, or drag it to move it. Transparent space passes clicks through to your desktop.
- Use **Read in chat** on a long reply. Press Escape to return to the character. Unsent text follows you between the two views until you quit.
- Alt+Shift+S toggles visibility. Use **Quit** in the tray to stop the app and its backend.
- Try “Remind me in 10 minutes to take a break.” Leave Salieri running for the reminder to appear.

## Character and voice

Both characters blink, breathe and react to the reply, with distinct expressions for listening, thinking and speaking. Mouth movement follows the volume of the reply when Web Audio is available. The Windows reduced motion setting disables the animated poses and mouth movement.

- For one message, press the microphone in quick reply or chat. Press **Stop and send** to submit or **Cancel voice input** to discard.
- Open **Voice call** in chat. The microphone stays off until you press **Start speaking**. Use **Send now** when done. The meter shows input while listening and playback volume during spoken replies.
- For multiple turns, check **Hands-free** and press **Start hands-free**. A pause of about 0.9 seconds ends your turn. Recording resumes after playback ends, or after the text reply arrives if voice output is off. After 12 seconds without speech, hands-free mode pauses. Each recording is limited to 60 seconds.
- **Interrupt** stops the reply and starts your next turn. The square stop button pauses the call. Hiding or minimizing the window pauses capture too. Press Escape or the red phone button to end a call. Ending a call cannot retract a message already sent.

Whisper downloads its small model on first use. Recordings are processed locally in memory. Transcripts go to your configured chat provider and become part of chat history. When voice output is enabled, Microsoft Edge TTS receives the reply text for speech synthesis. Turn it off in Settings for local-only conversations with Ollama after the models are installed.

## Data and keys

The portable app uses the existing Salieri profile at `%APPDATA%\Salieri`. Windows protects newly saved keys for the current account with DPAPI. A blank key field keeps the saved key for the same endpoint. Changing endpoints requires re-entering the key. To forget the key, select **Remove saved key on save** and save.

Conversations, extracted facts and reminders live in `memory/salieri.db`. Clearing chat history removes conversations and leaves facts and reminders in place. The portable build uses keyword memory search. Semantic search is optional in a source installation. Development uses `backend/settings.local.json` and `backend/memory`, outside the packaged profile.

## Build and test

Use Node 22+, Rust stable with MSVC build tools, Python 3.11 and WebView2. From the repository root in PowerShell run

~~~powershell
py -3.11 -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt -r backend/requirements-dev.txt
backend/.venv/Scripts/python.exe -m pytest backend/tests -q
cd desktop
npm ci
npm test
npm run dev
~~~

For optional development voice and semantic dependencies install `backend/requirements-optional.txt` into that virtual environment. The release packages its own voice runtime independently.

From `desktop`, run the following to type-check, build and verify a portable archive. The first build downloads embedded Python and dependencies. Later builds reuse `backend/dist/python` and `src-tauri/target/voice`. The smoke test uses a temporary profile and a local API fixture.

~~~powershell
npm run build
python -m zipfile -e ../release/Salieri-AI-0.4.0-windows-x64.zip src-tauri/target/verify
../backend/.venv/Scripts/python.exe scripts/smoke_windows.py src-tauri/target/verify
~~~

This build is unsigned. Distribution and automatic updates are separate from local packaging.
