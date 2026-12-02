// Keyboard and mouse: arrows/WASD to drive, Enter/click to start, P to pause,
// R to restart, M to mute. The game reads a fresh snapshot every frame.
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_RESTART = 'restart';
export const ACTION_MUTE = 'mute';

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
};

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  let clicked = false;

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
  }
  function onKeyUp(e) {
    keys.delete(e.code);
  }
  function onClick() {
    clicked = true;
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onClick);

  return {
    /** { throttle, brake, steer } for this frame's car step. */
    drive() {
      return {
        throttle: keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0,
        brake: keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0,
        steer: (keys.has('ArrowLeft') || keys.has('KeyA') ? -1 : 0) + (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0),
      };
    },
    /** True once when the key was pressed or the canvas clicked since last check. */
    consume(action) {
      if (action === ACTION_CONFIRM) {
        const hit = pressed.has('Enter') || pressed.has('Space') || clicked;
        pressed.delete('Enter');
        pressed.delete('Space');
        clicked = false;
        return hit;
      }
      const code = action === ACTION_PAUSE ? 'KeyP' : action === ACTION_RESTART ? 'KeyR' : 'KeyM';
      const hit = pressed.has(code);
      pressed.delete(code);
      return hit;
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onClick);
    },
  };
}
