export type Language = 'zh-CN' | 'en-US';

export type AppMode = 'app' | 'config';

export type View =
  | 'main'
  | 'setup'
  | 'settings'
  | 'help'
  | 'command-palette'
  | 'pause-select'
  | 'sitting-reminder'
  | 'sitting-done'
  | 'sitting-snoozed'
  | 'active-rest-running'
  | 'core-snoozed'
  | 'core-ready'
  | 'core-running'
  | 'core-paused'
  | 'core-complete'
  | 'reminder-hidden'
  | 'paused'
  | 'data-error';

export type CorePhase = 'hold' | 'release';

export interface AppConfig {
  general: {
    language: Language;
    notifications: boolean;
    quiet_hours: [string, string];
  };
  sitting: {
    enabled: boolean;
    interval_minutes: number;
    snooze_minutes: number;
    break_seconds: number;
  };
  core: {
    enabled: boolean;
    label: string;
    sets_per_day: number;
    reps_per_set: number;
    hold_seconds: number;
    release_seconds: number;
    snooze_minutes: number;
  };
  privacy: {
    hide_sensitive_words: boolean;
    terminal_title: string;
    sound: boolean;
    hide_on_escape: boolean;
  };
  ui: {
    density: 'normal';
    color: boolean;
  };
}

export interface AppState {
  date: string;
  workSessionStartedAt: string;
  nextSittingReminderAt: string;
  nextCoreReminderAt: string;
  sittingDoneCount: number;
  coreDoneSets: number;
  paused: boolean;
  pausedUntil: string | null;
}

export type HistoryEventType =
  | 'sitting_reminder_shown'
  | 'sitting_done'
  | 'sitting_snoozed'
  | 'active_rest_started'
  | 'active_rest_completed'
  | 'core_reminder_shown'
  | 'core_started'
  | 'core_completed'
  | 'active_core_started'
  | 'active_core_completed'
  | 'core_snoozed'
  | 'paused'
  | 'resumed'
  | 'config_updated';

export interface HistoryEvent {
  time: string;
  type: HistoryEventType;
  [key: string]: unknown;
}

export interface RuntimePaths {
  dataDir: string;
  configPath: string;
  statePath: string;
  historyPath: string;
}
