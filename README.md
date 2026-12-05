# Prey Chase

**Play it: <https://andyflury.github.io/preychase/>**

An AR browser game for a 7-year-old: virtual animals stand on the real floor of the apartment or garden. It runs in Chrome on Android through WebXR `immersive-ar`. Today the game calibrates the floor by hit-test and sets an idling fox on it 1.5 m in front of the player, lit by the session's light estimate and grounded by a soft contact shadow. The full concept and milestone plan is `PREY-CHASE-PLAN.md`.

## Run

```
npm install
npm run dev
```

Open `http://localhost:5173` on the phone (for example through `adb reverse tcp:5173 tcp:5173`, as localhost counts as secure) and tap Spielen, then point the phone at the floor until the ring fills. A browser without `immersive-ar` shows a link to the desktop simulation instead. Every push to `main` builds the site and deploys it to GitHub Pages (`.github/workflows/pages.yml`).

## Pages for checking

- `/dev/sim.html` runs the same game in a virtual room on the desktop: drag to look, WASD or arrow keys to walk. The floor is y = 0 and the light is fixed.
- `/tools/depth-test.html` checks whether the phone provides WebXR depth data.
- `?debug` on either game page shows fps, the granted depth sensing (usage, format, map size), light estimation and the calibrated floor height.

Every tunable number is in `src/tuning.ts`.

## Models

The animals come from the Quaternius Ultimate Animated Animals pack (CC0). `npm run models` reads `assets-src/ultimate-animated-animals.zip` (not in the repository), leaves out the attack and death clips, compresses each used animal with meshopt and writes `public/models/<id>.glb`, printing triangles, rest-pose height and clip names per model. `src/data/animals.json` maps each animal to its model, real height and clips.

## Build and test

`npm test` runs the unit tests and checks the animal manifest against the GLBs. `npm run build` typechecks, runs the tests and writes the static site to `dist/`.
