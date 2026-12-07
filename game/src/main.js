// GARUDA STREET CUP — main.js
// One clear job: boot the game. Size the canvas to the window, build the
// Game, expose it for playtesting (window.__game), and start the loop.

import { Game } from './game.js';
import { VIEW_W, VIEW_H } from './config.js';

const canvas = document.getElementById('game');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}

window.addEventListener('resize', fitCanvas);
fitCanvas();

const game = new Game(canvas);
window.__game = game;
game.run();
