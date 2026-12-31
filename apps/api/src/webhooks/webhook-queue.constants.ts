export const WEBHOOK_QUEUE_NAME = 'finance-crm-webhooks';
export const WEBHOOK_QUEUE = Symbol('WEBHOOK_QUEUE');
export const WEBHOOK_QUEUE_MAX_PENDING = 10_000;
export const WEBHOOK_PROCESSING_RATE_MAX = 10;
export const WEBHOOK_PROCESSING_RATE_WINDOW_MS = 1_000;
