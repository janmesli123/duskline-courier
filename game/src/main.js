// Duskline Courier — a golden-hour mail flight over the Sable
// archipelago. Thread the courier rings, drop the island post, and put
// Sablewing back on the Port Sable strip before the light goes.
// Screens: title (live flypast) -> briefing -> flight -> results.

import {
  terrainHeight, onRunway, RUNWAY, villageHouses, pineTrees, cloudBank,
} from './world.js';
import { freshFlight, stepFlight, forwardVector, PLANE } from './aircraft.js';
import { drawScene, makeCamera, project } from './render.js';
import { drawHud, drawCockpit, drawToast, formatTime } from './hud.js';
import {
  MISSIONS, freshMissionState, activeObjective, objectivePointer,
  crossedRing, gradeSortie, GRADE_WORDS,
} from './missions.js';
import {
  installInput, readControls, wasPressed, clearPressed, mouse,
} from './input.js';
import * as sound from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
let W = 0;
let H = 0;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const scenery = {
  houses: villageHouses(),
  trees: pineTrees(),
  clouds: cloudBank(),
};

const game = {
  screen: 'title', // title | briefing | flying | paused | results | crashed
  missionIndex: 0,
  state: null,
  flight: null,
  crates: [],
  cameraMode: 'chase', // chase | cockpit
  camPos: null,
  camHeading: 0,
  camPitch: 0,
  camRoll: 0,
  toast: null,
  time: 0,
  titleOrbit: 0,
  landingQuality: null,
  touchdownSpeed: 0,
  result: null,
  crashReason: '',
  stallBeepAt: 0,
  shot: null,
};

function toast(text, sub, colour) {
  game.toast = { text, sub, colour, ttl: 2.6 };
}

function startMission(index) {
  const mission = MISSIONS[index];
  game.missionIndex = index;
  game.state = freshMissionState(mission);
  for (const obj of game.state.objectives) obj.state = 'waiting';
  if (game.state.objectives[0]) game.state.objectives[0].state = 'active';
  game.flight = freshFlight(0, RUNWAY.height + PLANE.gearHeight, 265, 0);
  game.flight.fuel = mission.fuel;
  game.flight.throttle = 0;
  game.crates = [];
  game.cameraMode = 'chase';
  game.camPos = null;
  game.landingQuality = null;
  game.result = null;
  game.screen = 'flying';
  toast(mission.name, 'SHIFT for throttle · lift off at 58 knots · C for cockpit');
}

function ringsForRender() {
  if (!game.state) return [];
  return game.state.objectives.filter((o) => o.kind === 'ring');
}

function targetsForRender() {
  if (!game.state) return [];
  return game.state.objectives.filter((o) => o.kind === 'drop');
}

function windNow() {
  const mission = MISSIONS[game.missionIndex];
  let { x, z } = mission.wind;
  if (mission.gusts) {
    x += Math.sin(game.time * 0.7) * 2.4 + Math.sin(game.time * 1.9) * 1.1;
    z += Math.cos(game.time * 0.53) * 1.8;
  }
  return { x, z };
}

function advanceObjective() {
  const state = game.state;
  const obj = activeObjective(state);
  if (obj) obj.state = 'done';
  state.index += 1;
  const next = activeObjective(state);
  if (next) next.state = 'active';
}

function dropCrate() {
  const state = game.state;
  const obj = activeObjective(state);
  if (!obj || obj.kind !== 'drop' || state.cratesLeft <= 0) return;
  if (game.flight.onGround) return;
  state.cratesLeft -= 1;
  const fwd = forwardVector(game.flight);
  game.crates.push({
    x: game.flight.x, y: game.flight.y - 2, z: game.flight.z,
    vx: fwd.x * game.flight.speed * 0.92,
    vy: fwd.y * game.flight.speed - 1,
    vz: fwd.z * game.flight.speed * 0.92,
    chute: false,
    target: obj,
    landed: false,
  });
  sound.chimeDrop();
  toast('Crate away!', `${state.cratesLeft} left in the hold`);
}

