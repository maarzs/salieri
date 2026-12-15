# What makes a desktop companion worth keeping open?

For Salieri 0.5, the useful question is what happens between messages. A companion should have a reason to be on the desktop while you work, an easy way to help when you ask, and a quiet way to get out of the way.

This comparison draws on the projects’ public descriptions and manuals. It does not include hands-on tests of those products.

| Project | Design idea | Salieri 0.5 adaptation |
| --- | --- | --- |
| [Desktop Companion](https://desktopaicompanion.com/en) | Flexible character sizing, visible memory controls and visual questions | Resize the character independently of chat. Edit memories. Preview a single pasted image and deliberately send it to a vision model. |
| [Project AIRI](https://store.steampowered.com/app/3885340/Project_AIRI/) | Text and voice alongside visual context, with customizable avatars | Keep voice, chat and image questions in one conversation. Retain Salieri’s own two characters and user-selected provider. |
| [MateEngine](https://github.com/shinyflvre/Mate-Engine/wiki/MateEngine-Manual-%28English%29) | Adjustable tracking and reactions to music | Choose expressive motion, idle motion without tracking or still poses. Optional Windows playback status drives a small sway without sampling media audio. |
| [Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber) | Interruptible hands-free speech and persistent chats | Start speaking replies sentence by sentence. Offer a manual interrupt and optional echo-cancelled interruption detection. Keep the transcript after the call. |
| [Xiaokeai](https://github.com/liupig/xiaokeai) | User-controlled keepsakes and flexible provider setup | Bookmark part of a conversation, edit the note and decide what goes into future context. Switch saved model connections from the chat header. |
| [DeskyPaw](https://deskypaw.app/) | The character rests during a focus block and wakes for breaks | Salieri settles down during focus, pauses check-ins and wakes for a short break. |
| [Pips](https://juw12.github.io/p/pips/) | Timer controls and progress close to the pet | A compact countdown with pause, resume and stop follows you between chat and character mode. |

## Decisions

**One image at a time.** The user initiates every share. The desktop app previews a locally resized copy and identifies the selected model. The image goes in that request only. The prompt and answer can still contain personal information and are kept in history.

**A useful companion without an API call.** Focus blocks, pokes, gaze, motion, music reactions, saved-note editing and routine check-ins run locally. Asking a model for a memory draft is a separate explicit action.

**Wait before adding more platforms.** A character importer, continuous screen vision, livestream integrations, file editing and autonomous app control are outside this preview. The first two characters should feel convincing before widening the asset pipeline.

## Hands-on review still needed

Try a 15-minute focus block beside another window, then return to the conversation. Look for edge clipping, click-through near moving hair, abrupt transitions and the cost of leaving Salieri idle. On a headset, try English and Indonesian, interrupt mid-sentence and check that the microphone indicator matches the actual device. Verify that Windows presentation mode silences automatic suggestions.
