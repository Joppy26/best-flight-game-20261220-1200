// Software 3D renderer on a 2D canvas: painter-sorted terrain quads, water,
// runway, villages, pines, fire columns, particles and the polygon
// waterbomber. No library, no assets: every pixel is projected geometry.
import { WORLD, clamp, lerp, shadeHex, mixHex } from './config.js';
import { terrainHeight, terrainColor, VILLAGES } from './world.js';
import { planeModel, planePointToWorld } from './aircraft.js';

const MODEL = planeModel();
const SUN_DIR = normalize([-0.52, 0.34, -0.78]);

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

// ---- terrain grid, built once -------------------------------------------
const STEP = WORLD.gridStep;
const HALF = WORLD.extent / 2;
const N = Math.round(WORLD.extent / STEP);
const vertH = new Float32Array((N + 1) * (N + 1));
const quadBase = [];
for (let j = 0; j <= N; j++) {
  for (let i = 0; i <= N; i++) {
    const x = -HALF + i * STEP, z = -HALF + j * STEP;
    let h = terrainHeight(x, z);
    const lakeD = Math.hypot(x - WORLD.lake.x, z - WORLD.lake.z);
    if (lakeD < WORLD.lake.r && h < WORLD.lakeLevel) h = WORLD.lakeLevel;
    else if (h < 0) h = 0;
    vertH[j * (N + 1) + i] = h;
  }
}
for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) {
    const x = -HALF + (i + 0.5) * STEP, z = -HALF + (j + 0.5) * STEP;
    const h00 = vertH[j * (N + 1) + i], h10 = vertH[j * (N + 1) + i + 1];
    const h01 = vertH[(j + 1) * (N + 1) + i], h11 = vertH[(j + 1) * (N + 1) + i + 1];
    const h = (h00 + h10 + h01 + h11) / 4;
    const slope = Math.hypot(h10 - h00, h01 - h00) / STEP;
    const lakeD = Math.hypot(x - WORLD.lake.x, z - WORLD.lake.z);
    let kind = 'land';
    if (lakeD < WORLD.lake.r && h <= WORLD.lakeLevel + 0.5) kind = 'lake';
    else if (h <= 0.5) kind = 'sea';
    // Face normal from the height gradient, lit by the low golden sun.
    const n = normalize([-(h10 - h01) / STEP, 1.6, -(h01 - h10) / STEP]);
    const light = 0.62 + 0.55 * Math.max(0, dot(n, SUN_DIR));
    quadBase.push({
      i, j, x, z, h, kind,
      color: kind === 'land' ? terrainColor(x, z, h, slope) : null,
      light, sparkle: Math.sin(x * 0.11 + z * 0.07) * 0.5 + 0.5,
    });
  }
}
const quadColorCache = new Map();
function quadColor(q, paletteName, palette) {
  const key = paletteName + ':' + q.j * N + q.i;
  let c = quadColorCache.get(key);
  if (c) return c;
  if (q.kind === 'sea') {
    c = shadeHex(palette.sea, 0.86 + q.sparkle * 0.3);
  } else if (q.kind === 'lake') {
    c = shadeHex(palette.lake, 0.92 + q.sparkle * 0.22);
  } else {
    const dim = paletteName === 'night' ? 0.42 : paletteName === 'dusk' ? 0.78 : 1;
    c = shadeHex(q.color, q.light * dim);
  }
  quadColorCache.set(key, c);
  return c;
}

