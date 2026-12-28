# Salieri character sprites

The original body rigs use two transparent portraits created with the built-in OpenAI image generation tool in reference image mode. Each generation used the corresponding original character as its only reference. Both originals remain in the repository.

| Character | Reference | New sprite |
| --- | --- | --- |
| Botanist | [Original](../desktop/src/assets/mascots/female/neutral.png) | [Portrait](../desktop/src/assets/mascots/female/portrait.png) |
| Gentleman | [Original](../desktop/src/assets/mascots/male/neutral.png) | [Portrait](../desktop/src/assets/mascots/male/portrait.png) |

## Tiny 3D in 0.8.0

The default characters use local Three.js geometry. The scientist and conductor share a joint hierarchy with separate hair, clothes and facial details. Their eyes and mouth use a transparent texture mapped onto the curved face. The background stays transparent so clicks can pass through the spaces around the silhouette.

[The desktop bridge](../desktop/scripts/chibi/desktop.mjs) shares a WebGL surface between views. It renders the current pose into the same 500 × 500 canvas used for pointer tests and postcards. Custom packs, the **Illustrated 2D** setting and WebGL failures use the illustrated renderer.

From `desktop`, use `node --test scripts/chibi/motion.test.mjs` for the motion checks. Run `npm run visual -- --tiny` to test both characters, rotation, style persistence and the fallback. The resulting `visual-results/tiny-female.png` and `tiny-male.png` are transparent renders for the corresponding `src/assets/mascots/<character>/tiny.png` thumbnails. Use `node scripts/test_sfx.mjs` to check ten effects in an offline audio context and render `visual-results/interaction-sounds.wav`.

## Illustrated faces in 0.8.0

The [head sheet](../desktop/src/assets/mascots/heads.png) was generated with ImageGen using the two original Salieri sprites above as references. Its two 887 × 887 tiles have blank faces. The renderer draws the irises, highlights, eyebrows, lids, blush and mouth in the same coordinate space as the head. The neck pivot compensates for the shorter body. The botanist has two visible eyes and the gentleman’s fringe covers his left side on screen.

The `preview.png` files used for settings and card export are still renders of the live rigs. Regenerate with `npm run visual -- --sprites`, then copy the two `visual-results/proof-<character>-idle.png` renders to their corresponding mascot directories as `preview.png`. Keep `portrait.png` for the existing glove and shoe cutouts.

## Articulated character rigs

The Windows app animates cutouts on a transparent 500 × 500 canvas. The original portrait supplies the front shoe and the gentleman’s presenting glove. The built-in OpenAI image generation tool created the matching transparent PNG sheets in reference-image mode. Both portraits were used as references for the first two sheets. Only the botanist was used for the hair.

| Sheet | Pieces |
| --- | --- |
| [Arms](../desktop/src/assets/mascots/arms.png) | Upper sleeve, lower sleeve, relaxed hand, waving palm and grip. The botanist occupies the top row. |
| [Outfits](../desktop/src/assets/mascots/outfits.png) | Jacket, thigh, lower leg and shoe. The jacket draws in two passes so its lining sits behind the legs. |
| [Hair](../desktop/src/assets/mascots/female/hair.png) | Rear hair and a front curl on separate pivots. |

### Previewing and changing a pose

Run `npm run visual -- --sprites` in `desktop` and open `visual-results/puppet.html`. The standalone page embeds the artwork and works offline. Select a motion, pause it and scrub through the four-second loop. The dots mark shoulder, elbow, wrist, hip, knee and ankle positions. The preview displays the joint calculations used by the app. It does not save edits.

- [puppet.ts](../desktop/src/components/puppet.ts) defines the pose functions in canvas coordinates. Angles use radians, with zero pointing down and positive angles turning toward screen right. Both sides are named from the viewer’s perspective.
- [puppetArt.ts](../desktop/src/components/puppetArt.ts) maps source rectangles to segments and draws the layers. When substituting a sheet, check the transparent padding, joint overlaps and cuff positions.
- [mascotRig.ts](../desktop/src/components/mascotRig.ts) rotates the painted head, expression layers and accessories together. The wrist position returned by the renderer anchors food and wave effects in [petActivity.ts](../desktop/src/components/petActivity.ts). The focus desk uses the same sleeves and a two-link reach calculation in [deskArt.ts](../desktop/src/components/deskArt.ts).

The outside binding in [bookArt.ts](../desktop/src/components/bookArt.ts) sits between the sleeves and the hands. Both wrists and the binding use the same reading pose. The character looks down and scans the pages while the viewer sees the covers. The preview and desktop share gesture timing in `perform` and `gaitAt`.

The automated checks render eleven poses per character, test click-through areas, and exercise the preview. The `motion-female.png` and `motion-male.png` sheets show nine frames each of reading, waving, drinking tea, walking and stretching. Inspect the individual `proof-*.png` files for gaps or doubled parts. Run `npm test` for joint geometry and reduced motion, and `npm run visual` for checks in the rest of the app. The app loads all the artwork locally.

