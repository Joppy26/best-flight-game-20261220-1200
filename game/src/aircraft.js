// The waterbomber itself: flight model (throttle, stall, overspeed, wind
// drift, scoop drag, heat and terrain damage) plus the polygon model the
// renderer projects. Bright yellow-red, twin props, belly gates: readable
// at thumbnail size, which is the whole point of the cover shot.
import { PLANE, clamp, lerp } from './config.js';
import { terrainHeight, isWater } from './world.js';

export function createPlane(start) {
  return {
    x: start.x, y: start.y, z: start.z,
    heading: start.heading, pitch: 0, bank: 0,
    speed: start.speed, throttle: PLANE.cruiseThrottle,
    vy: 0, propAngle: 0,
    tank: 0, fuel: 100, hull: 100,
    scooping: false, dropping: false, landed: false, crashed: false,
    stallWarn: false, overspeed: false, shake: 0,
  };
}

// Wind: base direction plus slow gusts. One function, so the HUD arrow,
// smoke lean, drop drift and plane drift can never disagree.
export function windAt(mission, t) {
  const gust = 0.55 + 0.45 * Math.sin(t * 0.35) + 0.3 * Math.sin(t * 0.93 + 1.4);
  return {
    dir: mission.windBase + Math.sin(t * 0.11) * 0.35,
    speed: mission.windStrength * Math.max(0.25, gust),
    gust: clamp(gust, 0, 1.3),
  };
}

// Advance the flight model. input: {pitch, roll, throttleDelta, drop}.
// events: callbacks {onScoop, onDrop, onCrash, onLand, onHeat} for audio/HUD.
export function stepPlane(plane, input, dt, wind, events) {
  if (plane.crashed) return;
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  plane.fuel = Math.max(0, plane.fuel - PLANE.fuelBurn * plane.throttle * dt * 0.34);
  const powered = plane.fuel > 0;

  // Bank turns the nose; pitch trades speed for height like a real wing.
  const targetBank = input.roll * 0.95;
  plane.bank = lerp(plane.bank, targetBank, 1 - Math.exp(-dt * 3.2));
  const turnRate = Math.tan(plane.bank) * 9.81 / Math.max(38, plane.speed);
  plane.heading += turnRate * dt;

  const pitchAuthority = clamp(plane.speed / 55, 0.25, 1);
  plane.pitch = clamp(plane.pitch + input.pitch * dt * 0.85 * pitchAuthority, -0.62, 0.55);
  if (Math.abs(input.pitch) < 0.05) plane.pitch = lerp(plane.pitch, 0, dt * 0.55);

  const thrust = powered ? plane.throttle * 34 : 0;
  const drag = 0.0026 * plane.speed * plane.speed + (plane.scooping ? 7.5 : 0);
  const gravityAlong = -Math.sin(plane.pitch) * 21;
  plane.speed = clamp(plane.speed + (thrust - drag + gravityAlong) * dt, 0, 138);

  plane.stallWarn = plane.speed < PLANE.stallSpeed + 6;
  if (plane.speed < PLANE.stallSpeed) {
    plane.pitch = lerp(plane.pitch, -0.5, dt * 1.8);   // nose drops, wing quits
    plane.bank += Math.sin(performance.now() * 0.004) * dt * 0.5;
  }
  plane.overspeed = plane.speed > 108;
  plane.shake = plane.overspeed ? (plane.speed - 108) / 30 : plane.scooping ? 0.35 : 0;

  const vx = Math.sin(plane.heading) * Math.cos(plane.pitch) * plane.speed
    + Math.sin(wind.dir) * wind.speed * 0.55;
  const vz = -Math.cos(plane.heading) * Math.cos(plane.pitch) * plane.speed
    - Math.cos(wind.dir) * wind.speed * 0.55;
  plane.vy = Math.sin(plane.pitch) * plane.speed;
  plane.x += vx * dt;
  plane.z += vz * dt;
  plane.y += plane.vy * dt;
  plane.y = Math.min(plane.y, 760);
  plane.propAngle += dt * (6 + plane.throttle * 46);

  // Scooping: low, roughly level, over water, at planing speed. The tank
  // fills, drag bites, spray flies: the decision is when to climb away.
  const waterLevel = isWater(plane.x, plane.z);
  const overWater = waterLevel !== null;
  const skimHeight = overWater ? plane.y - waterLevel : Infinity;
  plane.scooping = overWater && skimHeight < 15 && skimHeight > -2
    && plane.speed > 42 && plane.speed < 96 && Math.abs(plane.bank) < 0.45
    && plane.tank < PLANE.tankCapacity;
  if (plane.scooping) {
    plane.tank = Math.min(PLANE.tankCapacity, plane.tank + PLANE.scoopRate * dt);
    plane.y = lerp(plane.y, waterLevel + 7.5, dt * 2.2);
    events.onScoop(dt);
  }

  // Dropping: gates open while held and the tank has water to give.
  plane.dropping = input.drop && plane.tank > 0 && !plane.landed;
  if (plane.dropping) {
    plane.tank = Math.max(0, plane.tank - PLANE.dropRate * dt);
    events.onDrop(dt);
  }

  // Ground contact: runway landing, water ditching, or terrain strike.
  const ground = terrainHeight(plane.x, plane.z);
  const floor = overWater ? waterLevel : ground;
  if (plane.y <= floor + 4.2) {
    const gentle = plane.vy > -11 && Math.abs(plane.bank) < 0.45;
    if (gentle && plane.speed < 65 && !overWater) {
      plane.y = floor + 4.2;
      plane.landed = true;
      // Wheel brakes bite harder once the throttle is chopped.
      const braking = plane.throttle < 0.25 ? 38 : 16;
      plane.speed = Math.max(0, plane.speed - dt * braking);
      plane.pitch = lerp(plane.pitch, 0, dt * 3);
      plane.bank = lerp(plane.bank, 0, dt * 3);
      events.onLand();
    } else if (overWater && gentle && plane.speed < 62) {
      plane.y = floor + 4.2;
      plane.speed = Math.max(0, plane.speed - dt * 10);
      if (plane.speed < 40) events.onDitch();
    } else if (!plane.scooping) {
      plane.crashed = true;
      plane.hull = 0;
      events.onCrash(overWater ? 'You ditched hard and broke the hull.' : 'Terrain strike. The ridge wins this round.');
    }
  } else if (plane.y > floor + 26) {
    plane.landed = false;
  }

  // Heat damage: low passes through the fire column cook the airframe.
  if (events.heatAt) {
    const heat = events.heatAt(plane.x, plane.y, plane.z);
    if (heat > 0) {
      plane.hull = Math.max(0, plane.hull - heat * dt * 7);
      events.onHeat(heat);
      if (plane.hull <= 0 && !plane.crashed) {
        plane.crashed = true;
        events.onCrash('Heat damage took the wing. Climb before you cross the column.');
      }
    }
  }
}

