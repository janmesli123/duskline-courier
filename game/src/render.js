// Software 3D renderer for the Duskline archipelago: a painter's-
// algorithm scene on a 2D canvas. Golden-hour sky, a heightfield of
// islands over a glittering sea, the Port Sable strip, glowing courier
// rings, villages with lit windows, and the Sablewing herself.

import { terrainHeight, terrainColour, RUNWAY, LIGHTHOUSE } from './world.js';
import { airframeParts, propBlades } from './aircraft.js';

const DEG = Math.PI / 180;

// The sun sits low in the west-northwest; everything is lit by it.
export const SUN = (() => {
  const az = 293 * DEG;
  const el = 7.5 * DEG;
  return {
    dir: {
      x: Math.sin(az) * Math.cos(el),
      y: Math.sin(el),
      z: -Math.cos(az) * Math.cos(el),
    },
    azimuthDeg: 293,
  };
})();

const HORIZON = [246, 166, 91];
const FOG = [232, 158, 104];

export function makeCamera(pos, headingDeg, pitchDeg, rollDeg) {
  const h = headingDeg * DEG;
  const p = pitchDeg * DEG;
  const r = rollDeg * DEG;
  const fwd = {
    x: Math.sin(h) * Math.cos(p),
    y: Math.sin(p),
    z: -Math.cos(h) * Math.cos(p),
  };
  // Right vector before roll, then roll the right/up pair around fwd.
  let right = { x: Math.cos(h), y: 0, z: Math.sin(h) };
  let up = cross(right, fwd);
  right = norm(right);
  up = norm(up);
  const cr = Math.cos(r), sr = Math.sin(r);
  const rolledRight = add(scale(right, cr), scale(up, sr));
  const rolledUp = add(scale(up, cr), scale(right, -sr));
  return { pos, fwd, right: rolledRight, up: rolledUp };
}

function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
function add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
function scale(a, s) { return { x: a.x * s, y: a.y * s, z: a.z * s }; }
function norm(a) {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}
function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }

// World point -> camera space (x right, y up, z forward).
export function toCamera(cam, p) {
  const d = { x: p.x - cam.pos.x, y: p.y - cam.pos.y, z: p.z - cam.pos.z };
  return { x: dot(d, cam.right), y: dot(d, cam.up), z: dot(d, cam.fwd) };
}

export function focalFor(height) {
  return height * 0.92;
}

export function project(cam, p, w, h) {
  const c = toCamera(cam, p);
  if (c.z < 1.2) return null;
  const f = focalFor(h);
  return { x: w / 2 + (c.x / c.z) * f, y: h / 2 - (c.y / c.z) * f, z: c.z };
}

function mixColour(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function css(c, alpha) {
  const r = Math.max(0, Math.min(255, Math.round(c[0])));
  const g = Math.max(0, Math.min(255, Math.round(c[1])));
  const b = Math.max(0, Math.min(255, Math.round(c[2])));
  return alpha === undefined
    ? `rgb(${r},${g},${b})`
    : `rgba(${r},${g},${b},${alpha})`;
}

function fogged(colour, dist) {
  const t = 1 - Math.exp(-dist / 5600);
  return mixColour(colour, FOG, Math.min(0.92, t));
}

function shade(colour, normal) {
  const lambert = Math.max(0, dot(normal, SUN.dir));
  const warm = 0.72 + lambert * 0.55;
  return [
    colour[0] * warm + lambert * 30,
    colour[1] * warm + lambert * 12,
    colour[2] * (0.68 + lambert * 0.4),
  ];
}

// Clip a camera-space polygon against the near plane z >= 1.2.
function clipNear(poly) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const aIn = a.z >= 1.2;
    const bIn = b.z >= 1.2;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (1.2 - a.z) / (b.z - a.z);
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: 1.2,
      });
    }
  }
  return out;
}

// A collected screen polygon waiting for the painter sort.
function pushPoly(list, cam, worldPts, colour, w, h, opts) {
  const camPts = worldPts.map((p) => toCamera(cam, p));
  const clipped = clipNear(camPts);
  if (clipped.length < 3) return;
  const f = focalFor(h);
  const screen = clipped.map((c) => ({
    x: w / 2 + (c.x / c.z) * f,
    y: h / 2 - (c.y / c.z) * f,
  }));
  let depth = 0;
  for (const c of clipped) depth += c.z;
  depth /= clipped.length;
  list.push({
    screen,
    depth: depth + ((opts && opts.bias) || 0),
    fill: colour,
    alpha: opts && opts.alpha,
    stroke: opts && opts.stroke,
    lineWidth: opts && opts.lineWidth,
  });
}

