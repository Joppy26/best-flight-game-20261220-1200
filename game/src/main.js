// Emberline Waterbomber: game state, mission flow and the main loop.
// Title (live island behind it) -> fly the scoop/drop loop -> land to win,
// or lose the hull, the fuel, or the village. Restart is always one key.
import { PALETTES, WORLD, clamp } from './config.js';
import { buildHouses, buildTrees, buildClouds, VILLAGES } from './world.js';
import { createPlane, stepPlane, windAt } from './aircraft.js';
import { FireField } from './fires.js';
import { MISSIONS, missionById, gradeSortie } from './missions.js';
import { drawScene } from './render.js';
import { drawHud, drawCockpit, drawTitle, drawEnd } from './hud.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = new Input(canvas);
const sound = new SoundBank();

const state = {
  phase: 'title',            // title | fly | won | lost
  paused: false,
  camera: 'chase',           // chase | cockpit | orbit
  missions: MISSIONS,
  selectedMission: 1,
  mission: MISSIONS[0],
  paletteName: 'golden',
  palette: PALETTES.golden,
  plane: createPlane(MISSIONS[0].start),
  field: new FireField(MISSIONS[0]),
  houses: buildHouses(),
  trees: buildTrees(),
  clouds: buildClouds(),
  wind: { dir: 0.35, speed: 6, gust: 0.6 },
  time: 0,
  elapsed: 0,
  banner: '',
  bannerUntil: 0,
  villageDanger: 0,
  firesOut: 0,
  dropsWasted: 0,
  dropSession: null,
  // The scoring layer clones do not have: chained dousing drops inside a
  // shrinking window, a one-skim full scoop that doubles the next drop,
  // and a low-drop risk bonus paid for flying through the heat column.
  combo: freshCombo(),
  endReason: '',
  result: null,
  compactEnd: false,
  shotMode: false,
  announced: '',
};

function freshCombo() {
  return {
    chain: 0,          // consecutive dousing drops inside the window
    timer: 0,          // seconds left before the chain cools off
    bestChain: 0,
    score: 0,          // combo points, folded into the sortie grade
    scoopGain: 0,      // tank percent gained in the current single skim
    fullScoopArmed: false, // one-skim full tank: next drop pays double
    popups: [],        // {text, sub, color, born, ttl}
  };
}

function pushPopup(text, sub, color = '#ffd94d') {
  state.combo.popups.push({ text, sub, color, born: state.time, ttl: 2.8 });
  if (state.combo.popups.length > 3) state.combo.popups.shift();
}

// Judge one finished drop: hit extends the chain and pays out with every
// bonus the pilot stacked; a miss breaks the chain on the spot.
function settleDrop(session) {
  const c = state.combo;
  if (session.doused < 0.004) {
    state.dropsWasted++;
    if (c.chain > 0) pushPopup('CHAIN LOST', 'that drop missed — aim upwind', '#ff8a6a');
    c.chain = 0;
    c.timer = 0;
    c.fullScoopArmed = false;
    setBanner('That drop missed — aim upwind of the flames', 3.5);
    return;
  }
  c.chain = c.timer > 0 ? c.chain + 1 : 1;
  c.timer = 18;
  c.bestChain = Math.max(c.bestChain, c.chain);
  const mult = Math.min(5, c.chain);
  const tags = [];
  let factor = mult;
  if (c.fullScoopArmed) { factor *= 2; tags.push('FULL SCOOP x2'); }
  // Low drop: gates opened under 115 m, inside the heat, for +50%.
  if (session.startAlt < 115) { factor *= 1.5; tags.push('LOW DROP +50%'); }
  if (session.doused >= 0.12) tags.push('DIRECT HIT');
  const base = 240 + Math.min(760, session.doused * 2600) + session.used * 3;
  const points = Math.round(base * factor);
  c.score += points;
  c.fullScoopArmed = false;
  pushPopup(`+${points.toLocaleString('en-US')}  DROP CHAIN x${mult}`,
    tags.length ? tags.join(' · ') : 'chain again within 18s to raise the multiplier');
  sound.blip(620 + mult * 90, 0.25, 'triangle', 0.12);
  setBanner(`Direct hit — fire down to ${state.field.percentLeft}% · chain x${mult}`, 3.5);
}

let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function announce(text) {
  if (state.announced !== text) {
    state.announced = text;
    if (statusEl) statusEl.textContent = text;
  }
}

function setBanner(text, seconds = 5) {
  state.banner = text;
  state.bannerUntil = state.time + seconds;
}

function startMission(id) {
  const mission = missionById(id);
  state.mission = mission;
  state.selectedMission = id;
  state.paletteName = mission.palette;
  state.palette = PALETTES[mission.palette];
  state.plane = createPlane(mission.start);
  state.field = new FireField(mission);
  state.phase = 'fly';
  state.paused = false;
  state.camera = 'chase';
  state.elapsed = 0;
  state.firesOut = 0;
  state.dropsWasted = 0;
  state.dropSession = null;
  state.combo = freshCombo();
  state.result = null;
  state.compactEnd = false;
  state.endReason = '';
  setBanner(`${mission.name} · ${mission.brief}`, 8);
  announce(`${mission.name}. ${mission.brief}`);
}

