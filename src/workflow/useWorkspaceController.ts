import { useCallback, useEffect, useRef, useState } from 'react';
import { getAgentById, type AgentId } from '../agents/agentRegistry';
import {
  ApiClientError,
  executeTaskApi,
  fetchBackendHealth,
  planTaskApi,
  synthesizeTaskApi,
  type BackendHealth,
  type ExecuteResultResponse,
} from './apiClient';
import {
  generateCombinedSummary,
  generateSingleAgentOutput,
  generateSubtaskOutput,
  proposeSubtasksForPrompt,
  shouldTriggerFailure,
} from './simulatedRunner';
import {
  createInitialAgentStates,
  type AgentRuntimeState,
  type ExecutionMode,
  type ExternalActionApprovalStatus,
  type ExternalActionProposal,
  type StructuredDeliverable,
  type SubtaskItem,
  type TaskMode,
  type WorkflowTask,
} from './taskTypes';
import {
  clearPersistedWorkspace,
  loadPersistedWorkspace,
  savePersistedWorkspace,
} from './workspaceStorage';

export type BackendHealthStatus = 'checking' | 'ready' | 'missing_key' | 'unreachable';

export interface SubmitTaskInput {
  readonly prompt: string;
  readonly assignedAgentId: AgentId;
  readonly mode: TaskMode;
  readonly simulateFailure: boolean;
}

export interface WorkspaceController {
  readonly executionMode: ExecutionMode;
  readonly backendHealth: BackendHealth | null;
  readonly backendStatus: BackendHealthStatus;
  readonly backendMessage: string | null;
  readonly selectedAgentId: AgentId;
  readonly activeTaskId: string | null;
  readonly activeTask: WorkflowTask | null;
  readonly tasks: ReadonlyArray<WorkflowTask>;
  readonly agentStates: Record<AgentId, AgentRuntimeState>;
  readonly setExecutionMode: (mode: ExecutionMode) => void;
  readonly refreshHealth: () => void;
  readonly selectAgent: (agentId: AgentId) => void;
  readonly returnToMainAssistant: () => void;
  readonly submitTask: (input: SubmitTaskInput) => void;
  readonly reassignSubtaskOwner: (
    taskId: string,
    subtaskId: string,
    newOwnerId: AgentId
  ) => void;
  readonly approveAndRunTeam: (taskId: string) => void;
  readonly runProposedSolo: (taskId: string) => void;
  readonly cancelTask: (taskId: string) => void;
  readonly decideExternalAction: (
    taskId: string,
    actionId: string,
    decision: Exclude<ExternalActionApprovalStatus, 'pending'>
  ) => void;
  readonly retryTask: (taskId: string) => void;
  readonly selectTask: (taskId: string) => void;
  readonly clearHistory: () => void;
}

