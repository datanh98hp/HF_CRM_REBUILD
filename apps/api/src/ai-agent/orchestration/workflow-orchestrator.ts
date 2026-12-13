export type WorkflowStatus =
  | 'SUCCEEDED'
  | 'PARTIAL'
  | 'FAILED'
  | 'CANCELLED'
  | 'TIMED_OUT'
  | 'WAITING_APPROVAL';

export interface WorkflowStep {
  id: string;
  toolName: string;
  input: Record<string, unknown>;
  continueOnError?: boolean;
}

export interface WorkflowPlan {
  steps: WorkflowStep[];
}

export interface ApprovalRequest {
  kind: string;
  resourceId: string;
  summary: string;
}

export type ToolExecution =
  | { kind: 'SUCCEEDED'; output: unknown; resultCount?: number }
  | { kind: 'APPROVAL_REQUIRED'; approval: ApprovalRequest };

export interface WorkflowToolExecutor {
  execute(input: {
    actorId: string;
    sessionId: string;
    toolName: string;
    arguments: Record<string, unknown>;
    signal: AbortSignal;
  }): Promise<ToolExecution>;
}

export interface WorkflowRateLimiter {
  assertWithinLimit(actorId: string): Promise<void>;
}

export interface WorkflowApprovalHandoff {
  create(input: {
    actorId: string;
    sessionId: string;
    workflowId: string;
    stepId: string;
    approval: ApprovalRequest;
  }): Promise<{ handoffId: string }>;
}

export interface WorkflowObserver {
  record(event: {
    type: 'workflow.started' | 'workflow.step.finished' | 'workflow.finished';
    workflowId: string;
    actorId: string;
    stepId?: string;
    status?: WorkflowStatus | 'SUCCEEDED' | 'FAILED' | 'SKIPPED';
    durationMs: number;
    resultCount?: number;
    errorCode?: string;
  }): void;
}

export interface WorkflowStepResult {
  stepId: string;
  toolName: string;
  status: 'SUCCEEDED' | 'FAILED' | 'SKIPPED';
  output?: unknown;
  resultCount?: number;
  errorCode?: string;
  durationMs: number;
}

export interface WorkflowResult {
  workflowId: string;
  status: WorkflowStatus;
  steps: WorkflowStepResult[];
  approvalHandoffId?: string;
  durationMs: number;
}

export interface WorkflowOrchestratorOptions {
  maxSteps?: number;
  maxInputBytes?: number;
  maxOutputBytes?: number;
  stepTimeoutMs?: number;
  workflowTimeoutMs?: number;
}

class WorkflowTimeoutError extends Error {
  constructor(readonly scope: 'STEP' | 'WORKFLOW') {
    super(scope === 'STEP' ? 'Workflow step timed out' : 'Workflow timed out');
  }
}

class WorkflowCancelledError extends Error {
  constructor() {
    super('Workflow cancelled');
  }
}

function serializedSize(value: unknown): number {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new Error('WORKFLOW_VALUE_NOT_SERIALIZABLE');
  }
  if (serialized === undefined) throw new Error('WORKFLOW_VALUE_NOT_SERIALIZABLE');
  return Buffer.byteLength(serialized, 'utf8');
}

function safeErrorCode(error: unknown): string {
  if (error instanceof WorkflowTimeoutError) {
    return error.scope === 'STEP' ? 'STEP_TIMEOUT' : 'WORKFLOW_TIMEOUT';
  }
  if (error instanceof WorkflowCancelledError) return 'WORKFLOW_CANCELLED';
  if (error instanceof Error && /^[A-Z0-9_]{3,64}$/.test(error.message)) return error.message;
  return 'TOOL_EXECUTION_FAILED';
}

function emit(observer: WorkflowObserver, event: Parameters<WorkflowObserver['record']>[0]): void {
  try {
    observer.record(event);
  } catch {
    // Telemetry must never change a business execution result.
  }
}

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(signal.reason instanceof Error ? signal.reason : new WorkflowCancelledError());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(
      signal.reason instanceof Error ? signal.reason : new WorkflowCancelledError(),
    );
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

