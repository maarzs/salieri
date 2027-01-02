# Salieri AI for Windows · 0.8.1

If you have a local build, open `release/win-unpacked/Salieri AI.exe` directly. Leave its companion files in place.

## Start the portable app

1. Extract the entire Windows x64 ZIP on Windows 10 or 11 with WebView2. Keep the `backend` folder beside `Salieri AI.exe`.
2. Close any earlier Salieri instance. Run `Salieri AI.exe` and wait for Settings.
3. For an OpenAI-compatible API, enter your provider's base URL, key and model ID. A blank base URL selects the OpenAI API. **Load models** requests the endpoint's model list. You can always type the ID yourself. For Ollama, select the local provider, enter the host and choose an installed model.
4. **Test** sends a short prompt to the entered endpoint and may be billed by your provider. **Save** applies the form. Close Settings and click the mascot to chat.

## New in 0.8.1

### Find a conversation

Open **Chats** and use the pencil beside a chat to give it a name. Save a blank name to go back to the first message. Type part of a title to narrow the list or press Enter to search messages. **Ctrl+F** starts a search in the current chat.

Unsent images stay with their chat while the app is running, up to four chats at a time. Switching provider profiles, changing models, enabling Local Only or quitting clears them. The optional draft recovery setting saves text only.

### Plan without memorizing commands

Press **Ctrl+K** and type `task buy groceries tomorrow`, `remind me tomorrow at 8:30 to water plants` or `ingatkan minum besok jam 8`. The planner opens a draft. Check the title and date before saving. If the app leaves a weekday in the title, choose the date yourself. A timer shortcut like `1m 30s tea` starts immediately on Enter.

Click a running timer’s name to add or subtract time or set the time remaining. Adjustments keep a paused timer paused. During focus, the timer count beside the desktop clock opens all running timers.

In chat, try “Start a 30 second timer for the eggs” followed by “give it another ten seconds”. If you say “I'm tired”, your companion offers a five-minute break. The timer starts only when you accept.

### Ask for a performance

Try **“sing for me”** in chat or a voice call. Salieri sings a short wordless melody. **Ctrl+K → Performances** lists the available pieces and gestures. In chat, pause or scrub through a performance. **Encore** replays the same recording without adding a message. Say “something else” for a variation. Use **Stop playback**, type “stop” or interrupt a call to cut it short.

| Try saying | What happens |
| --- | --- |
| “Sing a duet” or “nyanyi bareng” | The two voices trade phrases and harmonize. The selected companion stays on screen. |
| “Hum something” or “sing a lullaby” | A quieter performance. |
| “Play the violin” or “music box” | The companion bows in time with the recording or opens a clockwork box with a spinning star. |
| “Dance for me”, “spin around”, “take a bow” | A short performance with the current character. |
| “Make me laugh” or “surprise me” | A character-specific joke or a rotating selection of tricks. |
| “Come closer” | Walk toward the pointer on the current monitor. |
| “Go away” | Walk to the edge and hide in the tray. Use Alt+Shift+S or the tray to return. |

Performances use bundled recordings, work in **Local Only** and need no streaming service. Each voice has three singing phrases and two hums. The library also includes a duet and two instrumentals. A direct music request plays even with spoken chat replies off. Quiet hours suppress music. The encore context expires after 90 seconds, changing chats or another unrelated backend request. Requests for specific commercial songs are outside the built-in library.

### Small gestures

In Companion or Pet mode, leave Salieri on the desktop for a minute. The scientist might brush back her hair or sip coffee. The conductor might straighten his lapel or practice a few beats. Between 10 pm and 6 am the two prefer quieter activities. These short animations run locally and never spend treats.

- **On the desktop**, try a gentle pat, a few cheek pokes, or a quick drag and release. Look for the eyes to lead a turn and the hair and feet to settle after landing. Walks now have light footsteps. Use **Settings → Desktop → Sound effects** to change the volume.
- **During focus**, the companion can pause at the desk to stretch or take a sip. The timer keeps running. Normal idle activities stay paused.
- **In chat**, try “Set a two minute timer”, “Pause it”, “Take 20 seconds off it” and “Resume it”. For a correction across a clock question, try “Add a task to finish the slides today”, “What time is it?”, “No, I meant tomorrow” and “Maksudku hari ini”. These work in Local Only.
- **In Voice settings**, reconnecting a headset refreshes the device list when Windows reports the change. If a selected microphone disappears or its name is ambiguous, select the intended device again. Salieri won't silently change to another microphone.