function drawPolys(ctx, list) {
  list.sort((a, b) => b.depth - a.depth);
  for (const poly of list) {
    ctx.beginPath();
    ctx.moveTo(poly.screen[0].x, poly.screen[0].y);
    for (let i = 1; i < poly.screen.length; i++) {
      ctx.lineTo(poly.screen[i].x, poly.screen[i].y);
    }
    ctx.closePath();
    if (poly.fill) {
      ctx.fillStyle = css(poly.fill, poly.alpha);
      ctx.fill();
    }
    if (poly.stroke) {
      ctx.strokeStyle = css(poly.stroke, poly.alpha);
      ctx.lineWidth = poly.lineWidth || 2;
      ctx.stroke();
    }
  }
}

// --- Sky, sun and sea backdrop ----------------------------------------

function drawSky(ctx, w, h, cam, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#26335e');
  grad.addColorStop(0.34, '#4a4a7d');
  grad.addColorStop(0.52, '#a35d7d');
  grad.addColorStop(0.63, '#e8875a');
  grad.addColorStop(0.7, '#f6a65b');
  grad.addColorStop(0.74, '#d97e52');
  grad.addColorStop(1, '#274b5c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Early stars in the upper sky.
  ctx.fillStyle = 'rgba(255,244,214,0.75)';
  for (let i = 0; i < 70; i++) {
    const sx = ((i * 197.3) % 1) * w;
    const sy = ((i * 89.7) % 0.3) * h;
    const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * 0.7 + i * 1.7));
    ctx.globalAlpha = tw * (1 - sy / (h * 0.34));
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;

  // The sun disc and its halo, projected like any other world point.
  const sunPos = {
    x: cam.pos.x + SUN.dir.x * 9000,
    y: cam.pos.y + SUN.dir.y * 9000,
    z: cam.pos.z + SUN.dir.z * 9000,
  };
  const sp = project(cam, sunPos, w, h);
  if (sp) {
    const halo = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, h * 0.55);
    halo.addColorStop(0, 'rgba(255,214,140,0.85)');
    halo.addColorStop(0.18, 'rgba(255,170,90,0.42)');
    halo.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, h * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9b8';
    ctx.fill();
  }
}

// --- Terrain and sea ---------------------------------------------------

function terrainGrid(list, cam, w, h, cell, count, bias, time) {
  const cx = Math.round(cam.pos.x / cell) * cell;
  const cz = Math.round(cam.pos.z / cell) * cell;
  const half = (count * cell) / 2;
  const heights = [];
  for (let j = 0; j <= count; j++) {
    heights.push([]);
    for (let i = 0; i <= count; i++) {
      heights[j].push(terrainHeight(cx - half + i * cell, cz - half + j * cell));
    }
  }
  for (let j = 0; j < count; j++) {
    for (let i = 0; i < count; i++) {
      const x0 = cx - half + i * cell;
      const z0 = cz - half + j * cell;
      const x1 = x0 + cell;
      const z1 = z0 + cell;
      const h00 = heights[j][i], h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
      const midH = (h00 + h10 + h01 + h11) / 4;
      const midX = x0 + cell / 2, midZ = z0 + cell / 2;
      const dist = Math.hypot(midX - cam.pos.x, midZ - cam.pos.z);
      if (dist > 12500) continue;

      let colour;
      if (midH < 0.6) {
        // Sea: deep teal with a glitter path under the sun.
        const toCell = Math.atan2(midX - cam.pos.x, -(midZ - cam.pos.z)) / DEG;
        let dAz = Math.abs(((toCell - SUN.azimuthDeg + 540) % 360) - 180);
        const glitterBand = Math.max(0, 1 - dAz / 26);
        const sparkle = 0.5 + 0.5 * Math.sin(
          midX * 0.11 + midZ * 0.07 + time * 2.4 +
          Math.sin(midX * 0.013 - midZ * 0.017) * 6,
        );
        const g = glitterBand * glitterBand * (0.35 + sparkle * 0.65);
        colour = mixColour([30, 82, 104], [255, 176, 92], Math.min(0.85, g));
        // Gentle wave banding so the near sea is not a flat sheet.
        const wave = 0.5 + 0.5 * Math.sin(midX * 0.02 + midZ * 0.031 + time * 0.8);
        colour = mixColour(colour, [58, 118, 134], wave * 0.22);
        colour = mixColour(colour, [52, 104, 120], Math.min(0.5, dist / 9000));
      } else {
        const slope = Math.max(
          Math.abs(h10 - h00), Math.abs(h01 - h00),
          Math.abs(h11 - h10), Math.abs(h11 - h01),
        ) / cell;
        const normal = norm({
          x: (h00 + h01 - h10 - h11) / (2 * cell),
          y: 1,
          z: (h00 + h10 - h01 - h11) / (2 * cell),
        });
        colour = shade(terrainColour(midH, slope), normal);
      }
      const y00 = Math.max(h00, 0), y10 = Math.max(h10, 0);
      const y01 = Math.max(h01, 0), y11 = Math.max(h11, 0);
      pushPoly(list, cam, [
        { x: x0, y: y00, z: z0 }, { x: x1, y: y10, z: z0 },
        { x: x1, y: y11, z: z1 }, { x: x0, y: y01, z: z1 },
      ], fogged(colour, dist), w, h, { bias });
    }
  }
}