## Cutout generation prompts

### Arms

```text
This is a technical transparent sprite parts sheet for our two chibi puppets. Draw ONLY isolated arm pieces, no characters, no heads or bodies, no background. Wide landscape 2:1 transparent PNG. Exactly two rows and FIVE columns of separate game sprites, 10 items total with absolutely CLEAR transparent margins around EVERY item so they can be cropped apart. Centers of columns at 10,30,50,70,90 percent and rows at 25,75 percent. Each item is vertical and is separated from its neighbors at all sides without touching. Absolutely no gridlines, captions, lettering, labels, shadows or decorations outside sprites. Clean precise dark outlines, cel shaded, light from above left, premium chibi anime game art fully matching the two supplied characters, NOT realistic. This is for animating. Hands must be cute little chibi hands. Each sprite drawn large within its cell.
Top row ONLY parts from the white laboratory coat girl in image 1, in order left to right:
1. isolated upper sleeve segment ONLY, soft ivory white cloth, round top at shoulder and rounded bottom at elbow, like a softly shaded short capsule with subtle folds. No cuff.
2. detached lower sleeve segment ONLY, same white fabric, rounded elbow at top and flared straight broad white cuff at bottom with one tiny golden button near the outer edge. NO HAND.
3. her tiny bare relaxed hand pointing down, wrist at TOP, fingers down gently curved, warm peach skin. NO sleeve.
4. her tiny bare hand waving hello with open palm facing us and five fingers spread pointing up and wrist at BOTTOM, no sleeve.
5. her tiny bare closed hand in a loose gripping pose for holding something, seen from the side, wrist at TOP, no sleeve and no object.
Bottom row ONLY corresponding parts for the boy in image 2:
1. his upper sleeve ONLY, charcoal subtle fine gold pinstriped jacket cloth. Rounded shoulder and rounded elbow, capsule shaped, same as above.
2. lower sleeve ONLY, charcoal gold pinstriped cloth, same shape as above with rounded elbow top, flared deep red cuff with gold trim and three small gold buttons at bottom. NO HAND.
3. matching relaxed hand pointing downward in a black glove, wrist at TOP, no sleeve.
4. matching open waving palm, fingers spread pointing UP, in a black glove, wrist at BOTTOM, no sleeve.
5. matching loose grip fist in a black glove, wrist at TOP, no sleeve, empty.
Preserve exact clothing palette. Every hand is a separate detached asset. No entire arms or extra objects.
```

### Outfits

```text
Generate a transparent chibi paper doll sprite atlas for the two attached game characters. It must consist of ONLY eight isolated pieces of clothing, as a clean two row layout of modular assets, no labels, no grid, crisp dark outlines. Wide landscape 2:1 transparent PNG. Each row contains FOUR separate items with transparent gaps, generous padding everywhere, no overlap. EXACTLY preserve the outfit designs, lighting, colors, gilded details and polished anime style from the references. NO heads or hair, NO arms, NO hands. No assembled figure. Characters facing forward very slightly oriented towards viewer's left as in references. Doll clothes, empty outfits, cute chibi proportions. Big and legible enough for rigging. No cast shadows.
Top row from left to right, use female in reference 1:
1) The largest piece on far left is the entire TORSO outfit, white lab coat including gold buttons and two pockets embroidered with leaves, green blouse, pendant and pleated charcoal skirt all as one unit. The outer coat extends well below hem of skirt to the left and right as in reference. No arms or sleeves, shoulders stop at seam. No legs, no head, no hair.
2) One small vertical upper leg segment ONLY, opaque light peach doll skin shading, rounded top and rounded kneecap at bottom, like a little capsule. No clothes.
3) One lower leg segment ONLY, vertical straight white knee sock with single green stripe just below top. Rounded top and narrow at ankle, NO shoe.
4) ONE small white and leafy green sneaker with white laces as in reference, in 3/4 view toe pointing left and slightly towards viewer. Sneaker alone.
Bottom row from left to right, use male in reference 2:
1) entire TORSO outfit, his elegant dark pinstripe tailcoat vest including fine gold trim, red cravat with gold star brooch, watch chain, long dramatic split coat tails with gold decorations and red inner lining. All in one piece. No arms or sleeves. Shoulders stop at seam. No legs, no head, no hair.
2) One vertical upper leg trouser segment only rounded top and rounded knee, like a short capsule. Charcoal dress pants.
3) One vertical lower leg trouser segment only from rounded top at knee, subtle cloth folds, dark trouser cuff at bottom. No shoe. Same charcoal color as upper leg segment.
4) ONE polished warm brown oxford lace-up dress shoe in three-quarter view facing viewer's left and forward, no leg attached.
IMPORTANT: two rows of four completely separate floating outfit components. NO joined legs. Keep blank space between each item. The torso takes 34 percent of sheet width, other 3 items spaced equally in remaining 66 percent. No text, no borders.
```

### Hair