function updateCrates(dt) {
  const wind = windNow();
  for (const crate of game.crates) {
    if (crate.landed) continue;
    if (!crate.chute && crate.vy < -6) crate.chute = true;
    const drag = crate.chute ? 0.55 : 0.06;
    crate.vx += (wind.x - crate.vx) * drag * dt;
    crate.vz += (wind.z - crate.vz) * drag * dt;
    crate.vy += ((crate.chute ? -5.2 : -22) - crate.vy) * Math.min(1, dt * (crate.chute ? 1.6 : 0.5));
    crate.x += crate.vx * dt;
    crate.y += crate.vy * dt;
    crate.z += crate.vz * dt;
    const ground = Math.max(0, terrainHeight(crate.x, crate.z));
    if (crate.y <= ground + 1) {
      crate.y = ground + 1;
      crate.landed = true;
      const target = crate.target;
      const dist = Math.hypot(crate.x - target.x, crate.z - target.z);
      if (target.state === 'active' && dist <= target.radius) {
        const accuracy = 1 - dist / target.radius;
        const points = 300 + Math.round(accuracy * 300);
        game.state.score += points;
        game.state.dropsHit += 1;
        sound.chimeDelivered();
        toast('Mail delivered!', `+${points} · ${Math.round(dist)} m from the village green`, '#8fe3a8');
        advanceObjective();
      } else if (target.state === 'active') {
        toast('Crate missed the village', `${Math.round(dist)} m out — the gulls will read it`, '#ff9a7a');
        if (game.state.cratesLeft <= 0) {
          // Out of crates: the sortie can still be finished by landing.
          toast('Hold is empty', 'Bring her home — partial credit in the ledger', '#ff9a7a');
          advanceObjective();
        }
      }
    }
  }
}

function onTouchdown(impact, flight) {
  const state = game.state;
  const obj = activeObjective(state);
  const overStrip = onRunway(flight.x, flight.z);
  const ground = terrainHeight(flight.x, flight.z);
  const overWater = ground < 0.4;

  if (overWater && flight.speed > 14) {
    return crash('You ditched in the sound. Sablewing floats, the mail does not.');
  }
  if (!overStrip && flight.speed > 26) {
    return crash('Rough ground at speed — the gear folded like a deckchair.');
  }
  if (impact > 7.5) {
    return crash('That arrival bent more than the undercarriage.');
  }
  if (impact > 4.6) {
    flight.damage = Math.min(100, flight.damage + (impact - 4.6) * 16);
    sound.thud(impact);
    toast('Heavy arrival!', 'The mechanic felt that one', '#ff9a7a');
    game.landingQuality = 'heavy';
  } else if (impact > 2.2) {
    flight.damage = Math.min(100, flight.damage + (impact - 2.2) * 4);
    sound.thud(impact * 0.7);
    game.landingQuality = 'firm';
  } else {
    sound.thud(1.2);
    game.landingQuality = 'greaser';
  }
  game.touchdownSpeed = flight.speed;

  if (obj && obj.kind === 'land' && overStrip) {
    // Roll-out: the result lands when she slows to taxi speed.
    game.screen = 'rollout';
  }
}

function crash(reason) {
  if (game.screen === 'crashed') return;
  game.crashReason = reason;
  game.screen = 'crashed';
  sound.crashNoise();
  sound.updateEngine(0, 0, false);
}

function finishSortie() {
  const state = game.state;
  state.finished = true;
  advanceObjective();
  game.result = gradeSortie(state, game.flight, game.landingQuality);
  game.screen = 'results';
  sound.fanfare();
  sound.updateEngine(0, 0, false);
}

