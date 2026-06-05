import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Box, Text, useApp, useInput, useWindowSize} from 'ink';
import stringWidth from 'string-width';
import {cloneDefaultConfig} from '../defaults.js';
import {enabledLabel, languageLabel, minutesLabel, t} from '../i18n.js';
import {notify} from '../notify.js';
import {
  completeCore,
  completeSitting,
  ensurePauseExpired,
  getDueTask,
  pauseOptions,
  pauseReminders,
  resetIfNewDay,
  resumeReminders,
  snoozeCore,
  snoozeSitting
} from '../scheduler.js';
import {appendHistory, saveConfig, saveState} from '../storage/index.js';
import type {AppConfig, AppMode, AppState, CorePhase, Language, RuntimePaths, View} from '../types.js';
import {
  addSeconds,
  createInitialState,
  formatClock,
  formatDurationMinutes,
  minutesSince,
  minutesUntil,
  nowIso,
  secondsUntil
} from '../time.js';

interface AppProps {
  mode: AppMode;
  paths: RuntimePaths;
  initialConfig?: AppConfig;
  initialState?: AppState;
  needsSetup?: boolean;
  dataError?: {
    file: string;
    reason: string;
  };
}

interface CoreSession {
  round: number;
  phase: CorePhase;
  source: 'reminder' | 'active';
  startedAt: string;
  phaseStartedAt: string;
  phaseEndsAt: string;
  pausedRemainingSeconds?: number;
}

interface ActiveRestSession {
  startedAt: string;
  endsAt: string;
}

interface TerminalTitleContext {
  config: AppConfig;
  view: View;
  corePhase?: CorePhase | null;
  animationTick: number;
}

type CommandAction = 'active-rest' | 'active-core' | 'pause' | 'resume' | 'settings' | 'help' | 'quit';

interface CommandItem {
  action: CommandAction;
  label: string;
}

