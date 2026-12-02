// Everything the eye sees: a pre-rendered static world (grass, asphalt, kerbs,
// trees, grandstand), the cars and skid marks on top of it, and the HUD — lap,
// position, speed, times and minimap — kept off the road itself.
import { CAR, KMH_PER_PX, LAPS, WORLD } from './config.js';
import { kmh } from './car.js';
import { countdownLights, formatMs, positionOf, standings } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas, rng) {
  const ctx = canvas.getContext('2d');
  let world = null; // pre-rendered static layer, built once per race
  const skids = [];
  const dust = [];

  function buildWorld(track) {
    world = document.createElement('canvas');
    world.width = WORLD.width;
    world.height = WORLD.height;
    const w = world.getContext('2d');

    // Grass: mowed stripes plus speckles.
    w.fillStyle = '#3d8b40';
    w.fillRect(0, 0, WORLD.width, WORLD.height);
    w.fillStyle = '#37823b';
    for (let x = 0; x < WORLD.width; x += 160) w.fillRect(x, 0, 80, WORLD.height);
    for (let i = 0; i < 2600; i += 1) {
      w.fillStyle = rng.next() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
      w.fillRect(rng.next() * WORLD.width, rng.next() * WORLD.height, 3, 3);
    }

    // A lake outside the top loop, for a landmark the eye remembers.
    w.fillStyle = '#2f7fb8';
    w.beginPath();
    w.ellipse(1180, 130, 260, 90, 0, 0, TAU);
    w.fill();
    w.fillStyle = 'rgba(255,255,255,0.18)';
    w.beginPath();
    w.ellipse(1120, 105, 120, 26, -0.2, 0, TAU);
    w.fill();

    // Asphalt: one thick stroke of the centreline, then edge lines.
    const path = new Path2D();
    track.samples.forEach((s, i) => {
      if (i === 0) path.moveTo(s.x, s.y);
      else path.lineTo(s.x, s.y);
    });
    path.closePath();
    w.lineJoin = 'round';
    w.lineCap = 'round';
    w.strokeStyle = '#33363d';
    w.lineWidth = track.width;
    w.stroke(path);
    w.strokeStyle = '#43464f';
    w.lineWidth = track.width - 16;
    w.stroke(path);

    // Kerbs on the hard corners, red and white dashes along the edge.
    for (let i = 0; i < track.count; i += 8) {
      const s = track.samples[i];
      if (!s.kerb) continue;
      for (const side of [-1, 1]) {
        const cx = s.x + s.nx * side * (track.half - 4);
        const cy = s.y + s.ny * side * (track.half - 4);
        w.fillStyle = Math.floor(i / 8) % 2 === 0 ? '#d23b2e' : '#f2ede2';
        w.save();
        w.translate(cx, cy);
        w.rotate(s.heading);
        w.fillRect(-6, -6, 12, 12);
        w.restore();
      }
    }

    // Centre dashes.
    w.strokeStyle = 'rgba(242,237,226,0.75)';
    w.lineWidth = 4;
    w.setLineDash([26, 34]);
    w.stroke(path);
    w.setLineDash([]);

    // Start/finish: a checkered line across the road at sample 0.
    const s0 = track.samples[0];
    const cell = 12;
    for (let row = -2; row < 2; row += 1) {
      for (let col = 0; col < 10; col += 1) {
        const lx = s0.x + s0.nx * (col * cell - track.half + 6) + Math.cos(s0.heading) * row * cell;
        const ly = s0.y + s0.ny * (col * cell - track.half + 6) + Math.sin(s0.heading) * row * cell;
        w.fillStyle = (row + col) % 2 === 0 ? '#111' : '#f5f2ea';
        w.save();
        w.translate(lx, ly);
        w.rotate(s0.heading);
        w.fillRect(-cell / 2, -cell / 2, cell, cell);
        w.restore();
      }
    }

    // Grandstand along the start straight.
    const gs = track.samples[40];
    w.save();
    w.translate(gs.x + gs.nx * (track.half + 90), gs.y + gs.ny * (track.half + 90));
    w.rotate(gs.heading);
    w.fillStyle = '#5b6068';
    w.fillRect(-150, -34, 300, 68);
    w.fillStyle = '#e8b23a';
    w.fillRect(-150, -34, 300, 12);
    w.fillStyle = '#2c2f36';
    for (let i = 0; i < 12; i += 1) w.fillRect(-140 + i * 25, -16, 14, 14);
    w.restore();

    // Trees and tyre stacks, kept off the road (and off the grandstand).
    const gsC = track.samples[40];
    const gsX = gsC.x + gsC.nx * (track.half + 90);
    const gsY = gsC.y + gsC.ny * (track.half + 90);
    const nearRoad = (x, y) => {
      let best = Infinity;
      for (let i = 0; i < track.count; i += 6) {
        const s = track.samples[i];
        const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
        if (d < best) best = d;
      }
      return Math.sqrt(best) < track.half + 46;
    };
    for (let i = 0; i < 90; i += 1) {
      const x = 60 + rng.next() * (WORLD.width - 120);
      const y = 60 + rng.next() * (WORLD.height - 120);
      if (nearRoad(x, y)) continue;
      if (Math.hypot(x - gsX, y - gsY) < 230) continue;
      const r = 12 + rng.next() * 14;
      w.fillStyle = 'rgba(0,0,0,0.25)';
      w.beginPath();
      w.arc(x + 5, y + 6, r, 0, TAU);
      w.fill();
      w.fillStyle = '#256b2e';
      w.beginPath();
      w.arc(x, y, r, 0, TAU);
      w.fill();
      w.fillStyle = '#3a9e46';
      w.beginPath();
      w.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, TAU);
      w.fill();
    }
    for (let i = 0; i < 26; i += 1) {
      const idx = Math.floor(rng.next() * track.count);
      const s = track.samples[idx];
      const side = rng.next() < 0.5 ? -1 : 1;
      const x = s.x + s.nx * side * (track.half + 26);
      const y = s.y + s.ny * side * (track.half + 26);
      w.fillStyle = '#1d1f24';
      w.beginPath();
      w.arc(x, y, 11, 0, TAU);
      w.fill();
      w.fillStyle = '#3a3d45';
      w.beginPath();
      w.arc(x, y, 6, 0, TAU);
      w.fill();
    }
  }

  function drawCar(car) {
    const c = ctx;
    c.save();
    c.translate(car.x, car.y);
    c.rotate(car.angle + (car.bump > 0 ? (Math.random() - 0.5) * 0.06 : 0));
    // Shadow.
    c.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(c, -CAR.length / 2 + 2, -CAR.width / 2 + 3, CAR.length, CAR.width, 6);
    c.fill();
    // Wheels.
    c.fillStyle = '#14161a';
    const wl = 9;
    const ww = 5;
    c.fillRect(-CAR.length / 2 + 2, -CAR.width / 2 - 2, wl, ww);
    c.fillRect(CAR.length / 2 - 11, -CAR.width / 2 - 2, wl, ww);
    c.fillRect(-CAR.length / 2 + 2, CAR.width / 2 - 3, wl, ww);
    c.fillRect(CAR.length / 2 - 11, CAR.width / 2 - 3, wl, ww);
    // Body: nose, cockpit, rear wing, number.
    c.fillStyle = car.driver.color;
    roundRect(c, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 6);
    c.fill();
    c.fillStyle = car.driver.dark;
    c.fillRect(-CAR.length / 2 + 2, -CAR.width / 2 + 2, 5, CAR.width - 4);
    c.fillStyle = '#20242c';
    roundRect(c, -6, -6, 12, 12, 3);
    c.fill();
    c.fillStyle = 'rgba(180,220,255,0.85)';
    roundRect(c, -3, -5, 7, 10, 2);
    c.fill();
    c.fillStyle = car.driver.dark;
    c.fillRect(-CAR.length / 2 - 3, -CAR.width / 2 - 1, 4, CAR.width + 2);
    c.fillStyle = '#fff';
    c.font = 'bold 9px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(car.driver.name[0], 8, 0);
    c.restore();
    // Player marker: a white ring and a chevron above the car.
    if (car.driver.player) {
      c.save();
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(car.x, car.y, 26, 0, TAU);
      c.stroke();
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(car.x, car.y - 34);
      c.lineTo(car.x - 7, car.y - 44);
      c.lineTo(car.x + 7, car.y - 44);
      c.closePath();
      c.fill();
      c.restore();
    }
  }

  function drawHud(race, screen) {
    const c = ctx;
    const W = canvas.width;
    const H = canvas.height;
    const player = race.cars.find((cc) => cc.driver.player);
    const pos = positionOf(race, player);
    const speed = kmh(player);

    // Top-left: lap and position.
    c.textBaseline = 'alphabetic';
    panel(c, 16, 14, 210, 86);
    c.fillStyle = '#fff';
    c.font = '800 30px sans-serif';
    c.textAlign = 'left';
    c.fillText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 30, 48);
    c.font = '700 17px sans-serif';
    c.fillStyle = pos === 1 ? '#ffd94d' : '#dfe6ee';
    c.fillText(`POSITION  ${pos} / ${race.cars.length}`, 30, 76);

    // Top-right: speedometer.
    panel(c, W - 196, 14, 180, 86);
    c.textAlign = 'right';
    c.fillStyle = '#fff';
    c.font = '800 44px sans-serif';
    c.fillText(String(speed), W - 52, 62);
    c.font = '700 14px sans-serif';
    c.fillStyle = '#aeb9c6';
    c.fillText('km/h', W - 30, 88);

    // Bottom-left: times.
    panel(c, 16, H - 92, 250, 78);
    c.textAlign = 'left';
    c.font = '700 16px sans-serif';
    c.fillStyle = '#fff';
    c.fillText(`TIME  ${formatMs(race.timeMs)}`, 30, H - 62);
    c.fillStyle = '#aeb9c6';
    c.fillText(`LAST  ${player.lapTimes.length ? formatMs(player.lapTimes[player.lapTimes.length - 1]) : '--:--.-'}`, 30, H - 38);
    c.fillText(`BEST  ${player.bestLap ? formatMs(player.bestLap) : '--:--.-'}`, 150, H - 38);

    drawMinimap(race, W - 216, H - 166, 200, 140);

    // Centre banners: countdown lights, messages, wrong way.
    if (race.phase === 'countdown') {
      const lit = countdownLights(race);
      const cx = W / 2;
      const cy = H / 2 - 90;
      c.fillStyle = 'rgba(10,12,16,0.55)';
      roundRect(c, cx - 130, cy - 44, 260, 88, 16);
      c.fill();
      for (let i = 0; i < 3; i += 1) {
        c.beginPath();
        c.arc(cx - 70 + i * 70, cy, 24, 0, TAU);
        c.fillStyle = i < lit ? '#ff2e2e' : '#3a2020';
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.35)';
        c.lineWidth = 2;
        c.stroke();
      }
    } else if (race.phase === 'race' && race.countdown === 0 && race.timeMs < 900) {
      c.textAlign = 'center';
      c.font = '800 64px sans-serif';
      c.fillStyle = '#37d67a';
      c.fillText('GO!', W / 2, H / 2 - 60);
    }
    if (race.message) {
      c.textAlign = 'center';
      c.font = '800 40px sans-serif';
      c.fillStyle = '#ffd94d';
      c.strokeStyle = 'rgba(0,0,0,0.6)';
      c.lineWidth = 6;
      c.strokeText(race.message, W / 2, 150);
      c.fillText(race.message, W / 2, 150);
    }
    if (player.wrongWay && race.phase === 'race') {
      c.textAlign = 'center';
      c.font = '800 30px sans-serif';
      c.fillStyle = '#ff5a4d';
      c.strokeStyle = 'rgba(0,0,0,0.6)';
      c.lineWidth = 5;
      c.strokeText('WRONG WAY', W / 2, 110);
      c.fillText('WRONG WAY', W / 2, 110);
    }
    if (screen === SCREEN_PAUSED) {
      overlay(c, W, H, 'PAUSED', 'Press P to resume · R to restart');
    }
  }

  function panel(c, x, y, w, h) {
    c.fillStyle = 'rgba(10, 13, 18, 0.62)';
    roundRect(c, x, y, w, h, 12);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.14)';
    c.lineWidth = 1;
    c.stroke();
  }

  function overlay(c, W, H, title, sub) {
    c.fillStyle = 'rgba(8, 10, 14, 0.72)';
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.fillStyle = '#fff';
    c.font = '800 58px sans-serif';
    c.fillText(title, W / 2, H / 2 - 10);
    c.font = '600 20px sans-serif';
    c.fillStyle = '#c6d0dc';
    c.fillText(sub, W / 2, H / 2 + 32);
  }

  function drawMinimap(race, x, y, w, h) {
    const c = ctx;
    panel(c, x, y, w, h);
    const pad = 14;
    const sx = (w - pad * 2) / WORLD.width;
    const sy = (h - pad * 2) / WORLD.height;
    const s = Math.min(sx, sy);
    const ox = x + (w - WORLD.width * s) / 2;
    const oy = y + (h - WORLD.height * s) / 2;
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 4;
    c.lineJoin = 'round';
    c.beginPath();
    race.track.samples.forEach((p, i) => {
      const px = ox + p.x * s;
      const py = oy + p.y * s;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    });
    c.closePath();
    c.stroke();
    for (const car of race.cars) {
      c.fillStyle = car.driver.player ? '#fff' : car.driver.color;
      c.beginPath();
      c.arc(ox + car.x * s, oy + car.y * s, car.driver.player ? 5 : 3.5, 0, TAU);
      c.fill();
      if (car.driver.player) {
        c.strokeStyle = '#111';
        c.lineWidth = 1.5;
        c.stroke();
      }
    }
    c.restore();
    c.fillStyle = '#aeb9c6';
    c.font = '700 11px sans-serif';
    c.textAlign = 'left';
    c.fillText('EMBER COAST', x + 10, y + 14);
  }

  function drawTitle(race, bestMs) {
    const c = ctx;
    const W = canvas.width;
    const H = canvas.height;
    c.fillStyle = 'rgba(8, 10, 14, 0.66)';
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.fillStyle = '#ffd94d';
    c.font = '800 64px sans-serif';
    c.fillText('EMBER COAST', W / 2, H / 2 - 96);
    c.fillStyle = '#fff';
    c.fillText('GRAND PRIX', W / 2, H / 2 - 28);
    c.font = '600 21px sans-serif';
    c.fillStyle = '#c6d0dc';
    c.fillText('3 laps · 6 drivers · one coastal circuit — brake late, drift the hairpin', W / 2, H / 2 + 16);
    c.fillStyle = '#fff';
    c.font = '700 24px sans-serif';
    c.fillText('Press ENTER or click to race', W / 2, H / 2 + 66);
    c.font = '600 16px sans-serif';
    c.fillStyle = '#9fb0c0';
    c.fillText('↑ / W accelerate · ↓ / S brake · ← → / A D steer · P pause · M sound', W / 2, H / 2 + 100);
    if (bestMs) {
      c.fillStyle = '#ffd94d';
      c.font = '700 17px sans-serif';
      c.fillText(`Best race: ${formatMs(bestMs)}`, W / 2, H / 2 + 130);
    }
  }

  function drawResults(race) {
    const c = ctx;
    const W = canvas.width;
    const H = canvas.height;
    const order = standings(race);
    c.fillStyle = 'rgba(8, 10, 14, 0.78)';
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.fillStyle = '#ffd94d';
    c.font = '800 46px sans-serif';
    c.fillText('RACE COMPLETE', W / 2, 110);
    const player = race.cars.find((cc) => cc.driver.player);
    const pos = positionOf(race, player);
    c.fillStyle = '#fff';
    c.font = '700 24px sans-serif';
    c.fillText(`You finished ${pos}${pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'} — ${formatMs(player.finishMs ?? race.timeMs)}`, W / 2, 152);
    const rows = order.slice(0, 6);
    const top = 200;
    c.font = '600 19px sans-serif';
    rows.forEach((car, i) => {
      const y = top + i * 38;
      const isPlayer = car.driver.player;
      if (isPlayer) {
        c.fillStyle = 'rgba(255,217,77,0.16)';
        roundRect(c, W / 2 - 260, y - 24, 520, 32, 8);
        c.fill();
      }
      c.fillStyle = isPlayer ? '#ffd94d' : '#fff';
      c.textAlign = 'right';
      c.fillText(`${i + 1}`, W / 2 - 220, y);
      c.textAlign = 'left';
      c.fillText(car.driver.name, W / 2 - 200, y);
      c.textAlign = 'right';
      c.fillStyle = '#c6d0dc';
      c.fillText(car.bestLap ? formatMs(car.bestLap) : '--:--.-', W / 2 + 130, y);
      c.fillText(car.finished ? formatMs(car.finishMs) : 'DNF', W / 2 + 250, y);
    });
    c.textAlign = 'center';
    c.fillStyle = '#9fb0c0';
    c.font = '600 17px sans-serif';
    c.fillText('Press R to race again', W / 2, top + 6 * 38 + 24);
  }

  /** Paint one frame. `screen` is one of the SCREEN_* constants. */
  function draw(race, screen, bestMs) {
    const W = canvas.width;
    const H = canvas.height;
    if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
      canvas.width = canvas.clientWidth || W;
      canvas.height = canvas.clientHeight || H;
    }
    if (!world) buildWorld(race.track);
    const player = race.cars.find((cc) => cc.driver.player);
    // Camera: follow the player with a lookahead, zoomed so a corner reads.
    const scale = Math.min(canvas.width / 1300, canvas.height / 820);
    const lookX = Math.cos(player.angle) * player.speed * 0.22;
    const lookY = Math.sin(player.angle) * player.speed * 0.22;
    const cx = clamp(player.x + lookX, (canvas.width / 2) / scale, WORLD.width - (canvas.width / 2) / scale);
    const cy = clamp(player.y + lookY, (canvas.height / 2) / scale, WORLD.height - (canvas.height / 2) / scale);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#2c6b31';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, canvas.width / 2 - cx * scale, canvas.height / 2 - cy * scale);
    ctx.drawImage(world, 0, 0);

    // Skid marks, fading.
    for (let i = skids.length - 1; i >= 0; i -= 1) {
      const s = skids[i];
      s.life -= 0.002;
      if (s.life <= 0) {
        skids.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `rgba(15,15,18,${(s.life * 0.55).toFixed(3)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    // Dust puffs off the road.
    for (let i = dust.length - 1; i >= 0; i -= 1) {
      const d = dust[i];
      d.life -= 0.02;
      d.r += 0.6;
      if (d.life <= 0) {
        dust.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `rgba(190,175,140,${(d.life * 0.5).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
    }

    // Cars, slowest first so the leaders draw on top.
    const order = [...race.cars].sort((a, b) => a.total - b.total);
    for (const car of order) drawCar(car);

    // Speed lines at the top end.
    const speed = Math.abs(player.speed);
    if (speed > 480 && screen === SCREEN_PLAY) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.strokeStyle = `rgba(255,255,255,${((speed - 480) / 500).toFixed(3)})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 14; i += 1) {
        const y = ((i * 97 + Math.floor(performance.now() / 16) * 53) % (canvas.height + 80)) - 40;
        const x = (i * 173) % canvas.width;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 46, y + 12);
        ctx.stroke();
      }
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (screen === SCREEN_TITLE) drawTitle(race, bestMs);
    else if (screen === SCREEN_OVER) drawResults(race);
    else drawHud(race, screen);
  }

  function addSkid(car, prevX, prevY) {
    if (skids.length > 700) skids.splice(0, skids.length - 700);
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    for (const side of [-1, 1]) {
      const ox = -fy * side * 8;
      const oy = fx * side * 8;
      skids.push({
        x1: prevX + ox - fx * 14, y1: prevY + oy - fy * 14,
        x2: car.x + ox - fx * 14, y2: car.y + oy - fy * 14,
        life: 1,
      });
    }
  }

  function addDust(car) {
    if (dust.length > 120) return;
    dust.push({ x: car.x - Math.cos(car.angle) * 16, y: car.y - Math.sin(car.angle) * 16, r: 5, life: 1 });
  }

  return { draw, addSkid, addDust };
}
