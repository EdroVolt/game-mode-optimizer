export {
  TimerResolutionController,
  purgeStandbyList,
  suspendProcessesByNames,
  resumeProcessesByNames,
  setGameProcessPriority,
  setProcessAffinity
} from './win32Process';

export {
  getSupportedRefreshRates,
  setDisplayRefreshRate,
  parseDisplayModesCsv,
  getSupportedDisplayModes,
  getCurrentDisplayMode,
  setDisplayMode,
  getHdrEnabled,
  setHdrEnabled
} from './win32Display';

export { listAudioPlaybackDevices, setDefaultAudioDevice } from './win32Audio';
