// The volcanic archipelago: analytic heightfield, lake, volcano, runway,
// villages and tree scatter. Everything is a pure function of (x, z) so the
// renderer, physics and fire placement all agree on where the ground is.
import { WORLD, clamp, smooth, dist2d, makeRng } from './config.js';

// Layered sine hills: cheap, smooth, and identical on every machine.
function hillNoise(x, z) {
  return Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6) * 46
    + Math.sin(x * 0.0042 - z * 0.0031) * 22
    + Math.sin((x + z) * 0.0091) * 7
    + Math.cos(x * 0.017 - z * 0.013) * 2.6;
}

// Cone with a crater dip and radial lava gullies for the volcano.
function volcanoHeight(x, z) {
  const v = WORLD.volcano;
  const d = dist2d(x, z, v.x, v.z);
  if (d > v.r) return 0;
  const t = 1 - d / v.r;
  let h = Math.pow(t, 1.55) * v.peak;
  const ang = Math.atan2(z - v.z, x - v.x);
  h += Math.sin(ang * 9 + d * 0.01) * 14 * t;          // gullies
  if (d < 130) h -= (1 - d / 130) * 95;                  // crater bowl
  return h;
}

// Flatten a rectangle (the runway apron) toward a fixed altitude.
function flattenRect(h, x, z, cx, cz, halfLen, halfWid, alt, feather) {
  const dx = Math.abs(x - cx), dz = Math.abs(z - cz);
  const ox = Math.max(0, dx - halfLen), oz = Math.max(0, dz - halfWid);
  const outside = Math.hypot(ox, oz);
  const t = smooth(outside / feather);
  return alt + (h - alt) * t;
}

export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const island = smooth((2050 - r) / 750);               // 1 inland, 0 at sea
  let h = -26 + island * (58 + hillNoise(x, z));
  // Eastern ridge the third mission defends.
  const ridge = Math.exp(-Math.pow((x - 1250) / 520, 2)) * smooth((900 - Math.abs(z + 250)) / 900);
  h += ridge * 150;
  h += volcanoHeight(x, z) * Math.max(island, 0.25);
  // Lake basin carved below lake level, with a soft beach rim.
  const lake = WORLD.lake;
  const ld = dist2d(x, z, lake.x, lake.z);
  if (ld < lake.r + 260) {
    const basin = -6 + smooth((ld - lake.r * 0.55) / (lake.r * 0.75)) * 40;
    h = Math.min(h, basin + Math.max(0, ld - lake.r) * 0.05);
    if (ld > lake.r) h = Math.max(h, WORLD.lakeLevel + (ld - lake.r) * 0.06);
  }
  // A second smaller island south-east for the archipelago read.
  const isle2 = smooth((620 - dist2d(x, z, 1750, 1450)) / 380);
  h = Math.max(h, -24 + isle2 * (70 + hillNoise(x * 1.4, z * 1.4) * 0.6));
  const rw = WORLD.runway;
  h = flattenRect(h, x, z, rw.x, rw.z, rw.len / 2 + 60, rw.wid / 2 + 70, rw.alt, 240);
  return h;
}

export function isWater(x, z) {
  const lake = WORLD.lake;
  if (dist2d(x, z, lake.x, lake.z) < lake.r) return WORLD.lakeLevel;
  if (terrainHeight(x, z) < WORLD.seaLevel + 1) return WORLD.seaLevel;
  return null;
}

// Ground colour by altitude, slope and moisture band. Golden-hour grading:
// warm grass, deep forest, pale sand, ash-grey volcano, glowing crater rim.
export function terrainColor(x, z, h, slope) {
  const v = WORLD.volcano;
  const vd = dist2d(x, z, v.x, v.z);
  if (vd < 150 && h > 250) return '#4a3436';             // crater ash
  if (vd < 420 && h > 130) return slope > 0.55 ? '#5c4a44' : '#6e5a4e';
  if (h < 2.5) return '#e8cf96';                          // sand
  if (h < 12) return '#a8c95e';                           // shore meadow
  if (slope > 0.85) return '#8a7a68';                     // rock faces
  if (h > 210) return '#7d7468';                          // high rock
  const forest = Math.sin(x * 0.006 + z * 0.004) + Math.cos(z * 0.005 - x * 0.002);
  if (h > 34 && forest > 0.25) return '#2e7d3e';          // pine forest
  if (h > 90) return '#5da24a';                           // hill grass
  return '#79bd4e';                                       // lowland green
}

export const VILLAGES = [
  { name: 'Kala Bay', x: 980, z: 240, houses: 14 },
  { name: 'Emberford', x: -240, z: -620, houses: 12 },
  { name: 'Ridge Town', x: 1180, z: -420, houses: 11 },
];

// Deterministic houses: white walls, terracotta roofs, clustered on lanes.
export function buildHouses() {
  const rng = makeRng(20261220);
  const houses = [];
  for (const v of VILLAGES) {
    for (let i = 0; i < v.houses; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = 26 + rng() * 130;
      const x = v.x + Math.cos(ang) * rad;
      const z = v.z + Math.sin(ang) * rad * 0.75;
      houses.push({
        x, z, y: terrainHeight(x, z),
        w: 15 + rng() * 12, d: 13 + rng() * 10, h: 10 + rng() * 8,
        rot: Math.floor(rng() * 4) * Math.PI / 2 + (rng() - 0.5) * 0.3,
        wall: ['#fff6e6', '#ffe9c9', '#f7e3d0', '#eaf2ff'][Math.floor(rng() * 4)],
        roof: ['#d94f30', '#c23b2a', '#e0683c', '#a83a32'][Math.floor(rng() * 4)],
        village: v.name,
      });
    }
  }
  return houses;
}

// Pine trees on forested slopes, kept off water, runway and villages.
export function buildTrees() {
  const rng = makeRng(987654);
  const trees = [];
  for (let i = 0; i < 2600 && trees.length < 850; i++) {
    const x = (rng() - 0.5) * 3900;
    const z = (rng() - 0.5) * 3900;
    const h = terrainHeight(x, z);
    if (h < 14 || h > 240) continue;
    if (dist2d(x, z, WORLD.lake.x, WORLD.lake.z) < WORLD.lake.r + 30) continue;
    if (Math.abs(x - WORLD.runway.x) < 520 && Math.abs(z - WORLD.runway.z) < 150) continue;
    if (VILLAGES.some((v) => dist2d(x, z, v.x, v.z) < 190)) continue;
    trees.push({ x, z, y: h, s: 0.75 + rng() * 0.9, tone: rng() });
  }
  return trees;
}

// Puffy billboard clouds drifting with the wind, seeded once.
export function buildClouds() {
  const rng = makeRng(424242);
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rng() - 0.5) * 5200, z: (rng() - 0.5) * 5200,
      y: 430 + rng() * 260, s: 130 + rng() * 240, puffs: 3 + Math.floor(rng() * 3),
      seed: rng() * 100,
    });
  }
  return clouds;
}

export const clampToWorld = (v) => clamp(v, -WORLD.extent / 2, WORLD.extent / 2);
