import { describe, expect, it, jest } from '@jest/globals';
import {
  WorkflowOrchestrator,
  type WorkflowApprovalHandoff,
  type WorkflowObserver,
  type WorkflowRateLimiter,
  type WorkflowToolExecutor,
} from './workflow-orchestrator.js';

function harness(overrides: {
  execute?: WorkflowToolExecutor['execute'];
  approval?: WorkflowApprovalHandoff['create'];
  limit?: WorkflowRateLimiter['assertWithinLimit'];
} = {}) {
  const events: Parameters<WorkflowObserver['record']>[0][] = [];
  const tools: WorkflowToolExecutor = {
    execute: overrides.execute ?? (async () => ({ kind: 'SUCCEEDED', output: { ok: true }, resultCount: 1 })),
  };
  const limiter: WorkflowRateLimiter = { assertWithinLimit: overrides.limit ?? (async () => undefined) };
  const approvals: WorkflowApprovalHandoff = {
    create: overrides.approval ?? (async () => ({ handoffId: 'handoff-1' })),
  };
  const observer: WorkflowObserver = { record: (event) => events.push(event) };
  return {
    orchestrator: new WorkflowOrchestrator(tools, limiter, approvals, observer, {
      stepTimeoutMs: 25,
      workflowTimeoutMs: 100,
    }),
    events,
  };
}

const request = {
  actorId: 'staff-1',
  sessionId: 'session-1',
  workflowId: 'workflow-1',
  plan: { steps: [
    { id: 'step-1', toolName: 'customer.search', input: { query: 'active' } },
    { id: 'step-2', toolName: 'task.calendar', input: {} },
  ] },
};

describe('WorkflowOrchestrator', () => {
  it('runs a bounded plan sequentially', async () => {
    const order: string[] = [];
    const { orchestrator } = harness({
      execute: async ({ toolName }) => {
        order.push(toolName);
        return { kind: 'SUCCEEDED', output: { toolName } };
      },
    });
    const result = await orchestrator.execute(request);
    expect(order).toEqual(['customer.search', 'task.calendar']);
    expect(result.status).toBe('SUCCEEDED');
    expect(result.steps).toHaveLength(2);
  });

  it('stops and creates a human approval handoff', async () => {
    const order: string[] = [];
    const { orchestrator } = harness({
      execute: async ({ toolName }) => {
        order.push(toolName);
        return { kind: 'APPROVAL_REQUIRED', approval: {
          kind: 'PLAN_REVIEW', resourceId: 'plan-1', summary: 'Review plan',
        } };
      },
    });
    const result = await orchestrator.execute(request);
    expect(result.status).toBe('WAITING_APPROVAL');
    expect(result.approvalHandoffId).toBe('handoff-1');
    expect(order).toEqual(['customer.search']);
  });

  it('returns partial results after a later step fails', async () => {
    let count = 0;
    const { orchestrator } = harness({
      execute: async () => {
        count += 1;
        if (count === 2) throw new Error('UPSTREAM_UNAVAILABLE');
        return { kind: 'SUCCEEDED', output: { ok: true } };
      },
    });
    const result = await orchestrator.execute(request);
    expect(result.status).toBe('PARTIAL');
    expect(result.steps[1]?.errorCode).toBe('UPSTREAM_UNAVAILABLE');
  });

  it('continues only when continueOnError is explicitly enabled', async () => {
    const { orchestrator } = harness({
      execute: async ({ toolName }) => {
        if (toolName === 'customer.search') throw new Error('TOOL_UNAVAILABLE');
        return { kind: 'SUCCEEDED', output: {} };
      },
    });
    const result = await orchestrator.execute({
      ...request,
      plan: { steps: [
        { id: 'step-1', toolName: 'customer.search', input: {}, continueOnError: true },
        { id: 'step-2', toolName: 'task.calendar', input: {} },
      ] },
    });
    expect(result.status).toBe('PARTIAL');
    expect(result.steps[1]?.status).toBe('SUCCEEDED');
  });

  it('bounds a step that does not settle', async () => {
    const { orchestrator } = harness({ execute: () => new Promise(() => undefined) });
    const result = await orchestrator.execute(request);
    expect(result.status).toBe('FAILED');
    expect(result.steps[0]?.errorCode).toBe('STEP_TIMEOUT');
  });

  it('supports caller cancellation', async () => {
    const controller = new AbortController();
    const { orchestrator } = harness({ execute: () => new Promise(() => undefined) });
    const pending = orchestrator.execute({ ...request, signal: controller.signal });
    controller.abort();
    expect((await pending).status).toBe('CANCELLED');
  });

  it('rejects excessive plans before executing any tool', async () => {
    const execute = jest.fn(async () => ({ kind: 'SUCCEEDED' as const, output: {} }));
    const { orchestrator } = harness({ execute });
    await expect(orchestrator.execute({
      ...request,
      plan: { steps: Array.from({ length: 9 }, (_, i) => ({
        id: `step-${i}`, toolName: 'customer.search', input: {},
      })) },
    })).rejects.toThrow('WORKFLOW_STEP_LIMIT_EXCEEDED');
    expect(execute).not.toHaveBeenCalled();
  });

  it('checks actor rate limit before tool execution', async () => {
    const execute = jest.fn(async () => ({ kind: 'SUCCEEDED' as const, output: {} }));
    const { orchestrator } = harness({
      execute,
      limit: async () => { throw new Error('AI_RATE_LIMITED'); },
    });
    await expect(orchestrator.execute(request)).rejects.toThrow('AI_RATE_LIMITED');
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not expose tool output in telemetry', async () => {
    const { orchestrator, events } = harness({
      execute: async () => ({ kind: 'SUCCEEDED', output: { phone: '0900000000' }, resultCount: 1 }),
    });
    await orchestrator.execute(request);
    expect(JSON.stringify(events)).not.toContain('0900000000');
  });
});
