import fs from 'node:fs/promises';
import {parse, stringify} from 'smol-toml';
import {cloneDefaultConfig} from '../defaults.js';
import type {AppConfig, Language, RuntimePaths} from '../types.js';
import {exists, writeTextAtomic} from './file.js';

type UnknownRecord = Record<string, unknown>;

export async function hasConfig(paths: RuntimePaths): Promise<boolean> {
  return exists(paths.configPath);
}

export async function loadConfig(paths: RuntimePaths): Promise<AppConfig> {
  const raw = await fs.readFile(paths.configPath, 'utf8');
  const parsed = parse(raw) as UnknownRecord;
  return normalizeConfig(parsed);
}

export async function saveConfig(paths: RuntimePaths, config: AppConfig): Promise<void> {
  await writeTextAtomic(paths.configPath, `${stringify(config)}\n`);
}

export function normalizeConfig(input: UnknownRecord): AppConfig {
  const base = cloneDefaultConfig();
  const general = asRecord(input.general);
  const sitting = asRecord(input.sitting);
  const core = asRecord(input.core);
  const privacy = asRecord(input.privacy);
  const ui = asRecord(input.ui);

  base.general.language = asLanguage(general.language, base.general.language);
  base.general.notifications = asBoolean(general.notifications, base.general.notifications);
  base.general.quiet_hours = asQuietHours(general.quiet_hours, base.general.quiet_hours);

  base.sitting.enabled = asBoolean(sitting.enabled, base.sitting.enabled);
  base.sitting.interval_minutes = asPositiveInt(sitting.interval_minutes, base.sitting.interval_minutes);
  base.sitting.snooze_minutes = asPositiveInt(sitting.snooze_minutes, base.sitting.snooze_minutes);
  base.sitting.break_seconds = asPositiveInt(sitting.break_seconds, base.sitting.break_seconds);

  base.core.enabled = asBoolean(core.enabled, base.core.enabled);
  base.core.label = asString(core.label, base.core.label);
  base.core.sets_per_day = asPositiveInt(core.sets_per_day, base.core.sets_per_day);
  base.core.reps_per_set = asPositiveInt(core.reps_per_set, base.core.reps_per_set);
  base.core.hold_seconds = asPositiveInt(core.hold_seconds, base.core.hold_seconds);
  base.core.release_seconds = asPositiveInt(core.release_seconds, base.core.release_seconds);
  base.core.snooze_minutes = asPositiveInt(core.snooze_minutes, base.core.snooze_minutes);

  base.privacy.hide_sensitive_words = asBoolean(privacy.hide_sensitive_words, base.privacy.hide_sensitive_words);
  base.privacy.terminal_title = asString(privacy.terminal_title, base.privacy.terminal_title);
  base.privacy.sound = asBoolean(privacy.sound, base.privacy.sound);
  base.privacy.hide_on_escape = asBoolean(privacy.hide_on_escape, base.privacy.hide_on_escape);

  base.ui.density = 'normal';
  base.ui.color = asBoolean(ui.color, base.ui.color);

  return base;
}

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as UnknownRecord) : {};
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asPositiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback;
}

function asLanguage(value: unknown, fallback: Language): Language {
  return value === 'zh-CN' || value === 'en-US' ? value : fallback;
}

function asQuietHours(value: unknown, fallback: [string, string]): [string, string] {
  if (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'string' &&
    typeof value[1] === 'string' &&
    isTime(value[0]) &&
    isTime(value[1])
  ) {
    return [value[0], value[1]];
  }

  return fallback;
}

function isTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}
