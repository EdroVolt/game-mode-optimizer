import type { LucideIcon } from 'lucide-react';
import type { GameProfilePreset } from '../../../electron/types';
import type { ControllerGlyphs } from '../../hooks/useGamepadNavigation';

export type ConsoleTab = 'library' | 'performance' | 'system';
export type LibraryFilter = 'all' | 'favorites' | 'recent';

export interface LibraryEntry {
  title: string;
  exeName: string;
  launcher: 'Steam' | 'Epic' | 'Riot' | 'EA' | 'Ubisoft' | 'Xbox' | 'GOG' | 'Battle.net' | 'Custom';
  launchUri: string | null;
  exePath: string | null;
  appId: string | null;
}

export interface PerfActionItem {
  id: string;
  label: string;
  sub: string;
  badge: string;
  icon: LucideIcon;
  run: () => Promise<void>;
}

export interface SystemCardItem {
  label: string;
  value: string;
  active: boolean;
  run: () => Promise<void>;
}

export interface DrawerActionItem {
  label: string;
  badge?: string;
  icon?: LucideIcon;
  enabled?: boolean;
  run: () => Promise<void>;
}

export const PRESET_ORDER: GameProfilePreset[] = ['default', 'competitive', 'thermal_cool'];
export const PRESET_LABELS: Record<GameProfilePreset, string> = {
  default: 'Global default',
  competitive: 'Competitive FPS',
  thermal_cool: 'Cool & quiet'
};
export const TABS: ConsoleTab[] = ['library', 'performance', 'system'];

export function getGlyphsLabels(glyphs: ControllerGlyphs) {
  return glyphs === 'playstation'
    ? { confirm: '✕', back: '○', actionX: '□', actionY: '△', prevTab: 'L1', nextTab: 'R1', menu: 'Options' }
    : { confirm: 'A', back: 'B', actionX: 'X', actionY: 'Y', prevTab: 'LB', nextTab: 'RB', menu: 'Menu' };
}

export function rgbStr(rgb: [number, number, number]): string {
  return `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
}

export function formatPlaytime(sec: number): string {
  if (sec < 60) return '<1m';
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function formatLastPlayed(iso: string): string {
  const diffDays = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString();
}