function endSortie(won, reason) {
  state.phase = won ? 'won' : 'lost';
  state.endReason = reason;
  state.firesOut = state.field.outCount;
  if (won) {
    state.result = gradeSortie(state);
    sound.chime();
  } else {
    sound.thud();
  }
  sound.setNoise(0, 900);
  announce(won ? `Mission complete. ${reason}` : `Sortie lost. ${reason}`);
}

function heatAt(x, y, z) {
  let heat = 0;
  for (const f of state.field.fires) {
    if (f.size <= 0.02) continue;
    const d = Math.hypot(x - f.x, z - f.z);
    const ceiling = f.y + 105;
    if (d < 150 && y < ceiling) {
      heat = Math.max(heat, (1 - d / 150) * (1 - Math.max(0, y - f.y) / 105) * f.size);
    }
  }
  return heat;
}

function onRunway(plane) {
  const rw = WORLD.runway;
  return Math.abs(plane.x - rw.x) < rw.len / 2
    && Math.abs(plane.z - rw.z) < rw.wid / 2 + 14
    && plane.y < rw.alt + 9;
}

function handleEvents() {
  for (const key of input.drainEvents()) {
    sound.ensure();
    if (key === 'm') {
      const muted = sound.toggleMute();
      setBanner(muted ? 'Sound off' : 'Sound on', 2);
      continue;
    }
    if (state.phase === 'title') {
      if (key === '1' || key === '2' || key === '3') {
        state.selectedMission = Number(key);
        const m = missionById(state.selectedMission);
        state.mission = m;
        state.paletteName = m.palette;
        state.palette = PALETTES[m.palette];
        state.field = new FireField(m);
      } else if (key === 'enter' || key === ' ') {
        startMission(state.selectedMission);
      }
      continue;
    }
    if (state.phase === 'won' || state.phase === 'lost') {
      if (key === 't') { state.phase = 'title'; state.compactEnd = false; }
      else if (key === 'enter' && state.phase === 'won' && state.mission.id < 3) {
        startMission(state.mission.id + 1);
      } else if (key === 'enter' || key === 'r') {
        startMission(state.mission.id);
      }
      continue;
    }
    // Flying.
    if (key === 'c') {
      state.camera = state.camera === 'chase' ? 'cockpit'
        : state.camera === 'cockpit' ? 'orbit' : 'chase';
      setBanner(`Camera: ${state.camera}`, 2);
    } else if (key === 'p' || key === 'escape') {
      state.paused = !state.paused;
      setBanner(state.paused ? 'Paused — P to resume' : 'Back in the air', 2);
    } else if (key === 'r') {
      startMission(state.mission.id);
    } else if (key === 't') {
      state.phase = 'title';
    }
  }
}

