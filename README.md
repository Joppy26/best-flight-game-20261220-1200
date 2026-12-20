# Emberline Waterbomber — Drop Chain x5, one-skim Full Scoop, gust-ribbon aiming

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/Joppy26/best-flight-game-20261220-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/Joppy26/best-flight-game-20261220-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

Built for the [make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261220-1200).

A complete flight game about the one job no ring-runner does: **scoop water
from the lake, climb, and bomb wildfires before they reach the villages** —
and chain the douses together before the multiplier cools.

You pilot a bright yellow-red twin-prop waterbomber over a volcanic island
archipelago at golden hour — crater volcano, pine hills, a scoop lake, three
villages, and a runway that is your only fuel and repair stop.

## The mechanic

The loop is the game, and it is all on the HUD:

1. **Scoop** — skim the lake (or the sea) low, level and at planing speed.
   The WATER TANK gauge fills, spray boils off the hull, drag bites. Climb
   away too late and you stall; too early and you drop half a tank.
2. **Climb and line up** — bank turns bleed speed, pitch trades speed for
   height, and the wind arrow shows the gusts that shove both your plane
   and your falling water sideways. Smoke columns lean with the same wind.
3. **Drop** — SPACE opens the belly gates. A fat blue arc falls, steam
   bursts where it lands, the FIRE % counter drops. Aim upwind.
4. **Decide** — fires grow and creep toward the villages while you shuttle.
   Fuel burns, heat cooks the hull on low passes through the column, and
   landing on the runway refuels and repairs you — but the fires keep
   walking while you are on the ground.

Stall too slow and the nose drops. Overspeed and the airframe shakes.
Terrain, hard ditchings and heat damage all end the sortie.

## Scoring: the Drop Chain

Every dousing drop pays points on screen, and the bonuses stack:

- **Drop Chain x1–x5** — douse again within 18 seconds and the multiplier
  climbs one step per chained drop (x5 cap). The orange window bar on the
  DROP CHAIN panel is the clock: let it empty, or miss a drop entirely,
  and the chain breaks. Popups show the exact payout and every bonus in it.
- **One-skim Full Scoop x2** — fill the tank from near-empty to full in a
  single uninterrupted skim (the tank gauge counts your one-skim gain) and
  the next drop pays double. Climb away early and there is no bonus.
- **Low Drop +50%** — open the gates under 115 m, inside the heat column
  that cooks your hull, and the drop pays half again.
- **Gust Ribbon** — a dashed cyan ring on the ground marks where water
  released right now would land, wind drift included, and the panel reads
  out the drift in metres. In a gust the ring walks sideways: aim upwind
  of the flames or watch the chain die.

Combo points fold straight into the sortie grade, so a brave chained run
outscores a safe one. Best chain and combo total print on the debrief.

## Missions

1. **Lake Fires** (golden hour) — two brush fires north of the lake,
   Emberford downwind. Learn the scoop.
2. **Village Defence** (dusk) — three fires walking on Kala Bay, stronger
   gusts. Aim upwind or waste the tank.
3. **Volcano Ridge Night Drop** (night) — four fires above Ridge Town,
   runway lights behind you, firelight ahead.

Win by dousing every fire and landing on the runway. Grade S–D from time,
hull, fuel, wasted drops and combo points.

## Controls

- **Arrows / WASD** — pitch and bank (mouse drag also steers)
- **SHIFT / CTRL** — throttle up / down (PageUp / PageDown too)
- **SPACE / X / right mouse** — open the water gates
- **C** — chase / cockpit / orbit camera
- **P** — pause · **R** — restart sortie · **T** — title · **M** — sound
- **1 / 2 / 3 + ENTER** — pick a mission on the title screen

## Run it

```
node serve.ts          # http://localhost:8080
node main.ts           # build the make.fun dossier into /output
MAKEFUN_OUTPUT_DIR=out-test node main.ts   # ...or a local folder
```

No dependencies, no network, no assets: terrain, aircraft, villages, fire,
water and sound (procedural WebAudio: engines, splash, steam, alarm) are all
generated in code. Source is split one job per file under `game/src/`:
`config`, `world` (island), `aircraft` (flight model + polygon model),
`fires` (wildfire + particles), `render` (software 3D), `hud` (instruments,
cockpit, screens), `input`, `audio`, `missions`, `shots`, `main`.

Screenshots are real renders of this code, staged deterministically with
`?shot=flight|scoop|title|landing` (see `shots.json`): cover is the
drop-chain moment, then the one-skim scoop, the title, and the won landing.

MIT licensed.
