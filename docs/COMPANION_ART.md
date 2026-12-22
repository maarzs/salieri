# Companion illustrations

See [Character sprites](CHARACTER_ART.md) for the two full-body portraits, generation prompts and animation checks.

Salieri bundles the artwork in [desktop/src/assets/illustrations](../desktop/src/assets/illustrations). All seven source images were generated with the built-in OpenAI image generation tool. The WebP exports are self-contained. Opening a view or interacting with a character never contacts an image service.

| Asset | In the app | Layout |
| --- | --- | --- |
| [Lake](../desktop/src/assets/illustrations/lake.webp) | Care, calls and the evening welcome | Landscape with a clear patch of grass for the mascot |
| [Morning](../desktop/src/assets/illustrations/morning.webp) | Daytime welcome | The banner uses the central painted strip |
| [Study](../desktop/src/assets/illustrations/study.webp) | Room | Empty interior behind the movable props |
| [Furniture](../desktop/src/assets/illustrations/furniture.webp) | Room and decorating tray | 3 columns by 2 rows, transparent |
| [Care](../desktop/src/assets/illustrations/care.webp) | Food, play, wardrobe and shop | 4 columns by 4 rows, transparent |
| [Keepsakes](../desktop/src/assets/illustrations/keepsakes.webp) | Diary and sticker book | 4 columns by 4 rows, transparent |
| [Desk](../desktop/src/assets/illustrations/desk.webp) | Focus sessions | The canvas animates the arms, pen, ink and steam over the table |

## Updating the artwork

Keep the cell order in sync with the mappings in `careArt.ts`, `RoomObject.tsx` and `Illustration.tsx`. Make sure the pen still lands on the right page of the notebook and the steam starts at the cup in `deskArt.ts`. Run `npm run visual` from `desktop` and inspect the gallery in both light and dark themes before approving a new baseline.

## Generation prompts

### Lake

```text
Full bleed wide horizontal 3:2 background illustration for a small premium Japanese chibi companion app. An enchanted lakeside meadow at twilight. Painted 2D anime environment art, exquisitely hand painted cel background with delicate dark colored outlines, gouache texture, designed silhouettes, tasteful value grouping. From a grassy overlook, see a glassy turquoise alpine lake, with tiny warm yellow windows of a charming little lakeside village on far RIGHT bank, its reflections in the water, blue spruce silhouettes at the very edges, layers of cool lavender mountain ridges farther away. Evening clouds glow coral along the horizon against a deep indigo starry sky. A beautiful small warm ivory crescent moon in the right third of the sky near x=78%, y=28%. A few fireflies. White anemones and rosy wildflowers gently frame the two bottom corners. IMPORTANT near foreground bottom 20 percent of frame is an open horizontal dark jade grassy clearing for a sprite to stand, no path. Center of image empty, uncluttered, cool mid tones, subtly lighter behind future sprite. The top left corner dark and quiet for a future label. Wide establishing shot. No humans, no characters, no animals, absolutely no text, borders, graphics or UI, no logos. Richly atmospheric but readable at 420 pixels.
```

### Study

```text
Square full-bleed 1:1 illustration, a lovingly hand-painted 2D anime background of an EMPTY cozy tiny attic study overlooking an alpine lake at blue hour. Symmetrical straight-on frontal dollhouse view, orthographic, tightly framed. A tall single arched walnut window centered on the BACK WALL, its width about 43% of image, sitting between y=14% and 62%, with view of a lavender blue twilight sky and ivory crescent moon high in window, layered mountains, indigo pines and distant amber lights reflecting across the lake. Loose tied-back dusty teal curtains along the window edges with small gold tassels. On either side of the window are broad plain EMPTY areas of warm chestnut wood panel walls, subtly textured for separate furniture sprites. Warm amber indirect light on wood, a little climbing ivy hugging the eaves across the TOP CORNERS only. Bare back wall meets wooden floor at 64% height. Warm wooden floor occupies bottom 36%. Large inviting oval deep peacock blue and sage green woven rug with subtle gold stitched leaf border centered in foreground, almost 80% of room width. Beautifully designed calm soft lighting, restrained cel shadows, crafted warm details, clean silhouettes easily read at postcard size. Leave all floor and wall space available. Must stay EMPTY, no furniture, no shelves, no desks, no chairs, no lamps, no potted plants or props, no text or people or characters. No UI, border or frame.
```

