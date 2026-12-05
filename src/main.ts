import { AudioContext as SharedAudio } from 'three';
import { startGame } from './game/game.ts';
import { showStartError, showStartScreen } from './ui/startScreen.ts';
import './ui/styles.css';
import { isArSupported, startArWorld } from './xr/session.ts';

const start = document.getElementById('start')!;
const hud = document.getElementById('hud')!;
const assetRoot = new URL('./', location.href);
const simUrl = 'dev/sim.html' + location.search;

function showStart(arSupported: boolean): void {
  hud.hidden = true;
  hud.replaceChildren();
  showStartScreen(start, arSupported, simUrl, play);
}

function play(): void {
  // Unlocks three's shared native AudioContext inside this tap.
  void (SharedAudio.getContext() as unknown as globalThis.AudioContext).resume();
  const world = startArWorld(hud);
  start.hidden = true;
  hud.hidden = false;
  world
    .then(async (w) => {
      void w.ended.then(() => showStart(true));
      await startGame(w, hud, assetRoot).catch((error: unknown) => {
        w.end();
        throw error;
      });
    })
    .catch((error: unknown) => {
      console.error(error);
      showStart(true);
      showStartError(start, 'AR startet gerade nicht.');
    });
}

showStart(await isArSupported());
