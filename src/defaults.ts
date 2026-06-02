import type {AppConfig} from './types.js';

export const defaultConfig: AppConfig = {
  general: {
    language: 'zh-CN',
    notifications: true,
    quiet_hours: ['22:30', '08:30']
  },
  sitting: {
    enabled: true,
    interval_minutes: 50,
    snooze_minutes: 10,
    break_seconds: 120
  },
  core: {
    enabled: true,
    label: '核心练习',
    sets_per_day: 2,
    reps_per_set: 10,
    hold_seconds: 5,
    release_seconds: 5,
    snooze_minutes: 30
  },
  privacy: {
    hide_sensitive_words: true,
    terminal_title: 'CoderCare',
    sound: false,
    hide_on_escape: true
  },
  ui: {
    density: 'normal',
    color: true
  }
};

export function cloneDefaultConfig(): AppConfig {
  return structuredClone(defaultConfig);
}