export function App({mode, paths, initialConfig, initialState, needsSetup = false, dataError}: AppProps): React.ReactElement {
  const {exit} = useApp();
  const [config, setConfig] = useState<AppConfig>(initialConfig ?? cloneDefaultConfig());
  const [state, setState] = useState<AppState>(initialState ?? createInitialState(initialConfig ?? cloneDefaultConfig()));
  const [view, setView] = useState<View>(dataError ? 'data-error' : needsSetup ? 'setup' : mode === 'config' ? 'settings' : 'main');
  const [returnView, setReturnView] = useState<View>('main');
  const [now, setNow] = useState(new Date());
  const [animationTick, setAnimationTick] = useState(0);
  const [pauseIndex, setPauseIndex] = useState(0);
  const [commandIndex, setCommandIndex] = useState(0);
  const [coreSession, setCoreSession] = useState<CoreSession | null>(null);
  const [activeRestSession, setActiveRestSession] = useState<ActiveRestSession | null>(null);

  const language = config.general.language;
  const terminalTitleBase = terminalTitlePrefix(config);
  const latestTerminalTitleBase = useRef(terminalTitleBase);

  useEffect(() => {
    latestTerminalTitleBase.current = terminalTitleBase;
  }, [terminalTitleBase]);

  useEffect(() => {
    setTerminalTitle(terminalTitleForContext({
      config,
      view,
      corePhase: coreSession?.phase ?? null,
      animationTick
    }));
  }, [animationTick, config, coreSession?.phase, view]);

  useEffect(() => {
    return () => {
      setTerminalTitle(latestTerminalTitleBase.current);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (view !== 'core-running' && view !== 'active-rest-running') return;

    const timer = setInterval(() => {
      setAnimationTick(tick => tick + 1);
    }, 100);

    return () => {
      clearInterval(timer);
    };
  }, [view]);

  useEffect(() => {
    setState(previous => {
      const next = ensurePauseExpired(resetIfNewDay(previous, config, now), now);
      if (next !== previous) {
        void saveState(paths, next);
      }

      return next;
    });
  }, [config, now, paths]);

  useEffect(() => {
    if (view !== 'main' && view !== 'paused') return;

    if (state.paused) {
      if (view !== 'paused') setView('paused');
      return;
    }

    if (view === 'paused') {
      setView('main');
      return;
    }

    const due = getDueTask(state, config, now);
    if (due === 'sitting') {
      setView('sitting-reminder');
      void appendHistory(paths, 'sitting_reminder_shown');
      notify(config, notificationTitle(config, 'sitting'), notificationBody(config, 'sitting'));
    }

    if (due === 'core') {
      setView('core-ready');
      void appendHistory(paths, 'core_reminder_shown');
      notify(config, notificationTitle(config, 'core'), notificationBody(config, 'core'));
    }
  }, [config, now, paths, state, view]);

  useEffect(() => {
    if (view !== 'core-running' || !coreSession) return;

    const phaseEnd = new Date(coreSession.phaseEndsAt);
    if (phaseEnd > now) return;

    if (coreSession.phase === 'hold') {
      const next = {
        ...coreSession,
        phase: 'release' as const,
        phaseStartedAt: nowIso(now),
        phaseEndsAt: nowIso(addSeconds(now, config.core.release_seconds))
      };
      setCoreSession(next);
      return;
    }

    if (coreSession.round < config.core.reps_per_set) {
      const next = {
        ...coreSession,
        round: coreSession.round + 1,
        phase: 'hold' as const,
        phaseStartedAt: nowIso(now),
        phaseEndsAt: nowIso(addSeconds(now, config.core.hold_seconds))
      };
      setCoreSession(next);
      return;
    }

    completeCurrentCore();
  }, [config.core.hold_seconds, config.core.release_seconds, config.core.reps_per_set, coreSession, now, view]);

  useEffect(() => {
    if (view !== 'active-rest-running' || !activeRestSession) return;
    if (new Date(activeRestSession.endsAt) > now) return;

    completeCurrentRest();
  }, [activeRestSession, now, view]);

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      exit();
      return;
    }

    if (view === 'setup' || view === 'settings') return;

    if (input.toLowerCase() === 'q') {
      exit();
      return;
    }

    if (view === 'data-error') return;

    if (view === 'help') {
      if (key.escape || input === '?') setView(returnView);
      return;
    }

    if (view === 'command-palette') {
      const commands = commandItems();

      if (key.escape) {
        setView(returnView);
        return;
      }

      if (key.upArrow) {
        setCommandIndex(index => (index - 1 + commands.length) % commands.length);
        return;
      }

      if (key.downArrow) {
        setCommandIndex(index => (index + 1) % commands.length);
        return;
      }

      if (key.return) {
        executeCommand(commands[commandIndex]?.action ?? commands[0]?.action);
      }

      return;
    }

    if (key.escape) {
      if (view === 'main' || view === 'paused') return;
      if (view === 'active-rest-running') {
        setActiveRestSession(null);
        setView('main');
        return;
      }
      setView(view === 'pause-select' ? returnView : 'reminder-hidden');
      return;
    }

    if ((view === 'main' || view === 'paused') && input === '/') {
      setReturnView(view);
      setCommandIndex(0);
      setView('command-palette');
      return;
    }

    if (input === '?' && view !== 'main' && view !== 'paused') {
      setReturnView(view);
      setView('help');
      return;
    }

    if (view === 'main') {
      return;
    }

    if (view === 'paused') {
      return;
    }

    if (view === 'sitting-reminder') {
      if (key.return) {
        const next = completeSitting(state, config, now);
        commitState(next, 'sitting_done');
        setView('sitting-done');
        return;
      }

      if (input.toLowerCase() === 's') {
        const next = snoozeSitting(state, config, now);
        commitState(next, 'sitting_snoozed');
        setView('sitting-snoozed');
        return;
      }

      if (input.toLowerCase() === 'p') {
        setReturnView('sitting-reminder');
        setPauseIndex(0);
        setView('pause-select');
      }
      return;
    }

    if (view === 'core-ready') {
      if (key.return) return;

      if (input === ' ') {
        const nextSession: CoreSession = {
          round: 1,
          phase: 'hold',
          source: 'reminder',
          startedAt: nowIso(now),
          phaseStartedAt: nowIso(now),
          phaseEndsAt: nowIso(addSeconds(now, config.core.hold_seconds))
        };
        setCoreSession(nextSession);
        void appendHistory(paths, 'core_started', {rounds: config.core.reps_per_set});
        setView('core-running');
        return;
      }

      if (input.toLowerCase() === 's') {
        const next = snoozeCore(state, config, now);
        commitState(next, 'core_snoozed');
        setView('core-snoozed');
      }
      return;
    }

    if (view === 'core-running') {
      if (input === ' ' && coreSession) {
        setCoreSession({
          ...coreSession,
          pausedRemainingSeconds: secondsUntil(new Date(coreSession.phaseEndsAt), now)
        });
        setView('core-paused');
        return;
      }

      if (key.return) {
        completeCurrentCore();
        return;
      }

      if (input.toLowerCase() === 's') {
        const next = snoozeCore(state, config, now);
        commitState(next, 'core_snoozed');
        setCoreSession(null);
        setView('core-snoozed');
      }
      return;
    }

    if (view === 'core-paused') {
      if (input === ' ' && coreSession) {
        const remaining = coreSession.pausedRemainingSeconds ?? config.core.hold_seconds;
        setCoreSession({
          ...coreSession,
          pausedRemainingSeconds: undefined,
          phaseStartedAt: nowIso(now),
          phaseEndsAt: nowIso(addSeconds(now, remaining))
        });
        setView('core-running');
        return;
      }

      if (key.return) {
        completeCurrentCore();
        return;
      }

      if (input.toLowerCase() === 's') {
        const next = snoozeCore(state, config, now);
        commitState(next, 'core_snoozed');
        setCoreSession(null);
        setView('core-snoozed');
      }
      return;
    }

    if (view === 'active-rest-running') {
      if (key.return) {
        completeCurrentRest();
      }
      return;
    }

    if (view === 'pause-select') {
      const options = pauseOptions(config, now);
      if (key.upArrow) {
        setPauseIndex(index => (index - 1 + options.length) % options.length);
        return;
      }

      if (key.downArrow) {
        setPauseIndex(index => (index + 1) % options.length);
        return;
      }

      if (key.return) {
        const option = options[pauseIndex] ?? options[0];
        const next = pauseReminders(state, option.until);
        commitState(next, 'paused', {paused_until: option.until.toISOString()});
        setView('paused');
      }
      return;
    }

    if (view === 'sitting-done' || view === 'sitting-snoozed' || view === 'core-snoozed' || view === 'core-complete' || view === 'reminder-hidden') {
      if (key.return || key.escape) {
        setView('main');
      }
    }
  });

  function commitState(next: AppState, event?: Parameters<typeof appendHistory>[1], payload: Record<string, unknown> = {}): void {
    setState(next);
    void saveState(paths, next);
    if (event) void appendHistory(paths, event, payload);
  }

  function commitConfig(next: AppConfig): void {
    setConfig(next);
    void saveConfig(paths, next);
    void appendHistory(paths, 'config_updated');
  }

  function commandItems(): CommandItem[] {
    return [
      {action: 'active-rest', label: t(language, 'commandActiveRest')},
      {action: 'active-core', label: t(language, 'commandActiveCore')},
      state.paused ? {action: 'resume', label: t(language, 'commandResume')} : {action: 'pause', label: t(language, 'commandPause')},
      {action: 'settings', label: t(language, 'commandSettings')},
      {action: 'help', label: t(language, 'commandHelp')},
      {action: 'quit', label: t(language, 'commandQuit')}
    ];
  }

  function executeCommand(action: CommandAction | undefined): void {
    switch (action) {
      case 'active-rest':
        startActiveRest();
        break;
      case 'active-core':
        startActiveCore();
        break;
      case 'pause':
        setReturnView(returnView);
        setPauseIndex(0);
        setView('pause-select');
        break;
      case 'resume': {
        const next = resumeReminders(state);
        commitState(next, 'resumed');
        setView('main');
        break;
      }
      case 'settings':
        setView('settings');
        break;
      case 'help':
        setView('help');
        break;
      case 'quit':
        exit();
        break;
      default:
        break;
    }
  }

  function startActiveRest(): void {
    const session = {
      startedAt: nowIso(now),
      endsAt: nowIso(addSeconds(now, config.sitting.break_seconds))
    };
    setActiveRestSession(session);
    void appendHistory(paths, 'active_rest_started', {duration_seconds: config.sitting.break_seconds});
    setView('active-rest-running');
  }

  function completeCurrentRest(): void {
    const next = completeSitting(state, config, now);
    const durationSeconds = activeRestSession ? Math.max(0, Math.round((now.getTime() - new Date(activeRestSession.startedAt).getTime()) / 1000)) : 0;
    commitState(next, 'active_rest_completed', {
      duration_seconds: durationSeconds
    });
    setActiveRestSession(null);
    setView('sitting-done');
  }

  function startActiveCore(): void {
    const nextSession: CoreSession = {
      round: 1,
      phase: 'hold',
      source: 'active',
      startedAt: nowIso(now),
      phaseStartedAt: nowIso(now),
      phaseEndsAt: nowIso(addSeconds(now, config.core.hold_seconds))
    };
    setCoreSession(nextSession);
    void appendHistory(paths, 'active_core_started', {rounds: config.core.reps_per_set});
    setView('core-running');
  }

  function completeCurrentCore(): void {
    const next = completeCore(state, config, now);
    const durationSeconds = coreSession ? Math.max(0, Math.round((now.getTime() - new Date(coreSession.startedAt).getTime()) / 1000)) : 0;
    commitState(next, coreSession?.source === 'active' ? 'active_core_completed' : 'core_completed', {
      rounds: config.core.reps_per_set,
      duration_seconds: durationSeconds
    });
    setCoreSession(null);
    setView('core-complete');
  }

  if (view === 'setup') {
    return (
      <ConfigEditor
        config={config}
        firstRun
        onSave={async next => {
          setConfig(next);
          await saveConfig(paths, next);
          await appendHistory(paths, 'config_updated');
          const freshState = createInitialState(next);
          setState(freshState);
          await saveState(paths, freshState);
          if (mode === 'config') {
            exit();
          } else {
            setView('main');
          }
        }}
        onCancel={() => exit()}
      />
    );
  }

  if (view === 'settings') {
    return (
      <ConfigEditor
        config={config}
        onAutoSave={commitConfig}
        onSave={async next => {
          commitConfig(next);
          if (mode === 'config') {
            exit();
          } else {
            setView(returnView);
          }
        }}
        onCancel={() => {
          if (mode === 'config') exit();
          else setView(returnView);
        }}
      />
    );
  }

  return (
    <Box flexDirection="column">
      {view === 'data-error' && dataError ? <DataErrorScreen error={dataError} language={language} /> : null}
      {view === 'main' ? <MainScreen config={config} state={state} now={now} /> : null}
      {view === 'paused' ? <PausedScreen config={config} state={state} /> : null}
      {view === 'command-palette' ? <CommandPaletteScreen language={language} items={commandItems()} selected={commandIndex} /> : null}
      {view === 'sitting-reminder' ? <SittingReminderScreen config={config} state={state} now={now} /> : null}
      {view === 'active-rest-running' && activeRestSession ? <ActiveRestScreen config={config} session={activeRestSession} now={now} animationTick={animationTick} /> : null}
      {view === 'sitting-done' ? <FeedbackScreen title={t(language, 'breakRecorded')} body={t(language, 'breakRecordedBody', {time: formatClock(state.nextSittingReminderAt)})} language={language} /> : null}
      {view === 'sitting-snoozed' ? <FeedbackScreen title={t(language, 'snoozed')} body={t(language, 'snoozedBody', {time: formatClock(state.nextSittingReminderAt)})} language={language} /> : null}
      {view === 'core-snoozed' ? <FeedbackScreen title={t(language, 'snoozed')} body={t(language, 'snoozedBody', {time: formatClock(state.nextCoreReminderAt)})} language={language} /> : null}
      {view === 'core-ready' ? <CoreReadyScreen config={config} /> : null}
      {view === 'core-running' && coreSession ? <CoreRunningScreen config={config} session={coreSession} now={now} animationTick={animationTick} /> : null}
      {view === 'core-paused' && coreSession ? <CorePausedScreen config={config} session={coreSession} /> : null}
      {view === 'core-complete' ? <CoreCompleteScreen config={config} state={state} /> : null}
      {view === 'pause-select' ? <PauseSelectScreen config={config} selected={pauseIndex} now={now} /> : null}
      {view === 'reminder-hidden' ? <FeedbackScreen title={t(language, 'hidden')} body={t(language, 'hiddenBody')} language={language} /> : null}
      {view === 'help' ? <HelpScreen language={language} /> : null}
    </Box>
  );
}