export class WorkflowOrchestrator {
  private readonly options: Required<WorkflowOrchestratorOptions>;

  constructor(
    private readonly tools: WorkflowToolExecutor,
    private readonly rateLimiter: WorkflowRateLimiter,
    private readonly approvals: WorkflowApprovalHandoff,
    private readonly observer: WorkflowObserver,
    options: WorkflowOrchestratorOptions = {},
  ) {
    this.options = {
      maxSteps: options.maxSteps ?? 8,
      maxInputBytes: options.maxInputBytes ?? 8_192,
      maxOutputBytes: options.maxOutputBytes ?? 32_768,
      stepTimeoutMs: options.stepTimeoutMs ?? 10_000,
      workflowTimeoutMs: options.workflowTimeoutMs ?? 30_000,
    };
  }

  async execute(input: {
    actorId: string;
    sessionId: string;
    workflowId: string;
    plan: WorkflowPlan;
    signal?: AbortSignal;
  }): Promise<WorkflowResult> {
    this.validatePlan(input.plan);
    await this.rateLimiter.assertWithinLimit(input.actorId);

    const startedAt = Date.now();
    const controller = new AbortController();
    const externalSignal = input.signal;
    const abortFromCaller = () => controller.abort(new WorkflowCancelledError());
    if (externalSignal?.aborted) abortFromCaller();
    else externalSignal?.addEventListener('abort', abortFromCaller, { once: true });

    const workflowTimer = setTimeout(
      () => controller.abort(new WorkflowTimeoutError('WORKFLOW')),
      this.options.workflowTimeoutMs,
    );
    const steps: WorkflowStepResult[] = [];
    let status: WorkflowStatus = 'SUCCEEDED';
    let approvalHandoffId: string | undefined;

    emit(this.observer, {
      type: 'workflow.started',
      workflowId: input.workflowId,
      actorId: input.actorId,
      durationMs: 0,
    });

    try {
      for (const step of input.plan.steps) {
        if (controller.signal.aborted) throw controller.signal.reason;

        const stepStartedAt = Date.now();
        const stepController = new AbortController();
        const abortStep = () => stepController.abort(controller.signal.reason);
        controller.signal.addEventListener('abort', abortStep, { once: true });
        const stepTimer = setTimeout(
          () => stepController.abort(new WorkflowTimeoutError('STEP')),
          this.options.stepTimeoutMs,
        );

        try {
          const execution = await raceWithAbort(
            this.tools.execute({
              actorId: input.actorId,
              sessionId: input.sessionId,
              toolName: step.toolName,
              arguments: step.input,
              signal: stepController.signal,
            }),
            stepController.signal,
          );

          if (execution.kind === 'APPROVAL_REQUIRED') {
            approvalHandoffId = (await raceWithAbort(
              this.approvals.create({
                actorId: input.actorId,
                sessionId: input.sessionId,
                workflowId: input.workflowId,
                stepId: step.id,
                approval: execution.approval,
              }),
              controller.signal,
            )).handoffId;
            status = 'WAITING_APPROVAL';
            steps.push({
              stepId: step.id,
              toolName: step.toolName,
              status: 'SKIPPED',
              errorCode: 'HUMAN_APPROVAL_REQUIRED',
              durationMs: Date.now() - stepStartedAt,
            });
            emit(this.observer, {
              type: 'workflow.step.finished',
              workflowId: input.workflowId,
              actorId: input.actorId,
              stepId: step.id,
              status: 'SKIPPED',
              durationMs: Date.now() - stepStartedAt,
              errorCode: 'HUMAN_APPROVAL_REQUIRED',
            });
            break;
          }

          const outputBytes = serializedSize(execution.output);
          if (outputBytes > this.options.maxOutputBytes) {
            throw new Error('TOOL_OUTPUT_TOO_LARGE');
          }

          const stepResult: WorkflowStepResult = {
            stepId: step.id,
            toolName: step.toolName,
            status: 'SUCCEEDED',
            output: execution.output,
            resultCount: execution.resultCount,
            durationMs: Date.now() - stepStartedAt,
          };
          steps.push(stepResult);
          emit(this.observer, {
            type: 'workflow.step.finished',
            workflowId: input.workflowId,
            actorId: input.actorId,
            stepId: step.id,
            status: 'SUCCEEDED',
            durationMs: stepResult.durationMs,
            resultCount: execution.resultCount,
          });
        } catch (error) {
          if (controller.signal.aborted) throw controller.signal.reason ?? error;
          const errorCode = safeErrorCode(error);
          const stepResult: WorkflowStepResult = {
            stepId: step.id,
            toolName: step.toolName,
            status: 'FAILED',
            errorCode,
            durationMs: Date.now() - stepStartedAt,
          };
          steps.push(stepResult);
          emit(this.observer, {
            type: 'workflow.step.finished',
            workflowId: input.workflowId,
            actorId: input.actorId,
            stepId: step.id,
            status: 'FAILED',
            durationMs: stepResult.durationMs,
            errorCode,
          });
          if (!step.continueOnError) {
            status = steps.some((item) => item.status === 'SUCCEEDED') ? 'PARTIAL' : 'FAILED';
            break;
          }
          status = 'PARTIAL';
        } finally {
          clearTimeout(stepTimer);
          controller.signal.removeEventListener('abort', abortStep);
        }
      }
    } catch (error) {
      status = error instanceof WorkflowTimeoutError ||
        (controller.signal.reason instanceof WorkflowTimeoutError)
        ? 'TIMED_OUT'
        : 'CANCELLED';
      const code = status === 'TIMED_OUT' ? 'WORKFLOW_TIMEOUT' : 'WORKFLOW_CANCELLED';
      emit(this.observer, {
        type: 'workflow.finished',
        workflowId: input.workflowId,
        actorId: input.actorId,
        status,
        durationMs: Date.now() - startedAt,
        errorCode: code,
      });
    } finally {
      clearTimeout(workflowTimer);
      externalSignal?.removeEventListener('abort', abortFromCaller);
    }

    if (status !== 'CANCELLED' && status !== 'TIMED_OUT') {
      emit(this.observer, {
        type: 'workflow.finished',
        workflowId: input.workflowId,
        actorId: input.actorId,
        status,
        durationMs: Date.now() - startedAt,
      });
    }

    return {
      workflowId: input.workflowId,
      status,
      steps,
      approvalHandoffId,
      durationMs: Date.now() - startedAt,
    };
  }

  private validatePlan(plan: WorkflowPlan): void {
    if (!plan || !Array.isArray(plan.steps) || plan.steps.length === 0) {
      throw new Error('WORKFLOW_PLAN_EMPTY');
    }
    if (plan.steps.length > this.options.maxSteps) throw new Error('WORKFLOW_STEP_LIMIT_EXCEEDED');

    const ids = new Set<string>();
    for (const step of plan.steps) {
      if (!step || !/^[a-zA-Z0-9_-]{1,64}$/.test(step.id) || ids.has(step.id)) {
        throw new Error('WORKFLOW_STEP_ID_INVALID');
      }
      ids.add(step.id);
      if (!/^[a-z][a-z0-9.-]{1,79}$/.test(step.toolName)) {
        throw new Error('WORKFLOW_TOOL_NAME_INVALID');
      }
      if (!step.input || typeof step.input !== 'object' || Array.isArray(step.input)) {
        throw new Error('WORKFLOW_TOOL_INPUT_INVALID');
      }
      if (serializedSize(step.input) > this.options.maxInputBytes) {
        throw new Error('WORKFLOW_INPUT_TOO_LARGE');
      }
    }
  }
}
