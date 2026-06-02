import type {AppConfig, AppState} from './types.js';

const minuteMs = 60_000;
const secondMs = 1000;

export function nowIso(date = new Date()): string {
  return date.toISOString();
}

export function dateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * minuteMs);
}

export function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * secondMs);
}

export function minutesUntil(target: string, now = new Date()): number {
  return Math.max(0, Math.ceil((new Date(target).getTime() - now.getTime()) / minuteMs));
}

export function secondsUntil(target: Date, now = new Date()): number {
  return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / secondMs));
}

export function minutesSince(start: string, now = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(start).getTime()) / minuteMs));
}

export function formatClock(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
}

export function formatDurationMinutes(minutes: number, language: AppConfig['general']['language']): string {
  if (language === 'zh-CN') {
    if (minutes < 60) return `${minutes} 分钟`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest > 0 ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
  }

  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours}h ${rest}m` : `${hours}h`;
}

function parseTime(value: string): {hours: number; minutes: number} {
  const [hours = '0', minutes = '0'] = value.split(':');
  return {
    hours: Number.parseInt(hours, 10),
    minutes: Number.parseInt(minutes, 10)
  };
}

function minutesOfDay(value: string): number {
  const {hours, minutes} = parseTime(value);
  return hours * 60 + minutes;
}

export function isQuietHours(config: AppConfig, now = new Date()): boolean {
  const [start, end] = config.general.quiet_hours;
  const current = now.getHours() * 60 + now.getMinutes();
  const startMinutes = minutesOfDay(start);
  const endMinutes = minutesOfDay(end);

  if (startMinutes === endMinutes) return false;
  if (startMinutes < endMinutes) return current >= startMinutes && current < endMinutes;
  return current >= startMinutes || current < endMinutes;
}

export function nextQuietEnd(config: AppConfig, now = new Date()): Date {
  const [, end] = config.general.quiet_hours;
  const {hours, minutes} = parseTime(end);
  const result = new Date(now);
  result.setHours(hours, minutes, 0, 0);
  if (result <= now) {
    result.setDate(result.getDate() + 1);
  }

  return result;
}

export function createInitialState(config: AppConfig, now = new Date()): AppState {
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

export function normalizeStateForToday(state: AppState, config: AppConfig, now = new Date()): AppState {
  if (state.date === dateKey(now)) {
    if (state.paused && state.pausedUntil && new Date(state.pausedUntil) <= now) {
      return {...state, paused: false, pausedUntil: null};
    }

    return state;
  }

  return createInitialState(config, now);
}