function updateFlight(dt) {
  const flight = game.flight;
  const state = game.state;
  const ctl = readControls(dt);
  if (ctl.mute) sound.setMuted(!sound.isMuted());
  if (ctl.camera) {
    game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
    game.camPos = null;
  }
  if (ctl.pause) {
    game.screen = 'paused';
    sound.updateEngine(0, 0, false);
    return;
  }
  if (ctl.throttleStep) {
    flight.throttle = Math.max(0, Math.min(1, flight.throttle + ctl.throttleStep * 0.09));
    ctl.throttleSet = flight.throttle;
  }
  if (ctl.drop) dropCrate();

  const prev = { x: flight.x, y: flight.y, z: flight.z };
  const wind = windNow();
  stepFlight(flight, ctl, {
    windX: wind.x,
    windZ: wind.z,
    groundAt: (x, z) => Math.max(0, terrainHeight(x, z)),
    onTouchdown,
  }, dt);
  if (game.screen !== 'flying' && game.screen !== 'rollout') return;

  state.elapsed += dt;
  updateCrates(dt);

  // Ring threading.
  const obj = activeObjective(state);
  if (obj && obj.kind === 'ring' && !flight.onGround) {
    const cross = crossedRing(prev, flight, obj);
    if (cross) {
      if (cross.through) {
        const centreBonus = Math.round((1 - cross.radial / obj.radius) * 250);
        const points = 350 + centreBonus;
        state.score += points;
        state.ringsHit += 1;
        sound.chimeRing(state.ringsHit);
        toast('Ring threaded!', `+${points}${centreBonus > 180 ? ' · dead centre' : ''}`, '#ffc440');
        advanceObjective();
      } else if (cross.radial < obj.radius * 2.1) {
        toast('Outside the ring', 'Circle back and take it again', '#ff9a7a');
      }
    }
  }

  // Scraping terrain or water outside a landing.
  const ground = terrainHeight(flight.x, flight.z);
  if (!flight.onGround && flight.y < Math.max(0, ground) + PLANE.gearHeight + 0.2) {
    if (flight.speed > 30 && !onRunway(flight.x, flight.z)) {
      return crash(ground < 0.4
        ? 'A wingtip caught the water at speed.'
        : 'The hillside arrived before the runway did.');
    }
  }
  if (flight.damage >= 100) {
    return crash('Too much damage — Sablewing gave up the ghost.');
  }
  if (flight.stallWarn && game.time - game.stallBeepAt > 0.9) {
    game.stallBeepAt = game.time;
    sound.alarmStall();
  }
  sound.updateEngine(flight.rpm, flight.speed, true);

  if (game.screen === 'rollout' && flight.speed < 6) {
    finishSortie();
  }
}

// --- Cameras -----------------------------------------------------------

function chaseCamera(dt) {
  const f = game.flight;
  const heading = f.heading * Math.PI / 180;
  const back = 17.5;
  const desired = {
    x: f.x - Math.sin(heading) * back,
    y: f.y + 5.2 - f.pitch * 0.045,
    z: f.z + Math.cos(heading) * back,
  };
  const groundY = Math.max(0, terrainHeight(desired.x, desired.z)) + 2.2;
  desired.y = Math.max(desired.y, groundY);
  if (!game.camPos) {
    game.camPos = { ...desired };
    game.camHeading = f.heading;
    game.camPitch = f.pitch * 0.55 - 4;
    game.camRoll = f.roll * 0.55;
  }
  const posLerp = Math.min(1, dt * 4.2);
  game.camPos.x += (desired.x - game.camPos.x) * posLerp;
  game.camPos.y += (desired.y - game.camPos.y) * Math.min(1, dt * 3.2);
  game.camPos.z += (desired.z - game.camPos.z) * posLerp;
  let dh = ((f.heading - game.camHeading + 540) % 360) - 180;
  game.camHeading += dh * Math.min(1, dt * 3.4);
  game.camPitch += ((f.pitch * 0.55 - 4.5) - game.camPitch) * Math.min(1, dt * 3);
  game.camRoll += ((f.roll * 0.55) - game.camRoll) * Math.min(1, dt * 3);
  return makeCamera(game.camPos, game.camHeading, game.camPitch, game.camRoll);
}

