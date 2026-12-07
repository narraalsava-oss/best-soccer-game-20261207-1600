// GARUDA STREET CUP — render.js
// One clear job: draw everything. The pitch, the night stands and crowd, the
// players (procedural, with legs and lean), the ball with its shadow and
// trail, the goal juice, the HUD, and every menu screen. No images are
// loaded: all art is drawn in code, so the game works fully offline.

import { VIEW_W, VIEW_H, PITCH, COLORS, TEAMS, LADDER, PLAYER, BALL } from './config.js';
import { makeRng } from './random.js';
import { PHASE } from './match.js';

const FONT = '"Arial Black", "Segoe UI", sans-serif';
const BODY_FONT = '"Segoe UI", Arial, sans-serif';

export class Renderer {
  constructor() {
    // The crowd is seeded once: the same faces every load. Kept to the
    // middle band so it never collides with the HUD text at either end.
    const rng = makeRng(20261207);
    this.crowd = [];
    for (let i = 0; i < 170; i++) {
      this.crowd.push({
        x: 350 + rng() * (VIEW_W - 700),
        y: 14 + rng() * 62,
        c: ['#ffd23e', '#e23b3b', '#2f7de1', '#1fae6b', '#ffffff', '#ff8c1a'][Math.floor(rng() * 6)],
        ph: rng() * Math.PI * 2,
        amp: 1 + rng() * 2,
      });
    }
    this.shakeX = 0;
    this.shakeY = 0;
  }

  draw(ctx, game, time) {
    ctx.save();
    // Screen shake on goals and big tackles.
    if (game.shake > 0) {
      const s = game.shake * 14;
      this.shakeX = (Math.random() * 2 - 1) * s;
      this.shakeY = (Math.random() * 2 - 1) * s;
      ctx.translate(this.shakeX, this.shakeY);
    }
    ctx.fillStyle = COLORS.night;
    ctx.fillRect(-20, -20, VIEW_W + 40, VIEW_H + 40);
    this.drawStands(ctx, time);
    if (game.screen === 'match' || game.screen === 'result') {
      this.drawPitch(ctx, game);
      if (game.match) this.drawMatch(ctx, game, time);
      if (game.screen === 'result') this.drawResult(ctx, game, time);
    } else if (game.screen === 'title') {
      this.drawTitle(ctx, game, time);
    } else if (game.screen === 'select') {
      this.drawSelect(ctx, game, time);
    } else if (game.screen === 'ladder') {
      this.drawLadder(ctx, game, time);
    }
    ctx.restore();
  }

  // --- the night stands ---

