# Tidewright art style

Status: DRAFT by the first art task (task_ccudw4d9mq), 2026-11-30, waiting for Joe's approval.
Nothing existed before this; the palette and tokens below were set from the brief and tuned on the
first storyboard renders.

## Look
- Rendering: gouache / storybook painting. Soft painterly edges, visible but gentle brush texture,
  flat-ish shapes with clear silhouettes, no hard ink outlines. Must read at small size.
- Lighting: dusk-to-night. Cool moonlight from the moon (pale cream), a moonlight path on the water.
  The only warm accent is amber lantern / lighthouse light. No other warm light sources.
- Camera and framing: side-on, like a stage diorama seen from the front (the game is orthographic).
  Wide landscape panels. Layered depth: sky, distant hills, mid rocks, water, foreground.
- Materials and motifs: weathered pale stone, dark tarred wood hulls, cream canvas sails, silver
  moon-line, lanterns, sea stacks, reefs, rock arches, sluice gates (chapter 2).
- Characters: small and silhouetted (Wren the old keeper, Ottie the apprentice). Never close-ups.
- Never: text, letters, logos, UI in images; photoreal rendering; 3D-render look; hard black
  outlines; neon colours; glow halos baked around cut-outs (add glow in the engine).

## Palette
- #141a3a deep indigo night sky
- #232c5c navy sky
- #5b4a7d violet horizon
- #a77fa6 mauve horizon glow
- #1f5d6e deep teal water
- #3f8c96 teal-blue water
- #2a2f3f dark rock / silhouettes
- #f2e6c4 pale cream moon and moonlight
- #e8a33d amber lantern light (the only warm accent)

## Assets
| Kind | Workflow | Size rendered -> delivered | Format and folder |
|---|---|---|---|
| Storyboard panel / key art | store-art (Flux.2 dev NVFP4, 28 steps, guidance 4), this block | 1344x768 | png, art/storyboard/NN_<name>.png |
| Opaque diorama backdrop (sky) | store-art, this block | 1536x768 | png, art/layers/<name>.png |
| Transparent landscape strip (hills) | store-art on a flat pale background + `cutout` | 1536x768 | png RGBA, art/layers/ |
| Diorama prop / sprite (moon, skiff, lighthouse, arch) | sprite, finals at `--lora-strength 0 --steps 50 --cfg 4`, sprite template below | 1024x1024 | png RGBA, art/layers/<name>.png |

Sprite prompt template (pass with `--prompt`, only {subject} changes):

    Side view game diorama prop, gouache storybook painting: {subject}. Seen exactly side-on, flat
    orthographic side view, whole object visible, centered with generous empty margin, soft painterly
    edges, clear readable silhouette, cool moonlit night colours in indigo, teal and cream with a small
    warm amber light accent, on a plain flat light grey background. No text, no letters, no frame.

Sprite negative: blurry, low quality, watermark, text, letters, logo, photo, photorealistic, 3d
render, cropped, cut off, frame, border, multiple objects, background clutter, glow halo, perspective
view, three-quarter view

Seeds: storyboard / backdrop base seed 2604 (candidates 2604, 2605, ...); sprites base seed 3300.

## References
- art/reference/: the strongest storyboard panels from the first pass (see art/README.md for why each
  was picked). Replace with Joe's approved picks.

```art-style
workflow: store-art
prompt_template: Gouache storybook painting, side-on stage diorama view: {subject}. Dusk-to-night palette, deep indigo and navy sky, soft violet-mauve glow on the horizon, teal-blue sea, pale cream moon casting a moonlight path on the water, warm amber lantern light as the only warm accent. Soft painterly edges, gentle brush texture, layered depth, clear simple silhouettes that read at small size, calm atmospheric mood. No text, no letters, no logos, no UI.
seed: 2604
steps: 28
cfg: 4.0
width: 1344
height: 768
palette: #141a3a, #232c5c, #5b4a7d, #a77fa6, #1f5d6e, #3f8c96, #2a2f3f, #f2e6c4, #e8a33d
```
