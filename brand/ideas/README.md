# Fedenia Cove brand explorations

Open `index.html` directly in a browser. The gallery embeds its fonts, logo artwork, source previews, and resort photo, so the visual presentation works offline without a development server.

## Collection

1. **The Quiet Muse** — Greek woman in profile with a hush finger.
2. **The Aegean Gateway** — Ionic columns and an arch with the name centered inside.
3. **The Sanctuary Seal** — hush portrait and columns in an oval seal.
4. **The Ionic Tide** — a minimal Ionic column with flowing cove curves.
5. **The Cove Cameo** — a more decorative portrait, arch, and coastal scene.

6. **The Blue Dome** — a domed building framed by an arch and wave.
7. **The Cliffside Cove** — stepped houses, sun, and sea with a modern wordmark.
8. **The Horizon Arch** — a compact arch, village, sun, and flowing cove.

9. **The Santorini Sanctuary** — the approved Sanctuary Seal portrait and frame with Santorini buildings replacing its sunrise and sea.

10. **The Parchment Gateway** — English resort lettering on a horizontal parchment scroll.
11. **The Hellenic Scroll** — Greek inscription on a horizontal parchment scroll.

12. **The Minglanilla Cove** — the Horizon Arch emblem with the exact Cliffside Cove sans-serif lettering and an outlined Minglanilla location line.

13. **The Minglanilla Signature** — three blue-domed buildings and a single resort/location line with bold Minglanilla lettering.

14. **Fedenia Cove — Primary** — the three-dome emblem and Fedenia Cove wordmark for everyday use.

15. **Fedenia Cove — Minglanilla, Cebu** — the primary logo with a smaller, regular-weight location line centered beneath the wordmark for brochures and ads.

Each direction comes in Santorini blue, whitewashed, Aegean night, olive & limestone, sunset terracotta, and ink & marble. Blue and white are the primary colors.

## Files and exports

- `originals/`: images created using the built-in image generation tool, including the initial portrait study.
- `svg/` contains 120 transparent vector files covering the emblems, full-logo masters, and 90 palette variants.
- `logo-pack.zip`: the SVG collection and manifest.
- `preview/`: white-background PNG renders of the SVG full logos, plus browser screenshots after verification.
- `fonts/`: bundled Cormorant Garamond and Manrope fonts and their licenses.
- `prompts.json`: the exact image-generation prompts.
- `hush-prompts.json`: the correction prompt used to make the three portrait gestures clearly read as hushing. Earlier images are retained in `originals/archive/`.
- `coastal-prompts.json`: prompts for the three new Santorini architectural concepts, generated with the built-in imagegen tool.
- `approved-gesture-prompts.json`: portrait transfers from the approved Sanctuary Seal into the Muse and Cameo.
- `regeneration-prompts.json`: exact prompts for the regenerated complete coastal logos, using built-in imagegen.
- `muse-hush-regeneration-prompts.json`: earlier solid-hand attempt, retained for provenance.
- `sanctuary-muse-prompts.json`: current Quiet Muse regeneration using the Sanctuary Seal as its hand and portrait reference, with transparent hand interiors.
- `sanctuary-extraction.json`: current Quiet Muse source and exact contour indices. Its portrait and hand paths are copied unchanged from the Sanctuary Seal. The rebuild checks the source geometry, and verification checks that the exported paths remain identical.
- `manifest.json`: concept inventory, palettes, and conversion details.

The HTML gallery shows all fifteen logo concepts and versions in six color variations. The two latest versions are at the bottom of the gallery. SVG exports are in the `svg` folder.

## Vector conversion

The generated transparent PNGs were converted into monochrome alpha masks and traced using Potrace. SVGs contain filled paths rather than embedded PNGs. Speckles are removed and curves are simplified during tracing. For concepts 06–08, the entire regenerated image is traced directly, including its generated lettering and spacing. The conversion adds no typography and does not recompose the artwork. Other concepts retain their existing outlined typography. SVG exports do not require installed fonts. The `currentColor` fill makes recoloring straightforward; use the root SVG `style="color:#HEX"` attribute to set a color.

These are concept explorations. The illustrative crests have fine detail and should be simplified further if selected for very small applications.

## Rebuild

```sh
npm ci --prefix tools/brand-studio
npm run build --prefix tools/brand-studio
npm run verify --prefix tools/brand-studio
```

The build regenerates the gallery and SVGs from the retained PNG sources. The verification script uses installed Chrome or Edge to inspect the offline gallery.

The Cove Cameo sun and water motif was removed. `seal-variant-provenance.json` records the retained and removed contours. `santorini-seal-prompts.json` records the built-in imagegen prompts for the architectural artwork.

The Santorini Sanctuary village was regenerated with heavier structural strokes. `parchment-village-prompts.json` records the built-in imagegen prompts for this change and the two parchment variants.

The two Minglanilla layouts use a regenerated emblem with three distinct blue domes, Manrope Bold location text, and the original Cliffside Cove name outlines. Layout 12 puts the location between the name and subtitle; layout 13 pairs it with the resort descriptor. Exact generation instructions are retained in `minglanilla-domes-prompts.json`.