function MainScreen({config, state, now}: {config: AppConfig; state: AppState; now: Date}): React.ReactElement {
  const language = config.general.language;
  const worked = minutesSince(state.workSessionStartedAt, now);
  const nextSitting = minutesUntil(state.nextSittingReminderAt, now);

  return (
    <Screen>
      <Text>{t(language, 'steady')}</Text>
      <Text>{t(language, 'workSummary', {worked: formatDurationMinutes(worked, language), next: formatDurationMinutes(nextSitting, language)})}</Text>
      <Spacer />
      <Text bold>{t(language, 'next')}</Text>
      <Row label={t(language, 'standUp')} value={formatNext(language, nextSitting)} />
      <Row label={t(language, 'coreExercise')} value={formatClock(state.nextCoreReminderAt)} />
      <Spacer />
      <Text bold>{t(language, 'today')}</Text>
      <Row label={t(language, 'breaks')} value={String(state.sittingDoneCount)} />
      <Row label={t(language, 'coreProgress')} value={`${state.coreDoneSets} / ${config.core.sets_per_day} ${language === 'zh-CN' ? '组' : 'sets'}`} />
      <Spacer />
      <Footer items={[t(language, 'slashCommands')]} />
    </Screen>
  );
}

function CommandPaletteScreen({language, items, selected}: {language: Language; items: CommandItem[]; selected: number}): React.ReactElement {
  return (
    <Screen>
      <Text bold>{t(language, 'commandPalette')}</Text>
      <Spacer />
      {items.map((item, index) => (
        <Text key={item.action} color={index === selected ? 'cyan' : undefined}>
          {index === selected ? '›' : ' '} {item.label}
        </Text>
      ))}
      <Spacer />
      <Footer items={[t(language, 'enterConfirm'), t(language, 'arrowsSelect'), t(language, 'escBack')]} />
    </Screen>
  );
}