// --- Runway, villages, trees, lighthouse -------------------------------

function drawRunway(list, cam, w, h, time) {
  const y = RUNWAY.height + 0.15;
  const hw = RUNWAY.halfWidth;
  const dist = Math.hypot(cam.pos.x, cam.pos.z);
  const asphalt = fogged([58, 56, 62], dist);
  pushPoly(list, cam, [
    { x: -hw, y, z: RUNWAY.zNear }, { x: hw, y, z: RUNWAY.zNear },
    { x: hw, y, z: RUNWAY.zFar }, { x: -hw, y, z: RUNWAY.zFar },
  ], asphalt, w, h, { bias: -2 });
  // Threshold piano keys and centreline dashes.
  const paint = fogged([240, 236, 224], dist);
  for (let i = -2; i <= 2; i++) {
    pushPoly(list, cam, [
      { x: i * 6.4 - 1.6, y: y + 0.06, z: RUNWAY.zNear - 4 },
      { x: i * 6.4 + 1.6, y: y + 0.06, z: RUNWAY.zNear - 4 },
      { x: i * 6.4 + 1.6, y: y + 0.06, z: RUNWAY.zNear - 34 },
      { x: i * 6.4 - 1.6, y: y + 0.06, z: RUNWAY.zNear - 34 },
    ], paint, w, h, { bias: -3 });
  }
  for (let z = RUNWAY.zNear - 70; z > RUNWAY.zFar + 30; z -= 56) {
    pushPoly(list, cam, [
      { x: -0.9, y: y + 0.06, z }, { x: 0.9, y: y + 0.06, z },
      { x: 0.9, y: y + 0.06, z: z - 26 }, { x: -0.9, y: y + 0.06, z: z - 26 },
    ], paint, w, h, { bias: -3 });
  }
  // White edge lines so the strip reads against the grass.
  for (const sx of [-hw + 1.2, hw - 1.2]) {
    pushPoly(list, cam, [
      { x: sx - 0.8, y: y + 0.05, z: RUNWAY.zNear },
      { x: sx + 0.8, y: y + 0.05, z: RUNWAY.zNear },
      { x: sx + 0.8, y: y + 0.05, z: RUNWAY.zFar },
      { x: sx - 0.8, y: y + 0.05, z: RUNWAY.zFar },
    ], paint, w, h, { bias: -3 });
  }
  // Approach light row reaching south from the threshold, over the water.
  for (let z = RUNWAY.zNear + 40; z <= RUNWAY.zNear + 320; z += 40) {
    const p = project(cam, { x: 0, y: y + 1.2, z }, w, h);
    if (!p || p.z > 5200) continue;
    const r = Math.max(1.6, Math.min(5.5, 1100 / p.z));
    list.push({
      screen: [
        { x: p.x - r, y: p.y }, { x: p.x, y: p.y - r },
        { x: p.x + r, y: p.y }, { x: p.x, y: p.y + r },
      ],
      depth: p.z - 4,
      fill: [255, 240, 200],
    });
  }
  // Edge lights: amber beads that read from a long way out.
  const glow = 0.75 + 0.25 * Math.sin(time * 3);
  for (let z = RUNWAY.zNear; z >= RUNWAY.zFar; z -= 55) {
    for (const sx of [-hw - 3, hw + 3]) {
      const p = project(cam, { x: sx, y: y + 1, z }, w, h);
      if (!p || p.z > 5200) continue;
      const r = Math.max(1.4, Math.min(5, 900 / p.z));
      list.push({
        screen: [
          { x: p.x - r, y: p.y }, { x: p.x, y: p.y - r },
          { x: p.x + r, y: p.y }, { x: p.x, y: p.y + r },
        ],
        depth: p.z - 4,
        fill: [255, 190 * glow + 40, 90],
      });
    }
  }
}

