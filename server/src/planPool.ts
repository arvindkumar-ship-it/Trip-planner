import { Worker } from 'node:worker_threads';
import type { ItineraryHistory, PacingOption, ReplanChange, ReplanProposal } from '@raahgir/catalog';
import type { Depth, Plan, TripRequest } from '@raahgir/engine';
import { HttpError } from './http';
import type { PlanJob, PlanWork } from './planWorker';

interface Pending {
  job: PlanJob;
  /** A visitor's preview (no account): waits behind signed-in families and has a smaller share of the queue. */
  preview: boolean;
  resolve: (value: any) => void;
  reject: (error: Error) => void;
}

type WorkerReply = { id: number; plan: Plan } | { id: number; result: unknown } | { id: number; error: string; forTraveller?: boolean };

/** Previews from visitors without an account may hold at most this many places in the queue. */
const MAX_QUEUED_PREVIEWS = 4;
/** A plan still running after this long has a stuck or starved worker: it is stopped and replaced. */
const JOB_TIMEOUT_MS = 4 * 60_000;

/**
 * A fixed set of worker threads with a bounded queue. Planning takes seconds
 * of CPU, so requests beyond the queue are refused quickly (503) instead of
 * piling up behind each other.
 */
export class PlanPool {
  private readonly idle: Worker[] = [];
  private readonly queue: Pending[] = [];
  private readonly running = new Map<number, Pending>();
  /** Which worker runs each job, and its time limit. */
  private readonly runningOn = new Map<number, { worker: Worker; timer: ReturnType<typeof setTimeout> }>();
  private nextId = 1;

  constructor(
    private readonly size: number,
    private readonly maxQueue: number,
  ) {
    for (let i = 0; i < size; i++) this.idle.push(this.spawn());
  }

  plan(trip: TripRequest, depth: Depth): Promise<Plan> {
    return this.submit({ kind: 'plan', trip, depth });
  }

  /** The Relaxed, Balanced and Fast options for a route of cities. */
  options(trip: TripRequest, cityIds: string[], depth: Depth, keepAll = false, preview = false): Promise<PacingOption[]> {
    return this.submit({ kind: 'options', trip, cityIds, depth, keepAll }, preview);
  }

  /** Alternatives for a change the traveller asked for. The history is read, never changed. */
  replan(history: ItineraryHistory, change: ReplanChange, depth: Depth): Promise<ReplanProposal> {
    return this.submit({ kind: 'replan', history, change, depth });
  }

  private submit<T>(work: PlanWork, preview = false): Promise<T> {
    if (this.queue.length >= this.maxQueue) {
      return Promise.reject(new HttpError(503, 'The planner is busy. Please try again in a minute.'));
    }
    // A burst of anonymous previews must never keep signed-in families waiting.
    if (preview && this.queue.filter((pending) => pending.preview).length >= MAX_QUEUED_PREVIEWS) {
      return Promise.reject(new HttpError(503, 'Many families are planning right now. Please try again in a minute, or sign in to plan without waiting.'));
    }
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ job: { id: this.nextId++, ...work } as PlanJob, preview, resolve, reject });
      this.dispatch();
    });
  }

  /** Current load, for the operator's console. */
  stats() {
    return { workers: this.size, idle: this.idle.length, busy: this.running.size, queued: this.queue.length, maxQueue: this.maxQueue };
  }

  async close(): Promise<void> {
    await Promise.all(this.idle.map((worker) => worker.terminate()));
  }

  private spawn(): Worker {
    const worker = new Worker(new URL('./planWorker.ts', import.meta.url));
    worker.on('message', (reply: WorkerReply) => {
      const pending = this.running.get(reply.id);
      this.running.delete(reply.id);
      this.clearLimit(reply.id);
      if ('plan' in reply) pending?.resolve(reply.plan);
      else if ('result' in reply) pending?.resolve(reply.result);
      else pending?.reject(reply.forTraveller ? new HttpError(400, reply.error) : new Error(reply.error));
      this.idle.push(worker);
      this.dispatch();
    });
    worker.on('error', (error: Error) => {
      // Only the job on this worker fails; jobs on the other workers carry on.
      for (const [id, entry] of this.runningOn) {
        if (entry.worker !== worker) continue;
        this.running.get(id)?.reject(error);
        this.running.delete(id);
        this.clearLimit(id);
      }
      this.idle.push(this.spawn());
      this.dispatch();
    });
    return worker;
  }

  private dispatch(): void {
    while (this.idle.length > 0 && this.queue.length > 0) {
      const worker = this.idle.pop()!;
      // Signed-in families first, then previews, each in the order they came.
      const next = this.queue.findIndex((pending) => !pending.preview);
      const pending = this.queue.splice(next >= 0 ? next : 0, 1)[0]!;
      this.running.set(pending.job.id, pending);
      const timer = setTimeout(() => this.timeOut(pending.job.id), JOB_TIMEOUT_MS);
      timer.unref?.();
      this.runningOn.set(pending.job.id, { worker, timer });
      worker.postMessage(pending.job);
    }
  }

  private clearLimit(id: number): void {
    const entry = this.runningOn.get(id);
    if (entry) clearTimeout(entry.timer);
    this.runningOn.delete(id);
  }

  /** A job ran too long: stop its worker, answer the family, and put a fresh worker in its place. */
  private timeOut(id: number): void {
    const entry = this.runningOn.get(id);
    const pending = this.running.get(id);
    if (!entry || !pending) return;
    this.running.delete(id);
    this.runningOn.delete(id);
    entry.worker.removeAllListeners();
    void entry.worker.terminate();
    pending.reject(new HttpError(503, 'This plan took too long. Please try again.'));
    this.idle.push(this.spawn());
    this.dispatch();
  }
}