function SittingReminderScreen({config, state, now}: {config: AppConfig; state: AppState; now: Date}): React.ReactElement {
  const language = config.general.language;
  return (
    <Screen>
      <Text bold>{t(language, 'sittingTitle')}</Text>
      <Spacer />
      <Text>{t(language, 'sittingBody', {
        worked: formatDurationMinutes(minutesSince(state.workSessionStartedAt, now), language),
        breakLength: formatDurationMinutes(Math.round(config.sitting.break_seconds / 60), language)
      })}</Text>
      <Spacer />
      <Text dimColor>{t(language, 'canDo')}</Text>
      <Text>  {t(language, 'actionWalk')}</Text>
      <Text>  {t(language, 'actionNeck')}</Text>
      <Text>  {t(language, 'actionEyes')}</Text>
      <Spacer />
      <Footer items={[t(language, 'enterCompleted'), t(language, 'snooze10', {minutes: formatDurationMinutes(config.sitting.snooze_minutes, language)}), t(language, 'pPause'), t(language, 'escHide'), t(language, 'qQuit')]} />
    </Screen>
  );
}

function ActiveRestScreen({config, session, now, animationTick}: {config: AppConfig; session: ActiveRestSession; now: Date; animationTick: number}): React.ReactElement {
  const language = config.general.language;
  const progress = timedProgress(new Date(session.startedAt), new Date(session.endsAt), now);
  const spinner = loadingIcon(animationTick);

  return (
    <Screen>
      <Text bold color="green">{spinner} {t(language, 'activeRestRunning')}</Text>
      <Spacer />
      <Text dimColor>{t(language, 'activeRestProgress')}</Text>
      <Text>{progressBar(progress.completed, progress.total)}  {progress.percent}%</Text>
      <Text dimColor>{t(language, 'restRemaining', {seconds: progress.remaining})}</Text>
      <Spacer />
      <Text dimColor>{t(language, 'activeRestHint')}</Text>
      <Spacer />
      <Footer items={[t(language, 'enterCompleted'), t(language, 'escBack'), t(language, 'qQuit')]} />
    </Screen>
  );
}

function CoreReadyScreen({config}: {config: AppConfig}): React.ReactElement {
  const language = config.general.language;
  const estimatedSeconds = config.core.reps_per_set * (config.core.hold_seconds + config.core.release_seconds);
  const estimatedMinutes = Math.max(1, Math.round(estimatedSeconds / 60));

  return (
    <Screen>
      <Text bold>{t(language, 'coreReady')}</Text>
      <Spacer />
      <Text>{t(language, 'rounds', {rounds: config.core.reps_per_set})}</Text>
      <Text dimColor>{t(language, 'rhythm', {hold: config.core.hold_seconds, release: config.core.release_seconds})}</Text>
      <Text dimColor>{t(language, 'estimated', {minutes: formatDurationMinutes(estimatedMinutes, language)})}</Text>
      <Spacer />
      <Footer items={[t(language, 'spaceStart'), t(language, 'sSnooze'), t(language, 'escHide'), t(language, 'qQuit')]} />
    </Screen>
  );
}

function CoreRunningScreen({config, session, now, animationTick}: {config: AppConfig; session: CoreSession; now: Date; animationTick: number}): React.ReactElement {
  const language = config.general.language;
  const progress = coreOverallProgress(config, session, now);

  return (
    <Screen status={t(language, session.phase)}>
      <Text bold>{t(language, 'coreRunning')}</Text>
      <CoreLoadingActionLine language={language} phase={session.phase} animationTick={animationTick} />
      <Spacer />
      <Text>{t(language, 'roundOf', {round: session.round, total: config.core.reps_per_set})}</Text>
      <Spacer />
      <Text dimColor>{t(language, 'trainingProgress')}</Text>
      <Text>{progressBar(progress.completed, progress.total)}  {progress.percent}%</Text>
      <Spacer />
      <Text dimColor>{t(language, 'breatheLine')}</Text>
      <Spacer />
      <Footer items={[t(language, 'spacePause'), t(language, 'enterComplete'), t(language, 'sSnooze'), t(language, 'escHide')]} />
    </Screen>
  );
}

function CorePausedScreen({config, session}: {config: AppConfig; session: CoreSession}): React.ReactElement {
  const language = config.general.language;
  const remaining = session.pausedRemainingSeconds ?? 0;
  const progress = coreOverallProgress(config, session, new Date(session.phaseStartedAt), remaining);
  return (
    <Screen status={t(language, 'paused')}>
      <Text bold>{t(language, 'paused')}</Text>
      <Spacer />
      <Text>{t(language, 'roundOf', {round: session.round, total: config.core.reps_per_set})}</Text>
      <CoreActionLine language={language} phase={session.phase} />
      <Spacer />
      <Text dimColor>{t(language, 'trainingProgress')}</Text>
      <Text>{progressBar(progress.completed, progress.total)}  {progress.percent}%</Text>
      <Text dimColor>{t(language, 'seconds', {seconds: remaining})}</Text>
      <Spacer />
      <Footer items={[t(language, 'spaceResume'), t(language, 'enterComplete'), t(language, 'sSnooze'), t(language, 'escHide')]} />
    </Screen>
  );
}

function CoreLoadingActionLine({language, phase, animationTick}: {language: Language; phase: CorePhase; animationTick: number}): React.ReactElement {
  return (
    <Text bold color={phase === 'hold' ? 'yellow' : 'green'}>
      [{loadingIcon(animationTick)}] {t(language, phase)}...
    </Text>
  );
}

function CoreActionLine({language, phase}: {language: Language; phase: CorePhase}): React.ReactElement {
  return (
    <Text>
      <Text dimColor>{t(language, 'currentAction')}  </Text>
      <Text bold color={phase === 'hold' ? 'yellow' : 'green'}>{t(language, phase)}</Text>
    </Text>
  );
}