function cockpitCamera() {
  const f = game.flight;
  const heading = f.heading * Math.PI / 180;
  const eye = {
    x: f.x + Math.sin(heading) * 0.4,
    y: f.y + 0.95,
    z: f.z - Math.cos(heading) * 0.4,
  };
  return makeCamera(eye, f.heading, f.pitch - 2.5, f.roll);
}

// --- Screens -----------------------------------------------------------

function bigTitle(ctx2, w, h) {
  ctx2.textAlign = 'center';
  ctx2.fillStyle = 'rgba(20,16,40,0.35)';
  ctx2.font = '800 92px Georgia, "Times New Roman", serif';
  ctx2.fillText('DUSKLINE', w / 2 + 3, h * 0.2 + 3);
  ctx2.fillStyle = '#fdf3df';
  ctx2.fillText('DUSKLINE', w / 2, h * 0.2);
  ctx2.font = '600 34px Georgia, "Times New Roman", serif';
  ctx2.fillStyle = '#ffc440';
  ctx2.fillText('C O U R I E R', w / 2, h * 0.2 + 52);
  ctx2.font = '500 18px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  ctx2.fillStyle = 'rgba(253,243,223,0.92)';
  ctx2.fillText('Thread the rings. Drop the island post. Land before the light goes.', w / 2, h * 0.2 + 92);
}

function missionCards(ctx2, w, h) {
  const cardW = Math.min(330, w * 0.28);
  const cardH = 148;
  const gap = 22;
  const totalW = cardW * 3 + gap * 2;
  const x0 = w / 2 - totalW / 2;
  const y = h * 0.6;
  const cards = [];
  MISSIONS.forEach((mission, i) => {
    const x = x0 + i * (cardW + gap);
    const selected = i === game.missionIndex;
    ctx2.fillStyle = selected ? 'rgba(38,34,64,0.88)' : 'rgba(20,20,40,0.68)';
    ctx2.strokeStyle = selected ? '#ffc440' : 'rgba(253,243,223,0.4)';
    ctx2.lineWidth = selected ? 2.5 : 1.2;
    ctx2.beginPath();
    ctx2.roundRect(x, y, cardW, cardH, 14);
    ctx2.fill();
    ctx2.stroke();
    ctx2.textAlign = 'left';
    ctx2.fillStyle = '#ffc440';
    ctx2.font = '700 13px "Avenir Next", system-ui, sans-serif';
    ctx2.fillText(`SORTIE ${i + 1}`, x + 20, y + 30);
    ctx2.fillStyle = '#fdf3df';
    ctx2.font = '700 24px Georgia, serif';
    ctx2.fillText(mission.name, x + 20, y + 60);
    ctx2.font = '500 14.5px "Avenir Next", system-ui, sans-serif';
    ctx2.fillStyle = 'rgba(253,243,223,0.85)';
    wrapText(ctx2, mission.brief, x + 20, y + 86, cardW - 40, 19);
    cards.push({ x, y, w: cardW, h: cardH, index: i });
  });
  ctx2.textAlign = 'center';
  ctx2.fillStyle = 'rgba(253,243,223,0.9)';
  ctx2.font = '600 16px "Avenir Next", system-ui, sans-serif';
  ctx2.fillText('Click a sortie, or press 1 · 2 · 3 — then ENTER to fly', w / 2, y + cardH + 40);
  ctx2.font = '500 14px "Avenir Next", system-ui, sans-serif';
  ctx2.fillStyle = 'rgba(253,243,223,0.72)';
  ctx2.fillText('Arrows / WASD fly · SHIFT + CTRL throttle · mouse drag steers, wheel throttles · C cockpit · SPACE drop crate · P pause · M mute',
    w / 2, y + cardH + 68);
  return cards;
}

