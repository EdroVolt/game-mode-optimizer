import { spawn, type ChildProcess } from 'child_process';

/**
 * Lightweight background XInput chord listener (LB + RB + Start = 0x0310).
 * Fires once per press (edge-triggered) to summon Console Mode from anywhere.
 */
export class XInputChordListener {
  private child: ChildProcess | null = null;
  private readonly onSummon: () => void;

  constructor(onSummon: () => void) {
    this.onSummon = onSummon;
  }

  public start(): void {
    if (this.child) return;

    const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class XInputChord {
  [StructLayout(LayoutKind.Sequential)]
  public struct XINPUT_GAMEPAD {
    public ushort wButtons;
    public byte bLeftTrigger;
    public byte bRightTrigger;
    public short sThumbLX;
    public short sThumbLY;
    public short sThumbRX;
    public short sThumbRY;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct XINPUT_STATE {
    public uint dwPacketNumber;
    public XINPUT_GAMEPAD Gamepad;
  }

  [DllImport("xinput1_4.dll")]
  private static extern int XInputGetState(int dwUserIndex, out XINPUT_STATE pState);

  public static bool IsChordPressed(out bool anyConnected) {
    const ushort CHORD = 0x0100 | 0x0200 | 0x0010; // LB + RB + Start
    anyConnected = false;
    for (int i = 0; i < 4; i++) {
      XINPUT_STATE st;
      try {
        if (XInputGetState(i, out st) == 0) {
          anyConnected = true;
          if ((st.Gamepad.wButtons & CHORD) == CHORD) {
            return true;
          }
        }
      } catch {}
    }
    return false;
  }
}
"@
$wasPressed = $false
while ($true) {
  $connected = $false
  $pressed = [XInputChord]::IsChordPressed([ref]$connected)
  if ($pressed -and -not $wasPressed) {
    [Console]::Out.WriteLine("SUMMON")
    [Console]::Out.Flush()
  }
  $wasPressed = $pressed
  if ($connected) {
    Start-Sleep -Milliseconds 250
  } else {
    Start-Sleep -Milliseconds 1500
  }
}
`.trim();

    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    try {
      const proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      this.child = proc;

      proc.stdout?.on('data', (chunk: Buffer) => {
        if (chunk.toString('utf8').includes('SUMMON')) {
          this.onSummon();
        }
      });

      proc.on('exit', () => {
        if (this.child === proc) this.child = null;
      });
      proc.on('error', () => {
        if (this.child === proc) this.child = null;
      });
    } catch {
      this.child = null;
    }
  }

  public stop(): void {
    const proc = this.child;
    this.child = null;
    if (proc) {
      try {
        proc.kill();
      } catch {
        // Ignore
      }
    }
  }
}