function drawHouses(list, cam, w, h, houses) {
  for (const house of houses) {
    const dist = Math.hypot(house.x - cam.pos.x, house.z - cam.pos.z);
    if (dist > 4200) continue;
    const c = Math.cos(house.rot), s = Math.sin(house.rot);
    const corner = (lx, ly, lz) => ({
      x: house.x + lx * c - lz * s,
      y: house.y + ly,
      z: house.z + lx * s + lz * c,
    });
    const hw = house.w / 2, hd = house.d / 2;
    const wall = fogged(
      [232 * house.warm, 196 * house.warm, 158 * house.warm], dist);
    const roof = fogged([146, 74, 54], dist);
    // Two visible walls and the roof slab are enough at this scale.
    pushPoly(list, cam, [
      corner(-hw, 0, hd), corner(hw, 0, hd),
      corner(hw, house.h, hd), corner(-hw, house.h, hd),
    ], wall, w, h);
    pushPoly(list, cam, [
      corner(hw, 0, -hd), corner(hw, 0, hd),
      corner(hw, house.h, hd), corner(hw, house.h, -hd),
    ], mixColour(wall, [90, 60, 50], 0.35), w, h);
    pushPoly(list, cam, [
      corner(-hw - 1, house.h, -hd - 1), corner(hw + 1, house.h, -hd - 1),
      corner(hw + 1, house.h + house.h * 0.45, 0),
      corner(-hw - 1, house.h + house.h * 0.45, 0),
    ], roof, w, h);
    pushPoly(list, cam, [
      corner(hw + 1, house.h, hd + 1), corner(-hw - 1, house.h, hd + 1),
      corner(-hw - 1, house.h + house.h * 0.45, 0),
      corner(hw + 1, house.h + house.h * 0.45, 0),
    ], mixColour(roof, [255, 190, 120], 0.22), w, h);
    // One lit window facing the sea lanes.
    if (dist < 2600) {
      const win = fogged([255, 205, 110], dist * 0.4);
      pushPoly(list, cam, [
        corner(-1.4, house.h * 0.35, hd + 0.15),
        corner(1.4, house.h * 0.35, hd + 0.15),
        corner(1.4, house.h * 0.72, hd + 0.15),
        corner(-1.4, house.h * 0.72, hd + 0.15),
      ], win, w, h, { bias: -1 });
    }
  }
}

function drawTrees(list, cam, w, h, trees) {
  for (const tree of trees) {
    const dist = Math.hypot(tree.x - cam.pos.x, tree.z - cam.pos.z);
    if (dist > 2600) continue;
    const height = 13 * tree.s;
    const width = 4.6 * tree.s;
    // Billboard cone: base corners perpendicular to the view direction.
    const toCam = norm({ x: cam.pos.x - tree.x, y: 0, z: cam.pos.z - tree.z });
    const side = { x: -toCam.z, z: toCam.x };
    const colour = fogged([40, 74, 46], dist);
    pushPoly(list, cam, [
      { x: tree.x - side.x * width, y: tree.y, z: tree.z - side.z * width },
      { x: tree.x + side.x * width, y: tree.y, z: tree.z + side.z * width },
      { x: tree.x, y: tree.y + height, z: tree.z },
    ], colour, w, h);
    pushPoly(list, cam, [
      { x: tree.x - side.x * width * 0.62, y: tree.y + height * 0.42, z: tree.z - side.z * width * 0.62 },
      { x: tree.x + side.x * width * 0.62, y: tree.y + height * 0.42, z: tree.z + side.z * width * 0.62 },
      { x: tree.x, y: tree.y + height * 1.18, z: tree.z },
    ], mixColour(colour, [255, 170, 100], 0.14), w, h);
  }
}

