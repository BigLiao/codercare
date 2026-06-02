import type {AppConfig, AppState} from './types.js';
import {addMinutes, dateKey, isQuietHours, nextQuietEnd, nowIso} from './time.js';

export type DueTask = 'sitting' | 'core' | null;

export function getDueTask(state: AppState, config: AppConfig, now = new Date()): DueTask {
  if (state.paused) return null;
  if (isQuietHours(config, now)) return null;

  if (config.sitting.enabled && new Date(state.nextSittingReminderAt) <= now) {
    return 'sitting';
  }

  if (
    config.core.enabled &&
    state.coreDoneSets < config.core.sets_per_day &&
    new Date(state.nextCoreReminderAt) <= now
  ) {
    return 'core';
  }

  return null;
}

export function completeSitting(state: AppState, config: AppConfig, now = new Date()): AppState {
  return {
    ...state,
    workSessionStartedAt: nowIso(now),
    nextSittingReminderAt: nowIso(addMinutes(now, config.sitting.interval_minutes)),
    sittingDoneCount: state.sittingDoneCount + 1
  };
}

export function snoozeSitting(state: AppState, config: AppConfig, now = new Date()): AppState {
  return {
    ...state,
    nextSittingReminderAt: nowIso(addMinutes(now, config.sitting.snooze_minutes))
  };
}

export function completeCore(state: AppState, config: AppConfig, now = new Date()): AppState {
  const nextDoneSets = Math.min(config.core.sets_per_day, state.coreDoneSets + 1);
  return {
    ...state,
    coreDoneSets: nextDoneSets,
    nextCoreReminderAt: nowIso(nextCoreReminderAt(nextDoneSets, config, now))
  };
}

export function snoozeCore(state: AppState, config: AppConfig, now = new Date()): AppState {
  return {
    ...state,
    nextCoreReminderAt: nowIso(addMinutes(now, config.core.snooze_minutes))
  };
}

export function pauseReminders(state: AppState, until: Date): AppState {
  return {
    ...state,
    paused: true,
    pausedUntil: nowIso(until)
  };
}

export function resumeReminders(state: AppState): AppState {
  return {
    ...state,
    paused: false,
    pausedUntil: null
  };
}

export function ensurePauseExpired(state: AppState, now = new Date()): AppState {
  if (state.paused && state.pausedUntil && new Date(state.pausedUntil) <= now) {
    return resumeReminders(state);
  }

  return state;
}

export function nextCoreReminderAt(doneSets: number, config: AppConfig, now = new Date()): Date {
  if (doneSets >= config.core.sets_per_day) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    return tomorrow;
  }

  return addMinutes(now, 240);
}

export function pauseOptions(config: AppConfig, now = new Date()): Array<{labelKey: 'pause30' | 'pause60' | 'pauseTomorrow'; until: Date}> {
  return [
    {labelKey: 'pause30', until: addMinutes(now, 30)},
    {labelKey: 'pause60', until: addMinutes(now, 60)},
    {labelKey: 'pauseTomorrow', until: nextQuietEnd(config, now)}
  ];
}

export function resetIfNewDay(state: AppState, config: AppConfig, now = new Date()): AppState {
  if (state.date === dateKey(now)) return state;

  return {
    date: dateKey(now),
    workSessionStartedAt: nowIso(now),
    nextSittingReminderAt: nowIso(addMinutes(now, config.sitting.interval_minutes)),
    nextCoreReminderAt: nowIso(addMinutes(now, 30)),
    sittingDoneCount: 0,
    coreDoneSets: 0,
    paused: false,
    pausedUntil: null
  };
}
