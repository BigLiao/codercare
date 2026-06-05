import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import {afterEach, describe, expect, it} from 'vitest';
import {cleanup, render} from 'ink-testing-library';
import {cloneDefaultConfig} from '../src/defaults.js';
import {App, terminalTitleForContext} from '../src/ui/App.js';
import {getRuntimePaths} from '../src/storage/index.js';
import {createInitialState, nowIso} from '../src/time.js';

afterEach(() => {
  cleanup();
});

describe('App setup flow', () => {
  it('switches language immediately and saves default setup', async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codercare-test-'));
    const paths = getRuntimePaths(dataDir);
    const instance = render(<App mode="app" paths={paths} initialConfig={cloneDefaultConfig()} needsSetup />);

    expect(instance.lastFrame()).toContain('界面语言');

    instance.stdin.write('\u001B[B');
    await waitForFrame(instance.lastFrame, 'Language');

    for (let index = 0; index < 13; index += 1) {
      instance.stdin.write('\r');
      await new Promise(resolve => setTimeout(resolve, 10));
    }

    await waitForFile(paths.configPath);
    await waitForFile(paths.statePath);
    await waitForFile(paths.historyPath);

    const config = await fs.readFile(paths.configPath, 'utf8');
    expect(config).toContain('language = "en-US"');
    expect(config).toContain('interval_minutes = 50');

    const state = JSON.parse(await fs.readFile(paths.statePath, 'utf8')) as {sittingDoneCount: number; coreDoneSets: number};
    expect(state.sittingDoneCount).toBe(0);
    expect(state.coreDoneSets).toBe(0);

    const history = await fs.readFile(paths.historyPath, 'utf8');
    expect(history).toContain('"type":"config_updated"');

    instance.unmount();
  });

  it('allows numeric values to be adjusted during first-run setup', async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codercare-test-'));
    const paths = getRuntimePaths(dataDir);
    const instance = render(<App mode="app" paths={paths} initialConfig={cloneDefaultConfig()} needsSetup />);

    instance.stdin.write('\r');
    await waitForFrame(instance.lastFrame, '久坐提醒');
    instance.stdin.write('\r');
    await waitForFrame(instance.lastFrame, '提醒间隔');

    instance.stdin.write('\u001B[A');
    await waitForFrame(instance.lastFrame, '51 分钟');

    for (let index = 0; index < 11; index += 1) {
      instance.stdin.write('\r');
      await new Promise(resolve => setTimeout(resolve, 10));
    }

    await waitForFile(paths.configPath);
    const config = await fs.readFile(paths.configPath, 'utf8');
    expect(config).toContain('interval_minutes = 51');

    instance.unmount();
  });
});

describe('App immersive UI', () => {
  it('renders a full-screen style programmer frame', async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codercare-test-'));
    const paths = getRuntimePaths(dataDir);
    const config = cloneDefaultConfig();
    const state = createInitialState(config);
    const instance = render(<App mode="app" paths={paths} initialConfig={config} initialState={state} />);

    expect(instance.lastFrame()).toContain('CoderCare');
    expect(instance.lastFrame()).not.toContain('\u03bb');
    expect(instance.lastFrame()).not.toContain('while (focus)');
    expect(instance.lastFrame()).not.toContain(' local');
    expect(instance.lastFrame()).toContain('/ \u547d\u4ee4');
    expect(instance.lastFrame()).not.toContain('R \u4f11\u606f');
    expect(instance.lastFrame()).not.toContain('E \u953b\u70bc');
    expect((instance.lastFrame()?.match(/CoderCare/g) ?? []).length).toBe(1);

    instance.unmount();
  });

  it('uses one overall progress bar while core training is running', async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codercare-test-'));
    const paths = getRuntimePaths(dataDir);
    const config = cloneDefaultConfig();
    config.general.quiet_hours = ['00:00', '00:00'];
    config.sitting.enabled = false;
    const state = {
      ...createInitialState(config),
      nextCoreReminderAt: nowIso(new Date(Date.now() - 1000))
    };
    const instance = render(<App mode="app" paths={paths} initialConfig={config} initialState={state} />);

    await waitForFrame(instance.lastFrame, '核心练习已准备');
    instance.stdin.write(' ');
    await waitForFrame(instance.lastFrame, '本次训练');

    const frame = instance.lastFrame() ?? '';
    expect(frame).toContain('核心练习进行中');
    expect(frame).toMatch(/\[[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]\] 保持\.\.\./u);
    await expectLoadingFrameToAdvance(instance.lastFrame);
    expect(frame).toContain('本次训练');
    expect(frame).toContain('%');
    expect(frame).not.toContain('放松\n');

    instance.unmount();
  });

  it('uses compact dynamic terminal titles', () => {
    const config = cloneDefaultConfig();

    expect(config.privacy.terminal_title).toBe('CoderCare');
    expect(terminalTitleForContext({config, view: 'main', animationTick: 0})).toBe('CoderCare');
    expect(terminalTitleForContext({config, view: 'core-running', corePhase: 'hold', animationTick: 0})).toBe('CoderCare [⠋]保持');
    expect(terminalTitleForContext({config, view: 'core-running', corePhase: 'release', animationTick: 1})).toBe('CoderCare [⠙]放松');
    expect(terminalTitleForContext({config, view: 'active-rest-running', animationTick: 2})).toBe('CoderCare [⠹]休息');
    expect(terminalTitleForContext({config, view: 'settings', animationTick: 0})).toBe('CoderCare 设置');
  });
});