function CoreCompleteScreen({config, state}: {config: AppConfig; state: AppState}): React.ReactElement {
  const language = config.general.language;
  return (
    <Screen>
      <Text bold color="green">{t(language, 'coreRecorded')}</Text>
      <Spacer />
      <Text>{t(language, 'todayCoreProgress', {done: state.coreDoneSets, total: config.core.sets_per_day})}</Text>
      <Text dimColor>{t(language, 'nextSetTomorrow')}</Text>
      <Spacer />
      <Footer items={[t(language, 'enterReturn')]} />
    </Screen>
  );
}

function PauseSelectScreen({config, selected, now}: {config: AppConfig; selected: number; now: Date}): React.ReactElement {
  const language = config.general.language;
  const options = pauseOptions(config, now);
  return (
    <Screen>
      <Text bold>{t(language, 'pauseReminders')}</Text>
      <Spacer />
      <Text dimColor>{t(language, 'choosePause')}</Text>
      {options.map((option, index) => (
        <Text key={option.labelKey} color={index === selected ? 'cyan' : undefined}>
          {index === selected ? '›' : ' '} {t(language, option.labelKey)}
        </Text>
      ))}
      <Spacer />
      <Footer items={[t(language, 'enterConfirm'), t(language, 'arrowsSelect'), t(language, 'escBack'), t(language, 'qQuit')]} />
    </Screen>
  );
}

function PausedScreen({config, state}: {config: AppConfig; state: AppState}): React.ReactElement {
  const language = config.general.language;
  const resume = state.pausedUntil ? formatClock(state.pausedUntil) : '';
  const afterText = language === 'zh-CN' ? `${resume} 后` : `after ${resume}`;
  return (
    <Screen status={t(language, 'paused')}>
      <Text bold>{t(language, 'remindersPaused')}</Text>
      <Text dimColor>{t(language, 'resumeAt', {time: resume})}</Text>
      <Spacer />
      <Text bold>{t(language, 'next')}</Text>
      <Row label={t(language, 'standUp')} value={afterText} />
      <Row label={t(language, 'coreExercise')} value={afterText} />
      <Spacer />
      <Footer items={[t(language, 'slashCommands')]} />
    </Screen>
  );
}

function FeedbackScreen({title, body, language}: {title: string; body: string; language: Language}): React.ReactElement {
  return (
    <Screen>
      <Text bold>{title}</Text>
      <Spacer />
      <Text dimColor>{body}</Text>
      <Spacer />
      <Footer items={[t(language, 'enterReturn'), t(language, 'qQuit')]} />
    </Screen>
  );
}

function HelpScreen({language}: {language: Language}): React.ReactElement {
  return (
    <Screen>
      <Text bold>{t(language, 'help')}</Text>
      <Spacer />
      <Text>Enter   {language === 'zh-CN' ? '完成当前任务或确认选择' : 'Done current task or confirm'}</Text>
      <Text>{t(language, 'helpSpace')}</Text>
      <Text>{t(language, 'helpS')}</Text>
      <Text>{t(language, 'helpSlash')}</Text>
      <Text>{t(language, 'helpEsc')}</Text>
      <Text>{t(language, 'helpQ')}</Text>
      <Text>{t(language, 'helpToggle')}</Text>
      <Spacer />
      <Text dimColor>{t(language, 'cmdStart')}</Text>
      <Text dimColor>{t(language, 'cmdConfig')}</Text>
      <Spacer />
      <Footer items={[t(language, 'escBack')]} />
    </Screen>
  );
}

function DataErrorScreen({error, language}: {error: {file: string; reason: string}; language: Language}): React.ReactElement {
  return (
    <Screen>
      <Text bold color="red">{t(language, 'dataError')}</Text>
      <Spacer />
      <Text>{t(language, 'errorFile', {file: error.file})}</Text>
      <Text dimColor>{t(language, 'errorReason', {reason: error.reason})}</Text>
      <Spacer />
      <Footer items={[t(language, 'qQuit')]} />
    </Screen>
  );
}

interface ConfigEditorProps {
  config: AppConfig;
  firstRun?: boolean;
  onAutoSave?: (config: AppConfig) => void;
  onSave: (config: AppConfig) => Promise<void>;
  onCancel: () => void;
}

type ConfigFieldKind = 'language' | 'boolean' | 'number' | 'minutes' | 'timeRange';

interface ConfigField {
  key: string;
  label: string;
  value: string;
  kind: ConfigFieldKind;
  applyText?: (value: string, config: AppConfig) => AppConfig | null;
  cycle?: (config: AppConfig) => AppConfig;
  adjust?: (delta: number) => AppConfig;
}

