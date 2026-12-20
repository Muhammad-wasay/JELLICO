import { useCallback, useEffect, useRef, useState } from 'react';
import { getAgentById, type AgentId } from '../agents/agentRegistry';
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
  type SubtaskItem,
  type TaskMode,
  type WorkflowTask,
} from './taskTypes';
import {
  clearPersistedWorkspace,
  loadPersistedWorkspace,
  savePersistedWorkspace,
} from './workspaceStorage';

export interface SubmitTaskInput {
  readonly prompt: string;
  readonly assignedAgentId: AgentId;
  readonly mode: TaskMode;
  readonly simulateFailure: boolean;
}

export interface WorkspaceController {
  readonly selectedAgentId: AgentId;
  readonly activeTaskId: string | null;
  readonly activeTask: WorkflowTask | null;
  readonly tasks: ReadonlyArray<WorkflowTask>;
  readonly agentStates: Record<AgentId, AgentRuntimeState>;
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
  readonly retryTask: (taskId: string) => void;
  readonly selectTask: (taskId: string) => void;
  readonly clearHistory: () => void;
}

function createTaskId(): string {
  return `task-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

export function useWorkspaceController(): WorkspaceController {
  const initialRef = useRef<ReturnType<typeof loadPersistedWorkspace> | undefined>(undefined);
  if (initialRef.current === undefined) {
    initialRef.current = loadPersistedWorkspace();
  }
  const initial = initialRef.current;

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

  const timersRef = useRef<Set<number>>(new Set());
  const tasksRef = useRef<ReadonlyArray<WorkflowTask>>(tasks);
  tasksRef.current = tasks;

  const clearAllTimers = useCallback((): void => {
    for (const timerId of timersRef.current) {
      window.clearTimeout(timerId);
    }
    timersRef.current.clear();
  }, []);

  const schedule = useCallback((fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
  }, []);

  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, [clearAllTimers]);

  // Persist workspace state locally on every update.
  useEffect(() => {
    savePersistedWorkspace({
      version: 1,
      selectedAgentId,
      activeTaskId,
      tasks,
      agentStates,
    });
  }, [selectedAgentId, activeTaskId, tasks, agentStates]);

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

  const runSingleSimulation = useCallback(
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
        error: null,
      }));
      patchAgentStates({
        [agentId]: {
          status: 'assigned',
          activeTaskId: taskId,
          note: 'Queued for simulated run',
        },
      });

      schedule(() => {
        updateTask(taskId, (t) => ({ ...t, status: 'running' }));
        patchAgentStates({
          [agentId]: {
            status: 'working',
            activeTaskId: taskId,
            note: 'Working on simulated task',
          },
        });
      }, 350);

      schedule(() => {
        if (shouldTriggerFailure(prompt, failRun)) {
          const errorMsg = `Simulated failure for ${agentName}: demo error triggered. Click Retry task to re-run cleanly.`;
          updateTask(taskId, (t) => ({
            ...t,
            status: 'failed',
            error: errorMsg,
          }));
          patchAgentStates({
            [agentId]: {
              status: 'failed',
              activeTaskId: taskId,
              note: 'Simulated failure — retry ready',
            },
          });
          return;
        }

        const output = generateSingleAgentOutput(agentId, prompt);
        updateTask(taskId, (t) => ({
          ...t,
          status: 'completed',
          singleOutput: output,
          error: null,
        }));
        patchAgentStates({
          [agentId]: {
            status: 'completed',
            activeTaskId: taskId,
            note: 'Finished simulated result',
          },
        });
      }, 1300);
    },
    [patchAgentStates, schedule, updateTask]
  );

  const runSubtasksFromIndex = useCallback(
    (
      taskId: string,
      prompt: string,
      startingSubtasks: ReadonlyArray<SubtaskItem>,
      startIndex: number,
      failRun: boolean
    ): void => {
      let currentSubs = startingSubtasks.map((s, idx) => {
        if (idx < startIndex) return s;
        return {
          ...s,
          status: idx === startIndex ? ('working' as const) : ('waiting' as const),
          error: null,
        };
      });

      const initialPatch: Partial<Record<AgentId, AgentRuntimeState>> = {
        'main-assistant': {
          status: 'waiting',
          activeTaskId: taskId,
          note: 'Waiting on specialist subtasks',
        },
      };
      currentSubs.forEach((sub, idx) => {
        if (idx < startIndex) {
          initialPatch[sub.ownerId] = {
            status: 'completed',
            activeTaskId: taskId,
            note: 'Subtask complete',
          };
        } else if (idx === startIndex) {
          initialPatch[sub.ownerId] = {
            status: 'working',
            activeTaskId: taskId,
            note: 'Working on subtask',
          };
        } else {
          initialPatch[sub.ownerId] = {
            status: 'waiting',
            activeTaskId: taskId,
            note: 'Waiting for turn',
          };
        }
      });

      updateTask(taskId, (t) => ({
        ...t,
        status: 'running',
        simulateFailure: failRun,
        error: null,
        combinedSummary: null,
        subtasks: currentSubs,
      }));
      patchAgentStates(initialPatch);

      const failIndex = shouldTriggerFailure(prompt, failRun)
        ? Math.min(1, currentSubs.length - 1)
        : -1;

      const stepStep = (idx: number): void => {
        schedule(() => {
          const target = currentSubs[idx];
          if (!target) {
            return;
          }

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

          const output = generateSubtaskOutput(target.ownerId, target.title, prompt);
          const nextIdx = idx + 1;
          currentSubs = currentSubs.map((s, i) => {
            if (i === idx) {
              return { ...s, status: 'completed' as const, output, error: null };
            }
            if (i === nextIdx) {
              return { ...s, status: 'working' as const, error: null };
            }
            return s;
          });

          const stepPatch: Partial<Record<AgentId, AgentRuntimeState>> = {
            [target.ownerId]: {
              status: 'completed',
              activeTaskId: taskId,
              note: 'Subtask complete',
            },
          };

          const nextSub = currentSubs[nextIdx];
          if (nextSub) {
            stepPatch[nextSub.ownerId] = {
              status: 'working',
              activeTaskId: taskId,
              note: 'Working on subtask',
            };
            updateTask(taskId, (t) => ({ ...t, subtasks: currentSubs }));
            patchAgentStates(stepPatch);
            stepStep(nextIdx);
            return;
          }

          // All subtasks done -> Main Assistant merges results.
          stepPatch['main-assistant'] = {
            status: 'working',
            activeTaskId: taskId,
            note: 'Combining specialist results',
          };
          updateTask(taskId, (t) => ({ ...t, subtasks: currentSubs }));
          patchAgentStates(stepPatch);

          schedule(() => {
            const combinedSummary = generateCombinedSummary(prompt, currentSubs);
            updateTask(taskId, (t) => ({
              ...t,
              status: 'completed',
              combinedSummary,
              error: null,
              subtasks: currentSubs,
            }));
            patchAgentStates({
              'main-assistant': {
                status: 'completed',
                activeTaskId: taskId,
                note: 'Combined team result ready',
              },
            });
          }, 380);
        }, 800);
      };

      stepStep(startIndex);
    },
    [patchAgentStates, schedule, updateTask]
  );

  const selectAgent = useCallback((agentId: AgentId): void => {
    setSelectedAgentId(agentId);
  }, []);

  const returnToMainAssistant = useCallback((): void => {
    setSelectedAgentId('main-assistant');
  }, []);

  const submitTask = useCallback(
    ({ prompt, assignedAgentId, mode, simulateFailure }: SubmitTaskInput): void => {
      const trimmed = prompt.trim();
      if (!trimmed) {
        return;
      }

      const taskId = createTaskId();
      const useTeamProposal = assignedAgentId === 'main-assistant' && mode === 'multi';
      const newTask: WorkflowTask = {
        id: taskId,
        prompt: trimmed,
        createdAt: Date.now(),
        mode: useTeamProposal ? 'multi' : 'single',
        assignedAgentId,
        status: 'loading',
        simulateFailure,
        isSimulated: true,
        subtasks: [],
        singleOutput: null,
        combinedSummary: null,
        error: null,
      };

      setTasks((prev) => [newTask, ...prev]);
      setActiveTaskId(taskId);
      setSelectedAgentId(assignedAgentId);

      if (useTeamProposal) {
        patchAgentStates({
          'main-assistant': {
            status: 'working',
            activeTaskId: taskId,
            note: 'Drafting subtask breakdown (simulated)',
          },
        });

        schedule(() => {
          const proposed = proposeSubtasksForPrompt(trimmed, taskId);
          updateTask(taskId, (t) => ({
            ...t,
            status: 'proposed',
            subtasks: proposed,
          }));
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
        }, 380);
        return;
      }

      runSingleSimulation(taskId, trimmed, assignedAgentId, simulateFailure);
    },
    [patchAgentStates, runSingleSimulation, schedule, updateTask]
  );

  const reassignSubtaskOwner = useCallback(
    (taskId: string, subtaskId: string, newOwnerId: AgentId): void => {
      const targetTask = tasksRef.current.find((t) => t.id === taskId);
      if (!targetTask || targetTask.status !== 'proposed') {
        return;
      }

      const oldSub = targetTask.subtasks.find((s) => s.id === subtaskId);
      if (!oldSub || oldSub.ownerId === newOwnerId) {
        return;
      }

      const updatedSubs = targetTask.subtasks.map((s) =>
        s.id === subtaskId ? { ...s, ownerId: newOwnerId } : s
      );
      updateTask(taskId, (t) => ({ ...t, subtasks: updatedSubs }));

      const oldStillUsed = updatedSubs.some((s) => s.ownerId === oldSub.ownerId);
      const patch: Partial<Record<AgentId, AgentRuntimeState>> = {
        [newOwnerId]: {
          status: 'assigned',
          activeTaskId: taskId,
          note: 'Proposed for subtask',
        },
      };
      if (!oldStillUsed) {
        patch[oldSub.ownerId] = {
          status: 'idle',
          activeTaskId: null,
          note: 'Ready for a task',
        };
      }
      patchAgentStates(patch);
    },
    [patchAgentStates, updateTask]
  );

  const approveAndRunTeam = useCallback(
    (taskId: string): void => {
      const task = tasksRef.current.find((t) => t.id === taskId);
      if (!task || task.status !== 'proposed' || task.subtasks.length === 0) {
        return;
      }
      runSubtasksFromIndex(taskId, task.prompt, task.subtasks, 0, task.simulateFailure);
    },
    [runSubtasksFromIndex]
  );

  const runProposedSolo = useCallback(
    (taskId: string): void => {
      const task = tasksRef.current.find((t) => t.id === taskId);
      if (!task || task.status !== 'proposed') {
        return;
      }
      const resetPatch: Partial<Record<AgentId, AgentRuntimeState>> = {};
      for (const sub of task.subtasks) {
        resetPatch[sub.ownerId] = {
          status: 'idle',
          activeTaskId: null,
          note: 'Ready for a task',
        };
      }
      patchAgentStates(resetPatch);
      setSelectedAgentId('main-assistant');
      runSingleSimulation(taskId, task.prompt, 'main-assistant', task.simulateFailure);
    },
    [patchAgentStates, runSingleSimulation]
  );

  const retryTask = useCallback(
    (taskId: string): void => {
      const task = tasksRef.current.find((t) => t.id === taskId);
      if (!task || task.status !== 'failed') {
        return;
      }
      if (task.mode === 'multi' && task.subtasks.length > 0) {
        const firstIncomplete = task.subtasks.findIndex((s) => s.status !== 'completed');
        runSubtasksFromIndex(
          taskId,
          task.prompt,
          task.subtasks,
          firstIncomplete >= 0 ? firstIncomplete : 0,
          false
        );
        return;
      }
      runSingleSimulation(taskId, task.prompt, task.assignedAgentId, false);
    },
    [runSingleSimulation, runSubtasksFromIndex]
  );

  const selectTask = useCallback((taskId: string): void => {
    const task = tasksRef.current.find((t) => t.id === taskId);
    if (!task) {
      return;
    }
    setActiveTaskId(taskId);
    setSelectedAgentId(task.assignedAgentId);
  }, []);

  const clearHistory = useCallback((): void => {
    clearAllTimers();
    setTasks([]);
    setActiveTaskId(null);
    setAgentStates(createInitialAgentStates());
    setSelectedAgentId('main-assistant');
    clearPersistedWorkspace();
  }, [clearAllTimers]);

  const activeTask = tasks.find((t) => t.id === activeTaskId) ?? null;

  return {
    selectedAgentId,
    activeTaskId,
    activeTask,
    tasks,
    agentStates,
    selectAgent,
    returnToMainAssistant,
    submitTask,
    reassignSubtaskOwner,
    approveAndRunTeam,
    runProposedSolo,
    retryTask,
    selectTask,
    clearHistory,
  };
}
