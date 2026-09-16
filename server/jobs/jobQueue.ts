// server/jobs/jobQueue.ts — In-memory interval-based job runner
import { createLogger } from '../utils/logger';

const log = createLogger('JobQueue');

interface Job {
  name: string;
  handler: () => void | Promise<void>;
  intervalMs: number;
  timer?: ReturnType<typeof setInterval>;
}

const jobs: Map<string, Job> = new Map();

export function registerJob(name: string, handler: () => void | Promise<void>, intervalMs: number) {
  jobs.set(name, { name, handler, intervalMs });
  log.info(`Job registered: ${name}`, { intervalMs: `${intervalMs / 1000}s` });
}

export function startAllJobs() {
  for (const [name, job] of jobs) {
    job.timer = setInterval(async () => {
      try {
        await job.handler();
      } catch (err) {
        log.error(`Job '${name}' failed`, { error: (err as Error).message });
      }
    }, job.intervalMs);

    // Run immediately on startup
    setTimeout(async () => {
      try {
        await job.handler();
      } catch (err) {
        log.error(`Job '${name}' initial run failed`, { error: (err as Error).message });
      }
    }, 5000); // Wait 5s after startup

    log.info(`Job started: ${name}`);
  }
}

export function stopAllJobs() {
  for (const [name, job] of jobs) {
    if (job.timer) {
      clearInterval(job.timer);
      log.info(`Job stopped: ${name}`);
    }
  }
}
