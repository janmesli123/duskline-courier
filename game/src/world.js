// The Duskline archipelago: analytic terrain, the home runway, the
// lighthouse rock, and the ring courses the courier flies at last light.
// Coordinates are metres: x east, y up, z south. Heading 0 is north (-z).

export const SEA_LEVEL = 0;
export const RUNWAY = {
  x: 0, zNear: 330, zFar: -330, halfWidth: 24, height: 7,
  headingDeg: 0, name: 'Port Sable strip',
};
export const LIGHTHOUSE = { x: -1250, z: 1850, topY: 64 };

// Each island is a smooth dome; detail noise rides on top of the domes.
const ISLANDS = [
  { x: 0, z: 0, r: 1050, h: 52, name: 'Port Sable' },
  { x: -2650, z: -1850, r: 760, h: 128, name: 'Gullreach' },
  { x: 850, z: -3450, r: 860, h: 228, name: 'Mount Verra' },
  { x: 2850, z: -1250, r: 700, h: 96, name: 'Tern Hollow' },
  { x: 1550, z: 2650, r: 600, h: 64, name: 'South Cay' },
  { x: -3850, z: 950, r: 660, h: 86, name: 'West Ember' },
  { x: -1250, z: 1850, r: 300, h: 34, name: 'Lantern Rock' },
  { x: 3600, z: 1900, r: 520, h: 58, name: 'Driftwood Isle' },
  { x: -900, z: -5200, r: 980, h: 170, name: 'Far Verra' },
];

export function islandNames() {
  return ISLANDS.map((i) => i.name);
}

// Small deterministic ripple so slopes catch the light unevenly.
function detailNoise(x, z) {
  return (
    Math.sin(x * 0.011 + z * 0.004) * 2.6 +
    Math.sin(x * 0.0031 - z * 0.0077) * 4.2 +
    Math.sin((x + z) * 0.021) * 1.1
  );
}

function domeHeight(x, z) {
  let h = -14; // open-sea floor
  for (const isle of ISLANDS) {
    const dx = x - isle.x;
    const dz = z - isle.z;
    const d2 = (dx * dx + dz * dz) / (isle.r * isle.r);
    if (d2 < 4.5) h += isle.h * Math.exp(-d2 * 1.35);
  }
  return h;
}

// Flatten a bench for the runway so the strip sits level on Port Sable.
function runwayBench(x, z, h) {
  const dx = Math.max(0, Math.abs(x - RUNWAY.x) - RUNWAY.halfWidth - 26);
  const dz = Math.max(0, Math.max(RUNWAY.zFar - 90 - z, z - RUNWAY.zNear - 90));
  const d = Math.hypot(dx, dz);
  const t = Math.min(1, d / 240);
  const smooth = t * t * (3 - 2 * t);
  return RUNWAY.height + (h - RUNWAY.height) * smooth;
}

export function terrainHeight(x, z) {
  let h = domeHeight(x, z);
  if (h > 2) h += detailNoise(x, z) * Math.min(1, h / 60);
  if (Math.abs(x) < 900 && z > -900 && z < 900) h = runwayBench(x, z, h);
  return h;
}

export function onRunway(x, z) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth + 4 &&
    z <= RUNWAY.zNear + 6 &&
    z >= RUNWAY.zFar - 6
  );
}

// Colour ramp for a terrain point: wet sand, dry sand, grass, pine, rock.
export function terrainColour(h, slope) {
  if (h < 0.6) return [24, 74, 92]; // shallows
  if (h < 3.2) return [226, 183, 124]; // sand
  if (h < 26) return slope > 0.55 ? [122, 134, 82] : [112, 146, 84]; // grass
  if (h < 95) return slope > 0.7 ? [138, 120, 104] : [76, 112, 72]; // pine
  if (h < 170) return [128, 112, 98]; // rock
  return [196, 178, 164]; // pale summit stone
}

// Houses of Port Sable and the island villages: little lit boxes at dusk.
export const VILLAGES = [
  { x: 210, z: 180, n: 26, spread: 150 },
  { x: -2600, z: -1700, n: 14, spread: 120 },
  { x: 2820, z: -1120, n: 12, spread: 110 },
  { x: 1520, z: 2560, n: 10, spread: 100 },
  { x: -3800, z: 1010, n: 9, spread: 95 },
];

// Deterministic pseudo-random from an integer seed (stable scenery).
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function villageHouses() {
  const houses = [];
  VILLAGES.forEach((v, vi) => {
    const rnd = seeded(7000 + vi * 131);
    for (let i = 0; i < v.n; i++) {
      const x = v.x + (rnd() - 0.5) * 2 * v.spread;
      const z = v.z + (rnd() - 0.5) * 2 * v.spread;
      const y = terrainHeight(x, z);
      if (y < 2.5) continue;
      houses.push({
        x, z, y,
        w: 9 + rnd() * 8, d: 8 + rnd() * 7, h: 6 + rnd() * 6,
        rot: rnd() * Math.PI,
        warm: 0.55 + rnd() * 0.45,
      });
    }
  });
  return houses;
}

// Pine trees scattered on the green slopes.
export function pineTrees() {
  const trees = [];
  const rnd = seeded(4242);
  for (let i = 0; i < 900; i++) {
    const isle = ISLANDS[Math.floor(rnd() * ISLANDS.length)];
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * isle.r * 0.92;
    const x = isle.x + Math.cos(a) * r;
    const z = isle.z + Math.sin(a) * r;
    const y = terrainHeight(x, z);
    if (y < 6 || y > 110) continue;
    if (Math.abs(x) < 90 && Math.abs(z) < 460) continue; // keep the strip clear
    trees.push({ x, z, y, s: 0.8 + rnd() * 0.9 });
  }
  return trees;
}

// Clouds: soft billboards drifting slowly east, lit from below by the sun.
export function cloudBank() {
  const clouds = [];
  const rnd = seeded(90210);
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 13000,
      z: (rnd() - 0.5) * 13000,
      y: 640 + rnd() * 420,
      r: 190 + rnd() * 300,
      puffs: 4 + Math.floor(rnd() * 4),
      seed: Math.floor(rnd() * 100000),
    });
  }
  return clouds;
}
