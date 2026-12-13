import { performance } from 'node:perf_hooks';

const apiBaseUrl = process.env.API_BASE_URL ?? 'http://127.0.0.1:3002/api/v1';
const users = Number(process.env.LOAD_USERS ?? 100);
const targetRps = Number(process.env.LOAD_RPS ?? 20);
const durationSeconds = Number(process.env.LOAD_DURATION_SECONDS ?? 60);
const username = process.env.BOOTSTRAP_ADMIN_USERNAME;
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

const parsedBaseUrl = new URL(apiBaseUrl);
if (parsedBaseUrl.protocol !== 'http:' || parsedBaseUrl.hostname !== '127.0.0.1' || parsedBaseUrl.port !== '3002') {
  throw new Error('Load test is restricted to the isolated local test API at 127.0.0.1:3002');
}
if (!Number.isInteger(users) || users < 1 || users > 100) {
  throw new Error('LOAD_USERS must be an integer between 1 and 100');
}
if (!Number.isInteger(targetRps) || targetRps < 1 || targetRps > 20) {
  throw new Error('LOAD_RPS must be an integer between 1 and 20');
}
if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 120) {
  throw new Error('LOAD_DURATION_SECONDS must be an integer between 1 and 120');
}
if (!username || !password) {
  throw new Error('BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD are required');
}

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function login() {
  const response = await fetch(`${apiBaseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Test login failed with HTTP ${response.status}`);
  const result = await response.json();
  if (typeof result.accessToken !== 'string' || !result.accessToken) {
    throw new Error('Test login response did not contain an access token');
  }
  return result.accessToken;
}

const accessToken = await login();
const requestUrl = `${apiBaseUrl}/customers?take=20`;
const startedAt = performance.now();
const deadline = startedAt + durationSeconds * 1000;
const intervalMs = 1000 / targetRps;
let nextStartAt = startedAt;
let inFlight = 0;
let maxInFlight = 0;
let startedRequests = 0;
let completedRequests = 0;
const latenciesMs = [];
const statusCounts = new Map();
const errors = [];

async function simulateUser(userNumber) {
  while (true) {
    const now = performance.now();
    if (now >= deadline) return;

    const scheduledAt = Math.max(now, nextStartAt);
    nextStartAt = scheduledAt + intervalMs;
    if (scheduledAt > now) await delay(scheduledAt - now);
    if (performance.now() >= deadline) return;

    startedRequests += 1;
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    const requestStartedAt = performance.now();
    try {
      const response = await fetch(requestUrl, {
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      });
      statusCounts.set(response.status, (statusCounts.get(response.status) ?? 0) + 1);
      await response.arrayBuffer();
      if (!response.ok) errors.push(`VU ${userNumber}: HTTP ${response.status}`);
    } catch (error) {
      errors.push(`VU ${userNumber}: ${error instanceof Error ? error.message : 'request failed'}`);
    } finally {
      latenciesMs.push(performance.now() - requestStartedAt);
      completedRequests += 1;
      inFlight -= 1;
    }
  }
}

process.stdout.write(
  `Running ${users} virtual users at ${targetRps} requests/second for ${durationSeconds}s ` +
  `against the isolated test API (customer list, take=20; shared test-admin token).\n`,
);
await Promise.all(Array.from({ length: users }, (_, index) => simulateUser(index + 1)));
while (inFlight > 0) await delay(10);

const elapsedSeconds = (performance.now() - startedAt) / 1000;
const actualRps = startedRequests / durationSeconds;
const sortedLatencies = [...latenciesMs].sort((a, b) => a - b);
const percentile = (fraction) => sortedLatencies.length
  ? sortedLatencies[Math.ceil(sortedLatencies.length * fraction) - 1]
  : 0;
const statusSummary = [...statusCounts.entries()].map(([status, count]) => `${status}:${count}`).join(', ') || 'none';

console.log(`Started/completed: ${startedRequests}/${completedRequests}`);
console.log(`Actual arrival rate: ${actualRps.toFixed(2)} req/s (target ${targetRps})`);
console.log(
  `Latency ms: p50=${percentile(0.50).toFixed(1)} p95=${percentile(0.95).toFixed(1)} ` +
  `p99=${percentile(0.99).toFixed(1)} max=${(sortedLatencies.at(-1) ?? 0).toFixed(1)}`,
);
console.log(`Max in-flight requests: ${maxInFlight}; HTTP statuses: ${statusSummary}`);
console.log(`Elapsed including in-flight completion: ${elapsedSeconds.toFixed(1)}s; errors: ${errors.length}`);
if (errors.length) console.error(`First errors: ${errors.slice(0, 5).join(' | ')}`);

if (completedRequests !== startedRequests || errors.length || actualRps < targetRps * 0.98) {
  process.exitCode = 1;
}
