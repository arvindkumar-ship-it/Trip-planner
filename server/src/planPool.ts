import { Worker } from 'node:worker_threads';
import type { ItineraryHistory, PacingOption, ReplanChange, ReplanProposal } from '@raahgir/catalog';
import type { Depth, Plan, TripRequest } from '@raahgir/engine';
import { HttpError } from './http';
import type { PlanJob, PlanWork } from './planWorker';

interface Pending {
  job: PlanJob;
  resolve: (value: any) => void;
  reject: (error: Error) => void;
}

type WorkerReply = { id: number; plan: Plan } | { id: number; result: unknown } | { id: number; error: string; forTraveller?: boolean };

/**
 * A fixed set of worker threads with a bounded queue. Planning takes seconds
 * of CPU, so requests beyond the queue are refused quickly (503) instead of
 * piling up behind each other.
 */
export class PlanPool {
  private readonly idle: Worker[] = [];
  private readonly queue: Pending[] = [];
  private readonly running = new Map<number, Pending>();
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
  options(trip: TripRequest, cityIds: string[], depth: Depth, keepAll = false): Promise<PacingOption[]> {
    return this.submit({ kind: 'options', trip, cityIds, depth, keepAll });
  }

  /** Alternatives for a change the traveller asked for. The history is read, never changed. */
  replan(history: ItineraryHistory, change: ReplanChange, depth: Depth): Promise<ReplanProposal> {
    return this.submit({ kind: 'replan', history, change, depth });
  }

  private submit<T>(work: PlanWork): Promise<T> {
    if (this.queue.length >= this.maxQueue) {
      return Promise.reject(new HttpError(503, 'The planner is busy. Please try again in a minute.'));
    }
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ job: { id: this.nextId++, ...work } as PlanJob, resolve, reject });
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
      if ('plan' in reply) pending?.resolve(reply.plan);
      else if ('result' in reply) pending?.resolve(reply.result);
      else pending?.reject(reply.forTraveller ? new HttpError(400, reply.error) : new Error(reply.error));
      this.idle.push(worker);
      this.dispatch();
    });
    worker.on('error', (error: Error) => {
      for (const [id, pending] of this.running) {
        pending.reject(error);
        this.running.delete(id);
      }
      this.idle.push(this.spawn());
      this.dispatch();
    });
    return worker;
  }

  private dispatch(): void {
    while (this.idle.length > 0 && this.queue.length > 0) {
      const worker = this.idle.pop()!;
      const pending = this.queue.shift()!;
      this.running.set(pending.job.id, pending);
      worker.postMessage(pending.job);
    }
  }
}
