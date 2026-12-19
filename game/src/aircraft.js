// The courier plane "Sablewing": a cream-and-ember high-wing mail plane.
// This module holds the flight model and the low-poly airframe the
// renderer draws. Units: metres, seconds, degrees where named.

export const PLANE = {
  name: 'Sablewing',
  stallSpeed: 24, // m/s, below this the wing lets go
  cruiseSpeed: 58,
  maxSpeed: 92,
  rotateSpeed: 30, // lift-off speed on the strip
  gearHeight: 1.6, // fuselage centre above the ground when parked
};

export function freshFlight(x, y, z, headingDeg) {
  return {
    x, y, z,
    heading: headingDeg, // compass degrees, 0 = north
    pitch: 0, // degrees, nose up positive
    roll: 0, // degrees, right bank positive
    speed: 0, // m/s along the flight path
    vy: 0, // vertical speed m/s, for the gauge
    throttle: 0, // 0..1
    rpm: 0.12,
    fuel: 100, // percent
    damage: 0, // percent; 100 is a write-off
    onGround: true,
    propAngle: 0,
    stallWarn: 0,
  };
}

const DEG = Math.PI / 180;

export function forwardVector(f) {
  const h = f.heading * DEG;
  const p = f.pitch * DEG;
  return {
    x: Math.sin(h) * Math.cos(p),
    y: Math.sin(p),
    z: -Math.cos(h) * Math.cos(p),
  };
}

// One physics step. `ctl` carries pitchIn/rollIn in -1..1 and throttle
// intent; `env` carries wind (m/s, x/z) and the ground height sampler.
export function stepFlight(f, ctl, env, dt) {
  const authority = Math.min(1, Math.max(0.18, f.speed / 42));

  if (ctl.throttleUp) f.throttle = Math.min(1, f.throttle + dt * 0.55);
  if (ctl.throttleDown) f.throttle = Math.max(0, f.throttle - dt * 0.7);
  if (ctl.throttleSet !== null && ctl.throttleSet !== undefined) {
    f.throttle = Math.max(0, Math.min(1, ctl.throttleSet));
  }
  const fuelFactor = f.fuel > 0 ? 1 : 0;
  f.rpm += ((0.12 + f.throttle * 0.88 * fuelFactor) - f.rpm) * Math.min(1, dt * 2.2);
  if (f.fuel > 0) f.fuel = Math.max(0, f.fuel - dt * (0.11 + f.throttle * 0.5));
  f.propAngle = (f.propAngle + dt * (4 + f.rpm * 46)) % (Math.PI * 2);

  // Attitude: direct control with a gentle return to wings-level.
  const targetRoll = ctl.rollIn * 62;
  f.roll += (targetRoll - f.roll) * Math.min(1, dt * (ctl.rollIn !== 0 ? 2.6 : 1.1)) * authority
    + (ctl.rollIn !== 0 ? 0 : 0);
  if (f.onGround) f.roll *= Math.max(0, 1 - dt * 6);
  const pitchRate = ctl.pitchIn * 26 * authority;
  f.pitch = Math.max(-38, Math.min(34, f.pitch + pitchRate * dt));
  if (ctl.pitchIn === 0 && !f.onGround) {
    f.pitch += (2 - f.pitch) * Math.min(1, dt * 0.35); // trim toward cruise climb
  }

  // Banked turn: heading follows the horizontal lift component.
  if (!f.onGround && f.speed > 8) {
    const turnRate = (9.81 * Math.tan(f.roll * DEG)) / Math.max(18, f.speed);
    f.heading = (f.heading + turnRate / DEG * dt + 360) % 360;
  }

  // Energy: thrust, drag, and gravity along the flight path.
  const thrust = f.throttle * fuelFactor * 13.5;
  const drag = 0.0021 * f.speed * f.speed + Math.abs(f.roll) * 0.012;
  const gravityAlongPath = -9.81 * Math.sin(f.pitch * DEG);
  let accel = thrust - drag + gravityAlongPath;
  if (f.onGround) accel -= ctl.brake ? 7 : 0.9; // rolling resistance / brakes
  f.speed = Math.max(0, Math.min(PLANE.maxSpeed + 26, f.speed + accel * dt));

  // Stall: the nose drops and the wing mushes until speed returns.
  f.stallWarn = 0;
  if (!f.onGround && f.speed < PLANE.stallSpeed) {
    f.stallWarn = 1;
    f.pitch = Math.max(-30, f.pitch - dt * 22);
  }

  const fwd = forwardVector(f);
  const liftSink = f.onGround ? 0 : sinkRate(f);
  const prevY = f.y;
  f.x += (fwd.x * f.speed + env.windX) * dt;
  f.z += (fwd.z * f.speed + env.windZ) * dt;
  f.y += (fwd.y * f.speed - liftSink) * dt;
  f.vy = dt > 0 ? (f.y - prevY) / dt : 0;

  // Ground contact.
  const ground = env.groundAt(f.x, f.z);
  const floorY = ground + PLANE.gearHeight;
  if (f.y <= floorY) {
    const impact = -f.vy;
    f.y = floorY;
    if (!f.onGround) {
      env.onTouchdown(impact, f);
    }
    f.onGround = true;
    if (f.pitch > 9) f.pitch = Math.max(0, f.pitch - dt * 30);
    if (f.pitch < 0) f.pitch = 0;
  } else if (f.y > floorY + 0.4 && f.speed >= PLANE.rotateSpeed * 0.82) {
    f.onGround = false;
  }
  return f;
}

