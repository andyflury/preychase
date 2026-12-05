# Prey Chase — Concept & Implementation Plan

AR browser game for a 7-year-old: virtual animals roam the real apartment or garden, hide behind real objects, and must be found and caught by tapping. Runs in Chrome on Android via WebXR. Hosted on GitHub Pages.

Status: M0+M1 done on the S10; M2 (depth occlusion) built, awaiting the S10 check. Depth sensing verified on the target device (Galaxy S10, Chrome): CPU-optimised depth, 160×90 depth map, readings from ~0.4 m. Repo: `andyflury/preychase` (public), site `https://andyflury.github.io/preychase/`.

---

## 1. Decisions

| Topic | Decision |
|---|---|
| Platform | Chrome on Android, WebXR `immersive-ar`. Primary device Galaxy S10 (ARCore + Depth API). Tablet Galaxy Tab S3 (ARCore, no Depth API) always runs fallback mode. |
| Play spaces | Indoor + garden. No street play. |
| Catch mechanic | Tap the animal when within ~2 m. |
| Parent role | None. Animals spawn randomly. |
| Game structure | Endless. Animals keep coming. |
| Losing | An animal that isn't found in time escapes (not added to album this time). No game over. |
| Collection | Album: one page per animal with name, sound, 3 fun facts (spoken). |
| Language | German UI, spoken via pre-generated OpenAI TTS MP3s. Minimal text, icons first. The voice never says the child's name (public repo). |
| Look | Two Quaternius CC0 packs only: Ultimate Animated Animals + Animated Dinosaurs. Realism comes from room lighting + contact shadows, not the models. |
| Animals v1 | Indoor: Shiba Inu, husky, fox. Garden adds: deer, stag, alpaca, donkey, wolf, horse. |
| Rare creatures | 6 baby dinosaurs + unicorn. Unlocked after 5 real-animal catches. No dragon. |
| Hints | Positional animal sounds + edge arrow. No paw prints. |
| Hosting | GitHub Pages (HTTPS required for camera/WebXR), repo `andyflury/preychase`. |
| Name | Prey Chase |

---

## 2. Gameplay

### Loop
1. Start screen: big "Spielen" button, mode toggle **Drinnen / Garten** (icons: house / tree), album button.
2. AR starts. Voice: short intro + "Zeig mir den Boden" → player points at the floor; game calibrates floor height (hit-test). Then "Dreh dich einmal langsam um" → the player turns once on the spot while the game builds the floor map (§4.3).
3. An animal spawns out of view on a known free-floor cell (behind/beside the player, 1.5–6 m indoors, 3–12 m garden).
4. Player searches using hints. Animal wanders, hides, reacts.
5. Player taps it within ~2 m → catch animation, sound, voice ("Super, du hast den Fuchs gefangen!"), points, album update.
6. If too slow → animal gets restless (visual + sound cue), then runs off and vanishes. Voice: "Oh nein, der Fuchs ist weggerannt!"
7. Short pause (5–10 s), next animal. Repeat forever.

Max 2 animals active at once (performance + clarity). Start with 1; second appears after the first few catches.

### Animal behaviour (state machine)
- **Wander** — walks short distances on the floor plane, idles, sniffs.
- **Hide** — picks a hiding spot (see §4.3) and moves there; idles while hidden.
- **Alert** — player is near (< 3 m) and moving fast → ears up, looks at player.
- **Flee** — skittish animals (fox, deer, stag, unicorn, velociraptor) run to a new hiding spot if the player approaches too fast. Dogs (Shiba Inu, husky) tolerate approach and may walk toward the player if the player crouches (camera low). Alpaca, donkey, wolf and large dinosaurs are calm: they walk away slowly rather than flee. The wolf is friendly: curious, never threatening.
- **Restless** — escape timer at ~70 %: faster movement, more frequent sounds, faint pulsing glow on the hint arrow.
- **Escape** — runs away out of view, fades out.
- **Caught** — happy animation, sparkle/stars, removed.

