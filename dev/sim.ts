import { startGame } from '../src/game/game.ts';
import { createSimWorld } from '../src/sim/simWorld.ts';
import '../src/ui/styles.css';

const hud = document.getElementById('hud')!;
const world = createSimWorld(document.body);
void world.ended.then(() => location.assign('../' + location.search));
await startGame(world, hud, new URL('../', location.href));
