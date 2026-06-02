#!/usr/bin/env node
import React from 'react';
import {Command} from 'commander';
import {render} from 'ink';
import {cloneDefaultConfig} from './defaults.js';
import {App} from './ui/App.js';
import {getRuntimePaths, hasConfig, loadConfig, loadState} from './storage/index.js';

const renderOptions = {
  alternateScreen: true
};

const program = new Command();

program
  .name('codercare')
  .description('A calm local TUI health assistant for programmers.')
  .version('0.1.0');

program
  .command('config')
  .description('Open interactive configuration')
  .action(async () => {
    const paths = getRuntimePaths();
    const configExists = await hasConfig(paths);
    const config = configExists ? await loadConfig(paths).catch(() => cloneDefaultConfig()) : cloneDefaultConfig();
    render(<App mode="config" paths={paths} initialConfig={config} needsSetup={!configExists} />, renderOptions);
  });

program.action(async () => {
  const paths = getRuntimePaths();
  const configExists = await hasConfig(paths);

  if (!configExists) {
    render(<App mode="app" paths={paths} initialConfig={cloneDefaultConfig()} needsSetup />, renderOptions);
    return;
  }

  try {
    const config = await loadConfig(paths);
    const state = await loadState(paths, config);
    render(<App mode="app" paths={paths} initialConfig={config} initialState={state} />, renderOptions);
  } catch (error) {
    render(
      <App
        mode="app"
        paths={paths}
        initialConfig={cloneDefaultConfig()}
        dataError={{file: paths.configPath, reason: error instanceof Error ? error.message : String(error)}}
      />,
      renderOptions
    );
  }
});

await program.parseAsync(process.argv);
