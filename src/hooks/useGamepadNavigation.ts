import { useEffect, useRef, useState } from 'react';

export type ControllerGlyphs = 'xbox' | 'playstation';

export type NavAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'confirm'
  | 'back'
  | 'actionX'
  | 'actionY'
  | 'prevTab'
  | 'nextTab'
  | 'menu';

export interface ControllerState {
  connected: boolean;
  name: string | null;
  glyphs: ControllerGlyphs;
}

function detectGlyphs(name: string | null): ControllerGlyphs {
  if (!name) return 'xbox';
  if (/dualsense|dualshock|playstation|sony|wireless controller/i.test(name)) {
    return 'playstation';
  }
  return 'xbox';
}

export function triggerRumble(durationMs = 90, weak = 0.25, strong = 0.35): void {
  try {
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad) continue;
      const actuator = (pad as Gamepad & {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: {
              startDelay?: number;
              duration: number;
              weakMagnitude: number;
              strongMagnitude: number;
            }
          ) => Promise<unknown>;
        };
      }).vibrationActuator;
      if (actuator?.playEffect) {
        void actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: weak,
          strongMagnitude: strong
        });
      }
    }
  } catch {
    // Ignore unsupported vibration APIs
  }
}

export function useGamepadNavigation(
  enabled: boolean,
  onAction: (action: NavAction) => void
): ControllerState {
  const actionRef = useRef(onAction);
  actionRef.current = onAction;

  const [controller, setController] = useState<ControllerState>({
    connected: false,
    name: null,
    glyphs: 'xbox'
  });

  useEffect(() => {
    const refreshController = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const active = pads.find((p): p is Gamepad => Boolean(p && p.connected));
      if (active) {
        setController({
          connected: true,
          name: active.id,
          glyphs: detectGlyphs(active.id)
        });
      } else {
        setController({ connected: false, name: null, glyphs: 'xbox' });
      }
    };

    refreshController();
    window.addEventListener('gamepadconnected', refreshController);
    window.addEventListener('gamepaddisconnected', refreshController);
    return () => {
      window.removeEventListener('gamepadconnected', refreshController);
      window.removeEventListener('gamepaddisconnected', refreshController);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      let mapped: NavAction | null = null;
      switch (e.key) {
        case 'ArrowUp':
          mapped = 'up';
          break;
        case 'ArrowDown':
          mapped = 'down';
          break;
        case 'ArrowLeft':
          mapped = 'left';
          break;
        case 'ArrowRight':
          mapped = 'right';
          break;
        case 'Enter':
        case ' ':
          mapped = 'confirm';
          break;
        case 'Escape':
        case 'Backspace':
          mapped = 'back';
          break;
        case 'x':
        case 'X':
          mapped = 'actionX';
          break;
        case 'y':
        case 'Y':
          mapped = 'actionY';
          break;
        case 'q':
        case 'Q':
        case '[':
          mapped = 'prevTab';
          break;
        case 'e':
        case 'E':
        case ']':
          mapped = 'nextTab';
          break;
        case 'm':
        case 'M':
        case 'Tab':
          mapped = 'menu';
          break;
        default:
          break;
      }

      if (mapped) {
        e.preventDefault();
        actionRef.current(mapped);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !controller.connected) return;

    let rafId = 0;
    const prevButtons = new Map<number, boolean>();
    let lastDir: NavAction | null = null;
    let dirPressedAt = 0;
    let dirLastFireAt = 0;

    const DEADZONE = 0.45;
    const INITIAL_DELAY = 320;
    const REPEAT_DELAY = 130;

    const buttonMap: [number, NavAction][] = [
      [0, 'confirm'],
      [1, 'back'],
      [2, 'actionX'],
      [3, 'actionY'],
      [4, 'prevTab'],
      [5, 'nextTab'],
      [9, 'menu']
    ];

    const poll = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const pad = pads.find((p): p is Gamepad => Boolean(p && p.connected));

      if (pad) {
        // Edge-triggered action buttons
        for (const [idx, action] of buttonMap) {
          const pressed = Boolean(pad.buttons[idx]?.pressed);
          const wasPressed = prevButtons.get(idx) ?? false;
          if (pressed && !wasPressed) {
            actionRef.current(action);
          }
          prevButtons.set(idx, pressed);
        }

        // Directional (D-Pad + Left Stick) with smooth repeat
        let dir: NavAction | null = null;
        const axX = pad.axes[0] ?? 0;
        const axY = pad.axes[1] ?? 0;

        if (pad.buttons[12]?.pressed || axY < -DEADZONE) dir = 'up';
        else if (pad.buttons[13]?.pressed || axY > DEADZONE) dir = 'down';
        else if (pad.buttons[14]?.pressed || axX < -DEADZONE) dir = 'left';
        else if (pad.buttons[15]?.pressed || axX > DEADZONE) dir = 'right';

        const now = performance.now();
        if (dir !== lastDir) {
          lastDir = dir;
          dirPressedAt = now;
          dirLastFireAt = now;
          if (dir) {
            actionRef.current(dir);
          }
        } else if (dir) {
          const heldFor = now - dirPressedAt;
          if (heldFor >= INITIAL_DELAY && now - dirLastFireAt >= REPEAT_DELAY) {
            dirLastFireAt = now;
            actionRef.current(dir);
          }
        }
      }

      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, controller.connected]);

  return controller;
}
