import {describe, expect, it} from 'vitest';
import {normalizeConfig} from '../src/storage/config.js';

describe('config normalization', () => {
  it('defaults missing and invalid values', () => {
    const config = normalizeConfig({
      general: {
        language: 'fr-FR',
        notifications: false,
        quiet_hours: ['bad', '08:30']
      },
      sitting: {
        interval_minutes: -1
      }
    });

    expect(config.general.language).toBe('zh-CN');
    expect(config.general.notifications).toBe(false);
    expect(config.general.quiet_hours).toEqual(['22:30', '08:30']);
    expect(config.sitting.interval_minutes).toBe(50);
  });

  it('accepts the supported English language', () => {
    const config = normalizeConfig({
      general: {
        language: 'en-US'
      }
    });

    expect(config.general.language).toBe('en-US');
  });

  it('keeps the CoderCare terminal title', () => {
    const config = normalizeConfig({
      privacy: {
        terminal_title: 'CoderCare'
      }
    });

    expect(config.privacy.terminal_title).toBe('CoderCare');
  });

  it('keeps custom terminal titles', () => {
    const config = normalizeConfig({
      privacy: {
        terminal_title: 'cc'
      }
    });

    expect(config.privacy.terminal_title).toBe('cc');
  });
});