describe('App active actions', () => {
  it('starts and records an active rest from the main screen', async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codercare-test-'));
    const paths = getRuntimePaths(dataDir);
    const config = cloneDefaultConfig();
    const state = createInitialState(config);
    const instance = render(<App mode="app" paths={paths} initialConfig={config} initialState={state} />);

    instance.stdin.write('/');
    await waitForFrame(instance.lastFrame, '命令');
    expect(instance.lastFrame()).toContain('主动休息');
    instance.stdin.write('\r');
    await waitForFrame(instance.lastFrame, '主动休息中');
    expect(instance.lastFrame()).toContain('本次休息');

    instance.stdin.write('\r');
    await waitForFrame(instance.lastFrame, '活动已记录');
    await waitForFile(paths.statePath);
    await waitForFile(paths.historyPath);

    const savedState = JSON.parse(await fs.readFile(paths.statePath, 'utf8')) as {sittingDoneCount: number};
    expect(savedState.sittingDoneCount).toBe(1);

    const history = await fs.readFile(paths.historyPath, 'utf8');
    expect(history).toContain('"type":"active_rest_started"');
    expect(history).toContain('"type":"active_rest_completed"');

    instance.unmount();
  });

  it('starts and records an active core exercise from the main screen', async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codercare-test-'));
    const paths = getRuntimePaths(dataDir);
    const config = cloneDefaultConfig();
    const state = createInitialState(config);
    const instance = render(<App mode="app" paths={paths} initialConfig={config} initialState={state} />);

    instance.stdin.write('/');
    await waitForFrame(instance.lastFrame, '命令');
    instance.stdin.write('\u001B[B');
    await waitForFrame(instance.lastFrame, '› 开始核心练习');
    instance.stdin.write('\r');
    await waitForFrame(instance.lastFrame, '核心练习进行中');
    expect(instance.lastFrame()).toContain('本次训练');

    instance.stdin.write('\r');
    await waitForFrame(instance.lastFrame, '核心练习已记录');
    await waitForFile(paths.statePath);
    await waitForFile(paths.historyPath);

    const savedState = JSON.parse(await fs.readFile(paths.statePath, 'utf8')) as {coreDoneSets: number};
    expect(savedState.coreDoneSets).toBe(1);

    const history = await fs.readFile(paths.historyPath, 'utf8');
    expect(history).toContain('"type":"active_core_started"');
    expect(history).toContain('"type":"active_core_completed"');

    instance.unmount();
  });
});

async function waitForFrame(frame: () => string | undefined, text: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (frame()?.includes(text)) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }

  throw new Error(`Frame did not contain ${text}. Last frame:\n${frame() ?? ''}`);
}

async function expectLoadingFrameToAdvance(frame: () => string | undefined): Promise<void> {
  const initial = frame()?.match(/\[([⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏])\] 保持\.\.\./u)?.[1];
  expect(initial).toBeDefined();

  for (let attempt = 0; attempt < 20; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 30));
    const next = frame()?.match(/\[([⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏])\] 保持\.\.\./u)?.[1];
    if (next && next !== initial) return;
  }

  throw new Error(`Loading frame did not advance. Last frame:\n${frame() ?? ''}`);
}

async function waitForFile(filePath: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      await fs.access(filePath);
      return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }

  throw new Error(`File was not created: ${filePath}`);
}