The 3D view pauses when off screen and draws fewer frames when idle or asleep. Windows reduced motion still takes priority. Hiding Salieri in the tray stops 3D painting. After 12 seconds out of view, unused character models release their graphics resources. On return, Salieri rebuilds the live model.

Local voice models load on demand. After two minutes without inference, Salieri releases the idle speech model and its cached styles, or the idle transcription model. The next voice request may take longer while its model reloads.

## New in 0.8.0

**Lamplight** puts the live 3D character at a desk above your conversation. The window switches between daylight and evening at 6 am and 6 pm local time. Scroll back through a long chat to fold the room into a portrait, then jump to the latest message to bring it back.

**Field Notes** gives Planner a stitched binding and a ribbon for the current tab. For a lighter journal, pick **Settings → Character → Appearance → Paper**. Diary and saved memories use the same stationery.

**Night Radio** brings the countdown, pause and stop buttons together above chat. Choose **Focus** beside the composer to start a session, or use **Companion → Room → Focus sounds** to pick an ambient sound. Voice calls use the same radio controls and keep the microphone state visible.

**Right-click Salieri** or press **Alt+M** in the focused compact window. Use the arrow keys to choose a shortcut, Enter to open it and Escape to close it. **Shift+F10** still opens Care directly. Click the character for regular chat.

The first time you return to the desktop after setup, Salieri briefly points out the right-click menu. Open **Settings → Desktop → Controls** for gestures and keyboard shortcuts.

### Try the 3D characters

The built-in scientist and conductor use **Tiny 3D**. Look for the scientist’s gold star and the conductor’s pocket watch. Both have sculpted hair, animated eyes and a new open-handed wave. Open **Settings → Character → Appearance** and choose an action. Drag the preview or use the Turn slider to see it from another angle. Try Coffee with the scientist or Conduct with the maestro. The preview leaves your inventory and bond unchanged.

Salieri uses the same local model in chat, calls, postcards and character packs. If WebGL 2 is unavailable, a still of the model keeps the companion visible. Motion resumes when a lost graphics context returns.

On the desktop, drag to carry the character and let go to hear the landing. Shift-click the head to pat or the hand to wave. Adjust the effects in **Settings → Desktop → Sound effects**.

### Put files in Pocket

Drag files to the character or choose **Pocket → Add files**. Collect up to 12 files totaling 32 MiB. **Pack ZIP** prepares a copy with unique names for duplicates. Select a PNG, JPEG or WebP and choose **Resize JPEG** for a copy up to 1600 pixels on its longest side. Transparent areas turn white. Select **Save** to keep the result.

Pocket holds the selected files for this session. Closing the panel keeps the selection. Clear it with **Clear all** or quit Salieri. Processing is local and leaves the originals alone. Dropping files in Pocket never attaches them to chat.

### Ask for a check-in

Type “ask me tomorrow at 6 pm about my interview”, “check in with me in 5 minutes about my presentation” or “tanya aku besok tentang ujian”. Open **Check-ins** to review or remove them. The companion waits for a quiet moment in desktop view. Answer with a button, postpone an hour, or dismiss. Check-ins are best for conversations. Use regular reminders for time-sensitive alerts.

**Notice plans for tomorrow** starts off. Turn it on to recognize short typed statements such as “I have an exam tomorrow”. Matching statements schedule a local check-in at 5 pm the following day. Topics are stored in plain text in the local WebView, separate from chat history. Up to eight can be active. Answering or dismissing a check-in removes it. Entries expire a week after their due time.

### Live with your companion

Both characters have new faces, animated eyes, speech shapes and more expressive reactions when carried or put down. Companion and Pet modes choose quiet activities based on energy, attention and recent interaction. Assistant mode disables these ambient activities. Focus, quiet hours and reduced motion take priority.

Open **Room** to meet Pip. Tap the bird to make it hop or choose **Visitor on** to hide it. Try “perch on my window”, then switch to a window with room above it. Salieri follows nearby ledge movements and hops down if the ledge disappears. Timers come with a little alarm clock. Reminders can be snoozed or dismissed in the floating bubble.

These features run locally and need no provider key.

## New in 0.7.1