### Furniture

```text
A precise 3 column by 2 row transparent sprite atlas, landscape ratio 3:2. Six completely isolated illustrated objects for a charming Japanese chibi companion game. True transparent background including between items. No scene, no floor, no cast shadows, no frames, no labels, no text, no numbers. Uniform invisible grid of 6 equal square cells. Exactly ONE complete object centered in each cell, each about 74% of cell size with generous even transparent padding. Clean frontal view, tiny bit of top visible. Premium hand-drawn anime prop art with appealing slightly chunky proportions, dark brown ink outline, cel-shaded highlights, subtle watercolor texture, warm walnut, rich jade green, soft gold and coral palette. Crisp and legible at 72px. Top row from left to right: 1 a charming little brass table lamp with a warm luminous pleated apricot shade with golden fringe and a forest green ceramic base, 2 a lush bushy little fern in a terracotta pot with a painted cream cat face, 3 a stack of four lovely antique green and red hardcover books with embossed gold spines and a red bookmark ribbon. Bottom row left to right: 4 a retro walnut tabletop radio with gold grille and knobs and short antenna, 5 a soft plump dusty rose square cushion embroidered with a cute sleepy ivory cat face with little cat ears and gold tassels, 6 a miniature walnut study desk with little drawers and an open cream notebook and quill in an inkwell on the desktop. Consistent scale and shading. No off-grid details, no extra items.
```

### Care

```text
A square high quality game sprite atlas with TRUE ALPHA TRANSPARENCY. Exactly 16 separate full-color illustrations on transparent background. Strict 4 columns x 4 rows equally spaced regular invisible square grid. Each individual icon is centered at x=12.5,37.5,62.5,87.5 percent and y=12.5,37.5,62.5,87.5 percent. Each icon is about 74% of its cell, clear gap on all sides. No squares, no tiles, no dividers, no backdrop, no text or numbers, no extra objects. Entire silhouette of every object visible. Each sprite is a little hand-drawn cel painted Japanese anime game illustration with a clean thick cocoa ink outline, tiny ivory rim light, two-tone shadows and a bright glint. Appealing round shapes, legible at 40 pixels. Use a cohesive palette of soft jade green, rosy coral, buttery gold, milky cream and lavender blue. Cozy desktop companion inventory collection. Exactly these icons reading left to right:
Row 1: jade green porcelain cup of hot tea with a teabag tag, takeaway coffee with tan sleeve and white lid, slice of strawberry layer cake topped with pink frosting, single plump red strawberry with green leaves.
Row 2: black cat ears headband with pink ear centers, gold crown with ruby jewel, golden round wireframe glasses, pink and white cherry blossom hair clip.
Row 3: pink satin ribbon bow, fluffy cream kitty paw reaching up with pink toe beans, single hand with outstretched index finger poking a pink heart, colorful striped ball.
Row 4: open cream storybook with green cover, crescent moon in navy nightcap snoozing, two teal musical notes joined, friendly waving hand with a mint cuff. Crisp distinct silhouettes. No emoji typography.
```

### Morning

