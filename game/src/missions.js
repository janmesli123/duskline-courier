// The three Duskline sorties. Each is a chain of objectives over the
// archipelago — courier rings to thread, mail crates to drop on island
// villages — and every sortie ends the same way: bring Sablewing home
// and put her on the Port Sable strip in one piece.

export const MISSIONS = [
  {
    id: 'first-light',
    name: 'First Light Run',
    brief: 'Six courier rings over the home waters, then land before the light goes.',
    fuel: 100,
    wind: { x: 1.2, z: 0.4 },
    parTime: 210,
    objectives: [
      { kind: 'ring', x: -420, y: 150, z: -1150, radius: 34, heading: 338, label: 'Ring 1 — off Port Sable point' },
      { kind: 'ring', x: -1350, y: 190, z: -1750, radius: 34, heading: 302, label: 'Ring 2 — toward Gullreach' },
      { kind: 'ring', x: -2350, y: 240, z: -2050, radius: 32, heading: 288, label: 'Ring 3 — Gullreach shore' },
      { kind: 'ring', x: -1750, y: 300, z: -2900, radius: 32, heading: 42, label: 'Ring 4 — climbing for Verra' },
      { kind: 'ring', x: -250, y: 340, z: -3300, radius: 30, heading: 78, label: 'Ring 5 — under Mount Verra' },
      { kind: 'ring', x: 950, y: 260, z: -2150, radius: 30, heading: 158, label: 'Ring 6 — turning for home' },
      { kind: 'land', label: 'Land on the Port Sable strip' },
    ],
  },
  {
    id: 'island-post',
    name: 'Island Post',
    brief: 'Four mail crates for four villages. Line up, press SPACE, and mind the drift.',
    fuel: 100,
    wind: { x: 2.6, z: -1.1 },
    parTime: 300,
    objectives: [
      { kind: 'drop', x: -2600, z: -1700, radius: 85, label: 'Drop the Gullreach mail' },
      { kind: 'drop', x: 2820, z: -1120, radius: 85, label: 'Drop the Tern Hollow mail' },
      { kind: 'drop', x: 1520, z: 2560, radius: 80, label: 'Drop the South Cay mail' },
      { kind: 'drop', x: -3800, z: 1010, radius: 80, label: 'Drop the West Ember mail' },
      { kind: 'land', label: 'Land on the Port Sable strip' },
    ],
  },
  {
    id: 'storm-ledger',
    name: 'The Storm Ledger',
    brief: 'Eight tight rings in a rising crosswind on three-quarter tanks. Earn the ledger stamp.',
    fuel: 74,
    wind: { x: -4.6, z: 2.2 },
    gusts: true,
    parTime: 270,
    objectives: [
      { kind: 'ring', x: 520, y: 170, z: -1250, radius: 27, heading: 24, label: 'Ring 1 — east of the strip' },
      { kind: 'ring', x: 1650, y: 230, z: -1900, radius: 27, heading: 58, label: 'Ring 2 — Tern Hollow approach' },
      { kind: 'ring', x: 2850, y: 300, z: -1500, radius: 26, heading: 96, label: 'Ring 3 — over the Hollow' },
      { kind: 'ring', x: 2400, y: 390, z: -2750, radius: 26, heading: 336, label: 'Ring 4 — Verra shoulder' },
      { kind: 'ring', x: 850, y: 460, z: -3450, radius: 25, heading: 272, label: 'Ring 5 — the Verra summit gate' },
      { kind: 'ring', x: -950, y: 380, z: -3050, radius: 25, heading: 238, label: 'Ring 6 — down the west face' },
      { kind: 'ring', x: -2650, y: 270, z: -1850, radius: 26, heading: 262, label: 'Ring 7 — Gullreach light' },
      { kind: 'ring', x: -1250, y: 180, z: 650, radius: 27, heading: 152, label: 'Ring 8 — past Lantern Rock' },
      { kind: 'land', label: 'Land on the Port Sable strip' },
    ],
  },
];

export function freshMissionState(mission) {
  return {
    mission,
    index: 0,
    objectives: mission.objectives.map((o) => ({ ...o, state: 'waiting' })),
    score: 0,
    elapsed: 0,
    cratesLeft: mission.objectives.filter((o) => o.kind === 'drop').length,
    ringsHit: 0,
    dropsHit: 0,
    finished: false,
    outcome: null,
  };
}

export function activeObjective(state) {
  return state.objectives[state.index] || null;
}

// Where the objective marker should point, and how far away it is.
export function objectivePointer(state, flight) {
  const obj = activeObjective(state);
  if (!obj) return { label: '', bearing: null, distance: null };
  let tx = obj.x;
  let tz = obj.z;
  if (obj.kind === 'land') {
    tx = 0;
    tz = 180; // aim at the threshold end of the strip
  }
  const dx = tx - flight.x;
  const dz = tz - flight.z;
  const bearing = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
  return {
    label: obj.label,
    bearing,
    distance: Math.hypot(dx, dz),
  };
}

// Did the plane just thread the active ring? Checks the segment flown
// this step against the ring's plane and radius.
export function crossedRing(prev, flight, ring) {
  const heading = ring.heading * Math.PI / 180;
  const nx = Math.sin(heading);
  const nz = -Math.cos(heading);
  const dPrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const dNow = (flight.x - ring.x) * nx + (flight.z - ring.z) * nz;
  if (dPrev === 0 || Math.sign(dPrev) === Math.sign(dNow)) return null;
  const t = dPrev / (dPrev - dNow);
  const cx = prev.x + (flight.x - prev.x) * t;
  const cy = prev.y + (flight.y - prev.y) * t;
  const cz = prev.z + (flight.z - prev.z) * t;
  const radial = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  return { radial, through: radial <= ring.radius };
}

// Grade the sortie once the wheels stop: S is a courier legend.
export function gradeSortie(state, flight, landingQuality) {
  const mission = state.mission;
  const timeBonus = Math.max(0, Math.round((mission.parTime - state.elapsed) * 4));
  const fuelBonus = Math.round(flight.fuel * 3);
  const damagePenalty = Math.round(flight.damage * 6);
  const landingBonus = landingQuality === 'greaser' ? 600
    : landingQuality === 'firm' ? 300
    : landingQuality === 'heavy' ? 80 : 0;
  const total = state.score + timeBonus + fuelBonus + landingBonus - damagePenalty;
  const maxish = mission.objectives.length * 500 + 1100;
  const ratio = total / maxish;
  const grade = ratio > 0.86 ? 'S' : ratio > 0.68 ? 'A' : ratio > 0.5 ? 'B'
    : ratio > 0.34 ? 'C' : 'D';
  return { total, timeBonus, fuelBonus, landingBonus, damagePenalty, grade };
}

export const GRADE_WORDS = {
  S: 'Courier legend — the ledger gets a gold stamp.',
  A: 'A fine dusk run. The villages will talk about it.',
  B: 'Mail delivered, plane intact. Solid work.',
  C: 'It counts. The mechanic has questions, though.',
  D: 'The post got through. Barely. So did you.',
};
