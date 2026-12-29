import { runTasklist, type RawProcessEntry } from './processes';
import type { SessionManager } from './sessionManager';

export class GameWatcher {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private inFlight = false;
  private boostedGames = new Set<string>();
  private readonly sessionManager: SessionManager;
  private readonly onNotify: (title: string, body: string) => void;
  private readonly listProcesses: () => Promise<RawProcessEntry[]>;

  constructor(
    sessionManager: SessionManager,
    onNotify: (title: string, body: string) => void,
    options?: { listProcesses?: () => Promise<RawProcessEntry[]> }
  ) {
    this.sessionManager = sessionManager;
    this.onNotify = onNotify;
    this.listProcesses = options?.listProcesses || runTasklist;
  }

  public start(): void {
    this.stop();
    this.running = true;
    void this.scheduleNext(0);
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.boostedGames.clear();
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      void this.poll();
    }, delayMs);
  }

  public async pollOnce(): Promise<number> {
    const settings = this.sessionManager.getSettings();
    if (!settings.autoDetectEnabled || settings.watchedGames.length === 0) {
      this.sessionManager.setActiveDetectedGames([]);
      this.boostedGames.clear();
      return 5000;
    }

    const running = await this.listProcesses();
    const watchedLower = new Map<string, string>();
    for (const game of settings.watchedGames) {
      watchedLower.set(game.toLowerCase(), game);
    }

    const detected = new Set<string>();
    for (const proc of running) {
      const match = watchedLower.get(proc.name.toLowerCase());
      if (match) {
        detected.add(proc.name);
      }
    }

    const detectedList = Array.from(detected);
    this.sessionManager.setActiveDetectedGames(detectedList);

    // Clean up exited games from boostedGames
    for (const prev of Array.from(this.boostedGames)) {
      if (!detectedList.some((d) => d.toLowerCase() === prev.toLowerCase())) {
        this.boostedGames.delete(prev);
      }
    }

    const isActive = this.sessionManager.isGamingModeActive();
    const activatedBy = this.sessionManager.getActivatedBy();

    if (detectedList.length > 0) {
      const primaryGame = detectedList[0];

      if (!isActive) {
        this.sessionManager.addLog('info', 'watcher', `Detected running game: ${primaryGame}.`);
        const nextState = await this.sessionManager.engageGamingMode('auto', primaryGame);
        if (nextState.gamingModeActive) {
          this.boostedGames.add(primaryGame);
          this.onNotify(
            'Gaming Mode Engaged',
            `Detected ${primaryGame} and optimized your laptop resources.`
          );
        }
      } else if (!this.boostedGames.has(primaryGame)) {
        // Gaming Mode was already manually engaged — apply priority to newly launched game
        await this.sessionManager.applyPriorityToGame(primaryGame);
        this.boostedGames.add(primaryGame);
      }
      return 3000;
    }

    if (isActive && activatedBy === 'auto') {
      this.sessionManager.addLog(
        'info',
        'watcher',
        'Watched game closed. Restoring system state.'
      );
      await this.sessionManager.restoreSession('auto');
      this.onNotify(
        'Gaming Mode Restored',
        'Game exited. Original power plan and settings have been restored.'
      );
    }
    return 5000;
  }

  private async poll(): Promise<void> {
    if (!this.running) return;
    if (this.inFlight) {
      this.scheduleNext(3000);
      return;
    }

    this.inFlight = true;
    let nextDelayMs = 5000;
    try {
      nextDelayMs = await this.pollOnce();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.sessionManager.addLog('warn', 'watcher', `Process scan error: ${msg}`);
    } finally {
      this.inFlight = false;
      this.scheduleNext(nextDelayMs);
    }
  }
}