function drawLighthouse(list, cam, w, h, time) {
  const baseY = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const bands = 5;
  const totalH = LIGHTHOUSE.topY - baseY;
  for (let i = 0; i < bands; i++) {
    const y0 = baseY + (totalH * i) / bands;
    const y1 = baseY + (totalH * (i + 1)) / bands;
    const r0 = 7.5 - i * 0.8;
    const r1 = 7.5 - (i + 1) * 0.8;
    const colour = i % 2 === 0 ? [238, 230, 216] : [198, 74, 52];
    const segs = 8;
    for (let sIdx = 0; sIdx < segs; sIdx++) {
      const a0 = (sIdx / segs) * Math.PI * 2;
      const a1 = ((sIdx + 1) / segs) * Math.PI * 2;
      const n = { x: Math.cos((a0 + a1) / 2), y: 0.12, z: Math.sin((a0 + a1) / 2) };
      pushPoly(list, cam, [
        { x: LIGHTHOUSE.x + Math.cos(a0) * r0, y: y0, z: LIGHTHOUSE.z + Math.sin(a0) * r0 },
        { x: LIGHTHOUSE.x + Math.cos(a1) * r0, y: y0, z: LIGHTHOUSE.z + Math.sin(a1) * r0 },
        { x: LIGHTHOUSE.x + Math.cos(a1) * r1, y: y1, z: LIGHTHOUSE.z + Math.sin(a1) * r1 },
        { x: LIGHTHOUSE.x + Math.cos(a0) * r1, y: y1, z: LIGHTHOUSE.z + Math.sin(a0) * r1 },
      ], fogged(shade(colour, norm(n)), 900), w, h);
    }
  }
  // Lamp room and the slow rotating beam.
  const lamp = { x: LIGHTHOUSE.x, y: LIGHTHOUSE.topY + 3, z: LIGHTHOUSE.z };
  const lp = project(cam, lamp, w, h);
  if (lp) {
    const beamA = time * 0.45;
    const beamEnd = {
      x: lamp.x + Math.cos(beamA) * 1500,
      y: lamp.y - 60,
      z: lamp.z + Math.sin(beamA) * 1500,
    };
    const bp = project(cam, beamEnd, w, h);
    if (bp) {
      list.push({
        screen: [
          { x: lp.x, y: lp.y - 3 },
          { x: bp.x, y: bp.y - Math.max(6, 9000 / bp.z) },
          { x: bp.x, y: bp.y + Math.max(6, 9000 / bp.z) },
          { x: lp.x, y: lp.y + 3 },
        ],
        depth: (lp.z + bp.z) / 2 + 30,
        fill: [255, 226, 150],
        alpha: 0.16,
      });
    }
    const r = Math.max(2.5, Math.min(9, 2600 / lp.z));
    list.push({
      screen: [
        { x: lp.x - r, y: lp.y }, { x: lp.x, y: lp.y - r },
        { x: lp.x + r, y: lp.y }, { x: lp.x, y: lp.y + r },
      ],
      depth: lp.z - 6,
      fill: [255, 232, 160],
    });
  }
}

// --- Rings, drop targets, crates ---------------------------------------

export function ringColour(state) {
  if (state === 'active') return [255, 196, 64];
  if (state === 'done') return [110, 220, 150];
  if (state === 'missed') return [150, 130, 140];
  return [84, 196, 205];
}

