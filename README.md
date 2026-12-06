# Prey Chase

**Play it: <https://andyflury.github.io/preychase/>**

An AR browser game for a 7-year-old: virtual animals stand on the real floor of the apartment or garden. It runs in Chrome on Android through WebXR `immersive-ar`. Today the game calibrates the floor by hit-test, then the player turns once on the spot while the game builds a floor map from the phone's depth sensing. A fox appears out of view on free floor, wanders, hides behind real furniture, turns restless, runs off and fades out when nobody finds it, and comes back a few seconds later. Tapping it from within 2 m catches it: it jumps for joy in a burst of stars, and its points fly to the star counter in the bottom-left corner. Tapped from farther away, a footsteps icon asks the player to come closer and the fox runs off to a new hiding spot; it does the same when the player rushes towards it. It is lit by the session's light estimate and grounded by a soft contact shadow; real objects nearer than the fox hide it with soft edges, and it cannot be caught through them. The full concept and milestone plan is `PREY-CHASE-PLAN.md`.

## Run

```
npm install
npm run dev
```

Open `http://localhost:5173` on the phone (for example through `adb reverse tcp:5173 tcp:5173`, as localhost counts as secure) and tap Spielen, point the phone at the floor until the ring fills, then turn once on the spot while the circular-arrow icon shows. A browser without `immersive-ar` shows a link to the desktop simulation instead. Every push to `main` builds the site and deploys it to GitHub Pages (`.github/workflows/pages.yml`).

## Pages for checking

- `/dev/sim.html` runs the same game in a virtual flat on the desktop: drag to look, WASD or arrow keys to walk (0.7 m/s, too slow to startle the fox), with Shift to run (1.8 m/s, fast enough to startle it), click the fox to catch it. A living room with sofa (free floor behind it), table, shelf, sideboard and armchair opens through a doorway into a side room. The floor is y = 0 and the light is fixed. The flat hides the fox through a depth map rendered from it, and the floor map is built from that depth map, the same way as on the phone. The floor scan starts at once: turn a full circle slowly (the map learns only while the view turns slower than 25° per second). Floor behind furniture becomes walkable only after the camera has seen it, so walk around to open up hiding spots behind the sofa.
- `?speed=4` in the simulation runs the game's clock four times as fast (timers, movement, animation), for checking the escape timer. `?depthLag=6`, `?depthNoise=0.06` and `?depthBias=-0.05` add a phone's depth faults: a pose lag in frames, blockwise noise and a bias. `window.__sim` turns, points, moves and walks the camera at a given speed, taps a world point or a screen point and reads object positions, for scripted checks with Playwright. Since `?speed` speeds up only the game's clock, the player's speed reads `speed` times slower; check the flee at `?speed=1`.
- `/tools/depth-test.html` checks whether the phone provides WebXR depth data.
- `?debug` on either game page shows fps with the average and worst frame time, the depth source (usage, format, map size, "(none)" while no current depth map exists), light estimation, the calibrated floor height and the game's own CPU time per frame, in total and per part (vote, decide, walk, anim, map). The "Tiefe" switch lays the depth map over the view in false colour (0.5 m and nearer red, through yellow, green and cyan, to 5 m and farther blue; no data magenta) to check that it lines up with the real furniture. "Punkte" shows the points of the last floor-map vote as dots (floor green, obstacle red, ignored grey), also while turning. "Karte" shows or hides the minimap: the floor map from above (free green, obstacle red, contested orange, unknown clear) with the player, the fox, its path, the last hiding candidates (blue low score, yellow high) and the fox's state, its spot's cover, the escape timer and whether the camera counts as still; during the scan it shows the mapped angle and the known free area. While the "Versetzen" switch is on, a tap on the floor (a click in the simulation) puts the fox on the nearest walkable cell, facing the player, and its behaviour carries on from there; while it is off, taps catch. The panel also shows the player's speed and distance to the fox and the last tap's result (miss, blocked, too far or caught, with the distance).

Every tunable number is in `src/tuning.ts`.

## Models

The animals come from the Quaternius Ultimate Animated Animals pack (CC0). `npm run models` reads `assets-src/ultimate-animated-animals.zip` (not in the repository), leaves out the attack and death clips, compresses each used animal with meshopt and writes `public/models/<id>.glb`, printing triangles, rest-pose height and clip names per model. `src/data/animals.json` maps each animal to its model, real height and clips.

## Build and test

`npm test` runs the unit tests and checks the animal manifest against the GLBs. `npm run build` typechecks, runs the tests and writes the static site to `dist/`.