- In **Companion → Room → Garden**, choose a seed. Water it once per day or finish focus sessions to grow it. After three steps, pick your flower to unlock a postcard stamp. Your plant can wait as long as you like.
- Type “make a postcard” or “buat kartu pos”. Choose a scene, pose and caption for your companion in their current outfit. **Copy image** or **Save PNG** produces a 1000 × 800 image locally.
- Press **Ctrl+K**, type `1:30 tea` and press Enter for a 90-second timer. Try `task buy rice`, `note book list` or `remind water plants` to open a planner draft. Reminders can repeat daily, on weekdays or weekly.
- Ask “remind me every Monday at 9 am to plan” or “ingetin aku setiap Senin jam 8.15 pagi buat olahraga”. Change the same reminder with “make it every weekday”, “actually every Tuesday at 4:45 pm” or “make it just once”. If you leave the time out, pick a suggested time or type your own. Weekday reminders skip Saturday and Sunday, including the first alert.
- **Chats → Remember unsent text on this device** is off by default. When enabled, the app saves up to 20 drafts of up to 20,000 characters each in plain text in local WebView storage. Attachments stay out of storage. Turning this off erases persisted drafts and leaves the current session’s text in place.
- Use **Wrap** on long lines of code in replies, or copy the whole code block with one click.

- Open **••• → Plan** on a message to draft a task, note or reminder. You can edit the text and date before saving. The chat and your composer draft stay in place. Use **Ctrl+K** and type a few words to find saved items again.
- Open **Chats** and choose **Pin** to keep up to ten conversations at the top. Only their IDs are saved in local browser storage.
- Search **Ctrl+K** for **pomodoro**. Pick Sprint, Classic or Deep, or set your own focus time, break and number of rounds. A break starts when the work timer finishes. Press play to begin the next round. The time estimate includes the final break. **Planner → Week** shows your best focus day, average session and comparison with the previous seven days.
- Open **Companion → Care → Wardrobe** and choose **Save outfit**. Name up to three combinations, tap a name to wear it again or choose **Update** to replace it with your current outfit. Care now uses the favorite snack from your active character pack.
- In **Clipboard tools**, **Links** keeps unique HTTP and HTTPS links, and **Emails** keeps unique addresses. Both work on the preview, without visiting links or replacing your clipboard. Use **Undo** or **Copy text** after reviewing the result.
- Indonesian timers understand “pasang timer satu setengah jam”, “timer seperempat jam” and “timer dua puluh lima menit”.

- Type “focus for 12 minutes”, “study with me for half an hour” or “mulai fokus 20 menit”. Try “pause focus”, “resume focus”, “how much focus time is left?” or “stop focus”. These controls work locally in the composer. They leave ordinary timers alone.
- In **Companion → Room**, pick Rain, Shore or Fire to preview a soundscape and use it during focus. Choose Off to clear it. Soundscapes start off, are synthesized locally and follow the sound effects volume. They pause during breaks, calls, speech and quiet hours.

- After “remind me tomorrow at 3 pm to call Sam”, say “actually, 4” to move the reminder to 4 pm on the same day. Say “4 am” or “04:00” to switch to the morning.
- Try “ingatkan aku besok jam 9 pagi untuk telepon ibu”, “ingetin saya lusa pukul 14.30 buat rapat” or “ingatkan aku dalam 30 menit untuk minum air”.
- Use **Ctrl+K** to open the studio, room, stickers, diary or companion controls. Walking now follows the direction and distance traveled.

## Chat and Planner

- Press **Enter** to send or **Shift+Enter** for a new line. Each chat keeps its unsent text in this window until you quit. Use the down arrow to jump back to the latest message after scrolling up.
- Open **Planner** below the message box. Combine a search with **Overdue**, **Due today** or **Done** to find tasks. In **Reminders**, filter by date, recurring reminders or recent alerts.
- After “start a five-minute timer,” try “actually make it 30 seconds instead.” You can change the time left on a paused timer and resume it later.
- After “show my tasks,” try “rename the first task to Walk Milo.” This also works for notes and reminders.

- Say “set a timer” and pick **30 sec**, **5 min** or **25 min**, or type your own duration. Clicking a suggestion leaves any unsent text in the composer.
- Try “show my tasks” followed by “mark that done.” If several tasks match, choose one by name. Use **Undo** to reopen it.
- When Salieri proposes a task, say “actually, tomorrow” or “call it Bring extra chairs.” Check the revised draft before choosing **Add it**. Say “never mind” to drop it. Suggestions expire after a few minutes.
- When a reminder fires, **Snooze 10 min** or **Dismiss** it in chat. After a restart, the newest outstanding alert appears above the conversation. Salieri keeps up to five alerts from the last 24 hours. A recurring reminder that missed several dates fires once on return and resumes its normal schedule.