function ConfigEditor({config, firstRun = false, onAutoSave, onSave, onCancel}: ConfigEditorProps): React.ReactElement {
  const [draft, setDraft] = useState(config);
  const language = draft.general.language;
  const fields = useMemo(() => buildConfigFields(draft), [draft]);
  const [selected, setSelected] = useState(0);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const [saved, setSaved] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const current = fields[selected] ?? fields[0];

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      onCancel();
      return;
    }

    if (saved) {
      if (key.return || input.toLowerCase() === 'q') {
        void onSave(draft);
      }
      return;
    }

    if (editing && current) {
      if (key.escape) {
        setEditing(false);
        setInvalid(false);
        return;
      }

      if (key.return) {
        const next = current.applyText?.(editText, draft) ?? null;
        if (!next) {
          setInvalid(true);
          return;
        }

        setDraft(next);
        onAutoSave?.(next);
        setEditing(false);
        setInvalid(false);
        if (firstRun) advanceOrSave(next);
        return;
      }

      if (key.backspace || key.delete) {
        setEditText(value => value.slice(0, -1));
        return;
      }

      if (/^[\d:-]$/.test(input)) {
        setEditText(value => `${value}${input}`);
      }

      return;
    }

    if (input.toLowerCase() === 'q') {
      onCancel();
      return;
    }

    if (key.escape) {
      if (firstRun && selected > 0) {
        setSelected(index => index - 1);
      } else {
        onCancel();
      }
      return;
    }

    if (firstRun && current && (key.upArrow || key.downArrow)) {
      const delta = key.upArrow ? 1 : -1;
      const next = current.adjust ? current.adjust(delta) : current.cycle?.(draft);
      if (!next) return;
      setDraft(next);
      return;
    }

    if (firstRun && current && !current.cycle && /^[\d:-]$/.test(input)) {
      setEditText(input);
      setInvalid(false);
      setEditing(true);
      return;
    }

    if (key.upArrow) {
      setSelected(index => Math.max(0, index - 1));
      return;
    }

    if (key.downArrow) {
      setSelected(index => Math.min(fields.length - 1, index + 1));
      return;
    }

    if (key.return && current) {
      if (firstRun) {
        advanceOrSave(draft);
        return;
      }

      if (current.cycle) {
        const next = current.cycle(draft);
        setDraft(next);
        onAutoSave?.(next);
        if (firstRun) advanceOrSave(next);
        return;
      }

      setEditText(rawValueForField(current, draft));
      setInvalid(false);
      setEditing(true);
    }
  });

  function advanceOrSave(next: AppConfig): void {
    if (selected >= fields.length - 1) {
      setDraft(next);
      setSaved(true);
    } else {
      setSelected(index => index + 1);
    }
  }

  if (saved) {
    return (
      <Screen>
        <Text bold color="green">{t(language, 'configSaved')}</Text>
        <Spacer />
        <Row label={t(language, 'sittingReminder')} value={language === 'zh-CN' ? `每 ${draft.sitting.interval_minutes} 分钟` : `every ${draft.sitting.interval_minutes} min`} />
        <Row label={t(language, 'breakLength')} value={formatDurationMinutes(Math.round(draft.sitting.break_seconds / 60), language)} />
        <Row label={t(language, 'coreExercise')} value={language === 'zh-CN' ? `每天 ${draft.core.sets_per_day} 组` : `${draft.core.sets_per_day} sets / day`} />
        <Row label={t(language, 'language')} value={languageLabel(language, draft.general.language)} />
        <Spacer />
        <Footer items={[t(language, 'enterMain')]} />
      </Screen>
    );
  }

  if (firstRun) {
    return (
      <Screen>
        <Text bold>{t(language, 'settingsTitle')}</Text>
        <Spacer />
        {current ? (
          <>
            <Text bold>{current.label}</Text>
            <Text>{renderSetupValue(current, draft, editing, editText)}</Text>
            {invalid ? <Text color="red">{t(language, 'invalidValue')}</Text> : null}
          </>
        ) : null}
        <Spacer />
        <Text dimColor>{selected + 1} / {fields.length}</Text>
        <Spacer />
        <Footer items={setupFooterItems(language, current, editing)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Text bold>{t(language, 'settingsTitle')}</Text>
      <Spacer />
      {fields.map((field, index) => (
        <ConfigRow
          key={field.key}
          label={field.label}
          value={field.value}
          selected={index === selected}
        />
      ))}
      <Spacer />
      {editing && current ? (
        <>
          <Text dimColor>{t(language, 'editPrompt')}</Text>
          <Text color="cyan">{editText}</Text>
          {invalid ? <Text color="red">{t(language, 'invalidValue')}</Text> : null}
        </>
      ) : (
        <Text dimColor>{t(language, 'settingsSavedHint')}</Text>
      )}
      <Spacer />
      <Footer items={[editing ? t(language, 'enterConfirm') : t(language, 'enterEdit'), t(language, 'arrowsSelect'), t(language, 'escBack'), t(language, 'qQuit')]} />
    </Screen>
  );
}

function ConfigRow({label, value, selected}: {label: string; value: string; selected: boolean}): React.ReactElement {
  const contentWidth = React.useContext(ScreenWidthContext);
  const indent = 2;
  const prefix = selected ? '›' : ' ';
  const labelWidth = stringWidth(label);
  const valueWidth = stringWidth(value);
  const dotsAvailable = contentWidth - indent - 2 - labelWidth - valueWidth - 2;
  const dotsCount = Math.max(2, dotsAvailable);
  const indentText = ' '.repeat(indent);
  const color = selected ? 'cyan' : undefined;

  return (
    <Box>
      <Text color={color}>{indentText}{prefix} {label} </Text>
      <Text dimColor>{'·'.repeat(dotsCount)}</Text>
      <Text color={color}> {value}</Text>
    </Box>
  );
}

function buildConfigFields(config: AppConfig): ConfigField[] {
  const language = config.general.language;
  return [
    {
      key: 'language',
      label: t(language, 'language'),
      value: languageLabel(language, config.general.language),
      kind: 'language',
      cycle: current => ({...current, general: {...current.general, language: current.general.language === 'zh-CN' ? 'en-US' : 'zh-CN'}})
    },
    {
      key: 'sitting.enabled',
      label: t(language, 'sittingReminder'),
      value: enabledLabel(language, config.sitting.enabled),
      kind: 'boolean',
      cycle: current => ({...current, sitting: {...current.sitting, enabled: !current.sitting.enabled}})
    },
    numberField(config, 'sitting.interval_minutes', t(language, 'interval'), `${config.sitting.interval_minutes} ${language === 'zh-CN' ? '分钟' : 'min'}`, config.sitting.interval_minutes, value => ({...config, sitting: {...config.sitting, interval_minutes: value}})),
    numberField(config, 'sitting.break_seconds', t(language, 'breakLength'), minutesLabel(config, Math.round(config.sitting.break_seconds / 60)), Math.round(config.sitting.break_seconds / 60), value => ({...config, sitting: {...config.sitting, break_seconds: value * 60}}), 'minutes'),
    {
      key: 'core.enabled',
      label: t(language, 'coreExercise'),
      value: enabledLabel(language, config.core.enabled),
      kind: 'boolean',
      cycle: current => ({...current, core: {...current.core, enabled: !current.core.enabled}})
    },
    numberField(config, 'core.sets_per_day', t(language, 'coreSets'), String(config.core.sets_per_day), config.core.sets_per_day, value => ({...config, core: {...config.core, sets_per_day: value}})),
    numberField(config, 'core.reps_per_set', t(language, 'roundsPerSet'), String(config.core.reps_per_set), config.core.reps_per_set, value => ({...config, core: {...config.core, reps_per_set: value}})),
    numberField(config, 'core.hold_seconds', t(language, 'hold'), `${config.core.hold_seconds}s`, config.core.hold_seconds, value => ({...config, core: {...config.core, hold_seconds: value}})),
    numberField(config, 'core.release_seconds', t(language, 'release'), `${config.core.release_seconds}s`, config.core.release_seconds, value => ({...config, core: {...config.core, release_seconds: value}})),
    {
      key: 'general.notifications',
      label: t(language, 'notifications'),
      value: enabledLabel(language, config.general.notifications),
      kind: 'boolean',
      cycle: current => ({...current, general: {...current.general, notifications: !current.general.notifications}})
    },
    {
      key: 'general.quiet_hours',
      label: t(language, 'quietHours'),
      value: `${config.general.quiet_hours[0]} - ${config.general.quiet_hours[1]}`,
      kind: 'timeRange',
      applyText: (value, current) => {
        const match = value.match(/^(\d{2}:\d{2})\s*-?\s*(\d{2}:\d{2})$/);
        if (!match || !isTime(match[1]) || !isTime(match[2])) return null;
        return {...current, general: {...current.general, quiet_hours: [match[1], match[2]]}};
      }
    },
    {
      key: 'privacy.hide_sensitive_words',
      label: t(language, 'privacy'),
      value: enabledLabel(language, config.privacy.hide_sensitive_words),
      kind: 'boolean',
      cycle: current => ({...current, privacy: {...current.privacy, hide_sensitive_words: !current.privacy.hide_sensitive_words}})
    }
  ];
}

function numberField(
  config: AppConfig,
  key: string,
  label: string,
  value: string,
  currentValue: number,
  apply: (value: number) => AppConfig,
  kind: ConfigFieldKind = 'number'
): ConfigField {
  return {
    key,
    label,
    value,
    kind,
    applyText: text => {
      const parsed = Number.parseInt(text, 10);
      if (!Number.isInteger(parsed) || parsed <= 0) return null;
      return apply(parsed);
    },
    adjust: delta => apply(Math.max(1, currentValue + delta))
  };
}

function setupFooterItems(language: Language, field: ConfigField | undefined, editing: boolean): string[] {
  if (editing) return [t(language, 'editPrompt'), t(language, 'escBack'), t(language, 'qQuit')];
  if (field?.adjust) return [t(language, 'enterNext'), t(language, 'arrowsAdjust'), t(language, 'typeToEdit'), t(language, 'qQuit')];
  if (field?.cycle) return [t(language, 'enterNext'), t(language, 'arrowsSelect'), t(language, 'qQuit')];
  return [t(language, 'enterNext'), t(language, 'typeToEdit'), t(language, 'qQuit')];
}

function rawValueForField(field: ConfigField, config: AppConfig): string {
  switch (field.key) {
    case 'sitting.interval_minutes':
      return String(config.sitting.interval_minutes);
    case 'sitting.break_seconds':
      return String(Math.round(config.sitting.break_seconds / 60));
    case 'core.sets_per_day':
      return String(config.core.sets_per_day);
    case 'core.reps_per_set':
      return String(config.core.reps_per_set);
    case 'core.hold_seconds':
      return String(config.core.hold_seconds);
    case 'core.release_seconds':
      return String(config.core.release_seconds);
    case 'general.quiet_hours':
      return `${config.general.quiet_hours[0]}-${config.general.quiet_hours[1]}`;
    default:
      return field.value;
  }
}

function renderSetupValue(field: ConfigField, config: AppConfig, editing: boolean, editText: string): string {
  if (editing) return editText;
  if (field.kind === 'language') {
    return config.general.language === 'zh-CN' ? '› 中文\n  English' : '  中文\n› English';
  }

  if (field.kind === 'boolean') {
    const enabled = field.value === enabledLabel(config.general.language, true);
    return enabled ? `› ${t(config.general.language, 'yes')}\n  ${t(config.general.language, 'no')}` : `  ${t(config.general.language, 'yes')}\n› ${t(config.general.language, 'no')}`;
  }

  return field.value;
}

function isTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

const SCREEN_CONTENT_MAX = 84;
const SCREEN_RULE_MAX = 96;
const STATUS_MAX_DISPLAY_WIDTH = 8;
const ScreenWidthContext = React.createContext<number>(SCREEN_CONTENT_MAX);

function Screen({children, status}: {children: React.ReactNode; status?: string}): React.ReactElement {
  const {columns, rows} = useWindowSize();
  const width = Math.max(40, columns);
  const height = Math.max(18, rows);
  const horizontalPadding = 2;
  const availableWidth = Math.max(36, width - horizontalPadding * 2);
  const ruleWidth = Math.min(SCREEN_RULE_MAX, availableWidth);
  const contentWidth = Math.min(SCREEN_CONTENT_MAX, availableWidth);
  const ruleStatus = status && stringWidth(status) <= STATUS_MAX_DISPLAY_WIDTH ? status : undefined;

  return (
    <Box flexDirection="column" width={width} height={height} paddingX={horizontalPadding}>
      <Box width={ruleWidth}>
        <Text dimColor>{topRule(ruleWidth, ruleStatus)}</Text>
      </Box>
      <Box flexDirection="column" width={contentWidth} flexGrow={1} justifyContent="flex-end" paddingBottom={1}>
        <ScreenWidthContext.Provider value={contentWidth}>
          <Box flexDirection="column">{children}</Box>
        </ScreenWidthContext.Provider>
      </Box>
      <Box width={ruleWidth}>
        <Text dimColor>{bottomRule(ruleWidth)}</Text>
      </Box>
    </Box>
  );
}

function Spacer(): React.ReactElement {
  return <Text> </Text>;
}

function Footer({items}: {items: string[]}): React.ReactElement {
  return <Text dimColor>{items.join('  ·  ')}</Text>;
}

function Row({label, value, indent = 2}: {label: string; value: string; indent?: number}): React.ReactElement {
  const contentWidth = React.useContext(ScreenWidthContext);
  const labelWidth = stringWidth(label);
  const valueWidth = stringWidth(value);
  const dotsAvailable = contentWidth - indent - labelWidth - valueWidth - 2;
  const dotsCount = Math.max(2, dotsAvailable);
  const indentText = ' '.repeat(indent);

  return (
    <Box>
      <Text>{indentText}{label} </Text>
      <Text dimColor>{'·'.repeat(dotsCount)}</Text>
      <Text> {value}</Text>
    </Box>
  );
}

function progressBar(done: number, total: number, width = 28): string {
  const filled = total <= 0 ? 0 : Math.max(0, Math.min(width, Math.round((done / total) * width)));
  return `${'█'.repeat(filled)}${' '.repeat(width - filled)}`;
}

function loadingIcon(frame: number): string {
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  return frames[frame % frames.length] ?? frames[0];
}

export function terminalTitleForContext({config, view, corePhase, animationTick}: TerminalTitleContext): string {
  const language = config.general.language;
  const prefix = terminalTitlePrefix(config);
  const short = terminalTitleLabels(language);

  switch (view) {
    case 'command-palette':
      return composeTerminalTitle(prefix, '/');
    case 'setup':
    case 'settings':
      return composeTerminalTitle(prefix, short.settings);
    case 'help':
      return composeTerminalTitle(prefix, '?');
    case 'pause-select':
    case 'paused':
    case 'core-paused':
      return composeTerminalTitle(prefix, short.paused);
    case 'sitting-reminder':
      return composeTerminalTitle(prefix, short.stand);
    case 'active-rest-running':
      return composeTerminalTitle(prefix, `[${loadingIcon(animationTick)}]${short.rest}`);
    case 'core-ready':
      return composeTerminalTitle(prefix, short.core);
    case 'core-running':
      return composeTerminalTitle(prefix, `[${loadingIcon(animationTick)}]${t(language, corePhase ?? 'hold')}`);
    case 'sitting-done':
    case 'core-complete':
      return composeTerminalTitle(prefix, short.done);
    case 'sitting-snoozed':
    case 'core-snoozed':
      return composeTerminalTitle(prefix, short.snoozed);
    case 'data-error':
      return composeTerminalTitle(prefix, '!');
    case 'main':
    case 'reminder-hidden':
    default:
      return prefix;
  }
}

function setTerminalTitle(title: string): void {
  if (!process.stdout.isTTY) return;
  process.stdout.write(`\u001B]0;${sanitizeTerminalTitle(title)}\u0007`);
}

function terminalTitlePrefix(config: AppConfig): string {
  return sanitizeTerminalTitle(config.privacy.terminal_title) || 'CoderCare';
}

function composeTerminalTitle(prefix: string, status: string): string {
  return sanitizeTerminalTitle(`${prefix} ${status}`);
}

function terminalTitleLabels(language: Language): {settings: string; paused: string; stand: string; rest: string; core: string; done: string; snoozed: string} {
  if (language === 'zh-CN') {
    return {
      settings: '设置',
      paused: '暂停',
      stand: '起身',
      rest: '休息',
      core: '锻炼',
      done: '完成',
      snoozed: '稍后'
    };
  }

  return {
    settings: 'Settings',
    paused: 'Paused',
    stand: 'Stand',
    rest: 'Rest',
    core: 'Core',
    done: 'Done',
    snoozed: 'Snoozed'
  };
}

function sanitizeTerminalTitle(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function timedProgress(startedAt: Date, endsAt: Date, now: Date): {completed: number; total: number; percent: number; remaining: number} {
  const total = Math.max(1, Math.ceil((endsAt.getTime() - startedAt.getTime()) / 1000));
  const remaining = secondsUntil(endsAt, now);
  const completed = Math.max(0, Math.min(total, total - remaining));

  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
    remaining
  };
}

function coreOverallProgress(
  config: AppConfig,
  session: CoreSession,
  now: Date,
  pausedRemainingSeconds?: number
): {completed: number; total: number; percent: number} {
  const roundSeconds = config.core.hold_seconds + config.core.release_seconds;
  const total = config.core.reps_per_set * roundSeconds;
  const completedRounds = Math.max(0, session.round - 1) * roundSeconds;
  const phaseBase = session.phase === 'release' ? config.core.hold_seconds : 0;
  const phaseTotal = session.phase === 'hold' ? config.core.hold_seconds : config.core.release_seconds;
  const remaining = pausedRemainingSeconds ?? secondsUntil(new Date(session.phaseEndsAt), now);
  const phaseDone = Math.max(0, phaseTotal - remaining);
  const completed = Math.max(0, Math.min(total, completedRounds + phaseBase + phaseDone));

  return {
    completed,
    total,
    percent: total <= 0 ? 0 : Math.round((completed / total) * 100)
  };
}

function topRule(width: number, status?: string): string {
  const left = 'CoderCare';
  const right = formatClock(new Date());
  if (!status) return fillLine(left, right, width);
  return fillThreeSection(left, `· ${status}`, right, width);
}

function bottomRule(width: number): string {
  return '─'.repeat(width);
}

function fillLine(left: string, right: string, width: number): string {
  const gap = Math.max(1, width - stringWidth(left) - stringWidth(right) - 4);
  return `${left} ${'─'.repeat(gap)} ${right}`;
}

function fillThreeSection(left: string, middle: string, right: string, width: number): string {
  const leftW = stringWidth(left);
  const middleW = stringWidth(middle);
  const rightW = stringWidth(right);
  const remaining = Math.max(2, width - leftW - middleW - rightW - 6);
  const leftGap = Math.max(1, Math.floor(remaining / 2));
  const rightGap = Math.max(1, remaining - leftGap);
  return `${left} ${'─'.repeat(leftGap)} ${middle} ${'─'.repeat(rightGap)} ${right}`;
}

function formatNext(language: Language, minutes: number): string {
  if (language === 'zh-CN') return `${minutes} 分钟后`;
  return `in ${minutes} minutes`;
}

function notificationTitle(config: AppConfig, type: 'sitting' | 'core'): string {
  if (config.general.language === 'zh-CN') {
    return type === 'sitting' ? '该起身活动一下了' : '该做一组核心练习了';
  }

  return type === 'sitting' ? 'Time to stand up' : 'Core exercise is ready';
}

function notificationBody(config: AppConfig, type: 'sitting' | 'core'): string {
  if (config.general.language === 'zh-CN') {
    return type === 'sitting' ? '建议休息 2 分钟' : '预计用时 2 分钟';
  }

  return type === 'sitting' ? 'Take a 2-minute break' : 'Estimated time: 2 minutes';
}