// ---- camera ---------------------------------------------------------------
export function makeCamera(state, W, H) {
  const p = state.plane;
  const fwdH = [Math.sin(p.heading), 0, -Math.cos(p.heading)];
  let cam, look;
  if (state.camera === 'cockpit') {
    cam = planePointToWorld(p, [0, 3.4, -6.4]);
    look = [
      cam[0] + fwdH[0] * 300,
      cam[1] + Math.sin(p.pitch) * 300 - 14,
      cam[2] + fwdH[2] * 300,
    ];
  } else if (state.camera === 'orbit') {
    const a = state.time * 0.12;
    cam = [p.x + Math.sin(a) * 95, p.y + 26, p.z + Math.cos(a) * 95];
    look = [p.x, p.y, p.z];
  } else {
    const dist = state.shotMode ? 34 : 37;
    const height = state.shotMode ? 8.5 : 10.5;
    cam = [p.x - fwdH[0] * dist, p.y + height, p.z - fwdH[2] * dist];
    look = [p.x + fwdH[0] * 38, p.y + 1.5 + Math.sin(p.pitch) * 30, p.z + fwdH[2] * 38];
  }
  const shake = p.shake || 0;
  if (shake > 0 && !state.shotMode) {
    cam[0] += Math.sin(state.time * 47) * shake * 0.5;
    cam[1] += Math.cos(state.time * 53) * shake * 0.5;
  }
  const fwd = normalize([look[0] - cam[0], look[1] - cam[1], look[2] - cam[2]]);
  let right = normalize(cross(fwd, [0, 1, 0]));
  let up = cross(right, fwd);
  if (state.camera !== 'orbit') {
    const roll = p.bank * 0.32;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const r2 = right.map((v, k) => v * cr + up[k] * sr);
    const u2 = up.map((v, k) => v * cr - right[k] * sr);
    right = r2; up = u2;
  }
  const focal = H * (state.camera === 'cockpit' ? 0.95 : 1.02);
  return { cam, fwd, right, up, focal, W, H };
}