function wrapText(ctx2, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx2.measureText(test).width > maxWidth && line) {
      ctx2.fillText(line, x, ly);
      line = word;
      ly += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx2.fillText(line, x, ly);
}

function titleFlight() {
  // The title flypast: Sablewing banks over the sound on autopilot.
  const t = game.titleOrbit;
  const radius = 1500;
  const cx = -500;
  const cz = -700;
  const x = cx + Math.cos(t) * radius;
  const z = cz + Math.sin(t) * radius;
  const heading = (Math.atan2(-Math.sin(t), -Math.cos(t)) * 180 / Math.PI + 360) % 360;
  const f = freshFlight(x, 300 + Math.sin(t * 2.2) * 26, z, heading);
  f.pitch = Math.cos(t * 2.2) * 4;
  f.roll = 24;
  f.speed = 56;
  f.throttle = 0.72;
  f.rpm = 0.8;
  f.onGround = false;
  f.propAngle = (game.time * 38) % (Math.PI * 2);
  return f;
}

function drawTitle(dt) {
  game.titleOrbit += dt * 0.045;
  const f = titleFlight();
  const heading = f.heading * Math.PI / 180;
  const camPos = {
    x: f.x - Math.sin(heading) * 25 + Math.cos(heading) * 15,
    y: f.y + 4.5,
    z: f.z + Math.cos(heading) * 25 + Math.sin(heading) * 15,
  };
  const cam = makeCamera(camPos, f.heading - 24, -7, f.roll * 0.4);
  drawScene(ctx, W, H, {
    cam, flight: f, rings: [], targets: [], crates: [],
    houses: scenery.houses, trees: scenery.trees, clouds: scenery.clouds,
    time: game.time, cockpit: false,
  });
  bigTitle(ctx, W, H);
  const cards = missionCards(ctx, W, H);
  if (wasPressed('Digit1')) game.missionIndex = 0;
  if (wasPressed('Digit2')) game.missionIndex = 1;
  if (wasPressed('Digit3')) game.missionIndex = 2;
  if (wasPressed('MouseClick')) {
    for (const card of cards) {
      if (mouse.clickX >= card.x && mouse.clickX <= card.x + card.w &&
          mouse.clickY >= card.y && mouse.clickY <= card.y + card.h) {
        if (game.missionIndex === card.index) {
          startMission(card.index);
          return;
        }
        game.missionIndex = card.index;
      }
    }
  }
  if (wasPressed('Enter')) startMission(game.missionIndex);
}