function drawRing(list, cam, w, h, ring, time) {
  const heading = ring.heading * DEG;
  const right = { x: Math.cos(heading), y: 0, z: Math.sin(heading) };
  const segs = 30;
  const colour = ringColour(ring.state);
  const pulse = ring.state === 'active' ? 1 + Math.sin(time * 4) * 0.03 : 1;
  const R = ring.radius * pulse;
  const tube = ring.state === 'active' ? 1.5 : 1.1;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const pt = (a, r) => ({
      x: ring.x + right.x * Math.cos(a) * r,
      y: ring.y + Math.sin(a) * r,
      z: ring.z + right.z * Math.cos(a) * r,
    });
    const lit = 0.78 + 0.34 * Math.max(0, Math.sin(a0 + 0.6));
    pushPoly(list, cam, [
      pt(a0, R - tube), pt(a1, R - tube), pt(a1, R + tube), pt(a0, R + tube),
    ], [colour[0] * lit, colour[1] * lit, colour[2] * lit], w, h, { bias: -6 });
  }
  if (ring.state === 'active') {
    // A soft disc of light inside the active ring, plus a sky pillar so
    // the next gate reads from across the archipelago.
    const centre = project(cam, ring, w, h);
    if (centre) {
      const rPx = (R / centre.z) * focalFor(h);
      list.push({
        screen: circlePoints(centre.x, centre.y, rPx),
        depth: centre.z + 8,
        fill: [255, 205, 90],
        alpha: 0.13 + 0.05 * Math.sin(time * 4),
      });
      const top = project(cam, { x: ring.x, y: ring.y + 420, z: ring.z }, w, h);
      const bottom = project(cam, { x: ring.x, y: Math.max(0, ring.y - 200), z: ring.z }, w, h);
      if (top && bottom) {
        const halfW = Math.max(2, (7 / centre.z) * focalFor(h));
        list.push({
          screen: [
            { x: top.x - halfW, y: top.y }, { x: top.x + halfW, y: top.y },
            { x: bottom.x + halfW, y: bottom.y }, { x: bottom.x - halfW, y: bottom.y },
          ],
          depth: centre.z + 20,
          fill: [255, 205, 90],
          alpha: 0.1,
        });
      }
    }
  }
}

function circlePoints(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

function drawDropTarget(list, cam, w, h, target, time) {
  const y = terrainHeight(target.x, target.z) + 0.6;
  const colour = target.state === 'active' ? [255, 196, 64]
    : target.state === 'done' ? [110, 220, 150] : [84, 196, 205];
  const R = target.radius;
  const segs = 26;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    pushPoly(list, cam, [
      { x: target.x + Math.cos(a0) * (R - 2.4), y, z: target.z + Math.sin(a0) * (R - 2.4) },
      { x: target.x + Math.cos(a1) * (R - 2.4), y, z: target.z + Math.sin(a1) * (R - 2.4) },
      { x: target.x + Math.cos(a1) * R, y, z: target.z + Math.sin(a1) * R },
      { x: target.x + Math.cos(a0) * R, y, z: target.z + Math.sin(a0) * R },
    ], colour, w, h, { bias: -4 });
  }
  if (target.state === 'active') {
    const centre = project(cam, { x: target.x, y: y + 4, z: target.z }, w, h);
    const top = project(cam, { x: target.x, y: y + 380, z: target.z }, w, h);
    if (centre && top) {
      const halfW = Math.max(2, (8 / centre.z) * focalFor(h));
      list.push({
        screen: [
          { x: top.x - halfW, y: top.y }, { x: top.x + halfW, y: top.y },
          { x: centre.x + halfW, y: centre.y }, { x: centre.x - halfW, y: centre.y },
        ],
        depth: centre.z + 20,
        fill: [255, 205, 90],
        alpha: 0.1 + 0.04 * Math.sin(time * 4),
      });
    }
  }
}

function drawCrate(list, cam, w, h, crate) {
  const s = 0.85;
  const corners = [
    [-s, -s, -s], [s, -s, -s], [s, s, -s], [-s, s, -s],
    [-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s],
  ].map(([lx, ly, lz]) => ({ x: crate.x + lx, y: crate.y + ly, z: crate.z + lz }));
  const faces = [
    [0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7],
    [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0],
  ];
  for (const face of faces) {
    pushPoly(list, cam, face.map((i) => corners[i]), [176, 128, 78], w, h, { bias: -5 });
  }
  // Parachute canopy above the crate.
  const canopy = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    canopy.push({
      x: crate.x + Math.cos(a) * 2.6,
      y: crate.y + 2.4 + Math.sin(a) * 1.5,
      z: crate.z,
    });
  }
  for (let i = 0; i < canopy.length - 1; i++) {
    pushPoly(list, cam, [
      canopy[i], canopy[i + 1],
      { x: canopy[i + 1].x, y: canopy[i + 1].y, z: canopy[i + 1].z + 0.1 },
      { x: canopy[i].x, y: canopy[i].y, z: canopy[i].z + 0.1 },
    ], [217, 95, 51], w, h, { bias: -6 });
  }
}

