import type { AudioDeviceInfo } from '../types';
import { runWin32Worker } from './win32Worker';

export async function listAudioPlaybackDevices(): Promise<AudioDeviceInfo[]> {
  try {
    const resp = await runWin32Worker<string[]>('listAudio', {}, 8000);
    if (!resp.ok || !Array.isArray(resp.data)) return [];
    const devices: AudioDeviceInfo[] = [];
    for (const rawLine of resp.data) {
      const line = String(rawLine || '').trim();
      if (!line || !line.includes('|')) continue;
      const parts = line.split('|');
      if (parts.length < 3) continue;
      devices.push({
        id: parts[0],
        isDefault: parts[1] === '1',
        name: parts.slice(2).join('|')
      });
    }
    return devices;
  } catch {
    return [];
  }
}

export async function setDefaultAudioDevice(deviceId: string): Promise<boolean> {
  if (!deviceId.trim()) return false;
  try {
    const resp = await runWin32Worker<number>('setAudio', { deviceId: deviceId.trim() }, 8000);
    return resp.ok && Number(resp.data) === 0;
  } catch {
    return false;
  }
}

