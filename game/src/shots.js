// Deterministic screenshot staging (?shot=flight|scoop|title|landing).
// Each scene is the real game state, posed: same renderer, same HUD, frozen
// clock, pre-seeded particles. The cover is the drop-chain moment by
// design: banked waterbomber large in frame, blue arc falling on the fire,
// DROP CHAIN x3 popup and panel, tank gauge and gust ribbon all readable.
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
  state.combo = Object.assign({
    chain: 0, timer: 0, bestChain: 0, score: 0,
    scoopGain: 0, fullScoopArmed: false, popups: [],
  }, extras.combo || {});
  if (extras.firesOut) for (const f of state.field.fires) f.size = 0;
  if (extras.fireScale) for (const f of state.field.fires) f.size *= extras.fireScale;
  return state;
}

export function stageShot(state, name) {
  if (name === 'flight') {
    // Cover: third chained douse in a row, gates open, banked over the
    // lake toward the north-shore fire, popup still on screen.
    pose(state, 1, {
      x: 165, y: 104, z: 470, heading: -0.2, pitch: 0.05, bank: -0.4,
      speed: 76, throttle: 0.78, tank: 62, fuel: 82, hull: 96,
      dropping: true, scooping: false, propAngle: 1.1,
    }, {
      banner: 'DROP CHAIN x3 — douse again within 12s to raise it to x4',
      combo: {
        chain: 3, timer: 12, bestChain: 3, score: 2840,
        popups: [{
          text: '+1,840  DROP CHAIN x3',
          sub: 'FULL SCOOP x2 · LOW DROP +50% · DIRECT HIT',
          color: '#ffd94d', born: 12, ttl: 2.8,
        }],
      },
    });
    state.field.seedShotParticles(state.plane, state.wind);
  } else if (name === 'scoop') {
    // The skim itself: hull on the lake, rooster tail behind, one-skim
    // gain counting up toward the full-tank double.
    pose(state, 1, {
      x: 240, y: 17, z: 300, heading: -0.12, pitch: 0.01, bank: 0.1,
      speed: 68, throttle: 0.92, tank: 74, fuel: 88, hull: 98,
      dropping: false, scooping: true, propAngle: 2.2,
    }, {
      banner: 'ONE-SKIM SCOOP — stay on the water to full and the drop pays x2',
      elapsed: 41,
      combo: { chain: 2, timer: 9, bestChain: 2, score: 1000, scoopGain: 58 },
    });
    state.field.seedShotParticles(state.plane, state.wind, 'scoop');
  } else if (name === 'title') {
    pose(state, 1, {
      x: 300, y: 185, z: 880, heading: -0.32, pitch: 0.03, bank: 0.42,
      speed: 72, throttle: 0.66, tank: 64, fuel: 100, hull: 100, propAngle: 0.6,
    }, { phase: 'title', banner: '', camera: 'orbit' });
    state.field.seedShotParticles(null, state.wind);
  } else if (name === 'landing') {
    // Touchdown roll-out with every fire out: the sortie is won, and the
    // combo panel still shows what the chain earned.
    const rw = WORLD.runway;
    pose(state, 1, {
      x: rw.x - 120, y: rw.alt + 4.2, z: rw.z, heading: Math.PI / 2, pitch: 0, bank: 0,
      speed: 26, throttle: 0.08, tank: 12, fuel: 38, hull: 88, landed: true, propAngle: 3.4,
    }, {
      phase: 'won', firesOut: true, elapsed: 214, banner: '',
      combo: { chain: 4, timer: 6, bestChain: 4, score: 3120 },
    });
    state.endReason = 'Both lake fires doused. Emberford never even smelled smoke.';
    state.result = { score: 7480, grade: 'A', comboScore: 3120, bestChain: 4 };
    state.compactEnd = true;
    void terrainHeight;
  }
  return state;
}