## Character studio

Open **Settings → Character → Character studio** or press **Ctrl+K** and search for **pack**. Pick a palette in **Look**, choose an expression in the preview and adjust the sliders in **Face** and **Motion**. **Details** sets a favorite snack, a bundled voice and an optional reaction sound. **Apply & save** saves the settings form and activates the pack.

- **Export** saves a `.salieri.json` file. Choose **Packs** to preview, restore or remove saved designs. New edits keep a separate local copy. Once you have five packs, filter them by name or character card. If you close the studio after editing, choose **Keep editing** to go back or **Discard edits** to leave your saved copies unchanged. Switching avatars and restoring the built-in art leave saved packs available. Export a pack before moving to another computer. When you select a custom character card, export includes its greetings, examples and notes. Use **Detach card** for an art-only export.
- Packs saved with older versions keep their original layer files for export. The 3D character uses the pack’s expression, motion, voice and palette.
- Room backgrounds use PNG. Reaction sounds use WAV up to five seconds and follow the reaction audio settings. The complete file must fit in 12 MiB.
- Scroll over the desktop character to resize. Hold Shift and click the head, cheek or hand for different reactions. Shift-drag a cheek for a gentle tug.

## Clipboard and optional engines

Press **Ctrl+K → Clipboard tools** to preview copied text or paste manually. **Clean up** trims trailing spaces and blank lines. **Join lines** reflows wrapped paragraphs from PDFs. Use **Undo** to recover the original, then **Copy text** when ready. These edits run locally. Select **Read aloud** for local playback. Use **Stop reading** or hide Salieri to stop narration. For a translation, summary or explanation, choose the answer language and confirm the model request. Salieri leaves the text out of chat history and memory. The selected provider receives the text when you confirm. Local Only disables those requests.

**Settings → Models → Clipboard model** uses the current provider and falls back to your chat model when blank. The global shortcut is off by default. Choose one under **Settings → Desktop → Clipboard tools** to open the preview from another app.

Both bundled chibi voices work offline. For a separately installed engine, start VOICEVOX on port 50021 or AivisSpeech on port 10101, then choose it in **Settings → Voice → Speaking voice**. Choose **Find installed voices** to pick a speaker by name or enter a style ID manually. Try **Preview local engine**. The adapter sends speech text to the selected engine on this computer in short segments. Use **Stop reading** to interrupt playback.

## Character cards in 0.6.1

Open **Settings → Character**. Choose **Edit a copy** to adapt Salieri, **New card** to write your own, or **Import** for a Character Card V2 JSON or PNG. Select the animated mascot above the card, then set the name, personality and first message. **Save** applies the selected card and stores the library in your local settings. Select **Salieri · built-in** and save to go back.

- Put defining traits at the beginning. **Preview prompt** shows the text and estimated cost in tokens for the character portion of chat and voice. Preview runs locally without an API call. Description, scenario and example dialogue share the remaining space. Voice omits dialogue examples.
- **Alternate greetings and reactions** supports up to eight lines per field. Try `{{char}}` for the card name and `{{user}}` for “you”. Start a new chat to see the greeting. Pat, poke, feed and play lines run locally.
- Both mascots and all cards share existing chats, memories, planner data and companion progress. Switching leaves the current chat in place. The voice follows the selected avatar. Preview both in **Settings → Voice**.
- JSON imports accept V2 and simple legacy cards. PNG imports read the V2 `chara` text chunk. Export uses the selected mascot’s portrait. Custom artwork, lorebooks, arbitrary macros, external instructions and unknown extensions are omitted. Only the supported text fields and Salieri traits, reactions and avatar are exported. Check creator notes and other text before sharing.
- The library holds up to 12 custom cards within a shared size limit. Review imported personality text before saving. Parts of it will be included in model requests.

## Try 0.6

- Press **Ctrl+K** with Salieri focused or choose **Actions** in chat. Type a task name, use ↑ or ↓, then Enter. The search stays on your machine. Esc goes back. You can also create a timer, note, reminder or task from this menu.
- Open **Planner → Today** to see your completed focus minutes and the next open task. **Focus** on a task starts 25 minutes. Use Actions to choose a custom duration. When the block ends you can mark the task done during the five-minute break. Finishing a block never automatically checks off a task.
- Ask **Brief me** or type **/today** for your next task, next reminder today and active timers. This runs locally.
- Choose **Local Only** in Actions to block chat providers (including Ollama), model tests, memory suggestions and new model downloads. The switch applies to all profiles and persists across restarts. Use a cached Whisper model for input. Both speaking voices are bundled. This is an application preference, not a network firewall. Chat history and notes remain saved and may enter future prompts once you turn model access back on.

