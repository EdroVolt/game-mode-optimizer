import React from 'react';
import type { AccentTheme, OverlayMetricsConfig } from '../../../electron/types';

export const ToggleRow: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ title, description, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-3.5 px-5 border-b border-[var(--border-hairline)] last:border-b-0">
    <div>
      <div className="text-[13px] font-medium text-[var(--text-primary)]">{title}</div>
      <div className="text-xs text-[var(--text-muted)] mt-0.5">{description}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer"
      style={{ backgroundColor: checked ? 'var(--accent)' : 'rgba(255,255,255,0.12)' }}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 mt-0.5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  </div>
);

export function eventToAccelerator(e: React.KeyboardEvent): string | null {
  const modifiers: string[] = [];
  if (e.ctrlKey || e.metaKey) modifiers.push('CommandOrControl');
  if (e.altKey) modifiers.push('Alt');
  if (e.shiftKey) modifiers.push('Shift');
  const key = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key) || modifiers.length === 0) return null;
  return [...modifiers, key.length === 1 ? key.toUpperCase() : key].join('+');
}

export const THEMES: { id: AccentTheme; label: string; color: string }[] = [
  { id: 'cyan', label: 'Ice Blue', color: '#38bdf8' },
  { id: 'emerald', label: 'Emerald', color: '#34d399' },
  { id: 'crimson', label: 'Crimson', color: '#fb7185' },
  { id: 'amber', label: 'Amber', color: '#fbbf24' }
];

export const METRIC_LABELS: { key: keyof OverlayMetricsConfig; label: string }[] = [
  { key: 'fps', label: 'FPS' },
  { key: 'cpu', label: 'CPU' },
  { key: 'ram', label: 'RAM' },
  { key: 'gpu', label: 'GPU' },
  { key: 'temp', label: 'Temp' },
  { key: 'watts', label: 'Watts' },
  { key: 'vram', label: 'VRAM' },
  { key: 'ping', label: 'Ping' },
  { key: 'clock', label: 'Clock' }
];
