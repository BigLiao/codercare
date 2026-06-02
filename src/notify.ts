import {spawn} from 'node:child_process';
import type {AppConfig} from './types.js';

export function notify(config: AppConfig, title: string, message: string): void {
  if (!config.general.notifications) return;

  try {
    if (process.platform === 'darwin') {
      const safeTitle = title.replaceAll('"', '\\"');
      const safeMessage = message.replaceAll('"', '\\"');
      spawn('osascript', ['-e', `display notification "${safeMessage}" with title "${safeTitle}"`], {
        detached: true,
        stdio: 'ignore'
      }).unref();
      return;
    }

    if (process.platform === 'linux') {
      spawn('notify-send', [title, message], {detached: true, stdio: 'ignore'}).unref();
      return;
    }

    if (process.platform === 'win32') {
      const script = [
        '$wshell = New-Object -ComObject Wscript.Shell;',
        `$wshell.Popup('${escapePowerShell(message)}', 5, '${escapePowerShell(title)}', 0x0);`
      ].join(' ');
      spawn('powershell', ['-NoProfile', '-Command', script], {detached: true, stdio: 'ignore'}).unref();
    }
  } catch {
    // Notifications are best-effort and must not interrupt the TUI.
  }
}

function escapePowerShell(value: string): string {
  return value.replaceAll("'", "''");
}