// Polygon model in local space: +x right wing, +y up, +z toward the tail
// (nose at -z). Faces carry a flat colour; the renderer shades by normal.
export function planeModel() {
  const Y = '#ffc21c', R = '#e83a1e', W = '#fff7e8', D = '#26313d', B = '#1b6fd1';
  const faces = [];
  const quad = (pts, color, bias = 0) => faces.push({ pts, color, bias });
  const tri = (pts, color) => faces.push({ pts, color });

  // Fuselage: tapered octagonal tube, nose to tail, yellow over red belly.
  const rings = [
    { z: -10.5, r: 0.4, y: 0.4 }, { z: -8.6, r: 1.9, y: 0.5 },
    { z: -4.5, r: 2.5, y: 0.6 }, { z: 1.5, r: 2.6, y: 0.6 },
    { z: 6.5, r: 2.0, y: 0.9 }, { z: 10.2, r: 0.9, y: 1.7 },
  ];
  const ringPts = rings.map((ring) => {
    const pts = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      pts.push([Math.cos(a) * ring.r, ring.y + Math.sin(a) * ring.r, ring.z]);
    }
    return pts;
  });
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const belly = i >= 4 && i <= 6;
      quad([ringPts[r][i], ringPts[r][j], ringPts[r + 1][j], ringPts[r + 1][i]], belly ? R : Y);
    }
  }
  // Cockpit glass.
  quad([[-1.5, 2.2, -8.2], [1.5, 2.2, -8.2], [1.9, 2.9, -5.2], [-1.9, 2.9, -5.2]], '#173a5e');
  quad([[-1.9, 2.9, -5.2], [1.9, 2.9, -5.2], [1.7, 2.7, -3.4], [-1.7, 2.7, -3.4]], '#1f4d78');

  // High wing, red tips, slight dihedral. The cover-shot silhouette.
  const wing = (side) => {
    const root = [side * 1.2, 3.1, -2.6], rootB = [side * 1.2, 3.1, 1.8];
    const tip = [side * 15, 4.3, -1.4], tipB = [side * 15, 4.3, 1.2];
    const mid = [side * 10.5, 3.9, -1.8], midB = [side * 10.5, 3.9, 1.45];
    quad([root, mid, midB, rootB], Y);
    quad([mid, tip, tipB, midB], R);
    quad([rootB, midB, mid, root].map((p) => [p[0], p[1] - 0.42, p[2]]), '#d99a10', 1.6);
    quad([midB, tipB, tip, mid].map((p) => [p[0], p[1] - 0.42, p[2]]), '#b82c14', 1.6);
    tri([tip, tipB, [tip[0], tip[1] - 0.42, tipB[2]]], R);
  };
  wing(1); wing(-1);

  // Twin engine nacelles with intake faces; props drawn separately (spinning).
  for (const side of [1, -1]) {
    const cx = side * 6.4;
    quad([[cx - 1.25, 3.6, -5.6], [cx + 1.25, 3.6, -5.6], [cx + 1.25, 1.5, -5.6], [cx - 1.25, 1.5, -5.6]], D);
    quad([[cx - 1.25, 3.6, -5.6], [cx - 1.25, 3.6, 0.6], [cx - 1.25, 1.7, 0.6], [cx - 1.25, 1.5, -5.6]], R);
    quad([[cx + 1.25, 3.6, 0.6], [cx + 1.25, 3.6, -5.6], [cx + 1.25, 1.5, -5.6], [cx + 1.25, 1.7, 0.6]], R);
    quad([[cx - 1.25, 3.6, 0.6], [cx + 1.25, 3.6, 0.6], [cx + 1.25, 3.6, -5.6], [cx - 1.25, 3.6, -5.6]], Y);
  }

  // Tail: red fin with white stripe, yellow stabilisers.
  tri([[0, 2.2, 6.2], [0, 7.6, 9.6], [0, 2.4, 10.4]], R);
  tri([[0, 5.4, 8.2], [0, 7.6, 9.6], [0, 5.2, 9.9]], W);
  for (const side of [1, -1]) {
    quad([[0, 2.6, 7.6], [side * 6.2, 3.3, 8.6], [side * 6.2, 3.3, 10.2], [0, 2.6, 10.3]], Y);
  }
  // Belly gates and scoop probes: the mechanic, visible on the airframe.
  quad([[-1.7, -2.05, -1.5], [1.7, -2.05, -1.5], [1.7, -2.05, 3.6], [-1.7, -2.05, 3.6]], B);
  for (const side of [1, -1]) {
    quad([[side * 1.1, -1.9, 3.8], [side * 1.9, -1.9, 3.8], [side * 1.9, -3.1, 5.2], [side * 1.1, -3.1, 5.2]], D);
  }
  // Wing floats.
  for (const side of [1, -1]) {
    quad([[side * 10.6, 1.5, -3.6], [side * 12.2, 1.5, -3.6], [side * 12.2, 0.1, 1.8], [side * 10.6, 0.1, 1.8]], R);
    quad([[side * 11.05, 1.4, -0.9], [side * 11.85, 1.4, -0.9], [side * 11.85, 3.8, -0.9], [side * 11.05, 3.8, -0.9]], D);
    quad([[side * 11.05, 1.4, 0.3], [side * 11.85, 1.4, 0.3], [side * 11.85, 3.8, 0.3], [side * 11.05, 3.8, 0.3]], D);
  }
  return faces;
}

// Rotate a local model point into the world by bank, pitch, heading.
export function planePointToWorld(plane, p) {
  let [x, y, z] = p;
  const cb = Math.cos(plane.bank), sb = Math.sin(plane.bank);
  [x, y] = [x * cb - y * sb, x * sb + y * cb];
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  [y, z] = [y * cp - z * sp, y * sp + z * cp];
  const ch = Math.cos(plane.heading), sh = Math.sin(plane.heading);
  const wx = x * ch - z * sh;
  const wz = x * sh + z * ch;
  return [plane.x + wx, plane.y + y, plane.z + wz];
}
