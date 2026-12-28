import fs from 'fs';
import path from 'path';

export type LogFileLevel = 'INFO' | 'WARN' | 'ERROR';

export class RotatingFileLogger {
  private readonly logDir: string;
  private readonly logPath: string;
  private readonly backupPath: string;
  private readonly maxBytes: number;

  constructor(dataDir: string, options?: { maxBytes?: number; fileName?: string }) {
    this.logDir = path.join(dataDir, 'logs');
    const fileName = options?.fileName || 'app.log';
    this.logPath = path.join(this.logDir, fileName);
    this.backupPath = path.join(this.logDir, `${fileName}.1`);
    this.maxBytes = options?.maxBytes ?? 512 * 1024;
  }

  public getLogsDir(): string {
    fs.mkdirSync(this.logDir, { recursive: true });
    return this.logDir;
  }

  public getLogPath(): string {
    return this.logPath;
  }

  public write(level: LogFileLevel, message: string, error?: unknown): void {
    try {
      fs.mkdirSync(this.logDir, { recursive: true });
      this.rotateIfNeeded();
      const detail =
        error instanceof Error
          ? ` | ${error.stack || error.message}`
          : error !== undefined
            ? ` | ${String(error)}`
            : '';
      const line = `[${new Date().toISOString()}] [${level}] ${message}${detail}\n`;
      fs.appendFileSync(this.logPath, line, 'utf8');
    } catch {
      // Never crash the app due to logging errors
    }
  }

  public info(message: string): void {
    this.write('INFO', message);
  }

  public warn(message: string, error?: unknown): void {
    this.write('WARN', message, error);
  }

  public error(message: string, error?: unknown): void {
    this.write('ERROR', message, error);
  }

  private rotateIfNeeded(): void {
    if (!fs.existsSync(this.logPath)) return;
    const stat = fs.statSync(this.logPath);
    if (stat.size < this.maxBytes) return;
    if (fs.existsSync(this.backupPath)) {
      fs.unlinkSync(this.backupPath);
    }
    fs.renameSync(this.logPath, this.backupPath);
  }
}
