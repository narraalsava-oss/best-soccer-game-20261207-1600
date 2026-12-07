// GARUDA STREET CUP — game.js
// One clear job: the shell around the match. Screens (title, team select,
// cup ladder, match, result), the fixed-timestep loop, pause, the touch
// buttons, and the deterministic screenshot states (?shot=...) the maker
// uses to photograph the game. The match itself lives in match.js.

import { VIEW_W, VIEW_H, TEAMS, LADDER, DT } from './config.js';
import { makeRng, hashString } from './random.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';
import { Match } from './match.js';
import { Renderer } from './render.js';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = new Input(canvas);
    this.sound = new SoundBank();
    this.input.onFirstGesture = () => this.sound.unlock();
    this.renderer = new Renderer();
    this.screen = 'title'; // title | select | ladder | match | result
    this.selectedTeamIdx = 0;
    this.ladderIdx = 0;
    this.ladderResults = [null, null, null, null];
    this.match = null;
    this.lastResult = null;
    this.champion = false;
    this.paused = false;
    this.time = 0;
    this.shake = 0;
    this.shotMode = null;
    this.touchShoot = false;
    this.touchButtons = [];
    this.isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.advanceCd = 0;

    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    const seed = Number(params.get('seed') || 1);
    if (shot) this.setupShot(shot, seed);

    // Touch buttons: hold SHOOT to charge, tap PASS / SLIDE.
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * VIEW_W;
      const y = (e.clientY - r.top) / r.height * VIEW_H;
      for (const b of this.touchButtons) {
        if (Math.hypot(x - b.x, y - b.y) < b.r) {
          if (b.key === ' ') this.touchShoot = true;
          else this.input.tap(b.key);
          e.preventDefault();
          return;
        }
      }
      // Clicks advance menus (keyboard Enter does the same).
      if (this.screen === 'title') this.toSelect();
      else if (this.screen === 'ladder') this.startRound();
      else if (this.screen === 'result') this.afterResult();
    });
    canvas.addEventListener('pointerup', (e) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * VIEW_W;
      const y = (e.clientY - r.top) / r.height * VIEW_H;
      for (const b of this.touchButtons) {
        if (b.key === ' ' && Math.hypot(x - b.x, y - b.y) < b.r + 40) {
          this.touchShoot = false;
        }
      }
    });
  }

  get homeTeam() {
    return TEAMS[this.selectedTeamIdx];
  }

  get ladder() {
    return LADDER;
  }

  toSelect() {
    this.screen = 'select';
    this.sound.click();
  }

  startRound() {
    const rung = LADDER[this.ladderIdx];
    const seed = hashString(`${this.homeTeam.id}|${rung.opp}|${this.ladderIdx}`);
    const rng = makeRng(seed);
    const awayTeam = { id: rung.opp, name: rung.opp, short: rung.oppShort, color: rung.oppColor, trim: '#ffffff', pace: 1, power: 1, stamina: 1, trait: rung.trait };
    this.match = new Match(rng, this.homeTeam, awayTeam, rung.skill, this.sound, (result) => {
      this.lastResult = result;
      this.ladderResults[this.ladderIdx] = result.winner === 'home' ? 'W' : 'L';
      if (result.winner === 'home' && this.ladderIdx === LADDER.length - 1) this.champion = true;
      this.screen = 'result';
    });
    this.screen = 'match';
    this.paused = false;
    this.sound.whistle(1);
  }

  afterResult() {
    if (this.champion) {
      this.screen = 'title';
      this.champion = false;
      this.ladderIdx = 0;
      this.ladderResults = [null, null, null, null];
      return;
    }
    if (this.lastResult && this.lastResult.winner === 'home') {
      this.ladderIdx = Math.min(this.ladderIdx + 1, LADDER.length - 1);
    }
    this.screen = 'ladder';
    this.sound.click();
  }

  // One fixed step of the whole game.
  step() {
    this.time += DT;
    if (this.advanceCd > 0) this.advanceCd -= DT;
    if (this.shotMode) return; // frozen frame for the screenshot
    if (this.screen === 'title') {
      if (this.input.pressed('enter')) this.toSelect();
    } else if (this.screen === 'select') {
      if (this.input.pressed('arrowleft', 'a')) {
        this.selectedTeamIdx = (this.selectedTeamIdx + TEAMS.length - 1) % TEAMS.length;
        this.sound.click();
      }
      if (this.input.pressed('arrowright', 'd')) {
        this.selectedTeamIdx = (this.selectedTeamIdx + 1) % TEAMS.length;
        this.sound.click();
      }
      if (this.input.pressed('enter')) {
        this.screen = 'ladder';
        this.sound.click();
      }
    } else if (this.screen === 'ladder') {
      if (this.input.pressed('enter')) this.startRound();
    } else if (this.screen === 'match' && this.match) {
      if (this.input.pressed('p')) {
        this.paused = !this.paused;
        this.sound.click();
      }
      if (!this.paused) {
        // Touch shoot counts as holding Space.
        const shootHeld = this.input.down(' ', 'j') || this.touchShoot;
        const fakeInput = {
          moveVector: () => this.input.moveVector(),
          down: (...names) => names.includes(' ') || names.includes('j') ? shootHeld : this.input.down(...names),
          pressed: (...names) => this.input.pressed(...names),
        };
        this.match.step(fakeInput);
        this.shake = Math.max(0, this.match.goalFlash);
      }
    } else if (this.screen === 'result') {
      if (this.input.pressed('enter')) this.afterResult();
    }
    if (this.input.pressed('m')) this.sound.enabled = !this.sound.enabled;
  }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    this.renderer.draw(ctx, this, this.time);
    if (this.screen === 'match' && this.paused) {
      ctx.fillStyle = 'rgba(5,8,20,0.66)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.textAlign = 'center';
      ctx.font = 'bold 56px "Arial Black", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
      ctx.font = '18px "Segoe UI", sans-serif';
      ctx.fillText('Press P to resume', VIEW_W / 2, VIEW_H / 2 + 34);
    }
    if (this.isTouch && this.screen === 'match' && this.match) this.drawTouchButtons(ctx);
    if (this.champion && this.screen === 'result') {
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px "Arial Black", sans-serif';
      ctx.fillStyle = '#ffd23e';
      ctx.fillText('🏆 CHAMPIONS OF THE GARUDA STREET CUP! 🏆', VIEW_W / 2, 96);
    }
  }

  drawTouchButtons(ctx) {
    const btns = [
      { key: ' ', label: 'SHOOT', x: VIEW_W - 90, y: VIEW_H - 120, r: 52 },
      { key: 'k', label: 'PASS', x: VIEW_W - 190, y: VIEW_H - 84, r: 40 },
      { key: 'l', label: 'SLIDE', x: VIEW_W - 90, y: VIEW_H - 220, r: 40 },
    ];
    this.touchButtons = btns;
    for (const b of btns) {
      ctx.fillStyle = b.key === ' ' && this.touchShoot ? 'rgba(255,210,62,0.85)' : 'rgba(8,12,28,0.6)';
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, b.x, b.y);
    }
  }

  // Deterministic states for screenshots (?shot=...&seed=...). The game is
  // frozen on these frames so the photo is exactly what the maker staged.
  setupShot(shot, seed) {
    this.shotMode = shot;
    const rng = makeRng(hashString(`shot-${shot}-${seed}`));
    if (shot === 'menu') {
      this.screen = 'title';
    } else if (shot === 'select') {
      this.screen = 'select';
      this.selectedTeamIdx = 0;
    } else if (shot === 'ladder') {
      this.screen = 'ladder';
      this.ladderIdx = 2;
      this.ladderResults = ['W', 'W', null, null];
    } else if (shot === 'play' || shot === 'goal' || shot === 'end') {
      this.selectedTeamIdx = 0;
      this.ladderIdx = 1;
      this.ladderResults = ['W', null, null, null];
      const rung = LADDER[1];
      const awayTeam = { id: rung.opp, name: rung.opp, short: rung.oppShort, color: rung.oppColor, trim: '#ffffff', pace: 1, power: 1, stamina: 1, trait: rung.trait };
      this.match = new Match(rng, TEAMS[0], awayTeam, rung.skill, this.sound, () => {});
      this.screen = shot === 'end' ? 'result' : 'match';
      const m = this.match;
      if (shot === 'play') {
        // Mid-match: 1-0 up, 1:23 left, striker charging a shot at the edge
        // of the box, keeper set, a defender sliding in late.
        m.score.home = 1;
        m.clock = 83;
        const cy = 96 + 528 / 2;
        m.ball.x = 96 + 1088 - 300;
        m.ball.y = cy - 46;
        m.ball.vx = 60; m.ball.vy = 0;
        const me = m.controlled;
        me.x = m.ball.x - 26; me.y = m.ball.y + 8;
        me.face = 0; me.vx = 220; me.vy = -20;
        m.charging = true;
        m.charge = 0.72;
        const mate = m.players[2];
        mate.x = m.ball.x - 180; mate.y = cy + 130;
        const foe = m.players[4];
        foe.x = m.ball.x - 90; foe.y = cy + 60;
        foe.vx = 300; foe.vy = -120;
        const foe2 = m.players[5];
        foe2.x = m.ball.x + 120; foe2.y = cy - 120;
        const keeper = m.players[3];
        keeper.x = 96 + 1088 - 44; keeper.y = cy - 20;
      } else if (shot === 'goal') {
        // The moment after a goal: GOOOL banner, confetti, 2-1.
        m.score.home = 1; m.score.away = 1;
        m.clock = 41;
        m.goal('home'); // scores the second: 2-1
        m.phaseT = 0.5;
        const cy = 96 + 528 / 2;
        m.ball.x = 96 + 1088 + 12;
        m.ball.y = cy - 10;
      } else if (shot === 'end') {
        // Full-time result: 3-1 win, semi-final.
        m.score.home = 3; m.score.away = 1;
        m.clock = 0;
        m.phase = 'end';
        this.lastResult = {
          home: 3, away: 1, winner: 'home', goldenGoal: false,
          stats: { shots: { home: 9, away: 6 }, onTarget: { home: 5, away: 3 }, saves: { home: 2, away: 2 }, possession: { home: 74, away: 52 } },
        };
      }
    }
  }

  // Playtest hook: the browser (and the maker's tests) read live state here.
  state() {
    const m = this.match;
    return {
      screen: this.screen,
      paused: this.paused,
      time: this.time,
      score: m ? { ...m.score } : null,
      clock: m ? m.clock : null,
      phase: m ? m.phase : null,
      goldenGoal: m ? m.goldenGoal : false,
      charging: m ? m.charging : false,
      charge: m ? m.charge : 0,
      ball: m ? { x: m.ball.x, y: m.ball.y, vx: m.ball.vx, vy: m.ball.vy } : null,
      controlled: m && m.controlled ? { x: m.controlled.x, y: m.controlled.y, stamina: m.controlled.stamina } : null,
      players: m ? m.players.map((p) => ({ team: p.team, role: p.role, x: p.x, y: p.y })) : [],
      stats: m ? m.stats : null,
    };
  }

  // Fixed-timestep loop. Logic advances in DT steps; rendering follows.
  run() {
    let acc = 0;
    let last = performance.now();
    const frame = (now) => {
      let elapsed = (now - last) / 1000;
      last = now;
      if (elapsed > 0.25) elapsed = 0.25;
      acc += elapsed;
      let steps = 0;
      while (acc >= DT && steps < 5) {
        this.step();
        acc -= DT;
        steps++;
      }
      if (steps === 5) acc = 0;
      this.draw();
      // Only clear the frame's edge-triggered presses after a frame that
      // actually stepped the game. At high frame rates some frames run no
      // step (acc < DT); clearing there would swallow a quick tap — the
      // press must survive until a step can read it.
      if (steps > 0) this.input.endFrame();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}
