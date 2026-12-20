// Wildfires, the water they fear, and every particle in the sky: flame
// tongues, leaning smoke columns, scoop spray, the blue drop arc and steam.
// Fires grow and creep toward their village; water shrinks them; steam is
// the receipt that a drop landed.
import { clamp, dist2d, makeRng } from './config.js';
import { terrainHeight, VILLAGES } from './world.js';

export class FireField {
  constructor(mission) {
    this.fires = mission.fires.map((f) => ({
      x: f.x, z: f.z, y: terrainHeight(f.x, f.z),
      size: f.size,            // 0..1.15, 0 means out
      seed: Math.random() * 100,
      steam: 0,
    }));
    this.initialTotal = this.fires.reduce((s, f) => s + f.size, 0);
    this.particles = [];       // {kind,x,y,z,vx,vy,vz,life,maxLife,size}
    this.rng = makeRng(13579);
  }

  get totalSize() { return this.fires.reduce((s, f) => s + Math.max(0, f.size), 0); }
  get percentLeft() { return Math.round(100 * this.totalSize / this.initialTotal); }
  get allOut() { return this.fires.every((f) => f.size <= 0.02); }
  get outCount() { return this.fires.filter((f) => f.size <= 0.02).length; }

  nearestFire(x, z) {
    let best = null, bestD = Infinity;
    for (const f of this.fires) {
      if (f.size <= 0.02) continue;
      const d = dist2d(x, z, f.x, f.z);
      if (d < bestD) { bestD = d; best = f; }
    }
    return best ? { fire: best, distance: bestD } : null;
  }

  // Fires breathe: grow slowly, creep downwind toward the nearest village,
  // and threaten it when close. Returns village danger 0..1 for the HUD.
  update(dt, wind, elapsed) {
    let danger = 0;
    for (const f of this.fires) {
      if (f.size <= 0.02) { f.size = 0; continue; }
      f.size = Math.min(1.15, f.size + dt * 0.0045);
      const village = VILLAGES.reduce((a, v) =>
        dist2d(f.x, f.z, v.x, v.z) < dist2d(f.x, f.z, a.x, a.z) ? v : a);
      const vd = dist2d(f.x, f.z, village.x, village.z);
      const creep = dt * (2.2 + f.size * 2.4);
      f.x += ((village.x - f.x) / vd) * creep * 0.55 + Math.sin(wind.dir) * creep * 0.45;
      f.z += ((village.z - f.z) / vd) * creep * 0.55 - Math.cos(wind.dir) * creep * 0.45;
      f.y = terrainHeight(f.x, f.z);
      f.steam = Math.max(0, f.steam - dt * 0.5);
      danger = Math.max(danger, clamp(1 - vd / 620, 0, 1) * f.size);
      this.emitSmoke(f, dt, wind, elapsed);
      this.emitFlames(f, dt);
    }
    const doused = this.updateParticles(dt, wind);
    return { danger, doused };
  }

  emitSmoke(f, dt, wind, elapsed) {
    const rate = 26 * f.size;
    if (this.rng() < rate * dt) {
      this.particles.push({
        kind: 'smoke',
        x: f.x + (this.rng() - 0.5) * 60 * f.size,
        y: f.y + 26 + this.rng() * 30,
        z: f.z + (this.rng() - 0.5) * 60 * f.size,
        vx: Math.sin(wind.dir) * wind.speed * 1.6,
        vy: 17 + this.rng() * 12,
        vz: -Math.cos(wind.dir) * wind.speed * 1.6,
        life: 0, maxLife: 4.5 + this.rng() * 3,
        size: 22 + this.rng() * 26 + f.size * 22,
        shade: this.rng(),
      });
    }
    void elapsed;
  }

