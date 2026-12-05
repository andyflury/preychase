# Prey Chase — rulings

`PREY-CHASE-PLAN.md` is the concept and milestone plan. These rules bind every change.

## Player
- The player is a 7-year-old who cannot read well: every button has an icon, every important message is spoken in German, touch targets are at least 64 px, at most 3 buttons on screen in AR.
- The child's name appears nowhere in the repo, the voice lines or the UI. The repo is public.
- Animals are friendly. Never play attack or death animations, never use scary roars.

## Assets
- Models come only from the two Quaternius CC0 packs (Ultimate Animated Animals, Animated Dinosaurs). Source packs live in `assets-src/` (gitignored); `npm run models` builds `public/models/`.
- Animal sounds are CC0 only, each with its source URL in the credits.
- API keys are read from the environment and never committed or shipped.

## Code
- Same conventions as `~/starfury`: Vite + TypeScript, no UI framework, `base: './'`, vitest, all tunables in `src/tuning.ts`, Node scripts in `.ts` run directly by Node 24.
- `npm run build` = typecheck + tests + vite build, and must pass before every commit.
- Game logic reaches the world only through the session interface that both the WebXR session and the desktop simulation (`dev/sim.html`) implement. No game code checks which one it runs in.
- The AR renderer runs without MSAA and asks light estimation for the light probe only, never a reflection cube map: either one makes the S10 view lag behind the phone's movement. Any new per-frame cost is checked on the S10 with `?debug` before it ships.
- Comments state what the code does and the constraint it enforces, never history or reasoning.

## Docs
- Markdown paragraphs are single lines (no hard wraps). Docs describe the current state only.
