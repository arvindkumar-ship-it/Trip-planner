import { randomBytes } from 'node:crypto';
import { HttpError } from '../http';

/**
 * Planning work that may outlast a request. The web app reaches the API through Vercel, which
 * gives up on a request after two minutes, and on a small server (Render's free plan) planning a
 * long trip can take about that long. So the app starts the work, gets a job id at once, and asks
 * every couple of seconds until the answer is ready. A reload asks for the same job again instead
 * of starting (and paying for) a second one.
 *
 * Jobs live in memory for fifteen minutes; a restart forgets them and the app simply starts again.
 */

export type JobState<T> =
  | { status: 'running'; jobId: string; elapsedMs: number }
  | { status: 'done'; jobId: string; elapsedMs: number; result: T }
  | { status: 'failed'; jobId: string; elapsedMs: number; error: { message: string; status: number; code?: string } };

interface Job {
  id: string;
  /** Who may read the job: a trip's workspace, or the visitor's network for a preview. */
  owner: string;
  /** The same work asked twice (a reload) gets the same job. */
  dedupe: string;
  startedAt: number;
  finishedAt: number | null;
  result?: unknown;
  error?: { message: string; status: number; code?: string };
}

const JOB_TTL_MS = 15 * 60_000;
const MAX_JOBS = 500;
const jobs = new Map<string, Job>();

function sweep() {
  const now = Date.now();
  for (const [id, job] of jobs) if (now - job.startedAt > JOB_TTL_MS) jobs.delete(id);
  while (jobs.size > MAX_JOBS) jobs.delete(jobs.keys().next().value as string);
}

/** The job for this work, if one is running or has an answer. */
export function findJob(owner: string, dedupe: string): boolean {
  sweep();
  for (const job of jobs.values()) if (job.owner === owner && job.dedupe === dedupe && !job.error) return true;
  return false;
}

/** Starts `work` unless the same work for the same owner is already running or just finished. */
export function startJob<T>(owner: string, dedupe: string, work: () => Promise<T>): JobState<T> {
  sweep();
  for (const job of jobs.values()) {
    // A finished job is reused only if it succeeded: a failure is retried.
    if (job.owner === owner && job.dedupe === dedupe && !job.error) return view<T>(job);
  }
  const job: Job = { id: `job_${randomBytes(12).toString('base64url')}`, owner, dedupe, startedAt: Date.now(), finishedAt: null };
  jobs.set(job.id, job);
  work().then(
    (result) => {
      job.result = result;
      job.finishedAt = Date.now();
    },
    (error: unknown) => {
      job.error = {
        message: error instanceof HttpError ? error.message : 'Planning failed on our side. Please try again.',
        status: error instanceof HttpError ? error.status : 500,
        code: error instanceof HttpError ? error.code : undefined,
      };
      job.finishedAt = Date.now();
      if (!(error instanceof HttpError)) console.error(error);
    },
  );
  return view<T>(job);
}

export function readJob<T>(owner: string, jobId: string): JobState<T> {
  const job = jobs.get(jobId);
  if (!job || job.owner !== owner) throw new HttpError(404, 'That planning job has finished or expired. Start again.');
  return view<T>(job);
}

/** Forgets a job once its answer has been used (an options job, after a route is chosen). */
export function forgetJobsFor(owner: string, dedupePrefix: string) {
  for (const [id, job] of jobs) if (job.owner === owner && job.dedupe.startsWith(dedupePrefix)) jobs.delete(id);
}

function view<T>(job: Job): JobState<T> {
  const elapsedMs = (job.finishedAt ?? Date.now()) - job.startedAt;
  if (job.error) return { status: 'failed', jobId: job.id, elapsedMs, error: job.error };
  if (job.finishedAt) return { status: 'done', jobId: job.id, elapsedMs, result: job.result as T };
  return { status: 'running', jobId: job.id, elapsedMs };
}

/** For tests. */
export function resetJobs() {
  jobs.clear();
}
