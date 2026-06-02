import fs from 'node:fs/promises';
import type {AppConfig, AppState, RuntimePaths} from '../types.js';
import {createInitialState, normalizeStateForToday} from '../time.js';
import {exists, writeTextAtomic} from './file.js';

export async function loadState(paths: RuntimePaths, config: AppConfig, now = new Date()): Promise<AppState> {
  if (!(await exists(paths.statePath))) {
    return createInitialState(config, now);
  }

  try {
    const raw = await fs.readFile(paths.statePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return normalizeStateForToday(normalizeState(parsed, config, now), config, now);
  } catch {
    return createInitialState(config, now);
  }
}

export async function saveState(paths: RuntimePaths, state: AppState): Promise<void> {
  await writeTextAtomic(paths.statePath, `${JSON.stringify(state, null, 2)}\n`);
}

function normalizeState(input: Partial<AppState>, config: AppConfig, now: Date): AppState {
  const base = createInitialState(config, now);
  return {
    date: typeof input.date === 'string' ? input.date : base.date,
    workSessionStartedAt: validIso(input.workSessionStartedAt) ? input.workSessionStartedAt : base.workSessionStartedAt,
    nextSittingReminderAt: validIso(input.nextSittingReminderAt) ? input.nextSittingReminderAt : base.nextSittingReminderAt,
    nextCoreReminderAt: validIso(input.nextCoreReminderAt) ? input.nextCoreReminderAt : base.nextCoreReminderAt,
    sittingDoneCount: positiveOrZero(input.sittingDoneCount, base.sittingDoneCount),
    coreDoneSets: positiveOrZero(input.coreDoneSets, base.coreDoneSets),
    paused: typeof input.paused === 'boolean' ? input.paused : base.paused,
    pausedUntil: input.pausedUntil === null || validIso(input.pausedUntil) ? input.pausedUntil : base.pausedUntil
  };
}

function validIso(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(new Date(value).getTime());
}

function positiveOrZero(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback;
}
