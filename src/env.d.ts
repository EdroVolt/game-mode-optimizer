import type { GameModeApi } from '../electron/types';

declare global {
  const __APP_VERSION__: string;
  interface Window {
    gameModeApi: GameModeApi;
  }
}

export {};
