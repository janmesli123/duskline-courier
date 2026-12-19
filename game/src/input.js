// Keyboard and mouse controls. Arrows or WASD fly the plane, Shift and
// Ctrl work the throttle, the mouse steers while held (wheel = throttle),
// C swaps chase/cockpit, SPACE drops a crate, P pauses, M mutes.

export const keys = new Set();
export const mouse = { down: false, dx: 0, dy: 0, wheel: 0, x: 0, y: 0 };
const pressedOnce = new Set();

export function installInput(canvas, onFirstGesture) {
  let gestured = false;
  const gesture = () => {
    if (!gestured) {
      gestured = true;
      if (onFirstGesture) onFirstGesture();
    }
  };
  window.addEventListener('keydown', (e) => {
    gesture();
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (!e.repeat) pressedOnce.add(code);
    keys.add(code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    gesture();
    mouse.down = true;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.clickX = e.clientX;
    mouse.clickY = e.clientY;
    pressedOnce.add('MouseClick');
  });
  window.addEventListener('pointerup', () => { mouse.down = false; });
  window.addEventListener('pointermove', (e) => {
    if (mouse.down) {
      mouse.dx += e.clientX - mouse.x;
      mouse.dy += e.clientY - mouse.y;
    }
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    mouse.wheel += Math.sign(e.deltaY);
  }, { passive: false });
}

// True once per physical press; consumed by the caller.
export function wasPressed(code) {
  if (pressedOnce.has(code)) {
    pressedOnce.delete(code);
    return true;
  }
  return false;
}

export function clearPressed() {
  pressedOnce.clear();
}

// Flight controls for this frame, merging keys and mouse steering.
export function readControls(dt) {
  let pitchIn = 0;
  let rollIn = 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitchIn += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitchIn -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) rollIn += 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) rollIn -= 1;
  if (keys.has('KeyQ')) rollIn -= 0.55;
  if (keys.has('KeyE')) rollIn += 0.55;

  if (mouse.down && (mouse.dx !== 0 || mouse.dy !== 0)) {
    rollIn += Math.max(-1, Math.min(1, mouse.dx / 46));
    pitchIn += Math.max(-1, Math.min(1, -mouse.dy / 46));
  }
  mouse.dx = 0;
  mouse.dy = 0;

  let throttleSet = null;
  if (mouse.wheel !== 0) {
    throttleSet = -mouse.wheel; // sign only; main applies the step
    mouse.wheel = 0;
  }

  return {
    pitchIn: Math.max(-1, Math.min(1, pitchIn)),
    rollIn: Math.max(-1, Math.min(1, rollIn)),
    throttleUp: keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyR'),
    throttleDown: keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyF'),
    throttleStep: throttleSet,
    brake: keys.has('KeyB'),
    drop: wasPressed('Space'),
    camera: wasPressed('KeyC'),
    pause: wasPressed('KeyP') || wasPressed('Escape'),
    mute: wasPressed('KeyM'),
    restart: wasPressed('KeyT'),
    dt,
  };
}
