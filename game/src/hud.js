// Instruments and overlays: the chase-view HUD (heading tape, speed and
// altitude tapes, attitude ladder, fuel and damage), the cockpit panel
// with six lit gauges, and the objective banner that keeps the courier
// pointed at the next ring, drop zone or the home strip.

const INK = '#fdf3df';
const AMBER = '#ffc440';
const TEAL = '#54c4cd';
const RED = '#ff6a55';

function panel(ctx, x, y, w, h, alpha) {
  ctx.fillStyle = `rgba(18,20,38,${alpha === undefined ? 0.55 : alpha})`;
  ctx.strokeStyle = 'rgba(253,243,223,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour, align, weight) {
  ctx.font = `${weight || 600} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour || INK;
  ctx.fillText(str, x, y);
}

export function compassLabel(deg) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

// Heading tape across the top centre, with a marker for the objective.
export function drawHeadingTape(ctx, w, flight, targetBearing) {
  const tapeW = Math.min(520, w * 0.46);
  const x0 = w / 2 - tapeW / 2;
  const y = 16;
  panel(ctx, x0, y, tapeW, 40);
  const pxPerDeg = tapeW / 90;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 2, y + 2, tapeW - 4, 36);
  ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const heading = Math.round((flight.heading + d) / 5) * 5;
    const offset = ((heading - flight.heading + 540) % 360) - 180;
    const x = w / 2 + offset * pxPerDeg;
    if (x < x0 || x > x0 + tapeW) continue;
    const major = ((heading % 360) + 360) % 45 === 0;
    ctx.strokeStyle = major ? INK : 'rgba(253,243,223,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 26);
    ctx.lineTo(x, y + (major ? 14 : 20));
    ctx.stroke();
    if (major) {
      text(ctx, compassLabel(heading), x, y + 9, 12, INK);
    }
  }
  if (targetBearing !== null && targetBearing !== undefined) {
    const offset = ((targetBearing - flight.heading + 540) % 360) - 180;
    const clamped = Math.max(-44, Math.min(44, offset));
    const x = w / 2 + clamped * pxPerDeg;
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(x, y + 30);
    ctx.lineTo(x - 6, y + 40);
    ctx.lineTo(x + 6, y + 40);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Centre caret and digital heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2, y + 40);
  ctx.lineTo(w / 2 - 7, y + 52);
  ctx.lineTo(w / 2 + 7, y + 52);
  ctx.closePath();
  ctx.fill();
  const hdg = String(Math.round(((flight.heading % 360) + 360) % 360)).padStart(3, '0');
  text(ctx, `${hdg}°`, w / 2, y + 66, 17, INK, 'center', 700);
}

// Vertical tape for speed (left) or altitude (right).
function drawTape(ctx, x, y, height, value, step, label, unit, colour, warnBelow) {
  const tapeW = 74;
  panel(ctx, x, y, tapeW, height);
  const pxPerUnit = height / (step * 6);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 2, y + 2, tapeW - 4, height - 4);
  ctx.clip();
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v < value + step * 3.6; v += step) {
    if (v < 0) continue;
    const ty = y + height / 2 - (v - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(253,243,223,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + tapeW - 16, ty);
    ctx.lineTo(x + tapeW - 6, ty);
    ctx.stroke();
    text(ctx, String(Math.round(v)), x + tapeW - 34, ty, 12, 'rgba(253,243,223,0.85)', 'right');
  }
  ctx.restore();
  // Current value box.
  const warn = warnBelow !== undefined && value < warnBelow;
  ctx.fillStyle = warn ? 'rgba(150,32,24,0.85)' : 'rgba(30,34,60,0.92)';
  ctx.strokeStyle = warn ? RED : AMBER;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + height / 2 - 15, tapeW - 12, 30, 6);
  ctx.fill();
  ctx.stroke();
  text(ctx, String(Math.round(value)), x + tapeW / 2, y + height / 2 + 1, 19,
    warn ? '#ffd9d2' : INK, 'center', 700);
  text(ctx, label, x + tapeW / 2, y - 12, 11, colour, 'center', 700);
  text(ctx, unit, x + tapeW / 2, y + height + 12, 11, 'rgba(253,243,223,0.7)');
}

// Attitude ladder in the middle: pitch lines that roll with the plane.
function drawAttitude(ctx, w, h, flight) {
  const cx = w / 2;
  const cy = h / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-flight.roll * Math.PI / 180);
  const pxPerDeg = h / 90;
  for (const pitchLine of [-20, -10, 0, 10, 20]) {
    const y = (flight.pitch - pitchLine) * pxPerDeg;
    if (Math.abs(y) > h * 0.3) continue;
    const half = pitchLine === 0 ? 86 : 48;
    ctx.strokeStyle = pitchLine === 0 ? 'rgba(253,243,223,0.9)' : 'rgba(253,243,223,0.45)';
    ctx.lineWidth = pitchLine === 0 ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(-26, y);
    ctx.moveTo(26, y);
    ctx.lineTo(half, y);
    ctx.stroke();
    if (pitchLine !== 0) {
      text(ctx, String(Math.abs(pitchLine)), -half - 14, y, 11, 'rgba(253,243,223,0.7)');
      text(ctx, String(Math.abs(pitchLine)), half + 14, y, 11, 'rgba(253,243,223,0.7)');
    }
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 44, cy);
  ctx.lineTo(cx - 14, cy);
  ctx.lineTo(cx - 14, cy + 8);
  ctx.moveTo(cx + 44, cy);
  ctx.lineTo(cx + 14, cy);
  ctx.lineTo(cx + 14, cy + 8);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawBar(ctx, x, y, w, label, value, colour) {
  text(ctx, label, x, y + 7, 11, 'rgba(253,243,223,0.85)', 'left', 700);
  ctx.fillStyle = 'rgba(18,20,38,0.6)';
  ctx.strokeStyle = 'rgba(253,243,223,0.35)';
  ctx.beginPath();
  ctx.roundRect(x + 62, y, w, 13, 4);
  ctx.fill();
  ctx.stroke();
  const frac = Math.max(0, Math.min(1, value / 100));
  ctx.fillStyle = colour;
  if (frac > 0) {
    ctx.beginPath();
    ctx.roundRect(x + 63, y + 1, (w - 2) * frac, 11, 3);
    ctx.fill();
  }
  text(ctx, `${Math.round(value)}`, x + 62 + w + 8, y + 7, 12, INK, 'left', 700);
}

// The full chase-view HUD.
export function drawHud(ctx, w, h, flight, mission) {
  drawHeadingTape(ctx, w, flight, mission.targetBearing);
  const tapeH = Math.min(330, h * 0.44);
  const tapeY = h / 2 - tapeH / 2;
  drawTape(ctx, 22, tapeY, tapeH, flight.speed * 1.944, 10, 'SPEED', 'knots', TEAL, 52);
  drawTape(ctx, w - 96, tapeY, tapeH, Math.max(0, flight.y * 3.281), 100, 'ALTITUDE', 'feet', TEAL);
  drawAttitude(ctx, w, h, flight);

  // Throttle, fuel, damage, bottom left.
  const bx = 22;
  const by = h - 96;
  panel(ctx, bx - 8, by - 14, 252, 96);
  drawBar(ctx, bx, by, 118, 'THROTTLE', flight.throttle * 100, AMBER);
  drawBar(ctx, bx, by + 28, 118, 'FUEL', flight.fuel,
    flight.fuel < 18 ? RED : TEAL);
  drawBar(ctx, bx, by + 56, 118, 'DAMAGE', flight.damage,
    flight.damage > 55 ? RED : '#e8a13c');

  // Vertical speed and score, bottom right.
  const rx = w - 250;
  panel(ctx, rx, h - 110, 228, 96);
  const vsFpm = Math.round(flight.vy * 196.85 / 50) * 50;
  text(ctx, 'VERT SPEED', rx + 16, h - 88, 11, 'rgba(253,243,223,0.8)', 'left', 700);
  text(ctx, `${vsFpm > 0 ? '+' : ''}${vsFpm} fpm`, rx + 212, h - 88, 15, INK, 'right', 700);
  text(ctx, 'SCORE', rx + 16, h - 58, 11, 'rgba(253,243,223,0.8)', 'left', 700);
  text(ctx, String(mission.score), rx + 212, h - 58, 17, AMBER, 'right', 700);
  text(ctx, 'TIME', rx + 16, h - 30, 11, 'rgba(253,243,223,0.8)', 'left', 700);
  text(ctx, formatTime(mission.elapsed), rx + 212, h - 30, 15, INK, 'right', 700);

  drawObjective(ctx, w, mission);

  if (flight.stallWarn) {
    const blink = Math.floor(performance.now() / 280) % 2 === 0;
    if (blink) text(ctx, 'STALL — NOSE DOWN, ADD POWER', w / 2, h * 0.3, 24, RED, 'center', 800);
  }
  if (flight.fuel <= 0) {
    text(ctx, 'ENGINE OUT — GLIDE FOR THE STRIP', w / 2, h * 0.3, 24, RED, 'center', 800);
  }
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Objective banner under the heading tape.
export function drawObjective(ctx, w, mission) {
  const label = mission.objectiveLabel;
  if (!label) return;
  ctx.font = '700 17px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  const tw = ctx.measureText(label).width;
  const distText = (mission.targetDistance !== null && mission.targetDistance !== undefined)
    ? `${(mission.targetDistance / 1000).toFixed(1)} km` : '';
  ctx.font = '700 14px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  const dw = distText ? ctx.measureText(distText).width + 18 : 0;
  const bw = tw + dw + 64;
  const x = w / 2 - bw / 2;
  panel(ctx, x, 92, bw, 36, 0.5);
  text(ctx, '➤', x + 24, 111, 16, AMBER);
  text(ctx, label, x + 42, 111, 17, INK, 'left', 700);
  if (distText) {
    text(ctx, distText, x + bw - 14, 111, 14, TEAL, 'right', 700);
  }
}

// Transient centre-screen message (ring cleared, crate away, ...).
export function drawToast(ctx, w, h, toast) {
  if (!toast) return;
  const alpha = Math.min(1, toast.ttl / 0.5);
  ctx.save();
  ctx.globalAlpha = alpha;
  text(ctx, toast.text, w / 2, h * 0.36, 34, toast.colour || AMBER, 'center', 800);
  if (toast.sub) text(ctx, toast.sub, w / 2, h * 0.36 + 38, 17, INK, 'center', 600);
  ctx.restore();
}

// --- Cockpit -----------------------------------------------------------

function gauge(ctx, cx, cy, r, label, valueText, frac, colour, ticks) {
  // Bezel and lit face.
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#14162a';
  ctx.fill();
  ctx.strokeStyle = '#8a7a5c';
  ctx.lineWidth = 3;
  ctx.stroke();
  const face = ctx.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
  face.addColorStop(0, '#2c3157');
  face.addColorStop(1, '#1a1d38');
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
  ctx.fillStyle = face;
  ctx.fill();
  // Tick marks around a 240-degree sweep.
  for (let i = 0; i <= ticks; i++) {
    const a = Math.PI * 0.75 + (i / ticks) * Math.PI * 1.5;
    const inner = r - (i % 2 === 0 ? 13 : 9);
    ctx.strokeStyle = 'rgba(253,243,223,0.85)';
    ctx.lineWidth = i % 2 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    ctx.stroke();
  }
  // Needle.
  const na = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
  ctx.lineTo(cx + Math.cos(na) * (r - 12), cy + Math.sin(na) * (r - 12));
  ctx.stroke();
  ctx.fillStyle = '#e8dcc0';
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, label, cx, cy + r * 0.48, Math.max(9, r * 0.2), 'rgba(253,243,223,0.85)', 'center', 700);
  text(ctx, valueText, cx, cy - r * 0.42, Math.max(11, r * 0.3), INK, 'center', 700);
}

function attitudeBall(ctx, cx, cy, r, flight) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-flight.roll * Math.PI / 180);
  const pitchPx = flight.pitch * r * 0.045;
  ctx.fillStyle = '#3d5a8a';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5a38';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.6, pitchPx);
  ctx.lineTo(r * 1.6, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#8a7a5c';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy);
  ctx.lineTo(cx - r * 0.16, cy);
  ctx.moveTo(cx + r * 0.16, cy);
  ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
  text(ctx, 'ATTITUDE', cx, cy + r * 0.62, 10, 'rgba(253,243,223,0.85)', 'center', 700);
}

// The instrument panel, glareshield, yoke and windshield frame.
export function drawCockpit(ctx, w, h, flight, mission) {
  const panelTop = h * 0.66;
  // Windshield pillars.
  ctx.fillStyle = 'rgba(24,22,34,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.055, 0);
  ctx.lineTo(w * 0.13, panelTop);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w * 0.945, 0);
  ctx.lineTo(w * 0.87, panelTop);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.035);
  // Centre post.
  ctx.fillRect(w / 2 - 4, h * 0.035, 8, panelTop - h * 0.035);

  // Panel body with a warm instrument glow.
  const grad = ctx.createLinearGradient(0, panelTop, 0, h);
  grad.addColorStop(0, '#2e2a3a');
  grad.addColorStop(0.12, '#211e2e');
  grad.addColorStop(1, '#14121f');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h);
  ctx.lineTo(w * 0.11, panelTop + 14);
  ctx.quadraticCurveTo(w / 2, panelTop - h * 0.045, w * 0.89, panelTop + 14);
  ctx.lineTo(w * 0.94, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,64,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const gy = panelTop + h * 0.115;
  const gr = Math.min(58, h * 0.082);
  const spacing = gr * 2.28;
  const cx = w / 2;
  const knots = flight.speed * 1.944;
  const feet = Math.max(0, flight.y * 3.281);
  gauge(ctx, cx - spacing * 2, gy, gr, 'AIRSPEED KT', String(Math.round(knots)),
    knots / 200, AMBER, 10);
  attitudeBall(ctx, cx - spacing, gy, gr, flight);
  gauge(ctx, cx, gy, gr, 'ALTITUDE FT', String(Math.round(feet)),
    (feet % 1000) / 1000, TEAL, 10);
  const hdg = ((flight.heading % 360) + 360) % 360;
  gauge(ctx, cx + spacing, gy, gr, 'HEADING', `${String(Math.round(hdg)).padStart(3, '0')}°`,
    hdg / 360, INK, 12);
  gauge(ctx, cx + spacing * 2, gy, gr, 'FUEL %', String(Math.round(flight.fuel)),
    flight.fuel / 100, flight.fuel < 18 ? RED : TEAL, 10);

  const gy2 = gy + gr * 2.15;
  const gr2 = gr * 0.72;
  gauge(ctx, cx - spacing * 1.5, gy2, gr2, 'RPM', String(Math.round(flight.rpm * 24) * 100),
    flight.rpm, AMBER, 8);
  gauge(ctx, cx - spacing * 0.5, gy2, gr2, 'VERT FT/MIN',
    String(Math.round(flight.vy * 196.85 / 50) * 50),
    0.5 + flight.vy / 24, TEAL, 8);
  gauge(ctx, cx + spacing * 0.5, gy2, gr2, 'THROTTLE',
    `${Math.round(flight.throttle * 100)}%`, flight.throttle, AMBER, 8);
  gauge(ctx, cx + spacing * 1.5, gy2, gr2, 'DAMAGE',
    `${Math.round(flight.damage)}%`, flight.damage / 100,
    flight.damage > 55 ? RED : '#e8a13c', 8);

  // Yoke, tilting with the ailerons.
  const yokeX = cx - spacing * 0.02;
  const yokeY = h * 0.965;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(flight.roll * Math.PI / 180 * 0.55);
  ctx.strokeStyle = '#0f0e18';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-86, -26);
  ctx.quadraticCurveTo(-40, 12, 0, 8);
  ctx.quadraticCurveTo(40, 12, 86, -26);
  ctx.stroke();
  ctx.strokeStyle = '#3a3648';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-86, -26);
  ctx.quadraticCurveTo(-40, 12, 0, 8);
  ctx.quadraticCurveTo(40, 12, 86, -26);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#191724';
  ctx.fillRect(yokeX - 9, yokeY, 18, h - yokeY);

  // Compass card on the glareshield + objective line.
  const hdgText = `${compassLabel(hdg)} ${String(Math.round(hdg)).padStart(3, '0')}°`;
  panel(ctx, cx - 86, panelTop - h * 0.085, 172, 34, 0.62);
  text(ctx, hdgText, cx, panelTop - h * 0.085 + 18, 18, AMBER, 'center', 700);
  drawObjective(ctx, w, mission);
  if (flight.stallWarn && Math.floor(performance.now() / 280) % 2 === 0) {
    text(ctx, 'STALL', cx, h * 0.3, 30, RED, 'center', 800);
  }
}
