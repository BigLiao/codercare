import os from 'node:os';
import path from 'node:path';
import type {RuntimePaths} from '../types.js';

export function getDataDir(): string {
  if (process.env.CODERCARE_HOME) {
    return process.env.CODERCARE_HOME;
  }

  switch (process.platform) {
    case 'darwin':
      return path.join(os.homedir(), 'Library', 'Application Support', 'codercare');
    case 'win32':
      return path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'codercare');
    default:
      return path.join(process.env.XDG_DATA_HOME ?? path.join(os.homedir(), '.local', 'share'), 'codercare');
  }
}

export function getRuntimePaths(dataDir = getDataDir()): RuntimePaths {
  return {
    dataDir,
    configPath: path.join(dataDir, 'config.toml'),
    statePath: path.join(dataDir, 'state.json'),
    historyPath: path.join(dataDir, 'history.jsonl')
  };
}
