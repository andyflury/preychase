# Prey Chase — Concept & Implementation Plan

AR browser game for a 7-year-old: virtual animals roam the real apartment or garden, hide behind real objects, and must be found and caught by tapping. Runs in Chrome on Android via WebXR. Hosted on GitHub Pages.

Status: M0–M3 done and checked on the S10. M4 built and checked on the S10 (catch, too-far cue, flee on rush all work) except one open issue, see §10. Depth sensing verified on the target device (Galaxy S10, Chrome): CPU-optimised depth, 160×90 depth map, readings from ~0.4 m. Repo: `andyflury/preychase` (public), site `https://andyflury.github.io/preychase/`.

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
- **Alert** — a skittish animal (manifest `behaviour.skittish`) stops and faces the player for 0.6 s when the player comes within 3 m faster than a normal walk, or taps it from too far (§4.6).
- **Flee** — after Alert, a skittish animal (fox, deer, stag; later unicorn, velociraptor) runs at its run speed to a hiding spot well away from the player (§4.6), then hides there and ignores rushing and too-far taps for 8 s, so a careful, slow approach can catch it. Not built yet: dogs (Shiba Inu, husky) tolerate approach and may walk toward the player if the player crouches (camera low); alpaca, donkey, wolf and large dinosaurs are calm and walk away slowly rather than flee; the wolf is friendly, curious, never threatening. Non-skittish animals ignore rushing for now.
- **Restless** — escape timer at ~70 %: faster movement, more frequent sounds, faint pulsing glow on the hint arrow.
- **Escape** — runs away out of view, fades out.
- **Caught** — stops, turns to face the player, plays its happy clip once, a star burst flies up from it, and it fades out (1.2 s in all); then the usual pause before the next animal.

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
- Points per catch (`game/scoring.ts`): the manifest's base points plus a time bonus of up to 50 % of the base when caught at once, falling linearly to nothing at the animal's escape time; rounded to tens. Fox (150 base, 80 s): 230 at once, 190 after 40 s, 150 at the end. A rarity bonus comes with the rare creatures (M10).
- "+N ★" pops up at the caught animal and flies to the star counter in the bottom-left corner (star icon and the session total, readable at arm's length). The total lasts for the session; it is kept with the album from M8.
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
- **Desktop simulation**: `dev/sim.html` runs the game without WebXR in a virtual flat with a free camera: a living room (sofa with free floor behind it, table, tall shelf against a wall, free-standing sideboard, armchair) and, through a doorway, a side room (wardrobe, chest). The room stands in for the camera image: it is drawn first and its depth buffer cleared, so it hides animals only through the depth map, as real objects do in AR. `sim/simDepth.ts` renders the room's planar depth into a 160×90 float target from a depth camera that is landscape and turned a quarter about the view axis when the view is portrait, reads it back asynchronously whenever the view has moved, and feeds it through the same depth source as device depth, with the matching `normDepthBufferFromNormView`. The depth map carries the view camera's projection and world matrix at render time, so the simulation's floor map comes only from its synthetic depth through the same path as on the device. The floor is y = 0 without calibration, the light is fixed, and a mouse click that doesn't drag is a tap. WASD walks at 0.7 m/s, slower than rushing an animal, and Shift+WASD runs at 1.8 m/s, faster than it. `?speed=n` multiplies the dt the game's frame callbacks get (timers, movement, animation), not the camera. `?depthLag=n` renders the depth from the pose n frames ago but reports it with the current pose, `?depthNoise=s` multiplies 4 × 4 pixel blocks by 1 ± up to s, and `?depthBias=b` multiplies all depth by 1 + b, to reproduce a phone's depth faults. `window.__sim` (turn, look, move, walkTo at a given speed, tap at a world point, tapScreen at a screen point, object, pose) drives the camera and reads object positions for scripted checks such as Playwright; game code never uses it. Game logic (floor map, hiding, behaviour, catching, hints) is developed and checked there; the S10 confirms the real AR parts.

---

## 4. Key technical design

### 4.1 AR session & floor
- On start, request `immersive-ar`. Check `session.enabledFeatures` for `depth-sensing` → set `occlusionMode = 'depth' | 'fallback'`.
- Floor calibration: hit-test from viewer; once a stable hit is held ~1 s, set `floorY`. Animals walk on `y = floorY`. Re-calibrate button in settings.
- Floor scan: after calibration the HUD shows a circular-arrow icon (the voice line "Dreh dich einmal langsam um" comes with M6) and the player turns once on the spot while the floor map (§4.3) fills. The floor map learns only while the camera is nearly still (§4.3), so the player has to turn slowly; a heading counts towards the scan only when a vote pass ran while facing it. The scan ends when these headings cover at least 300° (36 bins of 10°) and at least 4 m² of free floor is known, or after 40 game seconds with whatever is known (`SCAN` in `tuning.ts`). Then the first animal spawns. The floor map keeps learning for the rest of the game.
- Garden: same approach; accept minor ground unevenness. Optionally re-sample hit-test under each animal every ~0.5 s to follow slopes (stretch goal).

### 4.2 Depth occlusion (the core effect)
Chrome on Android gives **CPU-optimised** depth (S10: `luminance-alpha`, 160×90, landscape even when the phone is held in portrait). three.js's built-in XR depth handling covers only GPU depth, so the game reads the depth itself.
- **Conventions** (WebXR depth-sensing spec): normalized view coordinates have their origin at the top left of the view, x to the right, y downward. `normDepthBufferFromNormView` maps (x, y, 0, 1) in them to normalized depth-buffer coordinates, whose row 0 is the first row of the data. Depth values are the planar distance from the camera plane along the view axis, not the length of the ray. Raw 0 means no data.
- **Depth source** (`xr/depth.ts`): each XR frame, `frame.getDepthInformation(view)` for the first view. A map whose raw data matches the current one at 16 spread samples is the same image handed out again and changes nothing (not the texture, not the stored pose). A new map goes → metres (raw × `rawValueToMeters`; raw 0 and readings beyond 8 m become a far value of 1000 m that hides nothing) → 3×3 median on the CPU → one upload of a half-float single-channel texture (R16F, linear filtering). The median drops single spurious readings and fills single holes, keeps the edge between a near object and the surface behind it in place without inventing depths in between, and leaves the floor's depth gradient untouched, so the floor never reads nearer than an animal's feet.
- **World interface**: `world.occlusion` holds the shared uniforms: the depth texture, `normDepthBufferFromNormView` as a `Matrix4`, and a valid flag. The flag is false without depth sensing and when no depth map arrived for 0.25 s; occluded materials are then fully opaque. Game code applies occlusion the same way in AR and in the simulation.
- **Occlusion material** (`render/occlusionMaterial.ts`): `applyOcclusion` patches a material through `onBeforeCompile` and works on built-in, skinned and shader materials. The vertex shader passes the clip-space position on; per fragment, NDC → normalized view coordinates (y flipped) → depth-texture coordinates through the matrix, and clip w is the fragment's planar view depth. Four bilinear samples half a depth texel around the fragment each give `1 − smoothstep(real + 0.05, real + 0.05 + 0.12, fragmentDepth)`; their average multiplies alpha. Alpha is exactly 1 where all four samples lie behind the fragment, so an unhidden animal renders as before. Patched materials are transparent with depth writes unchanged. Every animal material and the contact shadow are patched.
- **Debug overlay**: with `?debug`, the "Tiefe" switch in the debug panel lays the depth map over the view in false colour (0.5 m and nearer red, through yellow, green and cyan, to 5 m and farther blue; no data magenta) through the same mapping, to check that it lines up with the real furniture.
- **Known limitation**: ARCore depth can miss a real surface and read the floor behind it (on the S10: a wooden table top seen from above). An animal behind or under such a surface stays visible.

### 4.3 Floor map & hiding-spot selection
The game has no room mesh. It builds a coarse 2D floor map from the depth data instead, and that map decides where animals may spawn, walk and hide. All numbers below are in `tuning.ts` (`FLOOR_MAP`, `HIDING`, `ESCAPE`, `SPAWN`, `BEHAVIOUR`, `MOVE`).

**Depth for game logic** (`world/depthPoints.ts`)
- `world.depthMap` is the CPU side of the depth source (§4.2), the same object in AR and in the simulation: the smoothed metres, the map size, `normDepthBufferFromNormView`, a version that grows with every new map, and the projection matrix and camera world matrix of the view the map was captured with (AR: the `XRView` of that frame; simulation: the view camera when the depth was rendered).
- `unprojectDepthPixel`: pixel centre → normalized view coordinates through the inverse of the affine `normDepthBufferFromNormView` → NDC → a ray of the captured view through the inverse projection, scaled so its planar depth equals the reading → world through the camera matrix. The rays per pixel are cached until the size, projection or `normDepthBufferFromNormView` change. Pixels without data give nothing. A test unprojects every pixel of a portrait view on a landscape buffer (quarter turn either way, and rows flipped) and checks that `realDepthAt` maps each point back to the same pixel.
- `realDepthAt`: projects a world point into the captured view (null when behind the camera or outside the view), maps it to the depth map with the same CPU twin the occlusion shader mirrors, and returns the reading at the nearest pixel together with the point's own planar depth. Real depth nearer than the point means something real stands in front of it.

**Floor map** (`game/floorMap.ts`, fed by `game/floorScan.ts`)
- A square grid on the floor plane, 10 cm cells, centred on the calibration point, radius 6 m indoors (12 m garden value, used from M7).
- Voting: at most every 0.1 game seconds, only on a new depth map, and only on a map that arrived after the camera had turned slower than 25°/s and moved slower than 0.3 m/s for 0.2 s. The device's depth image can lag the frame's pose by a few frames, so maps taken while turning would be unprojected with the wrong pose and smear walls across open floor. Every 5th pixel across and every 4th down is unprojected (about 740 points; the start pixel cycles so every pixel takes its turn).
- Point classes: a point within 3 cm + 1.5 cm per metre of distance of `floorY` and at most 3.5 m from the camera (garden 6 m), the same range as obstacles so no floor is marked where walls cannot be, votes floor. A point at least 15 cm above the floor (and at least 5 cm above that floor tolerance), at most 1.5 m above it and at most 3.5 m from the camera (garden 6 m) votes obstacle. Everything else is ignored.
- Cells: a pass's verdict for a cell is obstacle when at least a quarter of the cell's points voted obstacle (a wall's foot or a furniture side), else floor. Each cell keeps the number of passes that saw it and a running obstacle share of its verdicts (the first verdict sets it, each later one moves it 30 % of the way). Seen in fewer than 2 passes it is unknown; else obstacle from a share of 0.6, **contested** from 0.25, free below. A cell seen as floor twice and then once as obstacle is contested and free again after three floor passes; where a chair stood, the cell stops being an obstacle after two floor passes and is free after four. Nothing decays: what was seen stays until seen differently.
- Walkable: free and no obstacle cell within the animal's clearance (half its width + 8 cm). Unknown and contested cells are never walkable. The obstacle count within the clearance is kept per cell and updated only for cells that turn obstacle or stop being one. A table seen from above in one pass of three and as floor underneath in the other two stays contested. Floor the camera has not seen, such as the strip behind a sofa seen only from the front, stays unknown until the player has looked at it from another position.
- Paths: a Dijkstra flood over walkable cells, 8-connected without cutting corners, bounded by a path length, with integer costs (10 per edge, 14 per diagonal) in a bucket queue. Every decision picks among many destinations, so one flood gives reachability and path length for all candidates at once, and the chosen cell's path follows the flood's parents. String pulling then keeps, from each kept point, the farthest later cell centre reachable in a straight walkable line (grid traversal of the segment). The same traversal answers whether a line of sight crosses an obstacle cell. Random walkable cells in a ring around a point come from `sampleRing`.
- Pathfinding and hiding evaluation run only on decisions, never every frame, and a frame that decides does not vote.
- Fallback mode (§4.4, M9, not built yet): the map is to be filled from the virtual props and the hit-test floor points instead of depth.

**Hiding spots** (`game/hiding.ts`, decisions in `game/prey.ts`)
- Candidates: about 20 random walkable cells 1–3 m from the animal, plus the remembered cells that recently tested hidden (up to 8, for 120 game seconds), kept when the flood reaches them with a path of 0.5–4.5 m.
- Cover of a candidate from the player's current camera, tested at three heights from 0.15 m up to the animal's height: **hidden** when every probe inside the depth view reads real depth more than 0.15 m nearer than itself (score 3); **out of view** when no probe is inside the view (2); **blocked** when the floor-map line of sight from the camera crosses an obstacle cell (2); **visible** otherwise (0, plus 1.5 × the share of hidden probes). Each metre from the player adds 0.15, each metre of path subtracts 0.1, and spots nearer the player than 1.2 m are never chosen. The best score wins.

**Behaviour** (`game/behaviour.ts`: pure state machine on game time; `game/prey.ts`: where to go)
- **Wander**: walks of 0.5–2 m to reachable walkable cells, pauses of 1.5–4 s with idle, second idle, sniffing (head low) or eating clips; after 6–12 s it hides. If no hiding spot exists it keeps wandering.
- **Hide**: walks to the chosen spot and idles there. Every 2 s it checks its cover; plainly visible (no probe hidden, not out of view, line of sight free) with the player farther than 2.5 m sends it to a new spot. After 15–25 s at the spot it wanders again.
- **Restless** from 70 % of `escapeSeconds`: walks 1.5× faster, idles at 1.8× clip speed, hops every 2–4 s, and moves to a new hiding spot every 6–10 s.
- **Escape** at 100 %: runs at run speed to the reached cell (path up to 6 m) that scores best on out of the camera's view (+5), distance from the player (+1 per metre) and run length (+0.3 per metre), then fades out over 1 s through the material opacity.
- **Alert**, **Flee** and **Caught** (§2, §4.6): Alert stands and turns on the spot towards the player at up to 5 rad/s for 0.6 s; Flee runs at run speed and lands in Hide at the new spot (Restless past 70 % of `escapeSeconds`) with an 8 s cooldown on startles; Caught plays the happy clip for 0.7 s and fades out over 0.5 s. The escape timer keeps running through Alert and Flee.
- Movement follows the smoothed path exactly; the body turns towards the next waypoint at up to 5 rad/s and slows to 20 % while facing more than 90° away. Walk and run clips play at ground speed divided by the speed the clip shows at rate 1 (`clipSpeeds` in the manifest, measured from the feet of each model), clamped to 0.5–2×. Attack and death clips are never mapped. Tracks that hold their bone at its rest value (within 0.001) are dropped from the clips at load; the mixer blends missing tracks with the rest pose, so the poses are unchanged. While the animal is outside the camera's view its clips advance in 0.1 s steps.
- **Spawning**: on a walkable cell 1.5–6 m from the player that is out of the camera's view at every probe height; else any walkable cell; else 1.5 m in front of the player. After an escape or a catch the next animal spawns 5–10 s later.

**Debug** (`?debug`)
- Minimap (switch "Karte", on by default): top-down floor map, −z up: free green, obstacle red, contested orange, unknown clear; the player with heading, the animal, its remaining path and the last hiding candidates coloured by score from blue (low) to yellow (high); below it the behaviour state, the chosen spot's cover, the escape timer and whether the camera counts as still. It redraws at most every 0.5 s on a 180 × 180 canvas.
- "Punkte": dots at the world points of the last vote pass, coloured by class (floor green, obstacle red, ignored grey). While it is on, passes also run when the camera moves (classifying without voting), so the dots show whether points sit on the real floor and furniture when still and how they smear when turning.
- The panel shows the game's CPU time per frame, average and worst over 0.25 s, in total and per part: vote (voting passes), decide (behaviour and planning, spawning included), walk (keeping walkability current), anim (movement and clips), map (minimap).
- "Versetzen" (off by default): while on, a tap on the floor moves the animal to the nearest walkable cell (within 1 m), which counts as arriving at its current goal; while off, taps catch.
- The panel also shows the player speed with the distance to the animal, and the last tap's result (miss, blocked, too far or caught, with the distance; teleport).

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
All numbers are in `tuning.ts` (`CATCH`, `SCORE`, `PLAYER_SPEED`, `FLEE`, `CATCH_FX`, `HUD_FX`).
- **Hit test** (`game/catch.ts`): a tap (AR `select`, a click in the simulation) gives a ray from the eye. The hit volume is the animal's rest-pose bounding box at real size, grown by 30 % across and along the body and upward from the floor, turned with the animal; the ray is tested against it in the animal's own space. No per-bone test. The hit point is the middle of the ray's stretch through the volume, which stands for the body's depth along the ray. A ray that misses does nothing.
- **Verdict**: **blocked** when the depth map (`realDepthAt`) reads real depth more than 0.15 m nearer than the hit point, so nothing is caught through a wall or a sofa; else **caught** when the player's horizontal distance to the animal is at most 2.0 m; else **too far**. Blocked taps do nothing. Caught and fleeing animals can be caught; caught or gone ones cannot.
- **Caught**: the behaviour turns Caught (§2), the star burst (`render/sparkles.ts`: one `Points` object with 36 star sprites, updated only while it runs) starts at the animal, and the points pop and fly to the counter.
- **Too far**: a footsteps icon in a 96 px circle pops up just above the animal, bobs and fades within 1.2 s, and a skittish animal is startled (Alert, then Flee). The spoken "Näher ran!" comes with M6.
- **Player speed** (`game/playerSpeed.ts`): the camera's horizontal displacement across the last 0.5 s divided by that time, smoothed with a 0.3 s time constant. Displacement over a window cancels tracking jitter and the phone's sway; a single frame step faster than 5 m/s is a tracking jump and starts the window over. A player within 3 m moving faster than 1.1 m/s rushes the animal; a child walking normally (0.6–0.9 m/s) stays below that, rushing at 1.2 m/s and more goes over it within a second.
- **Flee spot** (`chooseFleeSpot` in `game/hiding.ts`, decided in `game/prey.ts`): 30 random cells reached within a 6 m path plus the remembered hidden cells, each with a path of at least 0.5 m, scored by the hiding cover score (§4.3) + 1 per metre from the player + 2 × the cosine between the run and the direction from the player to the animal − 0.1 per metre of path. The best spot at least the manifest's `fleeDistance` from the player wins, else the best of all. Without a reachable spot the animal stays and hides where it is.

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
   ├─ render/sparkles.ts    (catch star burst)
   ├─ world/world.ts        (the World interface both sessions implement)
   ├─ world/depthPoints.ts  (depth pixel → world point, real depth at a world point)
   ├─ game/game.ts          (loop, floor scan, spawning, scoring)
   ├─ game/animal.ts        (body: model, clips, path following, fade)
   ├─ game/behaviour.ts     (state machine)
   ├─ game/prey.ts          (where to wander, hide, escape and spawn)
   ├─ game/floorMap.ts      (free/obstacle grid, paths)
   ├─ game/floorScan.ts     (depth votes, heading coverage)
   ├─ game/hiding.ts        (hiding-spot scoring)
   ├─ game/hints.ts         (audio cadence, edge arrow)
   ├─ game/catch.ts         (tap hit volume and verdict)
   ├─ game/scoring.ts       (points per catch)
   ├─ game/playerSpeed.ts   (player speed from camera motion)
   ├─ game/fallbackProps.ts
   ├─ audio/audio.ts        (unlock, voice queue, positional)
   ├─ audio/lines.json
   ├─ ui/hud.ts             (DOM overlay HUD, debug panel)
   ├─ ui/minimap.ts         (debug floor-map view)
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
- Open M4 issue: on the S10 the fox was visible through a wall and a tap on it counted as a catch. Occlusion and the catch's blocked check both rely on live depth, so the wall was most likely missing from the depth data (plain walls are the hardest surface for S10 depth). Not yet known: whether the wall was plain white, and whether the fox stood behind the wall (next room) or inside it (a floor-map gap). Proposed fix, not yet approved: render floor-map obstacle cells as invisible depth-only slabs spanning the measured obstacle heights (walls floor to 1.5 m, table tops a thin slab) so known walls and furniture occlude and block catches where live depth fails.