function update(dt) {
  state.time += dt;
  state.wind = windAt(state.mission, state.time);
  if (state.banner && state.time > state.bannerUntil && state.phase === 'fly') {
    state.banner = objectiveText();
  }

  if (state.phase === 'title') {
    // Living backdrop: the bomber circles the lake behind the title.
    const p = state.plane;
    p.heading += dt * 0.09;
    p.bank = 0.42;
    p.pitch = 0.02;
    p.speed = 72;
    p.x += Math.sin(p.heading) * p.speed * dt;
    p.z += -Math.cos(p.heading) * p.speed * dt;
    p.y = 165 + Math.sin(state.time * 0.4) * 14;
    p.propAngle += dt * 30;
    state.field.update(dt, state.wind, state.time);
    sound.setEngine(0.4, p.speed, false);
    return;
  }
  if (state.phase !== 'fly' || state.paused) {
    state.field.update(dt * 0.4, state.wind, state.time);
    sound.setEngine(0, 0, false);
    sound.setNoise(0, 900);
    return;
  }

  state.elapsed += dt;
  const plane = state.plane;
  const controls = input.poll();
  let noiseLevel = 0, noiseFreq = 900;

  // Chain window cools in real time; popups age out on the same clock.
  const combo = state.combo;
  if (combo.timer > 0) {
    combo.timer -= dt;
    if (combo.timer <= 0 && combo.chain > 0) {
      combo.chain = 0;
      pushPopup('CHAIN COOLED', 'douse again to restart the multiplier', '#bfe3ff');
    }
  }
  combo.popups = combo.popups.filter((p) => state.time - p.born < p.ttl);
  const tankBefore = plane.tank;
  const scoopingBefore = plane.scooping;

  stepPlane(plane, controls, dt, state.wind, {
    onScoop: (d) => {
      state.field.emitScoopSpray(plane, d);
      noiseLevel = 0.22; noiseFreq = 620;
      if (plane.tank >= 99.5) setBanner('TANK FULL — climb and line up on the fire', 3);
    },
    onDrop: (d) => {
      state.field.emitDrop(plane, d);
      noiseLevel = 0.18; noiseFreq = 1500;
      if (!state.dropSession) {
        state.dropSession = { used: 0, doused: 0, startAlt: plane.y, wait: 0 };
      }
      state.dropSession.used += d;
      state.dropSession.wait = 0;
    },
    onLand: () => {
      if (onRunway(plane) && plane.speed < 30) {
        const refuelling = plane.fuel < 99 || plane.hull < 99;
        plane.fuel = clamp(plane.fuel + dt * 14, 0, 100);
        plane.hull = clamp(plane.hull + dt * 11, 0, 100);
        if (refuelling) setBanner('ON THE RUNWAY — refuelling and repairing…', 2);
        if (state.field.allOut && plane.speed < 9) {
          endSortie(true, `Every fire is out and ${state.mission.villageAtRisk} is safe.`);
        }
      }
    },
    onDitch: () => setBanner('Floating on the lake — full throttle to take off again', 4),
    onCrash: (reason) => endSortie(false, reason),
    onHeat: () => { noiseLevel = Math.max(noiseLevel, 0.12); noiseFreq = 2600; },
    heatAt,
  });
  if (state.phase !== 'fly') return;

  // One-skim scoop tracking: fill from near-empty to full without leaving
  // the water and the next drop pays double. Climb away early, no bonus.
  if (plane.scooping) {
    combo.scoopGain += Math.max(0, plane.tank - tankBefore);
  } else if (scoopingBefore) {
    if (plane.tank >= 97 && combo.scoopGain >= 55 && !combo.fullScoopArmed) {
      combo.fullScoopArmed = true;
      pushPopup('FULL SCOOP ARMED x2', 'one skim, full tank — next drop pays double', '#4dd2ff');
      setBanner('FULL SCOOP — next drop pays double, do not waste it', 3.5);
      sound.blip(880, 0.3, 'triangle', 0.12);
    } else if (combo.scoopGain >= 30) {
      pushPopup(`SCOOP +${Math.round(combo.scoopGain)}%`, 'stay on the water to full for the x2 bonus', '#8fe3ff');
    }
    combo.scoopGain = 0;
  }

  const { danger, doused } = state.field.update(dt, state.wind, state.time);
  state.villageDanger = danger;
  if (state.dropSession) {
    state.dropSession.doused += doused;
    // Wait for the arc to land before judging: water released at altitude
    // needs ~2 s to reach the flames, so an instant verdict called every
    // high drop a miss.
    if (!plane.dropping && state.dropSession.used > 0.35) {
      state.dropSession.wait += dt;
      if (state.dropSession.wait >= 2.1) {
        settleDrop(state.dropSession);
        state.dropSession = null;
      }
    }
  }

  state.firesOut = state.field.outCount;

  // Village burns if a fire reaches its houses.
  for (const f of state.field.fires) {
    if (f.size <= 0.02) continue;
    for (const v of VILLAGES) {
      if (Math.hypot(f.x - v.x, f.z - v.z) < 105) {
        endSortie(false, `${v.name} caught fire. The fires must never reach the houses.`);
        return;
      }
    }
  }
  if (plane.fuel <= 0 && plane.y <= 30 && plane.speed < 40 && !onRunway(plane)) {
    endSortie(false, 'Out of fuel short of the runway. Land earlier next sortie.');
    return;
  }
  if (state.field.allOut && !state.banner.includes('FIRES OUT')) {
    setBanner('FIRES OUT — land on the runway to finish the sortie', 6);
    sound.chime();
  }

  if (plane.stallWarn && !plane.landed) sound.alarm(state.time);
  sound.setEngine(plane.throttle, plane.speed, true);
  sound.setNoise(noiseLevel, noiseFreq);
  announce(`Altitude ${Math.round(plane.y)} metres, tank ${Math.round(plane.tank)} percent, `
    + `fire ${state.field.percentLeft} percent left.`);
}

function objectiveText() {
  const p = state.plane;
  if (state.field.allOut) return 'FIRES OUT — land on the runway to finish';
  if (p.tank < 20) return 'Skim the lake low and level to scoop water';
  const near = state.field.nearestFire(p.x, p.z);
  if (near) return `Drop on the fire ${Math.round(near.distance)}m away — aim upwind, SPACE opens the gates`;
  return 'Douse every fire, then land on the runway';
}

function render() {
  drawScene(ctx, state, W, H);
  if (state.phase === 'title') {
    drawTitle(ctx, state, W, H);
  } else {
    if (state.camera === 'cockpit' && state.phase === 'fly') drawCockpit(ctx, state, W, H);
    drawHud(ctx, state, W, H);
    if (state.phase === 'won' || state.phase === 'lost') drawEnd(ctx, state, W, H);
    if (state.paused) {
      ctx.fillStyle = 'rgba(8,20,36,0.45)';
      ctx.fillRect(0, 0, W, H);
      ctx.font = '900 54px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('PAUSED', W / 2, H / 2);
    }
  }
}

// Screenshot mode: pose once, render once, no loop, no audio.
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  stageShot(state, shot);
  render();
  document.title = `Emberline Waterbomber — ${shot}`;
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    handleEvents();
    update(dt);
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
