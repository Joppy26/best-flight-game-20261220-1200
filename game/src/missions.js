// The three sorties. Each names its fires, palette, wind and the village at
// risk, so depth comes from data here rather than branches in the loop.
export const MISSIONS = [
  {
    id: 1,
    name: 'MISSION 1 · LAKE FIRES',
    title: 'Lake Fires',
    brief: 'Two brush fires north of the lake. Scoop low over the water, climb, and douse them before they reach Emberford.',
    palette: 'golden',
    windBase: 0.35,           // radians, blowing toward east-north-east
    windStrength: 6,
    start: { x: 260, y: 120, z: 1250, heading: 0, speed: 62 },
    fires: [
      { x: -60, z: -260, size: 0.85 },
      { x: 430, z: -420, size: 0.7 },
    ],
    villageAtRisk: 'Emberford',
    timeLimit: 300,
  },
  {
    id: 2,
    name: 'MISSION 2 · VILLAGE DEFENCE',
    title: 'Village Defence',
    brief: 'Dusk, and three fires are walking toward Kala Bay. Gusts shove your drop sideways: aim upwind of the flames.',
    palette: 'dusk',
    windBase: 2.4,
    windStrength: 11,
    start: { x: -500, y: 150, z: 900, heading: 1.15, speed: 66 },
    fires: [
      { x: 760, z: 90, size: 0.9 },
      { x: 880, z: 430, size: 0.75 },
      { x: 620, z: -140, size: 0.65 },
    ],
    villageAtRisk: 'Kala Bay',
    timeLimit: 360,
  },
  {
    id: 3,
    name: 'MISSION 3 · VOLCANO RIDGE',
    title: 'Volcano Ridge',
    brief: 'Night on the east ridge. Runway lights behind you, firelight ahead, and Ridge Town asleep below the flames.',
    palette: 'night',
    windBase: -0.8,
    windStrength: 14,
    start: { x: 200, y: 210, z: 1050, heading: 0.5, speed: 70 },
    fires: [
      { x: 1120, z: -240, size: 1.0 },
      { x: 1300, z: -560, size: 0.85 },
      { x: 980, z: -640, size: 0.7 },
      { x: 1420, z: -180, size: 0.6 },
    ],
    villageAtRisk: 'Ridge Town',
    timeLimit: 420,
  },
];

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) || MISSIONS[0];
}

// End-of-sortie grade from time, hull, water discipline and the combo
// layer: chained drops, one-skim full scoops and low-drop risk all pay
// into the same number, so flying bravely is worth real points.
export function gradeSortie(state) {
  const timeBonus = Math.max(0, state.mission.timeLimit - state.elapsed);
  const comboScore = state.combo ? state.combo.score : 0;
  const bestChain = state.combo ? state.combo.bestChain : 0;
  const score = Math.round(
    state.firesOut * 1000 + timeBonus * 4 + state.hull * 6
    + state.fuel * 2 - state.dropsWasted * 120 + comboScore,
  );
  const grade = score > 7600 ? 'S' : score > 5600 ? 'A' : score > 4200 ? 'B' : score > 2800 ? 'C' : 'D';
  return { score, grade, comboScore, bestChain };
}