  emitFlames(f, dt) {
    if (this.rng() < 40 * f.size * dt) {
      this.particles.push({
        kind: 'ember',
        x: f.x + (this.rng() - 0.5) * 95 * f.size,
        y: f.y + 4 + this.rng() * 16,
        z: f.z + (this.rng() - 0.5) * 95 * f.size,
        vx: (this.rng() - 0.5) * 6, vy: 22 + this.rng() * 26, vz: (this.rng() - 0.5) * 6,
        life: 0, maxLife: 0.9 + this.rng() * 0.9,
        size: 3 + this.rng() * 5, shade: this.rng(),
      });
    }
  }

  // White wake while the scoops bite the lake surface.
  emitScoopSpray(plane, dt) {
    const n = Math.round(90 * dt) + 1;
    for (let i = 0; i < n; i++) {
      const back = 8 + this.rng() * 14;
      this.particles.push({
        kind: 'spray',
        x: plane.x - Math.sin(plane.heading) * back + (this.rng() - 0.5) * 9,
        y: plane.y - 3 + this.rng() * 4,
        z: plane.z + Math.cos(plane.heading) * back + (this.rng() - 0.5) * 9,
        vx: -Math.sin(plane.heading) * plane.speed * 0.35 + (this.rng() - 0.5) * 10,
        vy: 9 + this.rng() * 15,
        vz: Math.cos(plane.heading) * plane.speed * 0.35 + (this.rng() - 0.5) * 10,
        life: 0, maxLife: 0.8 + this.rng() * 0.7,
        size: 4 + this.rng() * 8, shade: this.rng(),
      });
    }
  }

  // The money shot: a fat blue arc of water leaving the belly gates.
  emitDrop(plane, dt) {
    const n = Math.round(150 * dt) + 2;
    for (let i = 0; i < n; i++) {
      this.particles.push({
        kind: 'water',
        x: plane.x + (this.rng() - 0.5) * 7,
        y: plane.y - 3.5,
        z: plane.z + (this.rng() - 0.5) * 7,
        vx: Math.sin(plane.heading) * plane.speed * 0.92 + (this.rng() - 0.5) * 7,
        vy: -4 - this.rng() * 5,
        vz: -Math.cos(plane.heading) * plane.speed * 0.92 + (this.rng() - 0.5) * 7,
        life: 0, maxLife: 3.2,
        size: 5 + this.rng() * 8, shade: this.rng(),
      });
    }
  }

  emitSteam(x, y, z, strength) {
    for (let i = 0; i < 7 * strength; i++) {
      this.particles.push({
        kind: 'steam',
        x: x + (this.rng() - 0.5) * 46, y: y + 6 + this.rng() * 12,
        z: z + (this.rng() - 0.5) * 46,
        vx: (this.rng() - 0.5) * 8, vy: 15 + this.rng() * 16, vz: (this.rng() - 0.5) * 8,
        life: 0, maxLife: 1.6 + this.rng() * 1.4,
        size: 16 + this.rng() * 22, shade: this.rng(),
      });
    }
  }

  // Water particles that reach the ground douse fires inside the splash.
  // Returns litres-on-target this frame so the caller can score the drop.
  updateParticles(dt, wind) {
    let doused = 0;
    const keep = [];
    for (const p of this.particles) {
      p.life += dt;
      if (p.life > p.maxLife) continue;
      if (p.kind === 'water' || p.kind === 'spray' || p.kind === 'ember') p.vy -= 26 * dt;
      if (p.kind === 'water') {
        p.vx += Math.sin(wind.dir) * wind.speed * dt * 0.55;
        p.vz += -Math.cos(wind.dir) * wind.speed * dt * 0.55;
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.kind === 'water') {
        const ground = terrainHeight(p.x, p.z);
        if (p.y <= ground + 3) {
          for (const f of this.fires) {
            if (f.size <= 0.02) continue;
            const d = dist2d(p.x, p.z, f.x, f.z);
            const radius = 95 + f.size * 55;
            if (d < radius) {
              const hit = 0.0016 * (1 - d / radius);
              f.size = Math.max(0, f.size - hit);
              f.steam = Math.min(1, f.steam + 0.25);
              doused += hit;
              if (this.rng() < 0.35) this.emitSteam(p.x, ground, p.z, 0.5);
            }
          }
          continue;
        }
      }
      keep.push(p);
    }
    this.particles = keep.slice(-1400);
    return doused;
  }

