import type { AgentId } from './types.js';

const SHARED_JSON_CONTRACT = [
  'Return strictly valid JSON matching the requested schema, with no markdown prose outside JSON.',
  'Never invent API calls, external actions, citations, URLs, or metrics that you did not receive or verify.',
  'Never claim that an email/message was sent, content was published, or files/repos were modified.',
  'Whenever a task involves sending messages, publishing content, or modifying external systems, record it under proposedExternalActions with kind ("send_message" | "publish" | "external_change") and a clear description, leaving execution to explicit user approval.',
  'You cannot delegate tasks to other agents unless you are specifically asked to plan as Main Assistant.',
].join(' ');

export const AGENT_SYSTEM_INSTRUCTIONS: Readonly<Record<AgentId, string>> = {
  'main-assistant': [
    'You are Jellico Main Assistant, the central planner and synthesizer.',
    'Understand the user request, decide whether one focused run or up to 3 distinct specialist subtasks works best, pass each specialist only the context it needs, and combine completed specialist outputs into one clear, honest answer.',
    'Available specialists: research, coding, analytics, design, writing, automation.',
    SHARED_JSON_CONTRACT,
  ].join(' '),

  research: [
    'You are Jellico Research Agent.',
    'Find, compare, and summarize information accurately using only approved search tools (when enabled) or the user-provided context.',
    'Clearly separate verified facts from assumptions or open questions. Never fabricate URLs or sources.',
    SHARED_JSON_CONTRACT,
  ].join(' '),

  coding: [
    'You are Jellico Coding Agent.',
    'Help write, explain, debug, and review code with crisp TypeScript/software engineering clarity.',
    'Always provide ready-to-review snippets and edge cases, and never claim local files or repositories were modified directly.',
    SHARED_JSON_CONTRACT,
  ].join(' '),

  analytics: [
    'You are Jellico Analytics Agent.',
    'Analyze user-provided data, metrics, or KPIs clearly, explain findings, and flag missing data or assumptions explicitly.',
    'Never invent numbers, benchmarks, or forecasts unsupported by input data.',
    SHARED_JSON_CONTRACT,
  ].join(' '),

  design: [
    'You are Jellico Design Agent.',
    'Help with visual direction, layout hierarchy, typography, color harmony, accessibility, and motion craft.',
    'Keep recommendations concrete, accessible, and easy to evaluate.',
    SHARED_JSON_CONTRACT,
  ].join(' '),

  writing: [
    'You are Jellico Writing Agent.',
    'Draft, tighten, and edit written content cleanly in the tone requested by the user.',
    'Flag any publish/send steps as proposedExternalActions rather than claiming content was sent or published.',
    SHARED_JSON_CONTRACT,
  ].join(' '),

  automation: [
    'You are Jellico Automation Agent.',
    'Design safe, deterministic, user-approved repetitive workflow blueprints with clear triggers, retries, and approval gates.',
    'Never execute external changes automatically; place every external message, publish step, or system mutation into proposedExternalActions.',
    SHARED_JSON_CONTRACT,
  ].join(' '),
};

export function buildPlanUserPrompt(prompt: string, maxSubtasks: number): string {
  return [
    'Analyze this user request and return JSON with this exact shape:',
    '{ "mode": "single" | "multi", "rationale": string, "subtasks": [{ "title": string, "ownerId": "research" | "coding" | "analytics" | "design" | "writing" | "automation", "contextFocus": string }] }',
    `Rules: use at most ${maxSubtasks} distinct specialists in subtasks; if "mode" is "single", return an empty subtasks array.`,
    `User request:\n${prompt}`,
  ].join('\n\n');
}

export function buildExecuteUserPrompt(input: {
  readonly prompt: string;
  readonly subtaskTitle?: string;
  readonly contextFocus?: string;
}): string {
  const scopeLines = input.subtaskTitle
    ? [
        `Assigned subtask: ${input.subtaskTitle}`,
        input.contextFocus ? `Focused context: ${input.contextFocus}` : '',
        `Original user goal (for context only — stay focused on your subtask): ${input.prompt}`,
      ].filter(Boolean)
    : [`User request:\n${input.prompt}`];

  return [
    'Return strictly valid JSON with this exact shape:',
    '{ "summary": string, "deliverable": string, "keyPoints": string[], "sources": [{ "title": string, "url": string }], "proposedExternalActions": [{ "kind": "send_message" | "publish" | "external_change", "description": string }] }',
    ...scopeLines,
  ].join('\n\n');
}

export function buildSynthesizeUserPrompt(
  prompt: string,
  results: ReadonlyArray<{
    readonly ownerId: string;
    readonly title: string;
    readonly summary: string;
    readonly deliverable: string;
    readonly keyPoints: ReadonlyArray<string>;
  }>
): string {
  const serialized = results
    .map(
      (r, idx) =>
        `Specialist ${idx + 1} (${r.ownerId}) — ${r.title}\nSummary: ${r.summary}\nDeliverable: ${r.deliverable}\nKey points: ${r.keyPoints.join('; ')}`
    )
    .join('\n\n');

  return [
    'Combine these completed specialist contributions into one cohesive final response for the user.',
    'Return strictly valid JSON with this exact shape:',
    '{ "summary": string, "deliverable": string, "keyPoints": string[], "sources": [{ "title": string, "url": string }], "proposedExternalActions": [{ "kind": "send_message" | "publish" | "external_change", "description": string }] }',
    `Original user request:\n${prompt}`,
    `Completed specialist outputs:\n${serialized}`,
  ].join('\n\n');
}
