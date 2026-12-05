import { ICONS } from './icons.ts';

/** Shows the start screen in `root`: the play button when AR runs here, otherwise a message with a link to the desktop simulation. */
export function showStartScreen(root: HTMLElement, arSupported: boolean, simUrl: string, onPlay: () => void): void {
  root.replaceChildren();
  root.hidden = false;

  const title = document.createElement('h1');
  title.className = 'start-title';
  title.innerHTML = `<span class="start-paw">${ICONS.paw}</span>Prey Chase`;
  root.append(title);

  if (arSupported) {
    const play = document.createElement('button');
    play.className = 'start-play';
    play.innerHTML = `<span class="icon">${ICONS.play}</span><span>Spielen</span>`;
    play.addEventListener('click', onPlay);
    root.append(play);
    return;
  }

  const message = document.createElement('div');
  message.className = 'start-message';
  message.innerHTML = `<span class="icon">${ICONS.noAr}</span><p>Hier geht AR leider nicht.<br>Nimm das Handy!</p>`;
  const sim = document.createElement('a');
  sim.className = 'start-sim';
  sim.href = simUrl;
  sim.innerHTML = `<span class="icon">${ICONS.monitor}</span><span>Simulation</span>`;
  root.append(message, sim);
}

/** Shows a short message with an icon in place of the play button, e.g. when the AR session could not start. */
export function showStartError(root: HTMLElement, text: string): void {
  const message = document.createElement('div');
  message.className = 'start-message';
  message.innerHTML = `<span class="icon">${ICONS.noAr}</span>`;
  const p = document.createElement('p');
  p.textContent = text;
  message.append(p);
  root.append(message);
}
