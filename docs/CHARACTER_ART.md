# Salieri characters

## Tiny 3D in 0.8.0

Both characters use local Three.js geometry. The scientist and conductor share a joint hierarchy with separate hair, clothes and facial details. Their eyes and mouth use a transparent texture mapped onto the curved face. The background stays transparent so clicks can pass through the spaces around the silhouette.

[The desktop bridge](../desktop/scripts/chibi/desktop.mjs) shares a WebGL surface between views. It renders the current pose into the same 500 × 500 canvas used for pointer tests and postcards. All character packs use the same 3D renderer. On WebGL context loss, a still of the model covers the interruption while the renderer waits for restoration. The stored style from older versions is ignored. Older packs retain any layer files for export without decoding them on startup.

From `desktop`, use `node --test scripts/chibi/motion.test.mjs` for the motion checks. Run `npm run visual -- --tiny` to test both characters, rotation, legacy settings, WebGL loss and restoration. The resulting `visual-results/tiny-female.png` and `tiny-male.png` are transparent renders for the corresponding `src/assets/mascots/<character>/tiny.png` thumbnails. Use `node scripts/test_sfx.mjs` to check ten effects in an offline audio context and render `visual-results/interaction-sounds.wav`.