Escape timer per animal: ~60–90 s indoors, ~90–120 s garden (tunable in `tuning.ts`).

### Rare creatures (unlockable): baby dinosaurs + unicorn
- **Locked** at start. Unlock after **5 catches of real animals** (tuning `rareUnlockAfterCatches`). Unlock moment: fanfare, sparkles, voice: "Wow! Jetzt können auch Dinosaurier auftauchen!"
- After unlock: ~1 in 8 spawns is a rare creature (tuning `rareSpawnChance`). Never two rare creatures at once.
- Arrival cue: special sound + sparkle burst at the spawn point (positional, works even out of view).
- Worth more points (e.g. 300), golden album page, own catch celebration.
- **Baby dinosaurs** (all 6 from the pack): indoors scaled to ~0.5–1 m so they can hide behind furniture; in the garden larger (small ones ~1 m, apatosaurus up to ~3 m, peeking over hedges). Friendly only: use idle/walk/run/jump, **never attack/death animations**; curious sounds, no scary roars.
- **Unicorn** (based on the pack's `Horse_White`; pony size, ~0.8 m at shoulder in the garden, ~0.6 m indoors): very skittish, flees earliest and fastest, leaves a faint glitter trail. Hardest catch.
- Album: dinosaurs get real kid-level facts ("Der Triceratops hatte drei Hörner"); the unicorn gets short invented stories.

### Hints (finding)
Sound does most of the work for a 7-year-old.
1. **Positional audio** — species sound from the animal's real position every 5–8 s (more often when restless).
2. **Edge arrow** — after 30 s unseen, a soft arrow at the screen edge points toward the animal.

### Scoring
- Base points per catch (e.g. 100), time bonus (faster = more), rarity bonus.
- "Sterne" shown big; running total on screen corner.
- No negative points for escapes.

### Album
- Grid of animal cards; uncaught = silhouette.
- Card: model preview (slowly rotating), times caught, play sound button, three fact buttons (each plays a pre-generated German voice line).
- Persisted in `localStorage`.

### Kid UX rules
- No reading required. Every button has an icon; every important message is spoken.
- Touch targets ≥ 64 px. Max 3 buttons on screen in AR.
- Safety line at start (spoken): "Schau immer, wo du hinläufst!"
- Optional session reminder after 20 min (config flag, default on).

---

## 3. Tech stack

- **Vite + TypeScript**, no framework for UI (plain DOM overlay via WebXR `dom-overlay`). Same conventions as `~/starfury`: `base: './'`, vitest, `npm run build` = typecheck + tests + vite build, all tunables in `src/tuning.ts`, Node scripts written in `.ts` and run directly by Node 24.
- **Three.js** (pinned version) with `GLTFLoader`, `AnimationMixer`, `PositionalAudio`.
- **WebXR features**
  - required: `local`, `hit-test`
  - optional: `depth-sensing` (`cpu-optimized`, formats `luminance-alpha` / `float32`), `dom-overlay`, `light-estimation`, `anchors`
- **Assets**: glTF/GLB, compressed with `gltf-transform` (meshopt or Draco, textures ≤ 1024 px, WebP/KTX2 where possible).
- **Hosting**: GitHub Pages via GitHub Actions (build on push to `main`).
- **Persistence**: `localStorage` (album, settings).
- **Voice**: pre-generated MP3s (script in repo, run locally with API key — key never committed or shipped).
- **Desktop simulation**: `dev/sim.html` runs the game without WebXR in a virtual room (floor, walls, a sofa with free floor behind it, a table) with a free camera. The room stands in for the camera image: it is drawn first and its depth buffer cleared, so it hides animals only through the depth map, as real objects do in AR. `sim/simDepth.ts` renders the room's planar depth into a 160×90 float target from a depth camera that is landscape and turned a quarter about the view axis when the view is portrait, reads it back asynchronously whenever the view has moved, and feeds it through the same depth source as device depth, with the matching `normDepthBufferFromNormView`. The floor is y = 0 without calibration, the light is fixed, and a mouse click that doesn't drag is a tap. Game logic (floor map, hiding, behaviour, catching, hints) is developed and checked there; the S10 confirms the real AR parts.

---

## 4. Key technical design

### 4.1 AR session & floor
- On start, request `immersive-ar`. Check `session.enabledFeatures` for `depth-sensing` → set `occlusionMode = 'depth' | 'fallback'`.
- Floor calibration: hit-test from viewer; once a stable hit is held ~1 s, set `floorY`. Animals walk on `y = floorY`. Re-calibrate button in settings.
- Floor scan: after calibration the player turns once on the spot ("Dreh dich einmal langsam um") while the floor map (§4.3) fills; play starts when enough free floor around the player is known.
- Garden: same approach; accept minor ground unevenness. Optionally re-sample hit-test under each animal every ~0.5 s to follow slopes (stretch goal).

### 4.2 Depth occlusion (the core effect)
Chrome on Android gives **CPU-optimised** depth (S10: `luminance-alpha`, 160×90, landscape even when the phone is held in portrait). three.js's built-in XR depth handling covers only GPU depth, so the game reads the depth itself.
- **Conventions** (WebXR depth-sensing spec): normalized view coordinates have their origin at the top left of the view, x to the right, y downward. `normDepthBufferFromNormView` maps (x, y, 0, 1) in them to normalized depth-buffer coordinates, whose row 0 is the first row of the data. Depth values are the planar distance from the camera plane along the view axis, not the length of the ray. Raw 0 means no data.
- **Depth source** (`xr/depth.ts`): each XR frame, `frame.getDepthInformation(view)` for the first view → metres (raw × `rawValueToMeters`; raw 0 and readings beyond 8 m become a far value of 1000 m that hides nothing) → 3×3 median on the CPU → one upload of a half-float single-channel texture (R16F, linear filtering). The median drops single spurious readings and fills single holes, keeps the edge between a near object and the surface behind it in place without inventing depths in between, and leaves the floor's depth gradient untouched, so the floor never reads nearer than an animal's feet.
- **World interface**: `world.occlusion` holds the shared uniforms: the depth texture, `normDepthBufferFromNormView` as a `Matrix4`, and a valid flag. The flag is false without depth sensing and when no depth map arrived for 0.25 s; occluded materials are then fully opaque. Game code applies occlusion the same way in AR and in the simulation.
- **Occlusion material** (`render/occlusionMaterial.ts`): `applyOcclusion` patches a material through `onBeforeCompile` and works on built-in, skinned and shader materials. The vertex shader passes the clip-space position on; per fragment, NDC → normalized view coordinates (y flipped) → depth-texture coordinates through the matrix, and clip w is the fragment's planar view depth. Four bilinear samples half a depth texel around the fragment each give `1 − smoothstep(real + 0.05, real + 0.05 + 0.12, fragmentDepth)`; their average multiplies alpha. Alpha is exactly 1 where all four samples lie behind the fragment, so an unhidden animal renders as before. Patched materials are transparent with depth writes unchanged. Every animal material and the contact shadow are patched.
- **Debug overlay**: with `?debug`, the "Tiefe" switch in the debug panel lays the depth map over the view in false colour (near red → far blue, no data clear) through the same mapping, to check that it lines up with the real furniture.

### 4.3 Floor map & hiding-spot selection
The game has no room mesh. It builds a coarse 2D floor map from the depth data instead, and that map decides where animals may spawn, walk and hide.

**Floor map** (`game/floorMap.ts`)
- A 2D grid on the floor plane, 10 cm cells, centred on the start position, radius = play radius (indoor ~6 m, garden ~12 m).
- Each frame, a subsample of the 160×90 depth pixels is unprojected to world points (via the view's projection/transform and `normDepthBufferFromNormView`). A point within ±5 cm of `floorY` votes its cell *free floor*; a point 10 cm–1.5 m above the floor votes its cell *obstacle*. Cells with no votes stay *unknown*. Votes decay slowly so moved furniture and people get corrected.
- Depth readings beyond 8 m are ignored (noise; the test saw spurious 23 m readings).
- In fallback mode the floor map is filled from the virtual props and the hit-test floor points instead of depth.
- Debug overlay: the grid in false colour (free / obstacle / unknown).

**Movement**: animals spawn only on free cells and move only along paths of free cells (grid A* or straight segments checked cell by cell). That keeps them out of walls and furniture, and out of the neighbour's flat.

**Hiding spots**: a free cell P is a hiding spot when, from the current camera position, the line of sight to P (at the animal's body height ~0.2–0.5 m) crosses an obstacle cell, or when the live depth map at P's screen position reads nearer than `distance(camera, P) - margin`. The Hide state samples ~20 free cells within 1–3 m of the animal, scores them (hidden = high, far from player = medium, in front of the camera but hidden = best) and walks there. Free cells currently out of view count as "unknown, out of sight", which is also a fine place to hide.

### 4.4 Fallback mode (no depth: Galaxy Tab S3)
- Used whenever `depth-sensing` isn't granted. The Galaxy Tab S3 has ARCore but no Depth API, so it always plays in this mode.
- Spawn 3–5 virtual props on the floor (bush, cardboard box, plant pot, garden: hedge segment, rock) around the play area. They mark their cells as obstacles in the floor map.
- Animals hide behind props; normal Three.js depth buffer handles occlusion.
- Same gameplay otherwise.

### 4.5 Realism on a 2019 phone
- `light-estimation`: apply estimated ambient/directional light (or spherical harmonics) to animal materials — biggest realism win.
- Contact shadow: soft blob/decal shadow under each animal (cheap, essential so animals don't float).
- Budget: ≤ 2 animals on screen, ≤ ~15k triangles per animal, textures ≤ 1024 px, target 30+ fps.
- Pixel ratio capped (e.g. 1.0–1.5) if fps drops; adaptive quality flag.

### 4.6 Catching
- Tap → raycast against animal bounding volumes (generous hit-box, +30 %).
- Distance ≤ 2.0 m (tuning) → caught. Farther → voice "Näher ran!" + animal may react (skittish ones flee).
- Player speed = camera displacement per second; > threshold within 3 m triggers Alert/Flee for skittish animals.

### 4.7 Audio
- Web Audio via Three.js `AudioListener` on the camera; `PositionalAudio` on each animal.
- Must unlock audio on the first user tap ("Spielen" button).
- Animal sounds: CC0 sources (freesound.org CC0 filter; account exists, downloaded via the headed browser). Store as MP3 in `public/audio/animals/`.
- Voice lines: same pipeline as `~/starfury`. `src/audio/lines.json` (id → tone + German text) → `npm run voice` (`scripts/generate-voice.ts`, settings in `scripts/voice-settings.ts`) calls OpenAI `gpt-4o-mini-tts` with tone instructions and writes `public/voice/<id>.mp3`. Only new or changed lines are generated (hash manifest). `npm run build` fails when a line has no current MP3. Needs `OPENAI_KEY` or `OPENAI_API_KEY` and `ffmpeg`; the key is never committed or shipped. No radio filter.
- Voice: standard German (Hochdeutsch), one warm friendly voice, kept consistent; chosen from samples at M6.

---

## 5. Assets

### Source: two Quaternius packs only (CC0, no attribution required)
- **Ultimate Animated Animal Pack** (July 2021, quaternius.com/packs/ultimateanimatedanimals.html): 12 animals, glTF included: Alpaca, Bull, Cow, Deer, Donkey, Fox, Horse, Horse_White, Husky, ShibaInu, Stag, Wolf. Used: ShibaInu, Husky, Fox, Deer, Stag, Alpaca, Donkey, Wolf, Horse (garden animal), Horse_White (unicorn base). Not used: Cow, Bull.
- **Animated Dinosaur Pack** (Dec 2018, quaternius.com/packs/animateddinosaurs.html): Apatosaurus, Parasaurolophus, Stegosaurus, Trex, Triceratops, Velociraptor. **FBX/OBJ/Blend only**: converted to GLB with the standalone FBX2glTF binary in `scripts/optimize-models.ts`; animation names and scale verified after conversion.
- The downloaded source packs live in `assets-src/` (gitignored). `npm run models` (`scripts/optimize-models.ts`) builds the compressed GLBs in `public/models/`, which are committed.
- **Unicorn**: `Horse_White` + procedural horn (cone mesh attached to the head bone in code), pastel tint, glitter-trail particles, scaled to pony size.
- No cat, pug, rabbit or dragon (not in these packs).
- Never use attack or death animations anywhere in the game.
- Style choice: stylised low-poly, consistent across all animals. Light estimation + contact shadows make them sit convincingly in AR.

### Asset manifest (`src/data/animals.json`)
Each animal defined by data, so models can be swapped without code changes:
```json
{
  "id": "fox",
  "nameDe": "Fuchs",
  "habitat": ["garden"],
  "model": "models/fox.glb",
  "heightM": 0.4,
  "animations": { "idle": "Idle", "walk": "Walk", "run": "Gallop", "happy": "Jump" },
  "sounds": ["audio/animals/fox_1.mp3", "audio/animals/fox_2.mp3"],
  "behaviour": { "skittish": true, "walkSpeed": 0.5, "runSpeed": 3.0, "fleeDistance": 3.0, "escapeSeconds": 100 },
  "points": 150,
  "voice": { "caught": "caught_fox", "escaped": "escaped_fox", "facts": ["fact_fox_1", "fact_fox_2", "fact_fox_3"] },
  "credits": "Quaternius, CC0",
  "rarity": "common",
  "movement": "ground"
}
```
The model is scaled so its height equals `heightM`. Rare creatures add `"rarity": "rare"`, per-mode scale (`"scaleIndoor"`, `"scaleGarden"`) and optional `"attachments"` (unicorn horn: bone name, offset, size, colour) and `"trail": "glitter"`.
`credits` feed an in-app credits screen (required for any CC-BY assets).

---

## 6. Repo structure

```
preychase/
├─ index.html
├─ dev/sim.html             (desktop simulation, §3)
├─ vite.config.ts           (base: './')
├─ package.json
├─ CLAUDE.md                (rulings for sessions working this repo)
├─ .github/workflows/pages.yml
├─ assets-src/              (downloaded source packs, gitignored)
├─ public/
│  ├─ models/               (*.glb, compressed)
│  ├─ audio/animals/
│  ├─ voice/                (generated MP3s, committed)
│  └─ tools/depth-test.html (device check page)
├─ scripts/
│  ├─ generate-voice.ts
│  ├─ voice-settings.ts
│  └─ optimize-models.ts    (gltf-transform + FBX2glTF pipeline)
└─ src/
   ├─ main.ts
   ├─ tuning.ts             (all tunables)
   ├─ xr/session.ts         (start/end, feature detection)
   ├─ xr/floor.ts           (hit-test calibration)
   ├─ xr/depth.ts           (CPU depth → texture, depth lookups)
   ├─ xr/light.ts           (light estimation)
   ├─ sim/                  (desktop simulation: virtual room, synthetic depth, fake hit-test)
   ├─ render/occlusionMaterial.ts
   ├─ render/depthOverlay.ts  (debug false-colour depth)
   ├─ render/shadows.ts
   ├─ game/game.ts          (loop, spawning, scoring)
   ├─ game/animal.ts        (entity, state machine, animation)
   ├─ game/floorMap.ts      (free/obstacle grid, paths)
   ├─ game/hiding.ts        (hiding-spot scoring)
   ├─ game/hints.ts         (audio cadence, edge arrow)
   ├─ game/catch.ts
   ├─ game/fallbackProps.ts
   ├─ audio/audio.ts        (unlock, voice queue, positional)
   ├─ audio/lines.json
   ├─ ui/overlay.ts         (DOM overlay HUD)
   ├─ ui/startScreen.ts
   ├─ ui/album.ts
   ├─ data/animals.json
   └─ store/progress.ts     (localStorage)
```

---

## 7. Build milestones

Each milestone ends with a test on the real S10 (via GitHub Pages or local HTTPS + USB). Don't start the next one until the current one works on device.

| # | Milestone | Done when |
|---|---|---|
| M0+M1 | Repo, Vite, TS, Pages workflow, depth-test page, model pipeline for the animal pack, AR session, floor calibration, one animated fox standing on the floor, light estimation, contact shadow, desktop sim page showing the same fox in a virtual room | Site live at `https://andyflury.github.io/preychase/`; depth test shows ✅ on S10; fox stands believably on the floor, idles, lit like the room |
| M2 | Depth occlusion with soft edges + debug depth overlay | Fox disappears convincingly behind sofa/table; edges soft |
| M3 | Floor scan + floor map, animal state machine: wander, hide (floor-map spot selection), restless, escape; synthetic depth in the sim | Fox stays on real free floor, never walks into walls, repeatedly finds spots hidden behind real furniture |
| M4 | Catching (tap + distance), points, flee on fast approach | Can catch; skittish animals flee if rushed |
| M5 | Hints: positional sounds, edge arrow | Child can find an out-of-view animal by sound alone |
| M6 | Voice: pick the voice from samples, lines.json, generation script, voice queue, intro/safety/catch/escape lines | All prompts spoken in German, no text needed |
| M7 | All 9 regular animals via manifest, indoor/garden modes, endless spawning, 2-animal cap | Full loop runs 15+ min without issues |
| M8 | Album + persistence + facts + credits screen | Album survives reload; facts play |
| M9 | Fallback mode (virtual props), Tab S3 test, perf tuning | Works on the Tab S3 without depth; S10 holds ≥ 30 fps |
| M10 | Rare creatures: dinosaur conversion pipeline, unlock logic, 6 baby dinosaurs with indoor/garden scales, unicorn (Horse_White + horn + glitter trail), golden album pages, rare voice lines | Unlocks after 5 catches; dinosaurs hide behind furniture indoors and peek over hedges in the garden; unicorn reads clearly as a unicorn |

---

## 8. Development & testing notes

- **On-device debugging**: Chrome remote debugging (USB, `chrome://inspect`) to see console and errors from the S10.
- **Local HTTPS**: `vite --host` with `@vitejs/plugin-basic-ssl`, or `adb reverse tcp:5173 tcp:5173` and open `localhost:5173` on the phone (localhost counts as secure).
- **Desktop**: `dev/sim.html` (§3) for all game logic; Immersive Web Emulator extension only for checking the WebXR session code paths.
- **Debug panel** (hidden, e.g. 5 taps on the score): fps, depth overlay, show hiding-spot candidates, spawn animal, reset album, tunables.
- Known pitfall: Google's official WebXR depth samples currently fail on the S10 (they compile WebGL 2 shaders on a WebGL 1 context). Don't use them as reference code as-is.

---

## 9. Out of scope for v1
- Multiplayer, accounts, server.
- GPS/outdoor street play, big animals (giraffe, elephant) — consider "giant mode" for garden later.
- Room meshing / persistent room maps.
- Live TTS at runtime.
- Non-Quaternius / paid assets (upgrade path exists via manifest).

## 10. Open items
- Pick the TTS voice (listen to 2–3 samples with a few lines) at M6.