function createTaskId(): string {
  return `task-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

function toStructuredDeliverable(res: ExecuteResultResponse): StructuredDeliverable {
  return {
    summary: res.summary,
    deliverable: res.deliverable,
    keyPoints: res.keyPoints,
    sources: res.sources,
    model: res.model,
    usage: res.usage,
  };
}

function toActionProposals(
  actions: ExecuteResultResponse['proposedExternalActions']
): ReadonlyArray<ExternalActionProposal> {
  return actions.map((a) => ({
    id: a.id,
    kind: a.kind,
    description: a.description,
    requiresApproval: true,
    approvalStatus: 'pending' as const,
    executed: false,
  }));
}

function formatApiError(err: unknown): { code: string; message: string } {
  if (err instanceof ApiClientError) {
    const full = err.setupHint ? `${err.message} ${err.setupHint}` : err.message;
    return { code: err.code, message: full };
  }
  if (err instanceof Error) {
    return { code: 'REQUEST_FAILED', message: err.message };
  }
  return { code: 'UNKNOWN_ERROR', message: 'Unexpected error while running the task.' };
}

export function useWorkspaceController(): WorkspaceController {
  const initialRef = useRef<ReturnType<typeof loadPersistedWorkspace> | undefined>(undefined);
  if (initialRef.current === undefined) {
    initialRef.current = loadPersistedWorkspace();
  }
  const initial = initialRef.current;

  const [executionMode, setExecutionModeState] = useState<ExecutionMode>(
    initial?.executionMode ?? 'live'
  );
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(null);
  const [backendStatus, setBackendStatus] = useState<BackendHealthStatus>('checking');
  const [backendMessage, setBackendMessage] = useState<string | null>(null);

  const [selectedAgentId, setSelectedAgentId] = useState<AgentId>(
    initial?.selectedAgentId ?? 'main-assistant'
  );
  const [tasks, setTasks] = useState<ReadonlyArray<WorkflowTask>>(initial?.tasks ?? []);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(
    initial?.activeTaskId ?? null
  );
  const [agentStates, setAgentStates] = useState<Record<AgentId, AgentRuntimeState>>(
    initial?.agentStates ?? createInitialAgentStates
  );

  const timersRef = useRef<Map<string, Set<number>>>(new Map());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const cancelledIdsRef = useRef<Set<string>>(new Set());
  const tasksRef = useRef<ReadonlyArray<WorkflowTask>>(tasks);
  tasksRef.current = tasks;
  const healthAbortRef = useRef<AbortController | null>(null);

  const clearTaskTimers = useCallback((taskId: string): void => {
    const set = timersRef.current.get(taskId);
    if (!set) return;
    for (const id of set) {
      window.clearTimeout(id);
    }
    set.clear();
    timersRef.current.delete(taskId);
  }, []);

  const clearAllWork = useCallback((): void => {
    for (const [, set] of timersRef.current) {
      for (const id of set) {
        window.clearTimeout(id);
      }
    }
    timersRef.current.clear();
    for (const [, controller] of abortControllersRef.current) {
      controller.abort();
    }
    abortControllersRef.current.clear();
    healthAbortRef.current?.abort();
  }, []);

  const scheduleForTask = useCallback((taskId: string, fn: () => void, ms: number): void => {
    let set = timersRef.current.get(taskId);
    if (!set) {
      set = new Set<number>();
      timersRef.current.set(taskId, set);
    }
    const id = window.setTimeout(() => {
      set?.delete(id);
      if (!cancelledIdsRef.current.has(taskId)) {
        fn();
      }
    }, ms);
    set.add(id);
  }, []);

  const refreshHealth = useCallback((): void => {
    healthAbortRef.current?.abort();
    const controller = new AbortController();
    healthAbortRef.current = controller;
    setBackendStatus('checking');
    setBackendMessage(null);

    void fetchBackendHealth(controller.signal)
      .then((health) => {
        if (controller.signal.aborted) return;
        setBackendHealth(health);
        if (health.configured) {
          setBackendStatus('ready');
          setBackendMessage(`Gemini API ready (${health.model}).`);
        } else {
          setBackendStatus('missing_key');
          setBackendMessage(
            'Gemini API key is not configured on the server. Copy .env.example to .env, add GEMINI_API_KEY, and restart npm run dev:server.'
          );
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setBackendHealth(null);
        setBackendStatus('unreachable');
        const info = formatApiError(err);
        setBackendMessage(info.message);
      });
  }, []);

  useEffect(() => {
    refreshHealth();
    return () => {
      clearAllWork();
    };
  }, [refreshHealth, clearAllWork]);

  useEffect(() => {
    savePersistedWorkspace({
      version: 2,
      executionMode,
      selectedAgentId,
      activeTaskId,
      tasks,
      agentStates,
    });
  }, [executionMode, selectedAgentId, activeTaskId, tasks, agentStates]);

  const updateTask = useCallback(
    (taskId: string, updater: (task: WorkflowTask) => WorkflowTask): void => {
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updater(t) : t)));
    },
    []
  );

  const patchAgentStates = useCallback(
    (patch: Partial<Record<AgentId, AgentRuntimeState>>): void => {
      setAgentStates((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const setExecutionMode = useCallback((mode: ExecutionMode): void => {
    setExecutionModeState(mode);
  }, []);

  const selectAgent = useCallback((agentId: AgentId): void => {
    setSelectedAgentId(agentId);
  }, []);

  const returnToMainAssistant = useCallback((): void => {
    setSelectedAgentId('main-assistant');
  }, []);

  const createAbortController = useCallback((taskId: string): AbortController => {
    abortControllersRef.current.get(taskId)?.abort();
    const controller = new AbortController();
    abortControllersRef.current.set(taskId, controller);
    return controller;
  }, []);

  const releaseAbortController = useCallback((taskId: string, controller: AbortController): void => {
    if (abortControllersRef.current.get(taskId) === controller) {
      abortControllersRef.current.delete(taskId);
    }
  }, []);

  // --- LIVE GEMINI API RUNNERS ---
  const runLiveSingle = useCallback(
    async (taskId: string, prompt: string, agentId: AgentId): Promise<void> => {
      const controller = createAbortController(taskId);
      updateTask(taskId, (t) => ({
        ...t,
        mode: 'single',
        assignedAgentId: agentId,
        status: 'running',
        subtasks: [],
        singleOutput: null,
        combinedSummary: null,
        structuredResult: null,
        externalActions: [],
        error: null,
        errorCode: null,
      }));
      patchAgentStates({
        [agentId]: {
          status: 'working',
          activeTaskId: taskId,
          note: 'Calling Gemini API via server...',
        },
      });

      try {
        const res = await executeTaskApi(
          {
            agentId,
            prompt,
            delegationDepth: 0,
          },
          controller.signal
        );
        if (controller.signal.aborted || cancelledIdsRef.current.has(taskId)) return;

        const structured = toStructuredDeliverable(res);
        const actions = toActionProposals(res.proposedExternalActions);
        updateTask(taskId, (t) => ({
          ...t,
          status: 'completed',
          singleOutput: res.deliverable,
          structuredResult: structured,
          externalActions: actions,
          error: null,
          errorCode: null,
        }));
        patchAgentStates({
          [agentId]: {
            status: 'completed',
            activeTaskId: taskId,
            note: 'Completed live Gemini response',
          },
        });
      } catch (err) {
        if (controller.signal.aborted || cancelledIdsRef.current.has(taskId)) return;
        const info = formatApiError(err);
        updateTask(taskId, (t) => ({
          ...t,
          status: 'failed',
          error: info.message,
          errorCode: info.code,
        }));
        patchAgentStates({
          [agentId]: {
            status: 'failed',
            activeTaskId: taskId,
            note: info.code === 'API_KEY_MISSING' ? 'API setup required' : 'Request failed',
          },
        });
      } finally {
        releaseAbortController(taskId, controller);
      }
    },
    [createAbortController, patchAgentStates, releaseAbortController, updateTask]
  );

  const runLivePlan = useCallback(
    async (taskId: string, prompt: string): Promise<void> => {
      const controller = createAbortController(taskId);
      patchAgentStates({
        'main-assistant': {
          status: 'working',
          activeTaskId: taskId,
          note: 'Planning delegation via Gemini...',
        },
      });

      try {
        const plan = await planTaskApi(prompt, controller.signal);
        if (controller.signal.aborted || cancelledIdsRef.current.has(taskId)) return;

        if (plan.mode === 'single' || plan.subtasks.length === 0) {
          updateTask(taskId, (t) => ({
            ...t,
            rationale: plan.rationale,
          }));
          releaseAbortController(taskId, controller);
          await runLiveSingle(taskId, prompt, 'main-assistant');
          return;
        }

        const subtasks: SubtaskItem[] = plan.subtasks.map((s) => ({
          id: `${taskId}-${s.id}`,
          title: s.title,
          ownerId: s.ownerId,
          contextFocus: s.contextFocus,
          status: 'assigned' as const,
          output: null,
          structured: null,
          error: null,
        }));

        updateTask(taskId, (t) => ({
          ...t,
          status: 'proposed',
          rationale: plan.rationale,
          subtasks,
        }));
        const proposePatch: Partial<Record<AgentId, AgentRuntimeState>> = {
          'main-assistant': {
            status: 'waiting',
            activeTaskId: taskId,
            note: 'Waiting for you to approve team plan',
          },
        };
        for (const sub of subtasks) {
          proposePatch[sub.ownerId] = {
            status: 'assigned',
            activeTaskId: taskId,
            note: 'Proposed for subtask',
          };
        }
        patchAgentStates(proposePatch);
      } catch (err) {
        if (controller.signal.aborted || cancelledIdsRef.current.has(taskId)) return;
        const info = formatApiError(err);
        updateTask(taskId, (t) => ({
          ...t,
          status: 'failed',
          error: info.message,
          errorCode: info.code,
        }));
        patchAgentStates({
          'main-assistant': {
            status: 'failed',
            activeTaskId: taskId,
            note: info.code === 'API_KEY_MISSING' ? 'API setup required' : 'Planning failed',
          },
        });
      } finally {
        releaseAbortController(taskId, controller);
      }
    },
    [createAbortController, patchAgentStates, releaseAbortController, runLiveSingle, updateTask]
  );

  const runLiveSubtasksFromIndex = useCallback(
    async (
      taskId: string,
      prompt: string,
      startingSubtasks: ReadonlyArray<SubtaskItem>,
      startIndex: number
    ): Promise<void> => {
      const controller = createAbortController(taskId);
      let currentSubs = startingSubtasks.map((s, idx) =>
        idx < startIndex
          ? s
          : {
              ...s,
              status: idx === startIndex ? ('working' as const) : ('waiting' as const),
              error: null,
            }
      );

      const initPatch: Partial<Record<AgentId, AgentRuntimeState>> = {
        'main-assistant': {
          status: 'waiting',
          activeTaskId: taskId,
          note: 'Waiting on specialist subtasks',
        },
      };
      currentSubs.forEach((sub, idx) => {
        if (idx < startIndex) {
          initPatch[sub.ownerId] = { status: 'completed', activeTaskId: taskId, note: 'Subtask complete' };
        } else if (idx === startIndex) {
          initPatch[sub.ownerId] = { status: 'working', activeTaskId: taskId, note: 'Calling Gemini API...' };
        } else {
          initPatch[sub.ownerId] = { status: 'waiting', activeTaskId: taskId, note: 'Waiting for turn' };
        }
      });

      updateTask(taskId, (t) => ({
        ...t,
        status: 'running',
        subtasks: currentSubs,
        error: null,
        errorCode: null,
        combinedSummary: null,
        structuredResult: null,
      }));
      patchAgentStates(initPatch);

      try {
        for (let i = startIndex; i < currentSubs.length; i += 1) {
          const target = currentSubs[i];
          if (!target) continue;

          try {
            const res = await executeTaskApi(
              {
                agentId: target.ownerId,
                prompt,
                subtaskTitle: target.title,
                contextFocus: target.contextFocus,
                delegationDepth: 1,
              },
              controller.signal
            );
            if (controller.signal.aborted || cancelledIdsRef.current.has(taskId)) return;

            const structured = toStructuredDeliverable(res);
            currentSubs = currentSubs.map((s, idx) => {
              if (idx === i) {
                return {
                  ...s,
                  status: 'completed' as const,
                  output: res.deliverable,
                  structured,
                  error: null,
                };
              }
              if (idx === i + 1) {
                return { ...s, status: 'working' as const, error: null };
              }
              return s;
            });

            const nextSub = currentSubs[i + 1];
            patchAgentStates({
              [target.ownerId]: {
                status: 'completed',
                activeTaskId: taskId,
                note: 'Subtask complete',
              },
              ...(nextSub
                ? {
                    [nextSub.ownerId]: {
                      status: 'working',
                      activeTaskId: taskId,
                      note: 'Calling Gemini API...',
                    },
                  }
                : {}),
            });
            updateTask(taskId, (t) => ({ ...t, subtasks: currentSubs }));
          } catch (err) {
            if (controller.signal.aborted || cancelledIdsRef.current.has(taskId)) return;
            const info = formatApiError(err);
            currentSubs = currentSubs.map((s, idx) =>
              idx === i ? { ...s, status: 'failed' as const, error: info.message } : s
            );
            updateTask(taskId, (t) => ({
              ...t,
              status: 'failed',
              error: info.message,
              errorCode: info.code,
              subtasks: currentSubs,
            }));
            patchAgentStates({
              [target.ownerId]: {
                status: 'failed',
                activeTaskId: taskId,
                note: 'Subtask failed — retry ready',
              },
              'main-assistant': {
                status: 'waiting',
                activeTaskId: taskId,
                note: 'Paused — waiting for retry',
              },
            });
            return;
          }
        }

        // Synthesize final combined result on Main Assistant
        patchAgentStates({
          'main-assistant': {
            status: 'working',
            activeTaskId: taskId,
            note: 'Synthesizing final result...',
          },
        });

        const synthRes = await synthesizeTaskApi(
          {
            prompt,
            results: currentSubs.map((s) => ({
              ownerId: s.ownerId,
              title: s.title,
              summary: s.structured?.summary ?? s.output ?? '',
              deliverable: s.structured?.deliverable ?? s.output ?? '',
              keyPoints: s.structured?.keyPoints ?? [],
              sources: s.structured?.sources ?? [],
              proposedExternalActions: [],
            })),
          },
          controller.signal
        );
        if (controller.signal.aborted || cancelledIdsRef.current.has(taskId)) return;

        const structured = toStructuredDeliverable(synthRes);
        const actions = toActionProposals(synthRes.proposedExternalActions);
        updateTask(taskId, (t) => ({
          ...t,
          status: 'completed',
          combinedSummary: synthRes.deliverable,
          structuredResult: structured,
          externalActions: actions,
          subtasks: currentSubs,
          error: null,
          errorCode: null,
        }));
        patchAgentStates({
          'main-assistant': {
            status: 'completed',
            activeTaskId: taskId,
            note: 'Combined team result ready',
          },
        });
      } catch (err) {
        if (controller.signal.aborted || cancelledIdsRef.current.has(taskId)) return;
        const info = formatApiError(err);
        updateTask(taskId, (t) => ({
          ...t,
          status: 'failed',
          error: info.message,
          errorCode: info.code,
          subtasks: currentSubs,
        }));
        patchAgentStates({
          'main-assistant': {
            status: 'failed',
            activeTaskId: taskId,
            note: 'Synthesis failed',
          },
        });
      } finally {
        releaseAbortController(taskId, controller);
      }
    },
    [createAbortController, patchAgentStates, releaseAbortController, updateTask]
  );

  // --- SIMULATED DEMO RUNNERS (OPT-IN ONLY) ---
  const runDemoSingle = useCallback(
    (taskId: string, prompt: string, agentId: AgentId, failRun: boolean): void => {
      const agentName = getAgentById(agentId)?.shortLabel ?? agentId;
      updateTask(taskId, (t) => ({
        ...t,
        mode: 'single',
        assignedAgentId: agentId,
        status: 'loading',
        simulateFailure: failRun,
        subtasks: [],
        singleOutput: null,
        combinedSummary: null,
        structuredResult: null,
        externalActions: [],
        error: null,
        errorCode: null,
      }));
      patchAgentStates({
        [agentId]: { status: 'assigned', activeTaskId: taskId, note: 'Queued for simulated demo' },
      });

      scheduleForTask(
        taskId,
        () => {
          updateTask(taskId, (t) => ({ ...t, status: 'running' }));
          patchAgentStates({
            [agentId]: { status: 'working', activeTaskId: taskId, note: 'Working (simulated demo)' },
          });
        },
        350
      );

      scheduleForTask(
        taskId,
        () => {
          if (shouldTriggerFailure(prompt, failRun)) {
            updateTask(taskId, (t) => ({
              ...t,
              status: 'failed',
              error: `Simulated failure for ${agentName}: demo error triggered. Click Retry task to re-run cleanly.`,
              errorCode: 'DEMO_FAILURE',
            }));
            patchAgentStates({
              [agentId]: { status: 'failed', activeTaskId: taskId, note: 'Simulated failure — retry ready' },
            });
            return;
          }

          const output = generateSingleAgentOutput(agentId, prompt);
          const needsApproval = /\b(send|email|publish|post|deploy|message)\b/i.test(prompt);
          const externalActions: ReadonlyArray<ExternalActionProposal> = needsApproval
            ? [
                {
                  id: `${taskId}-demo-act-1`,
                  kind: /\b(publish|post)\b/i.test(prompt) ? 'publish' : 'send_message',
                  description: `[Simulated proposal] Review and approve before sending or publishing output for "${prompt.slice(0, 60)}".`,
                  requiresApproval: true,
                  approvalStatus: 'pending',
                  executed: false,
                },
              ]
            : [];

          updateTask(taskId, (t) => ({
            ...t,
            status: 'completed',
            singleOutput: output,
            externalActions,
            error: null,
            errorCode: null,
          }));
          patchAgentStates({
            [agentId]: { status: 'completed', activeTaskId: taskId, note: 'Finished simulated demo' },
          });
        },
        1300
      );
    },
    [patchAgentStates, scheduleForTask, updateTask]
  );

  const runDemoSubtasksFromIndex = useCallback(
    (
      taskId: string,
      prompt: string,
      startingSubtasks: ReadonlyArray<SubtaskItem>,
      startIndex: number,
      failRun: boolean
    ): void => {
      let currentSubs = startingSubtasks.map((s, idx) =>
        idx < startIndex
          ? s
          : {
              ...s,
              status: idx === startIndex ? ('working' as const) : ('waiting' as const),
              error: null,
            }
      );

      const initialPatch: Partial<Record<AgentId, AgentRuntimeState>> = {
        'main-assistant': {
          status: 'waiting',
          activeTaskId: taskId,
          note: 'Waiting on specialist subtasks',
        },
      };
      currentSubs.forEach((sub, idx) => {
        if (idx < startIndex) {
          initialPatch[sub.ownerId] = { status: 'completed', activeTaskId: taskId, note: 'Subtask complete' };
        } else if (idx === startIndex) {
          initialPatch[sub.ownerId] = { status: 'working', activeTaskId: taskId, note: 'Working (simulated demo)' };
        } else {
          initialPatch[sub.ownerId] = { status: 'waiting', activeTaskId: taskId, note: 'Waiting for turn' };
        }
      });

      updateTask(taskId, (t) => ({
        ...t,
        status: 'running',
        simulateFailure: failRun,
        error: null,
        errorCode: null,
        combinedSummary: null,
        subtasks: currentSubs,
      }));
      patchAgentStates(initialPatch);

      const failIndex = shouldTriggerFailure(prompt, failRun)
        ? Math.min(1, currentSubs.length - 1)
        : -1;

      const step = (idx: number): void => {
        scheduleForTask(
          taskId,
          () => {
            const target = currentSubs[idx];
            if (!target) return;

            if (idx === failIndex) {
              const ownerName = getAgentById(target.ownerId)?.name ?? target.ownerId;
              const errText = `Simulated failure in ${ownerName}'s subtask. Click Retry task to resume and combine results.`;
              currentSubs = currentSubs.map((s, i) =>
                i === idx ? { ...s, status: 'failed' as const, error: errText } : s
              );
              updateTask(taskId, (t) => ({
                ...t,
                status: 'failed',
                error: errText,
                errorCode: 'DEMO_FAILURE',
                subtasks: currentSubs,
              }));
              patchAgentStates({
                [target.ownerId]: { status: 'failed', activeTaskId: taskId, note: 'Subtask failed — retry ready' },
                'main-assistant': { status: 'waiting', activeTaskId: taskId, note: 'Paused — waiting for retry' },
              });
              return;
            }

            const output = generateSubtaskOutput(target.ownerId, target.title, prompt);
            const nextIdx = idx + 1;
            currentSubs = currentSubs.map((s, i) => {
              if (i === idx) return { ...s, status: 'completed' as const, output, error: null };
              if (i === nextIdx) return { ...s, status: 'working' as const, error: null };
              return s;
            });

            const stepPatch: Partial<Record<AgentId, AgentRuntimeState>> = {
              [target.ownerId]: { status: 'completed', activeTaskId: taskId, note: 'Subtask complete' },
            };
            const nextSub = currentSubs[nextIdx];
            if (nextSub) {
              stepPatch[nextSub.ownerId] = { status: 'working', activeTaskId: taskId, note: 'Working (simulated demo)' };
              updateTask(taskId, (t) => ({ ...t, subtasks: currentSubs }));
              patchAgentStates(stepPatch);
              step(nextIdx);
              return;
            }

            stepPatch['main-assistant'] = {
              status: 'working',
              activeTaskId: taskId,
              note: 'Combining specialist results',
            };
            updateTask(taskId, (t) => ({ ...t, subtasks: currentSubs }));
            patchAgentStates(stepPatch);

            scheduleForTask(
              taskId,
              () => {
                const combinedSummary = generateCombinedSummary(prompt, currentSubs);
                updateTask(taskId, (t) => ({
                  ...t,
                  status: 'completed',
                  combinedSummary,
                  subtasks: currentSubs,
                  error: null,
                  errorCode: null,
                }));
                patchAgentStates({
                  'main-assistant': {
                    status: 'completed',
                    activeTaskId: taskId,
                    note: 'Combined demo result ready',
                  },
                });
              },
              380
            );
          },
          780
        );
      };

      step(startIndex);
    },
    [patchAgentStates, scheduleForTask, updateTask]
  );

  const submitTask = useCallback(
    ({ prompt, assignedAgentId, mode, simulateFailure }: SubmitTaskInput): void => {
      const trimmed = prompt.trim();
      if (!trimmed) return;

      const taskId = createTaskId();
      cancelledIdsRef.current.delete(taskId);
      const useTeamProposal = assignedAgentId === 'main-assistant' && mode === 'multi';
      const newTask: WorkflowTask = {
        id: taskId,
        prompt: trimmed,
        createdAt: Date.now(),
        mode: useTeamProposal ? 'multi' : 'single',
        executionMode,
        assignedAgentId,
        status: 'loading',
        simulateFailure: executionMode === 'demo' ? simulateFailure : false,
        isSimulated: executionMode === 'demo',
        rationale: null,
        subtasks: [],
        singleOutput: null,
        combinedSummary: null,
        structuredResult: null,
        externalActions: [],
        error: null,
        errorCode: null,
      };

      setTasks((prev) => [newTask, ...prev]);
      setActiveTaskId(taskId);
      setSelectedAgentId(assignedAgentId);

      if (executionMode === 'live') {
        if (useTeamProposal) {
          void runLivePlan(taskId, trimmed);
        } else {
          void runLiveSingle(taskId, trimmed, assignedAgentId);
        }
        return;
      }

      if (useTeamProposal) {
        patchAgentStates({
          'main-assistant': {
            status: 'working',
            activeTaskId: taskId,
            note: 'Drafting subtask breakdown (demo)',
          },
        });
        scheduleForTask(
          taskId,
          () => {
            const proposed = proposeSubtasksForPrompt(trimmed, taskId);
            updateTask(taskId, (t) => ({ ...t, status: 'proposed', subtasks: proposed }));
            const proposePatch: Partial<Record<AgentId, AgentRuntimeState>> = {
              'main-assistant': {
                status: 'waiting',
                activeTaskId: taskId,
                note: 'Waiting for you to approve team plan',
              },
            };
            for (const sub of proposed) {
              proposePatch[sub.ownerId] = {
                status: 'assigned',
                activeTaskId: taskId,
                note: 'Proposed for subtask',
              };
            }
            patchAgentStates(proposePatch);
          },
          380
        );
        return;
      }

      runDemoSingle(taskId, trimmed, assignedAgentId, simulateFailure);
    },
    [
      executionMode,
      patchAgentStates,
      runDemoSingle,
      runLivePlan,
      runLiveSingle,
      scheduleForTask,
      updateTask,
    ]
  );

  const reassignSubtaskOwner = useCallback(
    (taskId: string, subtaskId: string, newOwnerId: AgentId): void => {
      const targetTask = tasksRef.current.find((t) => t.id === taskId);
      if (!targetTask || targetTask.status !== 'proposed') return;

      const oldSub = targetTask.subtasks.find((s) => s.id === subtaskId);
      if (!oldSub || oldSub.ownerId === newOwnerId) return;

      const updatedSubs = targetTask.subtasks.map((s) =>
        s.id === subtaskId ? { ...s, ownerId: newOwnerId } : s
      );
      updateTask(taskId, (t) => ({ ...t, subtasks: updatedSubs }));

      const oldStillUsed = updatedSubs.some((s) => s.ownerId === oldSub.ownerId);
      const patch: Partial<Record<AgentId, AgentRuntimeState>> = {
        [newOwnerId]: { status: 'assigned', activeTaskId: taskId, note: 'Proposed for subtask' },
      };
      if (!oldStillUsed) {
        patch[oldSub.ownerId] = { status: 'idle', activeTaskId: null, note: 'Ready for a task' };
      }
      patchAgentStates(patch);
    },
    [patchAgentStates, updateTask]
  );

  const approveAndRunTeam = useCallback(
    (taskId: string): void => {
      const task = tasksRef.current.find((t) => t.id === taskId);
      if (!task || task.status !== 'proposed' || task.subtasks.length === 0) return;

      if (task.executionMode === 'live') {
        void runLiveSubtasksFromIndex(taskId, task.prompt, task.subtasks, 0);
        return;
      }
      runDemoSubtasksFromIndex(taskId, task.prompt, task.subtasks, 0, task.simulateFailure);
    },
    [runDemoSubtasksFromIndex, runLiveSubtasksFromIndex]
  );

  const runProposedSolo = useCallback(
    (taskId: string): void => {
      const task = tasksRef.current.find((t) => t.id === taskId);
      if (!task || task.status !== 'proposed') return;

      const resetPatch: Partial<Record<AgentId, AgentRuntimeState>> = {};
      for (const sub of task.subtasks) {
        resetPatch[sub.ownerId] = { status: 'idle', activeTaskId: null, note: 'Ready for a task' };
      }
      patchAgentStates(resetPatch);
      setSelectedAgentId('main-assistant');

      if (task.executionMode === 'live') {
        void runLiveSingle(taskId, task.prompt, 'main-assistant');
        return;
      }
      runDemoSingle(taskId, task.prompt, 'main-assistant', task.simulateFailure);
    },
    [patchAgentStates, runDemoSingle, runLiveSingle]
  );

  const cancelTask = useCallback(
    (taskId: string): void => {
      const task = tasksRef.current.find((t) => t.id === taskId);
      if (
        !task ||
        (task.status !== 'loading' && task.status !== 'proposed' && task.status !== 'running')
      ) {
        return;
      }

      cancelledIdsRef.current.add(taskId);
      clearTaskTimers(taskId);
      abortControllersRef.current.get(taskId)?.abort();
      abortControllersRef.current.delete(taskId);

      updateTask(taskId, (t) => ({
        ...t,
        status: 'cancelled',
        error: 'Cancelled by user.',
        errorCode: 'CANCELLED',
        subtasks: t.subtasks.map((s) =>
          s.status === 'working' || s.status === 'assigned' || s.status === 'waiting'
            ? { ...s, status: 'idle' as const }
            : s
        ),
      }));

      setAgentStates((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next) as AgentId[]) {
          if (next[key].activeTaskId === taskId) {
            next[key] = { status: 'idle', activeTaskId: null, note: 'Cancelled — ready for a task' };
          }
        }
        return next;
      });
    },
    [clearTaskTimers, updateTask]
  );

  const decideExternalAction = useCallback(
    (
      taskId: string,
      actionId: string,
      decision: Exclude<ExternalActionApprovalStatus, 'pending'>
    ): void => {
      updateTask(taskId, (t) => ({
        ...t,
        externalActions: t.externalActions.map((act) =>
          act.id === actionId ? { ...act, approvalStatus: decision, executed: false } : act
        ),
      }));
    },
    [updateTask]
  );

  const retryTask = useCallback(
    (taskId: string): void => {
      const task = tasksRef.current.find((t) => t.id === taskId);
      if (!task || (task.status !== 'failed' && task.status !== 'cancelled')) return;

      cancelledIdsRef.current.delete(taskId);
      if (task.executionMode === 'live') {
        if (task.mode === 'multi' && task.subtasks.length > 0) {
          const firstIncomplete = task.subtasks.findIndex((s) => s.status !== 'completed');
          void runLiveSubtasksFromIndex(
            taskId,
            task.prompt,
            task.subtasks,
            firstIncomplete >= 0 ? firstIncomplete : 0
          );
          return;
        }
        if (task.mode === 'multi') {
          void runLivePlan(taskId, task.prompt);
          return;
        }
        void runLiveSingle(taskId, task.prompt, task.assignedAgentId);
        return;
      }

      if (task.mode === 'multi' && task.subtasks.length > 0) {
        const firstIncomplete = task.subtasks.findIndex((s) => s.status !== 'completed');
        runDemoSubtasksFromIndex(
          taskId,
          task.prompt,
          task.subtasks,
          firstIncomplete >= 0 ? firstIncomplete : 0,
          false
        );
        return;
      }
      runDemoSingle(taskId, task.prompt, task.assignedAgentId, false);
    },
    [runDemoSingle, runDemoSubtasksFromIndex, runLivePlan, runLiveSingle, runLiveSubtasksFromIndex]
  );

  const selectTask = useCallback((taskId: string): void => {
    const task = tasksRef.current.find((t) => t.id === taskId);
    if (!task) return;
    setActiveTaskId(taskId);
    setSelectedAgentId(task.assignedAgentId);
  }, []);

  const clearHistory = useCallback((): void => {
    for (const [, set] of timersRef.current) {
      for (const id of set) window.clearTimeout(id);
    }
    timersRef.current.clear();
    for (const [, controller] of abortControllersRef.current) {
      controller.abort();
    }
    abortControllersRef.current.clear();
    cancelledIdsRef.current.clear();
    setTasks([]);
    setActiveTaskId(null);
    setAgentStates(createInitialAgentStates());
    setSelectedAgentId('main-assistant');
    clearPersistedWorkspace();
  }, []);

  const activeTask = tasks.find((t) => t.id === activeTaskId) ?? null;

  return {
    executionMode,
    backendHealth,
    backendStatus,
    backendMessage,
    selectedAgentId,
    activeTaskId,
    activeTask,
    tasks,
    agentStates,
    setExecutionMode,
    refreshHealth,
    selectAgent,
    returnToMainAssistant,
    submitTask,
    reassignSubtaskOwner,
    approveAndRunTeam,
    runProposedSolo,
    cancelTask,
    decideExternalAction,
    retryTask,
    selectTask,
    clearHistory,
  };
}