  // Pre-seed a staged screenshot: smoke column, spray wake, water arc, steam.
  seedShotParticles(plane, wind, mode = 'drop') {
    for (const f of this.fires) {
      for (let i = 0; i < 24; i++) {
        const t = i / 24;
        this.particles.push({
          kind: 'smoke',
          x: f.x + Math.sin(wind.dir) * wind.speed * t * 13 + (this.rng() - 0.5) * 46,
          y: f.y + 30 + t * 230,
          z: f.z - Math.cos(wind.dir) * wind.speed * t * 13 + (this.rng() - 0.5) * 46,
          vx: 0, vy: 0, vz: 0, life: t * 3, maxLife: 6,
          size: 15 + t * 34, shade: this.rng(),
        });
      }
      for (let i = 0; i < 30; i++) {
        this.particles.push({
          kind: 'ember',
          x: f.x + (this.rng() - 0.5) * 110 * f.size,
          y: f.y + 6 + this.rng() * 52,
          z: f.z + (this.rng() - 0.5) * 110 * f.size,
          vx: 0, vy: 0, vz: 0, life: this.rng() * 0.5, maxLife: 1.6,
          size: 3 + this.rng() * 5, shade: this.rng(),
        });
      }
    }
    if (plane && mode === 'scoop') {
      // A long white rooster tail: the skim has been running for seconds,
      // which is exactly what the one-skim full-scoop bonus rewards.
      for (let i = 0; i < 150; i++) {
        const back = 6 + this.rng() * 30;
        const side = (this.rng() < 0.5 ? -1 : 1) * (5 + this.rng() * 11);
        this.particles.push({
          kind: 'spray',
          x: plane.x - Math.sin(plane.heading) * back + Math.cos(plane.heading) * side,
          y: plane.y - 4 + Math.sin((back / 40) * Math.PI) * 9 + this.rng() * 8,
          z: plane.z + Math.cos(plane.heading) * back + Math.sin(plane.heading) * side,
          vx: 0, vy: 0, vz: 0, life: this.rng() * 0.4, maxLife: 1.4,
          size: 5 + this.rng() * 11, shade: this.rng(),
        });
      }
    } else if (plane) {
      // Water arc ahead-below the gates, already falling toward the fire.
      for (let i = 0; i < 110; i++) {
        const t = i / 110;
        const along = t * 205;
        this.particles.push({
          kind: 'water',
          x: plane.x + Math.sin(plane.heading) * along + (this.rng() - 0.5) * (8 + t * 52),
          y: plane.y - 4 - t * t * 60 + (this.rng() - 0.5) * 6,
          z: plane.z - Math.cos(plane.heading) * along + (this.rng() - 0.5) * (8 + t * 52),
          vx: 0, vy: 0, vz: 0, life: t, maxLife: 3,
          size: 4.5 + t * 8 + this.rng() * 4, shade: this.rng(),
        });
      }
      // Scoop spray still boiling off the hull behind.
      for (let i = 0; i < 44; i++) {
        const back = 12 + this.rng() * 52;
        this.particles.push({
          kind: 'spray',
          x: plane.x - Math.sin(plane.heading) * back + (this.rng() - 0.5) * (8 + back * 0.35),
          y: plane.y - 6 - back * 0.16 + this.rng() * 9,
          z: plane.z + Math.cos(plane.heading) * back + (this.rng() - 0.5) * (8 + back * 0.35),
          vx: 0, vy: 0, vz: 0, life: this.rng() * 0.4, maxLife: 1.4,
          size: 2.5 + this.rng() * 5, shade: this.rng(),
        });
      }
    }
  }
}