```text
An isolated transparent game puppet HAIR PARTS sheet for the green haired chibi girl in my reference. Produce only TWO disconnected floating sections of her hair on a transparent square PNG. Precisely match her forest green palette, shape, painted glossy khaki highlights, tapered dark outlines and dramatic wavy ankle length silhouette.
1. On LEFT taking 76% of the canvas, the complete REAR layer of her very long hair by itself. A solid rounded canopy of hair from crown at top, falling and flaring out to tips at bottom, matching the rounded diamond shaped, almost as wide as tall silhouette of her waves. This is what sits BEHIND her head and body seen from front. The center is continuous very dark green hair shadow from top to bottom, no opening, with long gently waving strands and a few wisps. Strong glossy highlights and curls gathered along outer edges as at the sides in the reference. Full lush volume with separated curly points around bottom, tapering wispy ends. NO bangs.
2. Far RIGHT, smaller separate long single S-shaped loose curl of her dark forest green hair that would hang down beside her cheek and over her shoulder at the front. Thick at top and curling to a tapered tip at bottom. This is completely separated by clear margin.
No other items. Absolutely NO head, face, eyes, neck, clothes, skin, limbs, torso or body. Only rear hair layer and one front lock. No words, no backdrop, no shadow outside silhouette. High quality, well defined crisp anime art, clean edges.
```

## Portrait generation prompts

### Botanist

```text
Image 1 is my existing desktop companion character sprite. Repaint this one sprite into a really beautiful, distinctive, premium Japanese RPG chibi game character asset. True RGBA transparent background, square 1:1 PNG, ONE full body figure, exactly same scale and stance in frame as the source. This is for rigging: match the position of the head, eyes, arms and feet, same viewing angle and limb pose, shoes fully visible, a small margin of transparent pixels above head and under feet. Retain recognizable face, haircut, outfit and proportions. Very intentional, refined anime key art, confident clean fine near-black ink silhouette, gently tapered internal linework, smooth precise 2-3 level cel shading with delicate painted reflected light, intentional chunky shapes readable small at 180px tall. Jewel-like expressive large eyes with rich color gradient, small bright white glints and bold curved upper lashes, peach cheek blush and a tiny simple mouth. Charismatic, alive, warm. A few lovely and tasteful costume details, rich color separation, not busy.
Female character. Very long luxurious wavy dark forest green hair with sculpted curls, soft emerald and sage highlights, a few fine loose locks, reaching nearly to ankles. Swept bangs framing both eyes. Luminous leafy green eyes, slightly half-lidded, dry-witted, intelligent, soft mildly amused expression. Tiny CLOSED mouth. Long open snowy white scientist lab coat with lapels, gold buttons and pockets over a rich green blouse, small golden botanical pendant, charcoal pleated skirt, white knee socks with green stripes and matching green and ivory sneakers. Both hands relaxed beside her, empty, visible. A quiet young botanist with personality.
Keep head free of accessories for interchangeable wardrobe. No character redesign, no extra figures or faces, no backdrop, no ground, no shadow under feet, no halo, no rim border, no sticker cutline, no sparkles outside the silhouette, no text. Entire background between limbs and around character completely transparent.
```

### Gentleman

```text
Image 1 is my existing desktop companion character sprite. Repaint this one sprite into a really beautiful, distinctive, premium Japanese RPG chibi game character asset. True RGBA transparent background, square 1:1 PNG, ONE full body figure, exactly same scale and stance in frame as the source. This is for rigging: match the position of the head, eyes, arms and feet, same viewing angle and limb pose, shoes fully visible, a small margin of transparent pixels above head and under feet. Retain recognizable face, haircut, outfit and proportions. Very intentional, refined anime key art, confident clean fine near-black ink silhouette, gently tapered internal linework, smooth precise 2-3 level cel shading with delicate painted reflected light, intentional chunky shapes readable small at 180px tall. Jewel-like expressive large eyes with rich color gradient, small bright white glints and bold curved upper lashes, peach cheek blush and a tiny simple mouth. Charismatic, alive, warm. A few lovely and tasteful costume details, rich color separation, not busy.
Male character. Silver-white tousled hair with lavender-gray shadows, a little curved cowlick at crown, thick swept fringe COMPLETELY conceals his eye on the viewer's LEFT. Only ONE visible, brilliant garnet red eye on the viewer's right. A confident, subtle, slightly smug CLOSED mouth smile. Dapper charcoal tailored pinstripe tailcoat, deep crimson satin lining, black gloves on BOTH hands, handsome wine-red cravat with gold star brooch, fine gold watch chain, dark trousers and polished brown dress shoes. The viewer's LEFT hand held palm up in the same relaxed presenting gesture as reference, other hand hanging beside hip. No handheld items. Crisp theatrical charm.
Keep head free of accessories for interchangeable wardrobe. No character redesign, no extra figures or faces, no backdrop, no ground, no shadow under feet, no halo, no rim border, no sticker cutline, no sparkles outside the silhouette, no text. Entire background between limbs and around character completely transparent.
```