function drawFlying(dt) {
  const flight = game.flight;
  const state = game.state;
  const pointer = objectivePointer(state, flight);
  const missionHud = {
    score: state.score,
    elapsed: state.elapsed,
    objectiveLabel: pointer.label,
    targetBearing: pointer.bearing,
    targetDistance: pointer.distance,
  };
  const cockpit = game.cameraMode === 'cockpit';
  const cam = cockpit ? cockpitCamera() : chaseCamera(dt);
  drawScene(ctx, W, H, {
    cam, flight, rings: ringsForRender(), targets: targetsForRender(),
    crates: game.crates, houses: scenery.houses, trees: scenery.trees,
    clouds: scenery.clouds, time: game.time, cockpit,
  });
  if (cockpit) drawCockpit(ctx, W, H, flight, missionHud);
  else drawHud(ctx, W, H, flight, missionHud);
  drawToast(ctx, W, H, game.toast);

  // Off-screen objective arrow at the screen edge.
  if (pointer.bearing !== null) {
    const obj = activeObjective(state);
    const tx = obj.kind === 'land' ? 0 : obj.x;
    const ty = obj.kind === 'land' ? RUNWAY.height + 30 : (obj.y || 120);
    const tz = obj.kind === 'land' ? 180 : obj.z;
    const p = project(cam, { x: tx, y: ty, z: tz }, W, H);
    if (!p || p.x < 40 || p.x > W - 40 || p.y < 40 || p.y > H - 40) {
      const rel = ((pointer.bearing - flight.heading + 540) % 360) - 180;
      const angle = rel * Math.PI / 180;
      const ax = W / 2 + Math.sin(angle) * Math.min(W, H) * 0.36;
      const ay = H / 2 - Math.cos(angle) * Math.min(W, H) * 0.3;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(angle);
      ctx.fillStyle = '#ffc440';
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(11, 10);
      ctx.lineTo(0, 4);
      ctx.lineTo(-11, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function overlayPanel(title, lines, footer) {
  ctx.fillStyle = 'rgba(14,14,30,0.55)';
  ctx.fillRect(0, 0, W, H);
  const pw = Math.min(560, W * 0.86);
  const ph = 150 + lines.length * 34;
  const x = W / 2 - pw / 2;
  const y = H / 2 - ph / 2;
  ctx.fillStyle = 'rgba(26,26,48,0.94)';
  ctx.strokeStyle = '#ffc440';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, pw, ph, 18);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fdf3df';
  ctx.font = '700 38px Georgia, serif';
  ctx.fillText(title, W / 2, y + 62);
  ctx.font = '500 18px "Avenir Next", system-ui, sans-serif';
  lines.forEach((line, i) => {
    ctx.fillStyle = line.colour || 'rgba(253,243,223,0.9)';
    ctx.font = `${line.bold ? '700' : '500'} ${line.size || 18}px "Avenir Next", system-ui, sans-serif`;
    ctx.fillText(line.text, W / 2, y + 112 + i * 34);
  });
  ctx.fillStyle = '#ffc440';
  ctx.font = '600 16px "Avenir Next", system-ui, sans-serif';
  ctx.fillText(footer, W / 2, y + ph - 28);
}

function drawResults() {
  drawFlying(0);
  const r = game.result;
  const state = game.state;
  overlayPanel(`${MISSIONS[game.missionIndex].name} — delivered`, [
    { text: `Grade  ${r.grade}`, size: 44, bold: true, colour: '#ffc440' },
    { text: GRADE_WORDS[r.grade] },
    { text: `Objectives ${state.ringsHit + state.dropsHit} flown clean · time ${formatTime(state.elapsed)} · landing ${game.landingQuality}` },
    { text: `Score ${state.score}  +  time ${r.timeBonus}  +  fuel ${r.fuelBonus}  +  landing ${r.landingBonus}  −  damage ${r.damagePenalty}` },
    { text: `TOTAL  ${r.total}`, size: 26, bold: true },
  ], 'ENTER — fly it again · ESC — back to the title');
  if (wasPressed('Enter')) startMission(game.missionIndex);
  if (wasPressed('Escape')) game.screen = 'title';
}

function drawCrashed() {
  drawFlying(0);
  overlayPanel('Down in the dusk', [
    { text: game.crashReason },
    { text: `Score banked: ${game.state.score} · time aloft ${formatTime(game.state.elapsed)}` },
    { text: 'The harbour launch is already on its way.' },
  ], 'ENTER — try the sortie again · ESC — back to the title');
  if (wasPressed('Enter')) startMission(game.missionIndex);
  if (wasPressed('Escape')) game.screen = 'title';
}

function drawPaused() {
  drawFlying(0);
  overlayPanel('Holding pattern', [
    { text: 'Arrows / WASD — pitch and roll' },
    { text: 'SHIFT / CTRL — throttle up and down' },
    { text: 'Mouse drag — steer · wheel — throttle' },
    { text: 'C — cockpit / chase · SPACE — drop crate' },
    { text: 'B — brakes on the strip · M — mute' },
  ], 'P or ESC — back to the flight · T — restart sortie');
  if (wasPressed('KeyP') || wasPressed('Escape')) game.screen = 'flying';
  if (wasPressed('KeyT')) startMission(game.missionIndex);
}

// --- Screenshot scenes -------------------------------------------------
// ?shot=chase|cockpit|approach|title stages a fixed moment of real
// gameplay so the entry screenshots are honest renders of this code.

function stageShot(name) {
  game.shot = name;
  game.time = 42;
  if (name === 'title') {
    game.screen = 'title';
    game.titleOrbit = 5.15;
    game.missionIndex = 0;
    return;
  }
  startMission(0);
  const f = game.flight;
  const state = game.state;
  if (name === 'chase') {
    // Banking toward Ring 3 over the Gullreach shore, two rings banked.
    state.objectives[0].state = 'done';
    state.objectives[1].state = 'done';
    state.objectives[2].state = 'active';
    state.index = 2;
    state.score = 1180;
    state.elapsed = 74;
    Object.assign(f, {
      x: -1720, y: 258, z: -1800, heading: 291, pitch: 3, roll: -24,
      speed: 57, throttle: 0.78, rpm: 0.85, fuel: 86, onGround: false,
      propAngle: 0.7, vy: 1.8,
    });
    game.cameraMode = 'chase';
    game.camPos = null;
    toast('Ring threaded!', '+590 · dead centre');
    game.toast.ttl = 2.6;
  } else if (name === 'cockpit') {
    // On final for the strip, gauges lit, threshold ahead.
    state.objectives.forEach((o) => { o.state = 'done'; });
    state.objectives[state.objectives.length - 1].state = 'active';
    state.index = state.objectives.length - 1;
    state.score = 3420;
    state.elapsed = 196;
    Object.assign(f, {
      x: 4, y: 50, z: 580, heading: 359, pitch: -3, roll: 2,
      speed: 41, throttle: 0.34, rpm: 0.44, fuel: 41, onGround: false,
      propAngle: 1.9, vy: -2.4,
    });
    game.cameraMode = 'cockpit';
    game.toast = null;
  } else if (name === 'approach') {
    // Low over the water on the way home, runway lights ahead.
    state.objectives.forEach((o) => { o.state = 'done'; });
    state.objectives[state.objectives.length - 1].state = 'active';
    state.index = state.objectives.length - 1;
    state.score = 3420;
    state.elapsed = 208;
    Object.assign(f, {
      x: -300, y: 72, z: 1120, heading: 13, pitch: -2, roll: 8,
      speed: 44, throttle: 0.42, rpm: 0.5, fuel: 38, onGround: false,
      propAngle: 2.6, vy: -1.9,
    });
    game.cameraMode = 'chase';
    game.camPos = null;
    game.toast = null;
  }
  game.screen = 'flying';
}

// --- Main loop -----------------------------------------------------------

installInput(canvas, () => sound.startAudio());

const params = new URLSearchParams(window.location.search);
if (params.get('shot')) stageShot(params.get('shot'));

let lastStamp = performance.now();
function frame(stamp) {
  requestAnimationFrame(frame);
  let dt = (stamp - lastStamp) / 1000;
  lastStamp = stamp;
  dt = Math.min(dt, 0.05);
  if (game.shot) dt = 0; // staged scenes hold still for the camera
  game.time += dt;
  if (game.toast) {
    game.toast.ttl -= Math.max(dt, game.shot ? 0 : dt);
    if (game.toast.ttl <= 0 && !game.shot) game.toast = null;
  }

  if (game.screen === 'title') {
    drawTitle(game.shot ? 0 : dt);
  } else if (game.screen === 'flying' || game.screen === 'rollout') {
    if (!game.shot) updateFlight(dt);
    if (game.screen === 'flying' || game.screen === 'rollout') drawFlying(dt);
    else if (game.screen === 'paused') drawPaused();
    else if (game.screen === 'crashed') drawCrashed();
    else if (game.screen === 'results') drawResults();
  } else if (game.screen === 'paused') {
    drawPaused();
  } else if (game.screen === 'results') {
    drawResults();
  } else if (game.screen === 'crashed') {
    drawCrashed();
  }
  clearPressed();
}
requestAnimationFrame(frame);