export function project(camera, x, y, z) {
  const dx = x - camera.cam[0], dy = y - camera.cam[1], dz = z - camera.cam[2];
  const cz = dx * camera.fwd[0] + dy * camera.fwd[1] + dz * camera.fwd[2];
  if (cz < 2.5) return null;
  const cx = dx * camera.right[0] + dy * camera.right[1] + dz * camera.right[2];
  const cy = dx * camera.up[0] + dy * camera.up[1] + dz * camera.up[2];
  return {
    x: camera.W / 2 + (cx / cz) * camera.focal,
    y: camera.H / 2 - (cy / cz) * camera.focal,
    depth: cz,
    scale: camera.focal / cz,
  };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// ---- sky, sun, clouds ------------------------------------------------------
function drawSky(ctx, state, camera) {
  const { W, H } = camera;
  const pal = state.palette;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(0.42, pal.skyMid);
  grad.addColorStop(0.68, pal.skyLow);
  grad.addColorStop(1, pal.horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Sea band to the horizon so the island never floats on sky.
  const horizonPt = project(camera,
    camera.cam[0] + camera.fwd[0] * 9000, 0, camera.cam[2] + camera.fwd[2] * 9000);
  const horizonY = horizonPt ? clamp(horizonPt.y, H * 0.2, H) : H * 0.62;
  const seaGrad = ctx.createLinearGradient(0, horizonY, 0, H);
  seaGrad.addColorStop(0, pal.sea);
  seaGrad.addColorStop(1, pal.seaDeep);
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, horizonY, W, H - horizonY);

  // Sun disc with a fat golden glow (moon at night, same code).
  const sunPt = project(camera,
    camera.cam[0] + SUN_DIR[0] * 8000,
    camera.cam[1] + SUN_DIR[1] * 8000,
    camera.cam[2] + SUN_DIR[2] * 8000);
  if (sunPt && sunPt.x > -300 && sunPt.x < W + 300 && sunPt.y > -300 && sunPt.y < H) {
    const glow = ctx.createRadialGradient(sunPt.x, sunPt.y, 8, sunPt.x, sunPt.y, 340);
    glow.addColorStop(0, pal.sunGlow);
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunPt.x - 340, sunPt.y - 340, 680, 680);
    ctx.beginPath();
    ctx.arc(sunPt.x, sunPt.y, state.paletteName === 'night' ? 30 : 44, 0, Math.PI * 2);
    ctx.fillStyle = pal.sun;
    ctx.fill();
  }

  // Clouds drift with the wind; wrap around the world.
  const drift = state.time * state.wind.speed * 1.4;
  const clouds = [];
  for (const c of state.clouds) {
    let x = c.x + Math.sin(state.wind.dir) * drift;
    let z = c.z - Math.cos(state.wind.dir) * drift;
    x = ((x + 2800) % 5600 + 5600) % 5600 - 2800;
    z = ((z + 2800) % 5600 + 5600) % 5600 - 2800;
    const pt = project(camera, x, c.y, z);
    if (pt && pt.depth > 850 && pt.depth < 6500) clouds.push({ pt, c });
  }
  clouds.sort((a, b) => b.pt.depth - a.pt.depth);
  ctx.fillStyle = pal.cloud;
  for (const { pt, c } of clouds) {
    const s = Math.min(250, c.s * pt.scale);
    if (s < 4) continue;
    for (let i = 0; i < c.puffs; i++) {
      const ox = (i - (c.puffs - 1) / 2) * s * 0.52;
      const oy = Math.sin(c.seed + i * 2.1) * s * 0.1;
      ctx.beginPath();
      ctx.ellipse(pt.x + ox, pt.y + oy, s * (0.42 - Math.abs(i - 1) * 0.05), s * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---- terrain ---------------------------------------------------------------
function drawTerrain(ctx, state, camera) {
  const { W, H } = camera;
  const sx = new Float32Array((N + 1) * (N + 1));
  const sy = new Float32Array((N + 1) * (N + 1));
  const sd = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = -HALF + i * STEP, z = -HALF + j * STEP;
      const pt = project(camera, x, vertH[j * (N + 1) + i], z);
      const k = j * (N + 1) + i;
      if (pt) { sx[k] = pt.x; sy[k] = pt.y; sd[k] = pt.depth; }
      else sd[k] = -1;
    }
  }
  const order = [];
  for (const q of quadBase) {
    const k = q.j * (N + 1) + q.i;
    const d0 = sd[k], d1 = sd[k + 1], d2 = sd[k + N + 1], d3 = sd[k + N + 2];
    if (d0 < 0 || d1 < 0 || d2 < 0 || d3 < 0) continue;
    const depth = (d0 + d1 + d2 + d3) / 4;
    if (depth > 5200) continue;
    const cx = (sx[k] + sx[k + N + 2]) / 2, cy = (sy[k] + sy[k + N + 2]) / 2;
    const margin = 260 * camera.focal / Math.max(depth, 60);
    if (cx < -margin || cx > W + margin || cy < -margin || cy > H + margin) continue;
    order.push({ q, k, depth });
  }
  order.sort((a, b) => b.depth - a.depth);
  for (const { q, k, depth } of order) {
    ctx.beginPath();
    ctx.moveTo(sx[k], sy[k]);
    ctx.lineTo(sx[k + 1], sy[k + 1]);
    ctx.lineTo(sx[k + N + 2], sy[k + N + 2]);
    ctx.lineTo(sx[k + N + 1], sy[k + N + 1]);
    ctx.closePath();
    ctx.fillStyle = quadColor(q, state.paletteName, state.palette);
    ctx.fill();
    void depth;
  }
  // Golden sparkle lane on the lake: short bright strokes near the sun side.
  if (state.paletteName !== 'night') {
    ctx.strokeStyle = 'rgba(255,240,190,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996 + state.time * 0.15;
      const r = 90 + (i % 7) * 62;
      const x = WORLD.lake.x + Math.cos(a) * r - 140;
      const z = WORLD.lake.z + Math.sin(a) * r;
      const pt = project(camera, x, WORLD.lakeLevel + 0.4, z);
      if (!pt || pt.depth > 1750) continue;
      const len = 26 * pt.scale;
      ctx.beginPath();
      ctx.moveTo(pt.x - len / 2, pt.y);
      ctx.lineTo(pt.x + len / 2, pt.y);
      ctx.stroke();
    }
  }
}

// ---- runway ----------------------------------------------------------------
function drawRunway(ctx, state, camera) {
  const rw = WORLD.runway;
  const segs = 18;
  const night = state.paletteName === 'night';
  for (let s = segs - 1; s >= 0; s--) {
    const x0 = rw.x - rw.len / 2 + (s / segs) * rw.len;
    const x1 = rw.x - rw.len / 2 + ((s + 1) / segs) * rw.len;
    const corners = [
      [x0, rw.alt + 0.6, rw.z - rw.wid / 2], [x1, rw.alt + 0.6, rw.z - rw.wid / 2],
      [x1, rw.alt + 0.6, rw.z + rw.wid / 2], [x0, rw.alt + 0.6, rw.z + rw.wid / 2],
    ].map((c) => project(camera, c[0], c[1], c[2]));
    if (corners.some((c) => !c)) continue;
    poly(ctx, corners, night ? '#2c3442' : '#3d4654');
    // Threshold bars and centreline dashes.
    if (s === 0 || s === segs - 1) {
      for (let b = 0; b < 4; b++) {
        const z = rw.z - rw.wid / 2 + 8 + b * 14;
        const a = project(camera, s === 0 ? x0 + 6 : x1 - 26, rw.alt + 0.9, z);
        const c = project(camera, s === 0 ? x0 + 26 : x1 - 6, rw.alt + 0.9, z + 7);
        if (a && c) poly(ctx, [a, { x: c.x, y: a.y }, c, { x: a.x, y: c.y }], '#f5f7fa');
      }
    }
    if (s % 2 === 0) {
      const a = project(camera, x0 + 8, rw.alt + 0.9, rw.z);
      const b = project(camera, x1 - 8, rw.alt + 0.9, rw.z);
      if (a && b) {
        ctx.strokeStyle = '#ffd94d';
        ctx.lineWidth = Math.max(1.5, 3.2 * a.scale);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    if (night) {
      for (const side of [-1, 1]) {
        const pt = project(camera, x0, rw.alt + 2, rw.z + side * (rw.wid / 2 + 4));
        if (!pt) continue;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(2, 2.6 * pt.scale), 0, Math.PI * 2);
        ctx.fillStyle = '#ffe98a';
        ctx.fill();
      }
    }
  }
  // Windsock and a small hangar so the strip reads as an airfield.
  const poleBase = project(camera, rw.x + 120, rw.alt, rw.z - 95);
  const poleTop = project(camera, rw.x + 120, rw.alt + 26, rw.z - 95);
  if (poleBase && poleTop) {
    ctx.strokeStyle = '#e8edf2'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(poleBase.x, poleBase.y); ctx.lineTo(poleTop.x, poleTop.y); ctx.stroke();
    const sockLen = 34 * poleTop.scale;
    const dx = Math.sin(state.wind.dir) * sockLen, dy = -Math.cos(state.wind.dir) * sockLen * 0.25;
    ctx.beginPath();
    ctx.moveTo(poleTop.x, poleTop.y);
    ctx.lineTo(poleTop.x + dx, poleTop.y + dy + 4);
    ctx.lineTo(poleTop.x, poleTop.y + 9 * poleTop.scale);
    ctx.closePath();
    ctx.fillStyle = '#ff7a1a'; ctx.fill();
  }
}

// ---- houses, trees, fires, particles (one depth-sorted pass) ---------------
function drawHouse(ctx, camera, house, night) {
  const { x, z, y, w, d, h, rot } = house;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const corner = (lx, ly, lz) => project(camera,
    x + lx * cos - lz * sin, y + ly, z + lx * sin + lz * cos);
  const c = [
    corner(-w / 2, 0, -d / 2), corner(w / 2, 0, -d / 2),
    corner(w / 2, 0, d / 2), corner(-w / 2, 0, d / 2),
    corner(-w / 2, h, -d / 2), corner(w / 2, h, -d / 2),
    corner(w / 2, h, d / 2), corner(-w / 2, h, d / 2),
  ];
  if (c.some((p) => !p)) return;
  const wall = night ? shadeHex(house.wall, 0.5) : house.wall;
  const wallDark = shadeHex(house.wall, night ? 0.34 : 0.72);
  poly(ctx, [c[0], c[1], c[5], c[4]], wall);
  poly(ctx, [c[1], c[2], c[6], c[5]], wallDark);
  poly(ctx, [c[2], c[3], c[7], c[6]], wall);
  poly(ctx, [c[3], c[0], c[4], c[7]], wallDark);
  const ridgeA = corner(-w / 2 - 2, h + h * 0.55, 0);
  const ridgeB = corner(w / 2 + 2, h + h * 0.55, 0);
  if (ridgeA && ridgeB) {
    poly(ctx, [c[4], c[5], ridgeB, ridgeA], night ? shadeHex(house.roof, 0.55) : house.roof);
    poly(ctx, [c[6], c[7], ridgeA, ridgeB], shadeHex(house.roof, night ? 0.4 : 0.78));
  }
  if (night) {
    const win = corner(0, h * 0.55, -d / 2 - 0.3);
    if (win) {
      ctx.fillStyle = '#ffd94d';
      const s = Math.max(2, 3.4 * win.scale);
      ctx.fillRect(win.x - s / 2, win.y - s / 2, s, s);
    }
  }
}

function drawTree(ctx, pt, tree, night) {
  const s = pt.scale * tree.s;
  const hgt = 30 * s, wid = 13 * s;
  ctx.fillStyle = night ? '#3a2c20' : '#6b4a2f';
  ctx.fillRect(pt.x - 1.4 * s, pt.y - 7 * s, 2.8 * s, 7 * s);
  const greens = night ? ['#123d26', '#17492e', '#1d5536'] : ['#1f6b34', '#27803e', '#31934a'];
  for (let layer = 0; layer < 3; layer++) {
    const ly = pt.y - 5 * s - layer * hgt * 0.3;
    const lw = wid * (1 - layer * 0.26);
    ctx.beginPath();
    ctx.moveTo(pt.x - lw, ly);
    ctx.lineTo(pt.x, ly - hgt * 0.52);
    ctx.lineTo(pt.x + lw, ly);
    ctx.closePath();
    ctx.fillStyle = greens[Math.min(2, Math.floor(tree.tone * 3) + layer) % 3];
    ctx.fill();
  }
}

function drawFire(ctx, state, camera, fire) {
  if (fire.size <= 0.02) {
    // Scorched patch and a last wisp: proof the drop worked.
    const pt = project(camera, fire.x, fire.y + 1, fire.z);
    if (pt) {
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, 95 * pt.scale, 30 * pt.scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(40,32,28,0.55)';
      ctx.fill();
    }
    return;
  }
  const base = project(camera, fire.x, fire.y + 1, fire.z);
  if (!base) return;
  const r = (36 + fire.size * 42) * base.scale;
  ctx.beginPath();
  ctx.ellipse(base.x, base.y, r, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(52,34,24,0.75)';
  ctx.fill();
  // Glow halo, bigger at night.
  const glowR = r * (state.paletteName === 'night' ? 2.6 : 1.7);
  const glow = ctx.createRadialGradient(base.x, base.y - r * 0.4, 4, base.x, base.y - r * 0.4, glowR);
  glow.addColorStop(0, 'rgba(255,120,20,0.5)');
  glow.addColorStop(1, 'rgba(255,80,10,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(base.x - glowR, base.y - glowR, glowR * 2, glowR * 2);
  // Flame tongues: layered teardrops flickering on the fire's own seed.
  const tongues = 9;
  for (let i = 0; i < tongues; i++) {
    const off = (i / (tongues - 1) - 0.5) * r * 1.5;
    const flick = 0.78 + 0.34 * Math.sin(state.time * 9 + fire.seed + i * 1.7);
    const fh = r * (1.25 - Math.abs(i - 4) * 0.13) * flick * (0.6 + fire.size * 0.6);
    const lean = Math.sin(state.wind.dir) * state.wind.speed * base.scale * 1.5;
    const layers = [
      ['rgba(232,58,10,0.9)', 1], ['rgba(255,122,18,0.95)', 0.68], ['rgba(255,205,60,0.98)', 0.4],
    ];
    for (const [color, f] of layers) {
      ctx.beginPath();
      ctx.moveTo(base.x + off - r * 0.17 * f, base.y);
      ctx.quadraticCurveTo(base.x + off - r * 0.1 * f, base.y - fh * f * 0.6,
        base.x + off + lean * f, base.y - fh * f);
      ctx.quadraticCurveTo(base.x + off + r * 0.12 * f, base.y - fh * f * 0.55,
        base.x + off + r * 0.17 * f, base.y);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  if (fire.steam > 0.05) {
    ctx.beginPath();
    ctx.ellipse(base.x, base.y - r * 0.8, r * 0.9, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(245,250,255,${0.35 * fire.steam})`;
    ctx.fill();
  }
}

const PARTICLE_STYLE = {
  water: (p, a) => `rgba(${30 + p.shade * 70},${165 + p.shade * 60},255,${0.88 * a})`,
  spray: (p, a) => `rgba(250,253,255,${0.85 * a})`,
  steam: (p, a) => `rgba(242,248,255,${0.4 * a})`,
  smoke: (p, a) => `rgba(${78 + p.shade * 42},${70 + p.shade * 36},${72 + p.shade * 32},${0.16 * a})`,
  ember: (p, a) => `rgba(255,${120 + p.shade * 110},30,${0.95 * a})`,
};

function drawObjects(ctx, state, camera) {
  const night = state.paletteName === 'night';
  const items = [];
  for (const house of state.houses) {
    const pt = project(camera, house.x, house.y, house.z);
    if (pt && pt.depth < 3400) items.push({ depth: pt.depth, kind: 'house', house });
  }
  for (const tree of state.trees) {
    const pt = project(camera, tree.x, tree.y, tree.z);
    if (pt && pt.depth < 1900 && pt.x > -80 && pt.x < camera.W + 80) {
      items.push({ depth: pt.depth, kind: 'tree', tree, pt });
    }
  }
  for (const fire of state.field.fires) {
    const pt = project(camera, fire.x, fire.y, fire.z);
    if (pt) items.push({ depth: pt.depth, kind: 'fire', fire });
  }
  for (const p of state.field.particles) {
    const pt = project(camera, p.x, p.y, p.z);
    if (pt && pt.depth > 22 && pt.depth < 4200) items.push({ depth: pt.depth, kind: 'particle', p, pt });
  }
  items.sort((a, b) => b.depth - a.depth);
  for (const item of items) {
    if (item.kind === 'house') drawHouse(ctx, camera, item.house, night);
    else if (item.kind === 'tree') drawTree(ctx, item.pt, item.tree, night);
    else if (item.kind === 'fire') drawFire(ctx, state, camera, item.fire);
    else {
      const p = item.p;
      const fade = 1 - p.life / p.maxLife;
      const grow = p.kind === 'smoke' || p.kind === 'steam' ? 1 + p.life * 0.55 : 1;
      const rCap = p.kind === 'smoke' || p.kind === 'steam' ? 58 : p.kind === 'spray' ? 20 : 26;
      const r = clamp(p.size * item.pt.scale * grow, 1.2, rCap);
      ctx.beginPath();
      ctx.arc(item.pt.x, item.pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = PARTICLE_STYLE[p.kind](p, clamp(fade, 0, 1));
      ctx.fill();
    }
  }
}

// ---- the waterbomber ---------------------------------------------------------
function drawPlane(ctx, state, camera) {
  if (state.camera === 'cockpit') return;
  const plane = state.plane;
  const faces = [];
  for (const face of MODEL) {
    const world = face.pts.map((p) => planePointToWorld(plane, p));
    const pts = world.map((w) => project(camera, w[0], w[1], w[2]));
    if (pts.some((p) => !p)) continue;
    const depth = pts.reduce((s, p) => s + p.depth, 0) / pts.length;
    const u = [world[1][0] - world[0][0], world[1][1] - world[0][1], world[1][2] - world[0][2]];
    const v = [world[2][0] - world[0][0], world[2][1] - world[0][1], world[2][2] - world[0][2]];
    const n = normalize(cross(u, v));
    const light = 0.93 + 0.3 * Math.abs(dot(n, SUN_DIR));
    faces.push({ pts, depth: depth + (face.bias || 0), color: shadeHex(face.color, light) });
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const f of faces) {
    poly(ctx, f.pts, f.color);
    ctx.strokeStyle = 'rgba(90,40,10,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Spinning props: translucent disc plus two blurred blades per nacelle.
  for (const side of [1, -1]) {
    const hub = planePointToWorld(plane, [side * 6.4, 2.55, -5.9]);
    const pt = project(camera, hub[0], hub[1], hub[2]);
    if (!pt) continue;
    const r = 4.6 * pt.scale;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, r * 0.32, r, plane.bank * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,36,44,0.15)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,24,30,0.75)';
    ctx.lineWidth = Math.max(2, 0.55 * pt.scale);
    for (let b = 0; b < 2; b++) {
      const a = plane.propAngle + b * Math.PI + (side > 0 ? 0 : 0.7);
      ctx.beginPath();
      ctx.moveTo(pt.x + Math.cos(a) * r * 0.3, pt.y + Math.sin(a) * r);
      ctx.lineTo(pt.x - Math.cos(a) * r * 0.3, pt.y - Math.sin(a) * r);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(2.5, 0.7 * pt.scale), 0, Math.PI * 2);
    ctx.fillStyle = '#e83a1e';
    ctx.fill();
  }
  // Nav lights: red left, green right, blinking tail strobe.
  const lights = [[-15, 4.3, 0, '#ff2a2a'], [15, 4.3, 0, '#2aff6a']];
  if (Math.sin(state.time * 6) > 0.4) lights.push([0, 7.6, 9.6, '#ffffff']);
  for (const [lx, ly, lz, color] of lights) {
    const w = planePointToWorld(plane, [lx, ly, lz]);
    const pt = project(camera, w[0], w[1], w[2]);
    if (!pt) continue;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(2.5, 0.55 * pt.scale), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

// Target ring over the nearest fire and a scoop marker over the lake, so the
// loop (scoop -> climb -> drop) reads from any screenshot.
function drawMarkers(ctx, state, camera) {
  const p = state.plane;
  const near = state.field.nearestFire(p.x, p.z);
  if (near && state.phase === 'fly') {
    const pt = project(camera, near.fire.x, near.fire.y + 95 + Math.sin(state.time * 2.4) * 7, near.fire.z);
    if (pt) {
      const r = clamp(46 * pt.scale, 15, 54);
      ctx.strokeStyle = '#ff4d1a';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y + r); ctx.lineTo(pt.x - 9, pt.y + r + 16); ctx.lineTo(pt.x + 9, pt.y + r + 16);
      ctx.closePath(); ctx.fillStyle = '#ff4d1a'; ctx.fill();
      ctx.font = '800 19px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(120,30,0,0.85)'; ctx.lineWidth = 4;
      const label = `FIRE ${Math.round(near.distance)}m`;
      ctx.strokeText(label, pt.x, pt.y - r - 10);
      ctx.fillText(label, pt.x, pt.y - r - 10);
    }
  }
  if (state.phase === 'fly' && p.tank < 35) {
    const pt = project(camera, WORLD.lake.x, WORLD.lakeLevel + 66 + Math.sin(state.time * 2) * 6, WORLD.lake.z);
    if (pt) {
      const r = clamp(40 * pt.scale, 13, 46);
      ctx.strokeStyle = '#19c2ff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.font = '800 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,70,110,0.85)'; ctx.lineWidth = 4;
      ctx.strokeText('SCOOP HERE', pt.x, pt.y - r - 9);
      ctx.fillText('SCOOP HERE', pt.x, pt.y - r - 9);
    }
  }
  // Gust ribbon: where water released now would actually land, wind drift
  // included. The cyan ring walks sideways in a gust, so aiming upwind is
  // a skill the player can see, not a guess.
  if (state.phase === 'fly' && p.tank > 4 && !p.landed && !p.scooping) {
    const ground = terrainHeight(p.x, p.z);
    const fall = Math.sqrt(2 * Math.max(12, p.y - ground) / 26);
    const lx = p.x + Math.sin(p.heading) * p.speed * 0.92 * fall
      + 0.5 * Math.sin(state.wind.dir) * state.wind.speed * 0.55 * fall * fall;
    const lz = p.z - Math.cos(p.heading) * p.speed * 0.92 * fall
      - 0.5 * Math.cos(state.wind.dir) * state.wind.speed * 0.55 * fall * fall;
    const pt = project(camera, lx, terrainHeight(lx, lz) + 6, lz);
    if (pt) {
      const r = clamp(34 * pt.scale, 13, 44);
      ctx.strokeStyle = '#19c2ff';
      ctx.lineWidth = 4;
      ctx.setLineDash([9, 7]);
      ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(pt.x - r * 0.55, pt.y); ctx.lineTo(pt.x + r * 0.55, pt.y);
      ctx.moveTo(pt.x, pt.y - r * 0.55); ctx.lineTo(pt.x, pt.y + r * 0.55);
      ctx.stroke();
      // A short pole lifts the ring's label clear of the bottom panels.
      ctx.setLineDash([5, 6]);
      ctx.beginPath(); ctx.moveTo(pt.x, pt.y); ctx.lineTo(pt.x, pt.y - r - 34); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,70,110,0.9)'; ctx.lineWidth = 4;
      ctx.strokeText('DROP LANDS HERE', pt.x, pt.y - r - 46);
      ctx.fillText('DROP LANDS HERE', pt.x, pt.y - r - 46);
    }
  }
  // Village name plates help the defence mission read at a glance.
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const v of VILLAGES) {
    const pt = project(camera, v.x, terrainHeight(v.x, v.z) + 74, v.z);
    if (!pt || pt.depth > 1750) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = 'rgba(40,50,30,0.7)';
    ctx.lineWidth = 3;
    ctx.strokeText(v.name.toUpperCase(), pt.x, pt.y);
    ctx.fillText(v.name.toUpperCase(), pt.x, pt.y);
  }
}

export function drawScene(ctx, state, W, H) {
  const camera = makeCamera(state, W, H);
  drawSky(ctx, state, camera);
  drawTerrain(ctx, state, camera);
  drawRunway(ctx, state, camera);
  drawObjects(ctx, state, camera);
  drawPlane(ctx, state, camera);
  drawMarkers(ctx, state, camera);
  return camera;
}
