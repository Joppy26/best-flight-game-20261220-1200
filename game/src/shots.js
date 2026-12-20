// Deterministic screenshot staging (?shot=flight|cockpit|title|landing).
// Each scene is the real game state, posed: same renderer, same HUD, frozen
// clock, pre-seeded particles. The cover is the flight scene by design:
// banked waterbomber over the lake, spray behind, blue drop arc ahead,
// fire and smoke column on the hill, every instrument readable.
import { PALETTES, WORLD } from './config.js';
import { createPlane } from './aircraft.js';
import { FireField } from './fires.js';
import { missionById } from './missions.js';
import { terrainHeight } from './world.js';

function pose(state, missionId, planePose, extras = {}) {
  const mission = missionById(missionId);
  state.mission = mission;
  state.selectedMission = missionId;
  state.paletteName = mission.palette;
  state.palette = PALETTES[mission.palette];
  state.field = new FireField(mission);
  state.plane = Object.assign(createPlane(mission.start), planePose);
  state.wind = { dir: mission.windBase, speed: mission.windStrength, gust: 0.8 };
  state.time = 12.35;
  state.elapsed = extras.elapsed ?? 74;
  state.banner = extras.banner || '';
  state.villageDanger = extras.villageDanger ?? 0.3;
  state.phase = extras.phase || 'fly';
  state.camera = extras.camera || 'chase';
  state.shotMode = true;
  if (extras.firesOut) for (const f of state.field.fires) f.size = 0;
  if (extras.fireScale) for (const f of state.field.fires) f.size *= extras.fireScale;
  return state;
}

export function stageShot(state, name) {
  if (name === 'flight') {
    // Cover: just scooped, gates open, banked toward the north-shore fire.
    pose(state, 1, {
      x: 165, y: 86, z: 360, heading: -0.2, pitch: 0.05, bank: -0.4,
      speed: 76, throttle: 0.78, tank: 78, fuel: 82, hull: 96,
      dropping: true, scooping: false, propAngle: 1.1,
    }, { banner: 'SCOOP → CLIMB → DROP · douse both lake fires before Emberford burns' });
    state.field.seedShotParticles(state.plane, state.wind);
  } else if (name === 'cockpit') {
    // Final approach: runway dead ahead, panel lit, tank half full.
    pose(state, 1, {
      x: -1560, y: 86, z: WORLD.runway.z, heading: Math.PI / 2, pitch: -0.04, bank: 0.06,
      speed: 57, throttle: 0.42, tank: 46, fuel: 64, hull: 91, propAngle: 2.2,
    }, { camera: 'cockpit', banner: 'FINAL APPROACH · land gentle to refuel and repair', elapsed: 168 });
    state.field.seedShotParticles(null, state.wind);
  } else if (name === 'title') {
    pose(state, 1, {
      x: 300, y: 185, z: 880, heading: -0.32, pitch: 0.03, bank: 0.42,
      speed: 72, throttle: 0.66, tank: 64, fuel: 100, hull: 100, propAngle: 0.6,
    }, { phase: 'title', banner: '', camera: 'orbit' });
    state.field.seedShotParticles(null, state.wind);
  } else if (name === 'landing') {
    // Touchdown roll-out with every fire out: the sortie is won.
    const rw = WORLD.runway;
    pose(state, 1, {
      x: rw.x - 120, y: rw.alt + 4.2, z: rw.z, heading: Math.PI / 2, pitch: 0, bank: 0,
      speed: 26, throttle: 0.08, tank: 12, fuel: 38, hull: 88, landed: true, propAngle: 3.4,
    }, {
      phase: 'won', firesOut: true, elapsed: 214,
      banner: '',
    });
    state.endReason = 'Both lake fires doused. Emberford never even smelled smoke.';
    state.result = { score: 4380, grade: 'A' };
    state.compactEnd = true;
    void terrainHeight;
  }
  return state;
}
