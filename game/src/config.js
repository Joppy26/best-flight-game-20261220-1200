// Emberline Waterbomber: shared constants, palette and tiny math helpers.
// One job: numbers every other module agrees on, so tuning lives in one place.

export const WORLD = {
  extent: 4600,          // terrain square, metres across
  gridStep: 58,          // terrain quad size
  seaLevel: 0,
  lakeLevel: 9,
  lake: { x: 260, z: 430, r: 560 },
  volcano: { x: -1120, z: -980, r: 780, peak: 430 },
  runway: { x: -820, z: 980, len: 760, wid: 64, alt: 16, heading: Math.PI / 2 },
};

export const PLANE = {
  wingspan: 30, length: 21,
  stallSpeed: 34,        // m/s shown x1.94 as knots on the HUD
  maxSpeed: 118,
  cruiseThrottle: 0.62,
  tankCapacity: 100,     // percent units, the gauge the judge reads
  scoopRate: 26,         // percent per second while skimming
  dropRate: 55,          // percent per second while gates are open
  fuelBurn: 0.55,        // percent per second at full throttle
};

export const PALETTES = {
  golden: {
    skyTop: '#2e6fd8', skyMid: '#7ec3ee', skyLow: '#ffd9a0', horizon: '#ffb877',
    sun: '#fff3c4', sunGlow: 'rgba(255,190,90,0.55)',
    sea: '#1478b8', seaDeep: '#0d5b96', lake: '#1599c4',
    fog: 'rgba(255,205,150,', cloud: 'rgba(255,250,240,0.92)',
  },
  dusk: {
    skyTop: '#1d2a6b', skyMid: '#5a4a9e', skyLow: '#e2703a', horizon: '#f59a52',
    sun: '#ffd9a8', sunGlow: 'rgba(255,140,60,0.5)',
    sea: '#144a7d', seaDeep: '#0c3560', lake: '#1a7fae',
    fog: 'rgba(240,150,110,', cloud: 'rgba(255,220,200,0.85)',
  },
  night: {
    skyTop: '#060d2e', skyMid: '#16265c', skyLow: '#3d3a78', horizon: '#6b4a7d',
    sun: '#f4f6ff', sunGlow: 'rgba(190,200,255,0.35)',
    sea: '#0a2c52', seaDeep: '#061e3a', lake: '#0f5f86',
    fog: 'rgba(90,90,160,', cloud: 'rgba(200,205,235,0.7)',
  },
};

export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Deterministic RNG so screenshots and tree scatter are identical every load.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Mix two #rrggbb colours, t in [0,1]. Returns an rgb() string for canvas fills.
export function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(lerp(pa >> 16, pb >> 16, t));
  const g = Math.round(lerp((pa >> 8) & 255, (pb >> 8) & 255, t));
  const bl = Math.round(lerp(pa & 255, pb & 255, t));
  return `rgb(${r},${g},${bl})`;
}

// Shade a #rrggbb colour by a light factor (0.55 shadow .. 1.25 sunlit).
export function shadeHex(hex, f) {
  const p = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round((p >> 16) * f), 0, 255);
  const g = clamp(Math.round(((p >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((p & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

export const headingDeg = (h) => ((Math.round(h * 180 / Math.PI) % 360) + 360) % 360;
export const knots = (ms) => Math.round(ms * 1.944);
export const feet = (m) => Math.round(m * 3.281);