```text
Extra-wide panoramic landscape illustration, 3:1 aspect ratio, full bleed. An original lyrical anime watercolor panorama of a secluded alpine lake as seen from the shore, at the first peach light of morning. Layered blue-green mountains behind a turquoise lake with pearly dancing reflections. A storybook cottage with a rust red roof and tiny glowing amber windows tucked among evergreen trees on the bank on the far left. A round soft glowing pale-yellow sun just above the horizon on the RIGHT third, and a loose flight of three tiny birds in the middle. Little clusters of wild white daisies below and leaning dark spruce silhouettes framing the edges. Still jade lake, pale misty blue mountain ridges. Compose all key details (sun, cottage, birds, lake and a dark treeline to either side) in a single narrow horizontal band across the MIDDLE THIRD of the image so that cropping the top and bottom leaves a beautiful readable panorama. Lovely Japanese animated feature background painting with crisp appealing stylized shape design, delicate dry brush, cel shadows, atmospheric depth and a little warm rim light. Serene, spacious with broad silhouettes for a tiny app banner. Not a photograph. No people, no boats, no writing, no UI, no labels, no borders or watermark.
```

### Keepsakes

```text
A square high quality game sprite atlas with TRUE ALPHA TRANSPARENCY. Exactly 16 separate full-color illustrations on transparent background. Strict 4 columns x 4 rows equally spaced regular invisible square grid. Each individual icon is centered at x=12.5,37.5,62.5,87.5 percent and y=12.5,37.5,62.5,87.5 percent. Each icon is about 74% of its cell, clear gap on all sides. No squares, no tiles, no dividers, no backdrop, no text or numbers, no extra objects. Entire silhouette of every object visible. Each sprite is a little hand-drawn cel painted Japanese anime game illustration with a clean thick cocoa ink outline, tiny ivory rim light, two-tone shadows and a bright glint. Appealing round shapes, legible at 40 pixels. Use a cohesive palette of soft jade green, rosy coral, buttery gold, milky cream and lavender blue. A beautiful collection of rare die-cut illustrated diary stickers for a cozy moonlit cabin, all with a thin, neat warm-white CUTLINE around the illustration. Intimate, playful souvenir designs, with little sparks and mint leaves close to each subject. Exactly these pictures in reading order:
Row 1: a plump sleepy cream kitten getting petted on the head by a small hand, a surprised round blushy orange kitten with one squinting eye, tiny plate of berry pancakes, coral and mint striped yarn ball.
Row 2: tiny satin pink bow on a gold clothes hanger, inkwell with elegant teal feather quill, little green clipboard with a bold checkmark, a golden alarm clock with two bells.
Row 3: cozy little wooden A-frame alpine house with glowing windows, pair of little hiking boots with green laces, ginger cat with dangling feet sitting on a wooden window ledge, cream kitten being carried in two hands.
Row 4: golden orange butterfly with a few sparkles, bright yellow shooting star with a blue trail, funny happy sneezing orange kitten eyes closed with little white puff, lovely green leather diary with gold crescent embossed cover and red ribbon bookmark.
```

### Desk

```text
Transparent PNG sprite of a single adorable small vintage WRITING TABLE as an overlay for a chibi character game. TRUE ALPHA TRANSPARENCY, NO background, NO floor, no cast shadow. Horizontal 3:2 composition. Full body of desk, completely visible including feet. Front elevation, symmetric, very slightly from above so we can see the wooden surface. Stylized low wide walnut wood writing desk with two slim front drawers with round brass pulls and carved short turned legs, honey gold edge highlights and little gold star inlays. Only three props on top: centered on the desk is one open wide cream paper notebook lying FLAT and blank with a red bookmark, at far LEFT a little white porcelain coffee cup filled with dark coffee on saucer, far RIGHT a charming banker's lamp with a green glass shade on a brass stand turned on. Lamp compact, at extreme right end. No steam, no glow outside object, no pen, no hands, no chair, no bookshelves, no other objects. Absolutely no people or characters. Table fills almost whole image width, keep little clear margin on all sides. Top surface of desk at about middle height of the image. Cute hand-drawn Japanese anime game asset, simplified chunky shapes, fine uniform dark cocoa ink outline, rich warm cel shading, clear silhouettes legible at 140px wide. No writing, no numbers, no logos, no UI.
```