### Spend time with Salieri in 0.7.0

Right-click the character and choose **Care**, press **Shift+F10** with the character focused, or choose **Salieri** beside the paw in chat. Press Escape to go back.

- **Feed** by tapping a treat or dragging it onto Salieri. Each character has a favorite. Try typing “Have some coffee” in chat or quick reply.
- **Play** to toss a ball, read together or take a nap. You can play any time. Play awards one star at most every 30 seconds.
- **Wardrobe** lets you wear a headpiece, glasses and a hair pin together. Pick the same accessory again to take it off. Cat ears and a flower are yours from the start.
- **Shop** uses stars earned locally. Start with 30. Finish a task for 5, check off a routine for 10, or complete a 25-minute focus block for 20. Rechecking a routine the same day earns no extra stars.

#### Beyond the Care tab

The welcome view changes from morning to twilight with your local clock. The [landscapes, furniture, and stickers](../docs/COMPANION_ART.md) are bundled with the app. Tap a sticker to preview it and see the hint for collecting it.

- **Room** opens a little moonlit study. Tap a piece of furniture or use its labeled button below. Choose **Decorate**, pick a piece, then choose a spot. Occupied pieces swap places. Use the minus button to put an item away. Pick it again to bring it back.
- **Diary** keeps 60 short memories, with one entry per activity per day. Open **Stickers** for 15 collectibles and hints. The diary saves activity counts, dates and preset lines locally. It never copies chat, tasks or window titles. Try watering the plant a few times.
- **Life** controls short voice reactions, working together, background activities and movement. The eight reaction clips were created offline using original synthetic voices with VoxCPM2. Only the clips ship with Salieri. Normal spoken answers still use Supertonic.
- **Stroke** the hair back and forth with your pointer, or hold Shift while stroking the desktop character. Drag normally to carry. Shift-click the face to poke.
- **Walks and window sitting** are off by default. Try **Walk now** or choose **Sit in 3 seconds** and select a window. Sitting checks the foreground window rectangle and switches to a shelf if the edge is out of reach. Grab the character to stop. Quiet hours, focus and reduced motion pause trips.
- **Work together** by tapping the room desk to start a 25-minute block. A writing animation follows active focus sessions, including ones started in Planner. Pause the timer to put the desk away.

Try typing “show me your room”, “open your sticker book”, “walk around my desktop”, “sit on this window” or “study with me”. These actions work in Local Only mode and never need a chat model.

**Assistant** leaves play to you. **Companion** adds occasional idle activities. **Pet** plays more often. Focus, quiet hours, still motion and system reduced motion pause automatic activities. Time away never costs bond.

Both characters share the wardrobe, inventory and progress on this device. These live in the desktop WebView’s local storage alongside focus history. Clearing WebView data resets them. The panel and recognized typed companion commands run locally without an AI provider. Voice calls still use your voice and chat settings.

### Routines and weekly review

Open **Planner → Today → + Routine** to track a daily or weekday habit. Check it off once a day. Uncheck it to undo today's entry. Weekends do not interrupt weekday streaks. Streaks count consecutive scheduled days and give you until the end of today to check in.

Try “add routine Stretch weekdays”, “list routines”, “check routine Stretch” and “undo routine #1”. For Indonesian try “tambah rutinitas Minum air”, “selesai rutinitas Minum air” and “batalkan rutinitas Minum air”. **Brief me** includes outstanding routines. These actions work in Local Only.

**Planner → Week** covers the last seven local dates. Pick a day to see focus time, completed sessions and routine check-ins. A focus block counts on the date it ends. The routine chart uses the current schedule, so a change between daily and weekdays also changes which previous days appear scheduled. Deleting a routine removes its check-ins.

## Everyday controls

- Hover over the character to reveal quick reply. Click the character to open chat, or drag it to move it. Transparent space passes clicks through to your desktop.
- Use **Read in chat** on a long reply. Press Escape to return to the character. Unsent text follows you between the two views until you quit.
- Alt+Shift+S toggles visibility. Use **Quit** in the tray to stop the app and its backend.
- Try “Remind me in 10 minutes to take a break.” Leave Salieri running for the reminder to appear.

## Planner and conversations