  drawStands(ctx, time) {
    ctx.fillStyle = COLORS.stand;
    ctx.fillRect(0, 0, VIEW_W, 88);
    ctx.fillRect(0, VIEW_H - 8, VIEW_W, 8);
    // Floodlight glow.
    const g = ctx.createRadialGradient(VIEW_W / 2, 40, 40, VIEW_W / 2, 40, 700);
    g.addColorStop(0, COLORS.flood);
    g.addColorStop(1, 'rgba(255,244,180,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, 88);
    // The crowd: dots that bounce in a wave.
    for (const d of this.crowd) {
      const bounce = Math.sin(time * 2.2 + d.x * 0.02 + d.ph) * d.amp;
      ctx.fillStyle = d.c;
      ctx.beginPath();
      ctx.arc(d.x, d.y + bounce * 0.4, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Floodlight poles on the sides.
    for (const x of [28, VIEW_W - 28]) {
      ctx.fillStyle = '#3a3f5c';
      ctx.fillRect(x - 4, 96, 8, 120);
      ctx.fillStyle = '#fff6c0';
      ctx.beginPath();
      ctx.arc(x, 92, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- the pitch ---

  drawPitch(ctx, game) {
    // Striped grass.
    const stripes = 12;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? COLORS.grassA : COLORS.grassB;
      ctx.fillRect(PITCH.x + (PITCH.w / stripes) * i, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
    }
    // Chalk lines.
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = PITCH.lineWidth;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    ctx.beginPath();
    ctx.moveTo(PITCH.x + PITCH.w / 2, PITCH.y);
    ctx.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 74, 0, Math.PI * 2);
    ctx.stroke();
    // Penalty boxes.
    for (const left of [true, false]) {
      const bx = left ? PITCH.x : PITCH.x + PITCH.w - 150;
      ctx.strokeRect(bx, PITCH.y + PITCH.h / 2 - 118, 150, 236);
      const gx = left ? PITCH.x : PITCH.x + PITCH.w - 64;
      ctx.strokeRect(gx, PITCH.y + PITCH.h / 2 - 62, 64, 124);
      // Penalty spot.
      ctx.fillStyle = COLORS.line;
      ctx.beginPath();
      ctx.arc(left ? PITCH.x + 104 : PITCH.x + PITCH.w - 104, PITCH.y + PITCH.h / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Corner arcs.
    for (const [cx, cy, a0] of [
      [PITCH.x, PITCH.y, 0], [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2],
      [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI], [PITCH.x, PITCH.y + PITCH.h, -Math.PI / 2],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 18, a0, a0 + Math.PI / 2);
      ctx.stroke();
    }
    this.drawGoals(ctx, game);
  }

  drawGoals(ctx, game) {
    const gy0 = PITCH.y + PITCH.h / 2 - PITCH.goalMouth / 2;
    const gy1 = PITCH.y + PITCH.h / 2 + PITCH.goalMouth / 2;
    const ripple = game.match ? game.match.netRipple : 0;
    for (const left of [true, false]) {
      const gx = left ? PITCH.x : PITCH.x + PITCH.w;
      const nx = left ? gx - PITCH.goalDepth : gx;
      const bulge = ripple * 10 * (left ? -1 : 1);
      // Net: translucent panel with a grid.
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(Math.min(nx, gx) + (left ? bulge : 0), gy0, PITCH.goalDepth, PITCH.goalMouth);
      ctx.strokeStyle = COLORS.net;
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const y = gy0 + (PITCH.goalMouth / 4) * i;
        ctx.beginPath(); ctx.moveTo(nx + bulge, y); ctx.lineTo(gx, y); ctx.stroke();
      }
      for (let i = 0; i <= 3; i++) {
        const x = nx + (PITCH.goalDepth / 3) * i + (i === 0 ? bulge : 0);
        ctx.beginPath(); ctx.moveTo(x, gy0); ctx.lineTo(x, gy1); ctx.stroke();
      }
      // Posts.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(gx - 3, gy0 - 4, 6, 10);
      ctx.fillRect(gx - 3, gy1 - 6, 6, 10);
    }
  }

  // --- the match ---

  drawMatch(ctx, game, time) {
    const m = game.match;
    // Ball trail on hard shots.
    const ballSpeed = Math.hypot(m.ball.vx, m.ball.vy);
    if (ballSpeed > 620) {
      for (let i = 1; i <= 5; i++) {
        const t = i * 0.016;
        ctx.fillStyle = `rgba(255,255,255,${0.22 - i * 0.04})`;
        ctx.beginPath();
        ctx.arc(m.ball.x - m.ball.vx * t, m.ball.y - m.ball.vy * t, BALL.r * (1 - i * 0.12), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const p of m.players) this.drawPlayer(ctx, game, p, time);
    this.drawBall(ctx, m);
    // Confetti.
    for (const c of m.confetti) {
      ctx.fillStyle = c.color;
      ctx.fillRect(c.x - c.size / 2, c.y - c.size / 2, c.size, c.size * 0.6);
    }
    this.drawHud(ctx, game, time);
    if (m.phase === PHASE.GOAL) this.drawGoalBanner(ctx, game, time);
    if (m.goldenGoal && m.phase === 'play') this.drawGoldenGoalTag(ctx, time);
    this.drawControlsStrip(ctx, game);
  }

  drawPlayer(ctx, game, p, time) {
    const m = game.match;
    const team = p.team === 'home' ? m.homeTeam : m.awayTeam;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + PLAYER.r * 0.8, PLAYER.r * 0.9, PLAYER.r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    // Control ring + marker on the player you drive.
    if (game.screen === 'match' && p === m.controlled && m.phase === 'play') {
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.r + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = COLORS.gold;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER.r - 16);
      ctx.lineTo(p.x - 7, p.y - PLAYER.r - 26);
      ctx.lineTo(p.x + 7, p.y - PLAYER.r - 26);
      ctx.closePath();
      ctx.fill();
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.lean * 0.6);
    if (p.down) ctx.rotate(0.5); // flat on the ground after a missed slide
    // Legs: two feet alternating with stride frequency tied to speed.
    const stride = Math.sin(p.runPhase) * Math.min(1, p.speed / 200) * 7;
    const lx = Math.cos(p.face) * stride;
    const ly = Math.sin(p.face) * stride;
    ctx.strokeStyle = '#1c1c1c';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-lx * 0.5, -ly * 0.5); ctx.lineTo(lx, ly); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(lx * 0.5, ly * 0.5); ctx.lineTo(-lx, -ly); ctx.stroke();
    // Body: shirt circle with trim ring.
    ctx.fillStyle = team.color;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER.r - 1.5, 0, Math.PI * 2);
    ctx.stroke();
    // Head.
    ctx.fillStyle = '#f2c89b';
    ctx.beginPath();
    ctx.arc(Math.cos(p.face) * 4, Math.sin(p.face) * 4 - 2, 6.5, 0, Math.PI * 2);
    ctx.fill();
    // Shirt number.
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 11px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), 0, 1);
    // Keeper gloves.
    if (p.role === 'keeper') {
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.arc(Math.cos(p.face) * 14, Math.sin(p.face) * 14, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Stamina bar under the controlled player.
    if (p === m.controlled && m.phase === 'play') {
      const w = 44;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(p.x - w / 2, p.y + PLAYER.r + 10, w, 5);
      ctx.fillStyle = p.stamina > 30 ? '#7CFC00' : '#ff5a3c';
      ctx.fillRect(p.x - w / 2, p.y + PLAYER.r + 10, w * (p.stamina / 100), 5);
    }
    // Shot charge bar above the controlled player.
    if (p === m.controlled && m.charging) {
      const w = 56;
      const pct = m.charge;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(p.x - w / 2, p.y - PLAYER.r - 34, w, 8);
      ctx.fillStyle = pct < 0.6 ? '#7CFC00' : pct < 0.85 ? '#ffd23e' : '#ff3b30';
      ctx.fillRect(p.x - w / 2, p.y - PLAYER.r - 34, w * pct, 8);
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 10px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(pct > 0.85 ? 'SWERVE!' : 'POWER', p.x, p.y - PLAYER.r - 40);
    }
  }

  drawBall(ctx, m) {
    const b = m.ball;
    // Shadow shrinks as the ball rises on a chip.
    const shScale = 1 - b.height * 0.45;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + BALL.r * 0.9, BALL.r * shScale, BALL.r * 0.4 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
    const y = b.y - b.height * 26;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, y, BALL.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(b.x, y, BALL.r, 0, Math.PI * 2);
    ctx.stroke();
    // Pentagon spots, rotating with the ball's spin.
    ctx.fillStyle = '#222';
    for (let i = 0; i < 5; i++) {
      const a = b.spin + (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * 4.5, y + Math.sin(a) * 4.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawHud(ctx, game, time) {
    const m = game.match;
    // Scoreboard pill, top centre, big enough to read at thumbnail size.
    const w = 460, h = 56, x = (VIEW_W - w) / 2, y = 14;
    ctx.fillStyle = COLORS.hudBg;
    ctx.strokeStyle = COLORS.hudLine;
    ctx.lineWidth = 2;
    this.roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText(m.homeTeam.short, x + 78, y + h / 2);
    ctx.fillText(m.awayTeam.short, x + w - 78, y + h / 2);
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillStyle = COLORS.gold;
    ctx.fillText(`${m.score.home} - ${m.score.away}`, x + w / 2, y + h / 2 - 2);
    // Clock.
    const t = Math.max(0, Math.ceil(m.clock));
    const clockStr = m.goldenGoal ? 'GOLDEN GOAL' : `${String(Math.floor(t / 60)).padStart(1, '0')}:${String(t % 60).padStart(2, '0')}`;
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillStyle = m.goldenGoal ? '#ff5a3c' : '#ffffff';
    ctx.fillText(clockStr, x + w / 2, y + h - 4);
    // Round label, left of the board.
    ctx.textAlign = 'left';
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = COLORS.gold;
    ctx.fillText(game.ladder[game.ladderIdx].name, 24, y + 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = `13px ${BODY_FONT}`;
    ctx.fillText(`${m.homeTeam.name}  vs  ${m.awayTeam.name}`, 24, y + 40);
    // Tournament progress dots, right.
    ctx.textAlign = 'right';
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('CUP', VIEW_W - 24, y + 20);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = game.ladderResults[i] === 'W' ? '#1fae6b' : game.ladderResults[i] === 'L' ? '#e23b3b' : i === game.ladderIdx ? COLORS.gold : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(VIEW_W - 34 - i * 22, y + 42, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawGoalBanner(ctx, game, time) {
    const m = game.match;
    const scorer = m.goalScorer === 'home' ? m.homeTeam : m.awayTeam;
    const pop = Math.min(1, m.phaseT * 4);
    ctx.save();
    ctx.translate(VIEW_W / 2, 300);
    ctx.scale(pop, pop);
    ctx.rotate(Math.sin(time * 3) * 0.02);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 92px ${FONT}`;
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText('GOOOL!', 0, 0);
    ctx.fillStyle = COLORS.gold;
    ctx.fillText('GOOOL!', 0, 0);
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${scorer.name}  •  ${m.score.home} - ${m.score.away}`, 0, 64);
    ctx.restore();
  }

  drawGoldenGoalTag(ctx, time) {
    const blink = Math.sin(time * 6) > -0.2;
    if (!blink) return;
    ctx.textAlign = 'center';
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillStyle = '#ff5a3c';
    ctx.fillText('⚽ GOLDEN GOAL — NEXT GOAL WINS ⚽', VIEW_W / 2, PITCH.y - 14);
  }

  drawControlsStrip(ctx, game) {
    const y = VIEW_H - 34;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `13px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('WASD / ARROWS move   •   HOLD SPACE shoot (release to strike — over 85% swerves!)   •   K pass   •   SHIFT sprint   •   L slide tackle   •   P pause', VIEW_W / 2, y);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `11px ${BODY_FONT}`;
    ctx.fillText('Touch: left stick to move — buttons on the right to shoot / pass / slide', VIEW_W / 2, y + 16);
  }

  // --- menus ---

  drawTitle(ctx, game, time) {
    // Mini pitch behind the title.
    ctx.save();
    ctx.globalAlpha = 0.35;
    this.drawPitch(ctx, game);
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const bob = Math.sin(time * 1.6) * 6;
    ctx.font = `bold 84px ${FONT}`;
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText('GARUDA', VIEW_W / 2, 220 + bob);
    ctx.fillStyle = '#e23b3b';
    ctx.fillText('GARUDA', VIEW_W / 2, 220 + bob);
    ctx.strokeText('STREET CUP', VIEW_W / 2, 300 + bob);
    ctx.fillStyle = COLORS.gold;
    ctx.fillText('STREET CUP', VIEW_W / 2, 300 + bob);
    ctx.font = `bold 20px ${BODY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('3 v 3 night street football under the floodlights', VIEW_W / 2, 372);
    ctx.fillText('Charged shots  •  Sprint stamina  •  Slide tackles  •  4-round cup ladder', VIEW_W / 2, 402);
    if (Math.sin(time * 4) > -0.4) {
      ctx.font = `bold 26px ${FONT}`;
      ctx.fillStyle = COLORS.gold;
      ctx.fillText('PRESS ENTER TO PLAY', VIEW_W / 2, 480);
    }
    ctx.font = `14px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('WASD move  •  HOLD SPACE to charge a shot, release to strike  •  K pass  •  SHIFT sprint  •  L slide  •  P pause', VIEW_W / 2, 540);
    ctx.fillText('First goal possible in 15 seconds. Win 4 rounds to lift the cup.', VIEW_W / 2, 566);
  }

  drawSelect(ctx, game, time) {
    ctx.textAlign = 'center';
    ctx.font = `bold 40px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('PICK YOUR STREET TEAM', VIEW_W / 2, 130);
    ctx.font = `15px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('Every team plays differently — pace, power and stamina change how it feels', VIEW_W / 2, 162);
    const cw = 360, ch = 128, gap = 24;
    const x0 = (VIEW_W - (cw * 3 + gap * 2)) / 2;
    const y0 = 196;
    TEAMS.forEach((t, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const x = x0 + col * (cw + gap), y = y0 + row * (ch + gap);
      const sel = i === game.selectedTeamIdx;
      ctx.fillStyle = sel ? 'rgba(255,210,62,0.16)' : 'rgba(255,255,255,0.06)';
      ctx.strokeStyle = sel ? COLORS.gold : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = sel ? 4 : 2;
      this.roundRect(ctx, x, y, cw, ch, 12);
      ctx.fill();
      ctx.stroke();
      // Kit swatch.
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.arc(x + 40, y + 34, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = t.trim;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x + 40, y + 34, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 13px ${BODY_FONT}`;
      ctx.fillText(t.short, x + 40, y + 35);
      ctx.textAlign = 'left';
      ctx.font = `bold 19px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t.name, x + 74, y + 30);
      ctx.font = `13px ${BODY_FONT}`;
      ctx.fillStyle = COLORS.gold;
      ctx.fillText(t.trait, x + 74, y + 52);
      // Stat bars.
      const stats = [['PACE', t.pace], ['POWER', t.power], ['STAMINA', t.stamina]];
      stats.forEach(([label, v], si) => {
        const by = y + 74 + si * 16;
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = `10px ${BODY_FONT}`;
        ctx.fillText(label, x + 74, by);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(x + 140, by - 5, 130, 8);
        ctx.fillStyle = '#1fae6b';
        ctx.fillRect(x + 140, by - 5, 130 * ((v - 0.9) / 0.3), 8);
      });
      ctx.textAlign = 'center';
    });
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillStyle = COLORS.gold;
    if (Math.sin(time * 4) > -0.4) ctx.fillText('← → CHOOSE TEAM    •    ENTER TO KICK OFF', VIEW_W / 2, 620);
  }

  drawLadder(ctx, game, time) {
    ctx.textAlign = 'center';
    ctx.font = `bold 40px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('THE CUP LADDER', VIEW_W / 2, 130);
    ctx.font = `15px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('Four rounds. One night. Beat them all to lift the Garuda Cup.', VIEW_W / 2, 162);
    const rw = 980, rh = 96, gap = 18;
    const x0 = (VIEW_W - rw) / 2;
    const y0 = 200;
    LADDER.forEach((rung, i) => {
      const y = y0 + i * (rh + gap);
      const done = game.ladderResults[i] === 'W';
      const lost = game.ladderResults[i] === 'L';
      const current = i === game.ladderIdx;
      ctx.fillStyle = done ? 'rgba(31,174,107,0.18)' : lost ? 'rgba(226,59,59,0.18)' : current ? 'rgba(255,210,62,0.14)' : 'rgba(255,255,255,0.05)';
      ctx.strokeStyle = done ? '#1fae6b' : lost ? '#e23b3b' : current ? COLORS.gold : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = current ? 4 : 2;
      this.roundRect(ctx, x0, y, rw, rh, 12);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${i + 1}. ${rung.name}`, x0 + 28, y + 34);
      ctx.font = `15px ${BODY_FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(`vs ${rung.opp} — ${rung.trait}`, x0 + 28, y + 64);
      ctx.textAlign = 'right';
      ctx.font = `bold 26px ${FONT}`;
      ctx.fillStyle = done ? '#1fae6b' : lost ? '#e23b3b' : current ? COLORS.gold : 'rgba(255,255,255,0.4)';
      ctx.fillText(done ? '✓ WON' : lost ? '✗ LOST' : current ? '▶ NEXT' : '—', x0 + rw - 28, y + 50);
      ctx.textAlign = 'center';
    });
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillStyle = COLORS.gold;
    if (Math.sin(time * 4) > -0.4) ctx.fillText('PRESS ENTER TO PLAY THE NEXT ROUND', VIEW_W / 2, 640);
  }

  drawResult(ctx, game, time) {
    // Dim the pitch behind the result card.
    ctx.fillStyle = 'rgba(5,8,20,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const m = game.match;
    const res = game.lastResult;
    const won = res.winner === 'home';
    const w = 640, h = 420, x = (VIEW_W - w) / 2, y = (VIEW_H - h) / 2;
    ctx.fillStyle = COLORS.hudBg;
    ctx.strokeStyle = won ? '#1fae6b' : '#e23b3b';
    ctx.lineWidth = 4;
    this.roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillStyle = won ? '#1fae6b' : '#e23b3b';
    ctx.fillText(won ? 'YOU WIN THE ROUND!' : res.winner === 'draw' ? 'DRAW — GOLDEN GOAL DECIDED IT' : 'YOU LOSE THIS ROUND', VIEW_W / 2, y + 56);
    ctx.font = `bold 64px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${m.homeTeam.short}  ${m.score.home} - ${m.score.away}  ${m.awayTeam.short}`, VIEW_W / 2, y + 140);
    ctx.font = `16px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`${game.ladder[game.ladderIdx].name}  •  ${res.goldenGoal ? 'Golden goal' : 'Full time'}`, VIEW_W / 2, y + 180);
    // Match stats.
    const st = res.stats;
    const possTotal = Math.max(1, st.possession.home + st.possession.away);
    const possHome = Math.round((st.possession.home / possTotal) * 100);
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillStyle = COLORS.gold;
    ctx.fillText('MATCH STATS', VIEW_W / 2, y + 224);
    ctx.font = `16px ${BODY_FONT}`;
    ctx.fillStyle = '#ffffff';
    const rows = [
      `Shots: ${st.shots.home} - ${st.shots.away}`,
      `Saves: ${st.saves.home} - ${st.saves.away}`,
      `Possession: ${possHome}% - ${100 - possHome}%`,
    ];
    rows.forEach((row, i) => ctx.fillText(row, VIEW_W / 2, y + 254 + i * 28));
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillStyle = COLORS.gold;
    if (Math.sin(time * 4) > -0.4) {
      ctx.fillText(won ? 'ENTER — NEXT ROUND' : 'ENTER — TRY AGAIN', VIEW_W / 2, y + 366);
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