// --- Clouds ------------------------------------------------------------

function drawClouds(ctx, cam, w, h, clouds, time) {
  const drawn = [];
  for (const cloud of clouds) {
    const drift = (time * 6) % 14000;
    let x = cloud.x + drift;
    if (x > 7000) x -= 14000;
    const p = project(cam, { x, y: cloud.y, z: cloud.z }, w, h);
    if (!p || p.z < 300) continue;
    drawn.push({ p, cloud });
  }
  drawn.sort((a, b) => b.p.z - a.p.z);
  for (const { p, cloud } of drawn) {
    const scalePx = focalFor(h) / p.z;
    const baseR = cloud.r * scalePx;
    if (baseR < 6) continue;
    for (let i = 0; i < cloud.puffs; i++) {
      const t = cloud.puffs === 1 ? 0 : i / (cloud.puffs - 1) - 0.5;
      const px = p.x + t * baseR * 1.5;
      const py = p.y + Math.sin(cloud.seed + i * 2.3) * baseR * 0.12;
      const pr = baseR * (0.52 - Math.abs(t) * 0.34);
      const grad = ctx.createRadialGradient(px, py - pr * 0.25, 0, px, py, pr);
      grad.addColorStop(0, 'rgba(255,214,186,0.34)');
      grad.addColorStop(0.55, 'rgba(238,160,140,0.22)');
      grad.addColorStop(1, 'rgba(220,140,140,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- The aeroplane -----------------------------------------------------

const AIRFRAME = airframeParts();

function planeBasis(f) {
  const h = f.heading * DEG;
  const p = f.pitch * DEG;
  const r = f.roll * DEG;
  // Local axes in world space: right, up, and toward the tail (+z local).
  const fwd = {
    x: Math.sin(h) * Math.cos(p), y: Math.sin(p), z: -Math.cos(h) * Math.cos(p),
  };
  let right = { x: Math.cos(h), y: 0, z: Math.sin(h) };
  let up = norm(cross(right, fwd));
  right = norm(right);
  const cr = Math.cos(r), sr = Math.sin(r);
  const rolledRight = add(scale(right, cr), scale(up, sr));
  const rolledUp = add(scale(up, cr), scale(right, -sr));
  return { right: rolledRight, up: rolledUp, tail: scale(fwd, -1) };
}

export function planeLocalToWorld(f, lx, ly, lz) {
  const b = planeBasis(f);
  return {
    x: f.x + b.right.x * lx + b.up.x * ly + b.tail.x * lz,
    y: f.y + b.right.y * lx + b.up.y * ly + b.tail.y * lz,
    z: f.z + b.right.z * lx + b.up.z * ly + b.tail.z * lz,
  };
}

function drawPlane(list, cam, w, h, f, time, cockpitOnly) {
  const basis = planeBasis(f);
  const toWorld = ([lx, ly, lz]) => ({
    x: f.x + basis.right.x * lx + basis.up.x * ly + basis.tail.x * lz,
    y: f.y + basis.right.y * lx + basis.up.y * ly + basis.tail.y * lz,
    z: f.z + basis.right.z * lx + basis.up.z * ly + basis.tail.z * lz,
  });
  const cockpitTags = new Set(['cowl', 'spinner', 'wing', 'wingtip', 'strut']);
  for (const part of AIRFRAME) {
    if (cockpitOnly && !cockpitTags.has(part.tag)) continue;
    const world = part.pts.map(toWorld);
    // Face normal from the first three corners, for sun shading.
    const e1 = {
      x: world[1].x - world[0].x, y: world[1].y - world[0].y, z: world[1].z - world[0].z,
    };
    const e2 = {
      x: world[2].x - world[1].x, y: world[2].y - world[1].y, z: world[2].z - world[1].z,
    };
    const normal = norm(cross(e1, e2));
    const colour = part.tag === 'glass'
      ? mixColour(part.colour, [255, 190, 120], 0.35)
      : shade(part.colour, normal);
    pushPoly(list, cam, world, colour, w, h, { bias: -8 });
  }
  // Propeller: translucent disc plus two blade streaks.
  const hub = toWorld([0, 0, -4.32]);
  const hp = project(cam, hub, w, h);
  if (hp) {
    const rPx = (1.38 / hp.z) * focalFor(h);
    list.push({
      screen: circlePoints(hp.x, hp.y, rPx),
      depth: hp.z - 9,
      fill: [240, 220, 200],
      alpha: cockpitOnly ? 0.05 : 0.14 + f.rpm * 0.1,
    });
    const blades = propBlades(f.propAngle);
    for (let i = 0; i < 4; i += 2) {
      const tipA = project(cam, toWorld(blades[i]), w, h);
      const tipB = project(cam, toWorld(blades[i + 1]), w, h);
      if (tipA && tipB) {
        list.push({
          screen: [tipA, tipB, { x: tipB.x + 1, y: tipB.y + 1 }],
          depth: hp.z - 10,
          fill: null,
          stroke: [60, 48, 44],
          lineWidth: Math.max(1.5, Math.min(7, rPx * 0.09)),
          alpha: cockpitOnly ? 0.3 : 0.55,
        });
      }
    }
  }
  if (!cockpitOnly) {
    // Navigation lights: red left, green right, white tail, blinking.
    const blink = (time % 1.4) < 0.12;
    const lights = [
      { at: [-5.6, 0.92, -0.35], colour: [255, 70, 60] },
      { at: [5.6, 0.92, -0.35], colour: [80, 255, 140] },
      { at: [0, 0.62, 4.6], colour: [255, 246, 220] },
    ];
    for (const light of lights) {
      const p = project(cam, toWorld(light.at), w, h);
      if (!p) continue;
      const r = Math.max(1.6, Math.min(4.5, 300 / p.z)) * (blink ? 1.7 : 1);
      list.push({
        screen: [
          { x: p.x - r, y: p.y }, { x: p.x, y: p.y - r },
          { x: p.x + r, y: p.y }, { x: p.x, y: p.y + r },
        ],
        depth: p.z - 11,
        fill: light.colour,
      });
    }
    // Soft shadow on the ground or sea below.
    const groundY = Math.max(0, terrainHeight(f.x, f.z)) + 0.4;
    const heightAbove = f.y - groundY;
    if (heightAbove < 260) {
      const sp = project(cam, { x: f.x + heightAbove * 0.35, y: groundY, z: f.z }, w, h);
      if (sp) {
        const rPx = (7.5 / sp.z) * focalFor(h);
        list.push({
          screen: circlePoints(sp.x, sp.y, rPx),
          depth: sp.z - 1,
          fill: [20, 24, 40],
          alpha: Math.max(0, 0.34 - heightAbove / 900),
        });
      }
    }
  }
}

// --- Whole scene --------------------------------------------------------
// view: { cam, flight, rings, targets, crates, houses, trees, clouds,
//         time, cockpit } — cockpit hides the airframe behind the pilot.

export function drawScene(ctx, w, h, view) {
  const { cam, time } = view;
  drawSky(ctx, w, h, cam, time);
  drawClouds(ctx, cam, w, h, view.clouds, time);

  const list = [];
  terrainGrid(list, cam, w, h, 300, 42, 26, time); // far field
  terrainGrid(list, cam, w, h, 62, 52, -14, time); // near field
  drawRunway(list, cam, w, h, time);
  drawHouses(list, cam, w, h, view.houses);
  drawTrees(list, cam, w, h, view.trees);
  drawLighthouse(list, cam, w, h, time);
  for (const ring of view.rings || []) {
    if (ring.state !== 'done') drawRing(list, cam, w, h, ring, time);
  }
  for (const target of view.targets || []) drawDropTarget(list, cam, w, h, target, time);
  for (const crate of view.crates || []) drawCrate(list, cam, w, h, crate);
  if (view.flight) {
    drawPlane(list, cam, w, h, view.flight, time, view.cockpit);
  }
  drawPolys(ctx, list);
}
