import { getAgentById, type AgentId } from '../agents/agentRegistry';
import type { SubtaskItem } from './taskTypes';

export const SIMULATION_DISCLOSURE =
  'Simulated workflow preview — runs locally in your browser without a live AI API.';

const ROLE_KEYWORDS: ReadonlyArray<{
  readonly id: AgentId;
  readonly pattern: RegExp;
  readonly subtaskTitle: (topic: string) => string;
}> = [
  {
    id: 'research',
    pattern: /\b(research|market|pricing|source|compare|competitor|study|discover)\b/i,
    subtaskTitle: (topic) => `Gather key facts and context for "${topic}"`,
  },
  {
    id: 'coding',
    pattern: /\b(code|coding|build|app|api|bug|debug|latency|feature|script|engineer)\b/i,
    subtaskTitle: (topic) => `Draft implementation plan for "${topic}"`,
  },
  {
    id: 'analytics',
    pattern: /\b(analytics|data|metric|chart|numbers|forecast|pricing|measure|kpi|report)\b/i,
    subtaskTitle: (topic) => `Define metrics and checks for "${topic}"`,
  },
  {
    id: 'design',
    pattern: /\b(design|ui|ux|layout|visual|brand|palette|teaser|prototype|style)\b/i,
    subtaskTitle: (topic) => `Sketch layout and visual direction for "${topic}"`,
  },
  {
    id: 'writing',
    pattern: /\b(write|writing|copy|blog|doc|docs|story|email|announcement|teaser|launch)\b/i,
    subtaskTitle: (topic) => `Draft clear messaging and outline for "${topic}"`,
  },
  {
    id: 'automation',
    pattern: /\b(automate|automation|workflow|pipeline|schedule|trigger|sync|cron|deploy)\b/i,
    subtaskTitle: (topic) => `Outline repeatable handoff steps for "${topic}"`,
  },
];

function summarizeTopic(prompt: string): string {
  const cleaned = prompt.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= 44) {
    return cleaned;
  }
  return `${cleaned.slice(0, 41).trimEnd()}...`;
}

export function shouldTriggerFailure(prompt: string, explicitToggle: boolean): boolean {
  if (explicitToggle) {
    return true;
  }
  return /\b(fail|error|broken)\b/i.test(prompt);
}

/**
 * Deterministically proposes 3 distinct specialist subtasks matched to keywords
 * in the user's prompt. Runs locally with zero external API calls.
 */
export function proposeSubtasksForPrompt(
  prompt: string,
  taskId: string
): ReadonlyArray<SubtaskItem> {
  const topic = summarizeTopic(prompt);
  const picked: AgentId[] = [];

  for (const rule of ROLE_KEYWORDS) {
    if (rule.pattern.test(prompt) && !picked.includes(rule.id)) {
      picked.push(rule.id);
      if (picked.length === 3) {
        break;
      }
    }
  }

  const fallbacks: ReadonlyArray<AgentId> = ['research', 'coding', 'analytics', 'writing'];
  for (const id of fallbacks) {
    if (picked.length >= 3) {
      break;
    }
    if (!picked.includes(id)) {
      picked.push(id);
    }
  }

  return picked.map((ownerId, index) => {
    const rule = ROLE_KEYWORDS.find((r) => r.id === ownerId);
    const title = rule ? rule.subtaskTitle(topic) : `Handle part ${index + 1} for "${topic}"`;
    return {
      id: `${taskId}-sub-${index + 1}`,
      title,
      ownerId,
      status: 'assigned' as const,
      output: null,
      error: null,
    };
  });
}

export function generateSubtaskOutput(
  ownerId: AgentId,
  subtaskTitle: string,
  prompt: string
): string {
  const topic = summarizeTopic(prompt);
  switch (ownerId) {
    case 'research':
      return `[Simulated] Compiled 3 reference points, assumptions, and open questions for "${topic}". Ready for handoff.`;
    case 'coding':
      return `[Simulated] Scoped module boundaries, edge cases, and a test checklist for "${topic}". No external code was modified.`;
    case 'analytics':
      return `[Simulated] Listed primary tracking events, baseline questions, and review signals for "${topic}".`;
    case 'design':
      return `[Simulated] Outlined hierarchy, spacing tokens, and accessible contrast checks for "${topic}".`;
    case 'writing':
      return `[Simulated] Prepared a concise headline, summary paragraph, and clear call-to-action draft for "${topic}".`;
    case 'automation':
      return `[Simulated] Mapped trigger steps, retry guards, and status handoffs for "${topic}".`;
    default:
      return `[Simulated] Completed "${subtaskTitle}" and returned notes to Main Assistant.`;
  }
}

export function generateSingleAgentOutput(agentId: AgentId, prompt: string): string {
  const name = getAgentById(agentId)?.name ?? 'Main Assistant';
  const topic = summarizeTopic(prompt);
  return `[Simulated demo output from ${name}] Reviewed "${topic}" locally and prepared a structured draft covering goals, next actions, and open checks. Connect a real backend or AI API later to replace this preview.`;
}

export function generateCombinedSummary(
  prompt: string,
  subtasks: ReadonlyArray<SubtaskItem>
): string {
  const topic = summarizeTopic(prompt);
  const contributors = subtasks
    .map((sub) => getAgentById(sub.ownerId)?.shortLabel ?? sub.ownerId)
    .join(', ');
  return `[Simulated combined result] Merged ${subtasks.length} completed contributions (${contributors}) for "${topic}" into one aligned demo plan ready for review.`;
}
