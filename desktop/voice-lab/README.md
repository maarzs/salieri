# Salieri Voice Studio

Open **Salieri Voice Studio.html** from the release folder in a modern browser. This standalone listening tool works offline. It uses the desktop renderer and short cuts of the bundled character reactions. It never opens a microphone, sends a chat request or changes Salieri's settings.

Use the arrows to switch characters. A starts with recorded syllables and B starts with softer synthesized tones. The test phrase controls timing and punctuation. Press Enter in the phrase field to hear the line. Copy the current take to the other slot to compare one change at a time. Shuffle changes the seed.

**Save preset** exports the current voice to JSON. **Load preset** restores it to the selected slot of the original character. It doesn't contain the test phrase. **WAV** saves the rendered line at full export level. The volume slider controls monitoring only.

**Use my audio** accepts up to 3 seconds and 3 MB of browser-decodable sound. A short, dry vocal sound works best. Custom recordings stay in the open tab unless you save a preset, which includes the sample. Ordinary takes persist in local browser storage when available. Keep a JSON copy of favorites when moving or renaming the HTML.

With the **Puff** source, Salieri keeps a level pitch and clips the last syllable. Maestro stresses the opening syllable and holds the last one. Try “One more? One more.” with both characters to hear a question rise and a statement settle. The sound follows the rhythm of your text without pronouncing the words. Load `salieri.json` or `maestro.json` to hear the desktop presets in Voice Studio.

## Development

With the dependencies installed in desktop and desktop/scripts/chibi and FFmpeg available, run from this folder:

```sh
node build.mjs
node --test wave.test.cjs phrasing.test.cjs
node check.mjs
```

The last command runs a headless offline Edge test with a new profile. Its screenshots and audio exports go into desktop/visual-results/voice-studio. The desktop app build doesn't include this tool.
