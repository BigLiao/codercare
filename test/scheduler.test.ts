import {describe, expect, it} from 'vitest';
import {cloneDefaultConfig} from '../src/defaults.js';
import {completeCore, completeSitting, getDueTask, snoozeSitting} from '../src/scheduler.js';
import {createInitialState, normalizeStateForToday} from '../src/time.js';

describe('scheduler', () => {
  it('detects a due sitting reminder and schedules the next one after completion', () => {
    const config = cloneDefaultConfig();
    config.general.quiet_hours = ['23:00', '23:30'];
    const now = new Date(2026, 5, 2, 10, 0, 0);
    const state = {
      ...createInitialState(config, now),
      nextSittingReminderAt: new Date(2026, 5, 2, 9, 59, 0).toISOString()
    };

    expect(getDueTask(state, config, now)).toBe('sitting');

    const completed = completeSitting(state, config, now);
    expect(completed.sittingDoneCount).toBe(1);
    expect(completed.workSessionStartedAt).toBe(now.toISOString());
    expect(completed.nextSittingReminderAt).toBe(new Date(2026, 5, 2, 10, 50, 0).toISOString());
  });

  it('snoozes sitting reminders by the configured amount', () => {
    const config = cloneDefaultConfig();
    const now = new Date(2026, 5, 2, 10, 0, 0);
    const state = createInitialState(config, now);

    const snoozed = snoozeSitting(state, config, now);
    expect(snoozed.nextSittingReminderAt).toBe(new Date(2026, 5, 2, 10, 10, 0).toISOString());
  });

  it('does not trigger reminders during quiet hours', () => {
    const config = cloneDefaultConfig();
    config.general.quiet_hours = ['09:00', '11:00'];
    const now = new Date(2026, 5, 2, 10, 0, 0);
    const state = {
      ...createInitialState(config, now),
      nextSittingReminderAt: new Date(2026, 5, 2, 9, 59, 0).toISOString()
    };

    expect(getDueTask(state, config, now)).toBeNull();
  });

  it('detects a due core exercise reminder', () => {
    const config = cloneDefaultConfig();
    config.general.quiet_hours = ['23:00', '23:30'];
    const now = new Date(2026, 5, 2, 10, 0, 0);
    const state = {
      ...createInitialState(config, now),
      nextCoreReminderAt: new Date(2026, 5, 2, 9, 59, 0).toISOString()
    };

    expect(getDueTask(state, config, now)).toBe('core');
  });

  it('schedules core exercise for tomorrow after the final set', () => {
    const config = cloneDefaultConfig();
    const now = new Date(2026, 5, 2, 10, 0, 0);
    const state = {
      ...createInitialState(config, now),
      coreDoneSets: 1
    };

    const completed = completeCore(state, config, now);
    expect(completed.coreDoneSets).toBe(2);
    expect(completed.nextCoreReminderAt).toBe(new Date(2026, 5, 3, 9, 0, 0).toISOString());
  });

  it('resets daily state on a new day', () => {
    const config = cloneDefaultConfig();
    const oldState = {
      ...createInitialState(config, new Date(2026, 5, 1, 10, 0, 0)),
      sittingDoneCount: 3,
      coreDoneSets: 2
    };

    const normalized = normalizeStateForToday(oldState, config, new Date(2026, 5, 2, 10, 0, 0));
    expect(normalized.date).toBe('2026-06-02');
    expect(normalized.sittingDoneCount).toBe(0);
    expect(normalized.coreDoneSets).toBe(0);
  });
});