function sinkRate(f) {
  // A healthy wing at cruise sinks almost nothing; slow flight mushes.
  const margin = (f.speed - PLANE.stallSpeed) / 30;
  return Math.max(0, 3.4 - margin * 3.4) + Math.abs(f.roll) * 0.008;
}

// --- Airframe geometry -------------------------------------------------
// Local axes: x right, y up, z toward the tail (nose is -z).
// Each part is a list of quads with a base colour; the renderer shades
// them by their facing against the sun.

function quad(a, b, c, d, colour, tag) {
  return { pts: [a, b, c, d], colour, tag: tag || '' };
}

function box(cx, cy, cz, w, h, d, colour, tag) {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  const y0 = cy - h / 2, y1 = cy + h / 2;
  const z0 = cz - d / 2, z1 = cz + d / 2;
  return [
    quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], colour, tag), // top
    quad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], colour, tag), // belly
    quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], colour, tag), // right
    quad([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], colour, tag), // left
    quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], colour, tag), // nose face
    quad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], colour, tag), // tail face
  ];
}

const CREAM = [242, 227, 198];
const EMBER = [217, 95, 51];
const TEAL = [38, 102, 110];
const GLASS = [70, 130, 160];
const DARK = [52, 48, 52];

export function airframeParts() {
  const parts = [];
  // Fuselage: three tapering boxes from spinner to tail.
  parts.push(...box(0, 0, -2.6, 1.15, 1.25, 2.6, EMBER, 'cowl'));
  parts.push(...box(0, 0.08, -0.2, 1.35, 1.5, 2.4, CREAM, 'cabin'));
  parts.push(...box(0, 0.28, 2.5, 0.72, 0.9, 3.2, CREAM, 'tailcone'));
  // Cabin glass, slightly proud of the fuselage sides.
  parts.push(...box(0, 0.52, -0.55, 1.42, 0.62, 1.5, GLASS, 'glass'));
  // Ember cheatline along the cabin.
  parts.push(...box(0, -0.28, 0.4, 1.4, 0.22, 4.6, EMBER, 'stripe'));
  // High wing with teal tips.
  parts.push(...box(0, 0.92, -0.35, 9.6, 0.16, 1.7, CREAM, 'wing'));
  parts.push(...box(-5.15, 0.92, -0.35, 0.9, 0.17, 1.7, TEAL, 'wingtip'));
  parts.push(...box(5.15, 0.92, -0.35, 0.9, 0.17, 1.7, TEAL, 'wingtip'));
  // Wing struts.
  parts.push(...box(-1.7, 0.28, -0.35, 0.09, 1.25, 0.09, DARK, 'strut'));
  parts.push(...box(1.7, 0.28, -0.35, 0.09, 1.25, 0.09, DARK, 'strut'));
  // Tail feathers.
  parts.push(...box(0, 0.62, 4.05, 3.4, 0.13, 1.05, EMBER, 'tailplane'));
  parts.push(...box(0, 1.25, 4.05, 0.13, 1.5, 1.15, EMBER, 'fin'));
  parts.push(...box(0, 1.78, 4.05, 0.15, 0.42, 1.0, TEAL, 'finflash'));
  // Fixed gear: legs and spatted wheels.
  parts.push(...box(-0.85, -1.05, -0.7, 0.12, 1.0, 0.12, DARK, 'leg'));
  parts.push(...box(0.85, -1.05, -0.7, 0.12, 1.0, 0.12, DARK, 'leg'));
  parts.push(...box(-0.85, -1.55, -0.7, 0.34, 0.62, 1.05, TEAL, 'spat'));
  parts.push(...box(0.85, -1.55, -0.7, 0.34, 0.62, 1.05, TEAL, 'spat'));
  parts.push(...box(0, -0.62, 3.9, 0.2, 0.5, 0.2, DARK, 'tailwheel'));
  // Spinner.
  parts.push(...box(0, 0, -4.05, 0.34, 0.34, 0.5, TEAL, 'spinner'));
  return parts;
}

// Propeller blade endpoints for a given spin angle (drawn as a blurred
// disc plus two blade streaks by the renderer).
export function propBlades(angle) {
  const r = 1.35;
  const c = Math.cos(angle), s = Math.sin(angle);
  return [
    [c * r, s * r, -4.32],
    [-c * r, -s * r, -4.32],
    [s * r, -c * r, -4.32],
    [-s * r, c * r, -4.32],
  ];
}