Open **Planner** in the chat composer to see today’s tasks, overdue work, reminders and notes. You can check off a task, edit a reminder, snooze a recent alert or search notes. The planner is shared across chats. Notes use the same storage as Memory and may enter model context.

**Chats** searches conversation history and exports the current conversation as a plain text file in Downloads. **New chat** starts a separate conversation with its own history. Saved facts, preferences and the planner remain shared. **Chats → Clear chat** clears only the active conversation. Use **•••** on a message to copy, read aloud, edit and resend, or regenerate an AI reply. Resending keeps the earlier exchange. The selected voice engine processes the text for read-aloud.

**Settings → Desktop** lets you choose global shortcuts, enable sign-in launch and schedule quiet hours. Start with Windows and global push-to-talk are off by default. Quiet hours suppress check-ins and automatic narration. Timers and reminder notifications still appear. Leave Salieri running for alerts.

## Local commands

Chat and voice share one command router. Close the first-run Settings view to try local commands without configuring a chat provider. Type **/help** for examples.

Try following up in the same chat. After a reply, say “save that as a note” and then “turn that into a task for tomorrow.” After listing tasks, “check off the second one” uses the order shown. If “mark that done” could refer to several items, Salieri asks which one. If you change chats or wait a few minutes, ask for the list again.

When a request falls outside the local patterns, a model with tool support can propose a new task, note, timer or reminder. An **AI-assisted** proposal needs confirmation. You can correct a proposed task’s day before accepting it. A different request, switching chats or waiting two minutes discards the proposal. **Local Only** disables this fallback.

| Try saying | What happens |
| --- | --- |
| Run a 30 second timer | Starts a countdown, separate from Focus. |
| Start a timer → 30 seconds | Answers the duration question within two minutes. |
| Timer 2 minutes named Tea → Pause tea timer → Add another five minutes → Resume tea timer | Changes the same timer. |
| Add task buy milk tomorrow | Schedules a task for the next day. |
| Take a note → Black tea with milk → Search notes for milk | Saves and finds a note. |
| Remind me about that tomorrow | Uses the previous message and defaults to 9 am. |
| Calculate 15% of 350,000 | Calculates 52,500 locally. |
| Convert 75 Fahrenheit to Celsius | Converts temperatures locally. |
| Mute yourself / Unmute yourself | Turns automatic speech off or on. |
| Go to sleep for an hour / Wake up | Pauses or resumes automatic check-ins. |
| Timer 1m 30s | Starts a second countdown. |
| How much time is left? | Lists active timers with their IDs and remaining time. |
| Cancel timer | Stops the only timer, or asks which one if several are running. |
| Cancel timer #2 | Cancels just that timer. You can also use × on the countdown. |
| Remind me in 20 seconds to check my tea | Creates a reminder. Relative times and common clock times work locally. |
| List reminders | Shows the pending schedule. |
| Remember that I prefer short replies | Saves an editable note. |
| What time is it? | Uses the computer clock. |

Keep Salieri running for on-time alerts. The local database retains pending timers across restarts. Overdue alerts fire when the backend reconnects. The compact view shows the next timer unless a Focus session occupies the timer controls.

Typed commands that match these patterns use no model or speech service. Voice input still uses Whisper and the selected speech output. Ordinary conversation and requests for AI-assisted proposals can use your provider. Local actions are included in chat history and can appear in later model context. A follow-up like “based on both of those” can include several recent local results within the history budget.

## Try the new interactions

- **Character** · Right-click for shortcuts and choose Care for Companion. Shift-click the top of the head to pat, or Shift-click lower down to poke. Shift+Enter also pokes the focused character. Under Settings → Character choose a size, movement style and palette. Match ties the palette to your character. After three quiet minutes Salieri rests.
- **Focus** · Choose Focus next to Salieri in chat, then pick 15, 25 or 50 minutes. The character looks down to read and automatic check-ins pause. The countdown stays with you in character mode. Pause, resume or end it there. A completed block starts a five-minute break. The countdown continues across restarts, including time away from the app. Paused blocks stay paused. Completed minutes count toward the local day the block ended. The desktop stores the active session and up to 500 completed blocks on this device.
- **Images** · Paste or attach one JPEG, PNG or WebP up to 15 MB in expanded chat. Check the preview and selected model before sending. The image is resized locally and sent once to your selected vision-capable provider. Only the question, a marker and the reply enter local history. Anything the model describes may be visible in future chat context. Leaving expanded chat discards the unsent image.
- **Memory** · Hover over a message and use the bookmark to review and save a note. Only matching notes are candidates for future prompts. The profile, relevant facts and summaries share about 150 estimated tokens. Settings → Memory lets you search, add, correct or forget facts. Draft from chat sends up to five recent exchanges to the memory model on your saved endpoint, or your chat model if blank. Review the draft before saving. Conversation history is separate. To remove all traces of a fact from local chat context, remove it from Memory and clear the original chat history.
- **Desktop awareness** · Off by default. When enabled, local Windows checks use an app category, time since input, presentation status and whether media is playing. Salieri can sway to playback, quiet automatic suggestions during presentations and offer a stretch after extended coding or writing on High proactivity. These checks collect no screenshots, window titles or song metadata. They do not go to a chat model. Explicit reminders still fire. Greetings and routine check-ins use local lines.
- **Continuity** · A recent emotional tone carries over for up to four hours per character. The assistant can pick up on a long absence or late nights. Clearing history resets this state.

