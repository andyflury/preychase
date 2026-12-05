# Prey Chase

**Play it: <https://andyflury.github.io/preychase/>**

An AR browser game for a 7-year-old: virtual animals stand on the real floor of the apartment or garden. It runs in Chrome on Android through WebXR `immersive-ar`. Today the game calibrates the floor by hit-test and sets an idling fox on it 1.5 m in front of the player, lit by the session's light estimate and grounded by a soft contact shadow. Real objects nearer than the fox hide it through the phone's depth sensing, with soft edges. The full concept and milestone plan is `PREY-CHASE-PLAN.md`.

## Run

```
npm install
npm run dev
```

Open `http://localhost:5173` on the phone (for example through `adb reverse tcp:5173 tcp:5173`, as localhost counts as secure) and tap Spielen, then point the phone at the floor until the ring fills. A browser without `immersive-ar` shows a link to the desktop simulation instead. Every push to `main` builds the site and deploys it to GitHub Pages (`.github/workflows/pages.yml`).

## Pages for checking

- `/dev/sim.html` runs the same game in a virtual room on the desktop: drag to look, WASD or arrow keys to walk. The floor is y = 0 and the light is fixed. The room hides the fox through a depth map rendered from it, the same way real furniture does on the phone; there is free floor behind the sofa.
- `/tools/depth-test.html` checks whether the phone provides WebXR depth data.
- `?debug` on either game page shows fps with the average and worst frame time, the depth source (usage, format, map size, "(none)" while no current depth map exists), light estimation and the calibrated floor height. The "Tiefe" switch lays the depth map over the view in false colour (near red, far blue, no data clear) to check that it lines up with the real furniture. A tap on the floor (a click in the simulation) moves the fox there, facing the player, for example behind the sofa.

Every tunable number is in `src/tuning.ts`.

## Models

The animals come from the Quaternius Ultimate Animated Animals pack (CC0). `npm run models` reads `assets-src/ultimate-animated-animals.zip` (not in the repository), leaves out the attack and death clips, compresses each used animal with meshopt and writes `public/models/<id>.glb`, printing triangles, rest-pose height and clip names per model. `src/data/animals.json` maps each animal to its model, real height and clips.

## Build and test

`npm test` runs the unit tests and checks the animal manifest against the GLBs. `npm run build` typechecks, runs the tests and writes the static site to `dist/`.
