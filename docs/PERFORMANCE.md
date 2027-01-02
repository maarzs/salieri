# Salieri 0.8.1 Windows memory check

These measurements predate the higher-resolution portrait renderer, fabric shaders and shadow pass. The current build has yet to be profiled.

The goal was to keep the desktop character animated under 150 MiB. Fresh launches used about 161 MiB in the first measurement window. In the longer run, the visible character settled below 150 MiB in the final two windows. Chat and recent activity can raise it above that level.

## Desktop idle

The rebuilt 0.8.1 characters used **99–112 MiB** of private working set in the second and third windows. The first window exceeded the 150 MiB goal. Both runs used more CPU than the earlier models. The reference run and repeats used the same portable path, profile settings and sampling protocol described below.

| Windows build | First 20 s, MiB | Next 20 s, MiB | Last 20 s, MiB | Last window CPU | Last window summed RSS, MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous models | 153.75 | 75.54 | 86.42 | 1.11% | 219.37 |
| New models | 184.42 | 105.09 | 112.24 | 4.64% | 289.46 |
| New models, repeat | 175.30 | 99.25 | 109.01 | 3.20% | 284.64 |

Summed RSS includes shared pages that multiple processes can count. These short runs cannot establish a sustained ceiling. The WebGL pose audit counted 17 draws per character and 37,308 triangles for the scientist and 37,744 for the conductor in their resting poses.

### Earlier comparison

All figures below use a fresh Local Only profile with speech output off, the default 3D character visible, no chat panel and no microphone. The profiler launched the portable Windows executable, waited 14 seconds, then sampled once per second for 20 seconds. It included the app, embedded Python, WebView2 browser, graphics, renderer and utility processes. Memory is median private working set in MiB. CPU is the change in process CPU time divided by elapsed time and logical processor count.

| Metric | Before | After | Repeat |
| --- | ---: | ---: | ---: |
| All processes | 253.71 | 160.17 | 161.73 |
| WebView2 GPU process | 112.14 | 54.51 | 56.15 |
| WebView2 renderer | 51.79 | 43.20 | 41.83 |
| Python sidecar | 47.51 | 22.16 | 22.20 |
| Total private commit, MiB | 712.61 | 245.72 | 245.11 |
| Total CPU, % | 2.46 | 1.46 | 1.19 |

The next three 20-second medians on the first optimized run were 156.57, 154.45 and 154.79 MiB. The longer repeat used six consecutive 20-second windows. The medians were 161.73, 157.75, 157.52, 153.54, 143.19 and 145.75 MiB. CPU ranged from 1.19% to 3.08% across those windows. No baseline beyond the first window was collected in this mode.

The graphics process includes driver allocations. Its working set varies with the machine and the current animation. The figures exclude dedicated GPU memory. Private commit measures a different resource and can include pages outside physical RAM.

## 0.8.1 voice update

Two additional launches used the same 20-second sampling method, with the 3D character visible and speech off. Each cell is the median private working set of the whole app in MiB.

| Launch | First | +20 s | +40 s | +60 s | +80 s | +100 s | +120 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| With voice changes | 163.84 | 162.59 | 159.99 | 155.53 | 152.58 | 154.14 | — |
| Repeat | 145.31 | 142.62 | 140.92 | 141.30 | 138.57 | 140.32 | 142.80 |

The first launch overlapped some headless integration testing. The repeat followed a change to the model list in Voice settings. Neither profile opened the settings panel. The Python process stayed close to 22 MiB across both launches. Graphics and renderer memory varied. These results do not establish a 150 MiB ceiling or measure active speech.

A separate embedded Python check listed all five Whisper options with the same cached Small model. Before the change, private working set rose from 6.29 to 40.29 MiB. Reading the cache index directly raised it from 6.29 to 7.82 MiB. The Windows smoke test checks that listing models leaves the inference libraries unloaded and matches the packaged Whisper repository identifiers.

## Switching between windows

These samples used a separate launch with local WebView2 diagnostics enabled. Each row covers a 10-second window. The second cycle reused the same process. The baseline covered one cycle.

| State | Before, MiB | After, cycle 1 | After, cycle 2 |
| --- | ---: | ---: | ---: |
| Visible at launch | 265.09 | 148.40 | — |
| Chat open | 277.82 | 157.90 | 161.27 |
| Character after closing chat | 270.55 | 147.91 | 163.60 |
| Tray | 263.12 | 150.51 | 157.53 |

Tray CPU dropped from 1.31% to 0.10% in both optimized cycles. WebView2 reported the page hidden and the character painted zero frames during both tray samples. The app rendered 144 and 63 live 3D frames in the three seconds sampled after each restore. Animation cadence varies with gestures and gaze. This short test cannot establish long-term leak freedom.

## Voice and rendering checks

- A standalone copy of the packaged offline synthesizer used 12.7 MiB cold, 453.4 MiB after rendering a phrase and 40.2 MiB after the two-minute idle eviction. Both cache counts returned to zero. Native libraries can remain resident.
- A separate WebGL check rendered both characters with an accessory and book, reused one rig, then expired it. Live buffers and textures fell from 223 to 89 while the other character continued moving. Both a full release and a subsequent animated recreation succeeded.
- The desktop keeps the 384-pixel WebGL surface, antialiasing and existing animation timing. It uses a 512 × 384 face texture in place of the 1024 × 768 source texture. The app requests a lower WebView2 memory target in character and tray modes and restores the normal target for chat. The first use of a cold voice or chat model can take longer.

See the [Windows profiling commands](../desktop/README.md#checking-desktop-memory-on-windows) to repeat these checks. Use the same machine and profile settings for comparisons.