## Models and estimated use

Settings → Models groups the endpoint, key, chat model, optional memory model, recent context length and rates into a named connection. Choose New connection, enter a unique name and save. Switch profiles from the chat header. Remove an inactive connection with ×. Profiles share chat, notes and reminders. Switching may send previous context to the new provider.

Usage shows successful requests and estimated token totals per profile and calendar month. The last response time includes generation. Set input and output prices per million tokens in USD to estimate future costs. The optional limit checks estimated input plus a 1,024-token reply allowance before a request. Actual input and output token counts are recorded when reported by the provider. Missing counts are estimated. Estimates use a local word and script heuristic with 1,500 tokens per image. After a normal chat, expand **Estimated prompt breakdown** for the most recent request. This detail is cleared when the model client restarts. Chat history uses the newest complete exchanges that fit within about 800 tokens or 400 during voice calls, subject to the Recent exchanges setting. Older local command responses are omitted. The current message is kept in full. Model pricing, cached inputs, failed requests, reasoning tokens and provider-specific image accounting may differ. Use provider billing controls for a hard spending limit.

## Character and voice

Hold Ctrl+Space with Salieri focused for one voice message and release to transcribe. Review the draft and press Enter to send. Turn off transcript review for immediate submission. This shortcut works in character mode or chat. With an active call, use the on-screen controls.

In **Settings → Voice → Speaking voice**, preview Salieri and Maestro. The default Puff voices use short, wordless chatter generated locally with the [Voice Studio](voice-lab/README.md) renderer. Use **Read aloud** for spoken words or choose Supertonic for automatic narration in English or Bahasa Indonesia. No speech key or network connection is needed. You can install Qwen3 for English or opt into ElevenLabs with a separate key and per-character voice IDs. See [voice setup, privacy and model license](../docs/VOICE.md).

For sound effects, use the speaker button in **Companion** or choose **Settings → Desktop → Sound effects**. Volume changes apply immediately and stay on this device. Effects start at 45%. Muting them leaves spoken replies alone. Idle activities are silent, and effects pause during quiet hours, calls and dictation.

Both characters blink, breathe and react to the reply, with distinct expressions for listening, thinking and speaking. Mouth movement follows speech timings when available and audio levels otherwise. The Windows reduced motion setting disables the animated poses and mouth movement.

- For one message, press the microphone in quick reply or chat. Press **Stop and transcribe** to finish or **Cancel voice input** to discard.
- Open **Voice call** in chat. The microphone stays off until you press **Start speaking**. Use **Send now** when done. The meter shows input while listening and playback volume during spoken replies.
- For multiple turns, check **Hands-free** and press **Start hands-free**. A pause of about 0.9 seconds ends your turn. Recording resumes after playback ends, or after the text reply arrives if voice output is off. After 12 seconds without speech, hands-free mode pauses. Each recording is limited to 60 seconds.
- **Interrupt** stops the reply and starts your next turn. The square stop button pauses the call. Hiding or minimizing the window pauses capture too. Press Escape or the red phone button to end a call. Ending a call cannot retract a message already sent.

- **Interrupt by speaking** · In a hands-free call, opt in to microphone monitoring during replies. Use headphones. The WebView asks for microphone access and checks echo cancellation. Say “Hey” and wait for Listening before your question. The trigger sound is discarded and may clip the first word. Pause or end the call to turn monitoring off. The Interrupt button remains available without monitoring.

In **Settings → Voice**, select a microphone, test its signal, set spoken language and preview a voice. Adjust speech sensitivity, the noise gate and the hands-free pause. Whisper defaults to Small. You can download another model ahead of time and check its disk usage. Each new model needs a connection to download once. Live captions use recent speech and can change during final transcription. Recordings are processed locally in memory. Transcripts go to your configured chat provider and become part of chat history.

