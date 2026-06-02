import fs from 'node:fs/promises';
import path from 'node:path';
import type {HistoryEvent, HistoryEventType, RuntimePaths} from '../types.js';
import {nowIso} from '../time.js';
import {ensureDir} from './file.js';

export async function appendHistory(
  paths: RuntimePaths,
  type: HistoryEventType,
  payload: Record<string, unknown> = {},
  now = new Date()
): Promise<void> {
  await ensureDir(path.dirname(paths.historyPath));
  const event: HistoryEvent = {
    time: nowIso(now),
    type,
    ...payload
  };
  await fs.appendFile(paths.historyPath, `${JSON.stringify(event)}\n`, 'utf8');
}
