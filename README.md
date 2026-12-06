# SadmanOptics

See depth of field, bokeh and exposure **before** you shoot. Works on PC and phone, and can be installed as an app.

**Live:** https://sadmandoes.github.io/SadmanOptics/

## What it does

- **Real bokeh preview (WebGL).** The scene is built in depth layers at true perspective scale. Each layer is blurred by its exact defocus disc for your lens, focus and aperture, not a Gaussian. Point lights are drawn as sprites with the actual aperture shape: round wide open, polygon blades when stopped down, cat's-eye near the frame edges, energy kept so lights bloom into bokeh balls.
- **Correct depth of field.** Near, far and total depth, split in front and behind, and the hyperfocal distance. Far limit goes to a true ∞ with no 10 m cap. The ground blurs row by row, because it gets farther away up the frame.
- **Focus map.** Blur size against distance on a log scale, with the sharp zone, hyperfocal and background marked. Drag to move focus, subject or background.
- **Choose what "sharp" means.** Standard viewing, large print, or pixel-peeping at your sensor's megapixels.
- **Gear.** About 50 cameras and their lenses (zoom aperture changes with focal length), or any sensor from phone to 6×7 film.
- **Exposure.** Aperture priority, manual with auto ISO, or full manual. ND filters, scene brightness, white balance, ISO grain, vignetting, highlight zebras, and shake and diffraction warnings.
- **A / B compare.** Two setups side by side, plus a "make equivalent" button: same view and depth of field on another sensor.
- **Share.** Every setup lives in the URL. It is also saved on your device and works offline (PWA).

## How the maths works

All lengths are in mm, using the thin-lens model, with distances measured from the lens (`src/optics/optics.ts`).

| Quantity | Formula |
| --- | --- |
| Circle of confusion | sensor diagonal ÷ 1500 (standard), ÷ 3000 (large print), 2 × pixel pitch (pixel-peeping) |
| Hyperfocal | `H = f² / (N·c) + f` |
| Near limit | `s (H − f) / (H + s − 2f)` |
| Far limit | `s (H − f) / (H − s)`, ∞ when `s ≥ H` |
| Blur disc at distance x | `b = f² · |x − s| / (N · x · (s − f))` |
| Diffraction (Airy disc) | `2.44 · λ · N`, λ = 550 nm, added to defocus in quadrature |
| Full-frame equivalent | focal × crop, f-number × crop |

Tests in `src/optics/optics.test.ts` check the formulas against published DoF tables and confirm that the blur at the near and far limits equals the CoC exactly.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # output in dist/
```

Every push to `main` is tested, built and deployed to GitHub Pages by `.github/workflows/deploy.yml`.

## Project layout

```
src/optics/     pure maths: depth of field, blur, diffraction, exposure, colour
src/data/       sensors, cameras and lenses, scenes and subjects
src/render/     layers.ts paints depth layers; bokeh.ts is the WebGL2 blur engine
src/ui/         preview, focus map, readouts, controls, A/B compare
src/state.ts    app state, URL sharing, saved settings
src/derive.ts   turns a setup into every number shown
```

Camera and lens data is adapted from jherr/depth-of-field (MIT). See `THIRD_PARTY_NOTICES.md`.
