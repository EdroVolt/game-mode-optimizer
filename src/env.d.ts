import type { GameModeApi } from '../electron/types';

declare global {
  interface Window {
    gameModeApi: GameModeApi;
  }
}

export {};