## Daily chat test

With an up-to-date Windows build in `release/win-unpacked`, run `npm.cmd run vite:build` and `npm.cmd run test:daily` from `desktop`. The test opens the production interface in headless Edge on localhost port 5174. It starts the packaged backend with a temporary Local Only profile and uses the real clock and database. It checks the visible answers, follows a timer through pause, resume, cancellation and a separate expiry, then reloads the chat and checks the history, reminder and saved note. It needs no API key. Set `$env:SALIERI_VOICE_TEST="1"` to also play both offline previews and verify narration cancellation. Set `$env:SALIERI_ROUND_TEST="1"` to run a one-minute work block and one-minute break, reload the interface and resume the second round. The test replaces native window controls and uses no chat provider.

## Data and keys

The portable app uses the existing Salieri profile at `%APPDATA%\Salieri`. Windows protects newly saved keys for the current account with DPAPI. A blank key field keeps the saved key for the same endpoint. Changing endpoints requires re-entering the key. To forget the key, select **Remove saved key on save** and save.

Conversations, extracted facts and reminders live in `memory/salieri.db`. Clearing chat history removes conversations and leaves facts and reminders in place. The portable build uses keyword memory search. Semantic search is optional in a source installation. Development uses `backend/settings.local.json` and `backend/memory`, outside the packaged profile.

## Visual testing

On Windows, run `npm.cmd ci` once from `desktop` on a fresh checkout. Playwright uses the installed Microsoft Edge in headless mode. The suite renders the app with sample data and a fixed clock. It needs no running backend, API key, microphone or desktop session with Salieri open.

1. Run `npm.cmd run visual` and open `visual-results/index.html`. Click a thumbnail for the full screenshot. Check the character edges against light, dark and patterned backgrounds.
2. Once the screens look right, run `npm.cmd run visual:approve`. This renders the current source again and replaces the local reference images in `visual-baseline` if the automated checks pass.
3. After edits, run `npm.cmd run visual:check`. Review highlighted differences in the gallery. The check fails for missing references, changed image sizes, or more than 0.1% changed pixels in any scene. Only approve again after reviewing intentional changes.

Both folders stay local. Use the same machine and browser for comparisons. Every run checks for layout issues, selected button contrast and unexpected opaque pixels around the character. Verify native window shadows, transparency and click-through separately in the Windows app.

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

For optional development voice and semantic dependencies install `backend/requirements-optional.txt` into that virtual environment. From the project root, run `python backend/scripts/prepare_speech.py` once for the two speech presets and shared weights. The release packages its own voice runtime independently.

From `desktop`, run the following to type-check, build and verify a portable archive. The first build downloads embedded Python and dependencies. Later builds reuse `backend/dist/python` and `src-tauri/target/voice`. The smoke test uses a temporary profile and a local API fixture.

~~~powershell
npm run build
python -m zipfile -e ../release/Salieri-AI-0.8.1-windows-x64.zip src-tauri/target/verify
../backend/.venv/Scripts/python.exe scripts/smoke_windows.py src-tauri/target/verify
~~~

To check the built chat against the unpacked backend, run `npm run test:daily` from `desktop` with Edge installed. The test uses an empty Local Only profile and replaces native window controls. Set `$env:SALIERI_SCREENSHOTS='1'` to save screenshots in `desktop/visual-results`.

### Checking desktop memory on Windows

Quit the running app from the tray before profiling. From `desktop`, use a host Python with `psutil` installed and a current unpacked build. The script starts a temporary Local Only profile, waits 14 seconds and samples the app, its Python backend and all WebView2 children once per second.

~~~powershell
python scripts/profile_windows.py 20 --soak 5
python scripts/profile_windows.py 10 --states --cycles 2
node scripts/test_rig_memory.mjs
~~~

The first command prints six consecutive idle windows. See the [0.8.1 results](../docs/PERFORMANCE.md) for the measured changes. Compare the **total** median private working set in MiB. Summed RSS counts shared Windows pages repeatedly. CPU is normalized across logical processors. The second command uses a temporary local WebView2 debugger and `websockets` from `backend/.venv` to check chat, collapse, tray and restore. Compare these samples separately from the first run. The Edge test checks both characters, delayed resource disposal and animated recovery.

This build is unsigned. Distribution and automatic updates are separate from local packaging.
