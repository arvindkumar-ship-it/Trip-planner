import { config } from '../config';
import type { Database } from '../db';
import { HttpError } from '../http';
import { DEEP_PACK, PLANS, productOf, type BillingInterval, type PlanDefinition, type PlanId } from '../plans';
import { addDaysIso, hmacSha256Hex, istPeriod, newId, nowIso, safeEqual } from '../util';
import { audit, findUser, findWorkspace, requirePermission, sendMail, type Principal } from './accounts';

/* ==========================================================================================
 * Entitlements: which plan a workspace is on right now.
 * ======================================================================================== */

export interface Entitlement {
  plan: PlanDefinition;
  interval: BillingInterval | null;
  periodEnd: string | null;
}

interface SubscriptionRow {
  plan_id: PlanId;
  billing_interval: BillingInterval | null;
  current_period_start: string | null;
  current_period_end: string | null;
}

/**
 * Plans are prepaid passes (a month or a year) rather than auto-debit
 * subscriptions: most Indian families pay by UPI, and UPI autopay mandates add
 * friction and failed renewals. When the pass runs out the workspace drops to
 * Explorer; nothing is deleted.
 */
export function entitlementOf(db: Database, workspaceId: string): Entitlement {
  const row = db.one<SubscriptionRow>('SELECT plan_id, billing_interval, current_period_start, current_period_end FROM subscriptions WHERE workspace_id = ?', [workspaceId]);
  if (!row) return { plan: PLANS.free, interval: null, periodEnd: null };
  if (row.plan_id !== 'free' && row.current_period_end && row.current_period_end <= nowIso()) {
    db.run("UPDATE subscriptions SET plan_id = 'free', billing_interval = NULL, current_period_start = NULL, current_period_end = NULL, updated_at = ? WHERE workspace_id = ?", [
      nowIso(),
      workspaceId,
    ]);
    audit(db, { workspaceId, userId: null, action: 'subscription.expired', meta: { plan: row.plan_id } });
    return { plan: PLANS.free, interval: null, periodEnd: null };
  }
  return { plan: PLANS[row.plan_id] ?? PLANS.free, interval: row.billing_interval, periodEnd: row.current_period_end };
}

export function usageOf(db: Database, workspaceId: string) {
  const { plan } = entitlementOf(db, workspaceId);
  const period = istPeriod();
  const used = (metric: 'standard' | 'deep') =>
    Number(db.one<{ used: number }>('SELECT used FROM usage_counters WHERE workspace_id = ? AND period = ? AND metric = ?', [workspaceId, period, metric])?.used ?? 0);
  const credits = Number(db.one<{ deep_credits: number }>('SELECT deep_credits FROM credits WHERE workspace_id = ?', [workspaceId])?.deep_credits ?? 0);
  const seats = Number(db.one<{ n: number }>('SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ?', [workspaceId])!.n);
  const travellers = Number(db.one<{ n: number }>('SELECT COUNT(*) AS n FROM travellers WHERE workspace_id = ?', [workspaceId])!.n);
  return {
    period,
    standard: { used: used('standard'), limit: plan.limits.standardPlansPerMonth },
    deep: { used: used('deep'), limit: plan.limits.deepPlansPerMonth },
    deepCredits: credits,
    seats: { used: seats, limit: plan.limits.seats },
    savedTravellers: { used: travellers, limit: plan.limits.savedTravellers },
  };
}

/* ==========================================================================================
 * Quotas: every plan run is reserved before the CPU work starts and refunded if it fails.
 * ======================================================================================== */

export interface PlanRun {
  id: string;
  source: 'allowance' | 'credit';
}

export function checkTripLimits(plan: PlanDefinition, days: number, travellers: number, depth: 'standard' | 'deep') {
  if (days > plan.limits.maxDays) {
    throw new HttpError(402, `${plan.name} plans trips up to ${plan.limits.maxDays} days. Upgrade for longer trips.`, 'upgrade_required');
  }
  if (travellers > plan.limits.maxTravellers) {
    throw new HttpError(402, `${plan.name} plans for up to ${plan.limits.maxTravellers} travellers. Upgrade for bigger groups.`, 'upgrade_required');
  }
  // Deep plans on Explorer are not refused here: Trip pass credits can pay for them, and the reservation decides.
  void depth;
}

/**
 * One transaction (BEGIN IMMEDIATE holds the write lock), so two parallel
 * requests can never both take the last slot. Order of spending: the month's
 * allowance first, then never-expiring Trip pass credits (deep only).
 */
export function reservePlanRun(
  db: Database,
  who: { workspaceId: string; userId: string | null; apiKeyId: string | null },
  depth: 'standard' | 'deep',
  tripId: string | null,
): PlanRun {
  return db.tx(() => {
    const { plan } = entitlementOf(db, who.workspaceId);
    const running = Number(db.one<{ n: number }>("SELECT COUNT(*) AS n FROM plan_runs WHERE workspace_id = ? AND status = 'running'", [who.workspaceId])!.n);
    if (running >= plan.limits.concurrentPlans) {
      throw new HttpError(429, `${plan.name} runs ${plan.limits.concurrentPlans} plan${plan.limits.concurrentPlans === 1 ? '' : 's'} at a time. Wait for the current one to finish.`, 'concurrency_limit');
    }

    const period = istPeriod();
    const limit = depth === 'deep' ? plan.limits.deepPlansPerMonth : plan.limits.standardPlansPerMonth;
    db.run('INSERT OR IGNORE INTO usage_counters (workspace_id, period, metric, used) VALUES (?, ?, ?, 0)', [who.workspaceId, period, depth]);
    const fromAllowance = db.one('UPDATE usage_counters SET used = used + 1 WHERE workspace_id = ? AND period = ? AND metric = ? AND used < ? RETURNING used', [
      who.workspaceId,
      period,
      depth,
      limit,
    ]);

    let source: PlanRun['source'] = 'allowance';
    if (!fromAllowance) {
      const fromCredit = depth === 'deep' ? db.one('UPDATE credits SET deep_credits = deep_credits - 1 WHERE workspace_id = ? AND deep_credits > 0 RETURNING deep_credits', [who.workspaceId]) : undefined;
      if (!fromCredit) {
        throw new HttpError(
          402,
          depth === 'deep'
            ? limit === 0
              ? `Deep plans are not part of ${plan.name}. Buy a Trip pass (${DEEP_PACK.credits} deep plans for ₹${DEEP_PACK.pricePaise / 100}) or upgrade.`
              : `You have used all ${limit} deep plans this month. A Trip pass adds ${DEEP_PACK.credits} more.`
            : `You have used all ${limit} plans this month. Upgrade for more, or wait until the 1st.`,
          'quota_exceeded',
        );
      }
      source = 'credit';
    }

    const run: PlanRun = { id: newId('run'), source };
    db.run('INSERT INTO plan_runs (id, workspace_id, user_id, api_key_id, trip_id, depth, source, period, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
      run.id,
      who.workspaceId,
      who.userId,
      who.apiKeyId,
      tripId,
      depth,
      source,
      period,
      'running',
      nowIso(),
    ]);
    return run;
  });
}

export function finishPlanRun(db: Database, runId: string, elapsedMs: number) {
  db.run("UPDATE plan_runs SET status = 'done', finished_at = ?, elapsed_ms = ? WHERE id = ? AND status = 'running'", [nowIso(), Math.round(elapsedMs), runId]);
}

/** Gives the slot back to exactly the bucket it came from. Safe to call twice. */
export function refundPlanRun(db: Database, runId: string) {
  db.tx(() => {
    const run = db.one<{ workspace_id: string; depth: string; source: string; period: string }>(
      "UPDATE plan_runs SET status = 'refunded', finished_at = ? WHERE id = ? AND status = 'running' RETURNING workspace_id, depth, source, period",
      [nowIso(), runId],
    );
    if (!run) return;
    if (run.source === 'credit') db.run('UPDATE credits SET deep_credits = deep_credits + 1 WHERE workspace_id = ?', [run.workspace_id]);
    else db.run('UPDATE usage_counters SET used = MAX(used - 1, 0) WHERE workspace_id = ? AND period = ? AND metric = ?', [run.workspace_id, run.period, run.depth]);
  });
}

/** After a crash or deploy, runs left 'running' never finished: give them back. */
export function recoverInterruptedRuns(db: Database): number {
  const stuck = db.all<{ id: string }>("SELECT id FROM plan_runs WHERE status = 'running'");
  stuck.forEach((run) => refundPlanRun(db, run.id));
  return stuck.length;
}

/* ==========================================================================================
 * Checkout: Razorpay Orders, verified on the server; a demo gateway for development.
 * ======================================================================================== */

interface OrderRow {
  id: string;
  workspace_id: string;
  product: string;
  amount_paise: number;
  currency: string;
  gateway: 'razorpay' | 'demo';
  status: 'created' | 'paid';
  payment_id: string | null;
  created_by: string;
}

async function razorpay<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const auth = Buffer.from(`${config.payments.keyId}:${config.payments.keySecret}`).toString('base64');
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await response.json().catch(() => ({}))) as T & { error?: { description?: string } };
  if (!response.ok) {
    console.error('Razorpay error', response.status, json.error?.description);
    throw new HttpError(502, 'The payment gateway did not respond. Nothing was charged; please try again.');
  }
  return json;
}

function assertSellable(principal: Principal, productId: string) {
  const product = productOf(productId);
  if (!product) throw new HttpError(400, 'Unknown product.');
  if (product.id.startsWith('plan:agency') && principal.workspace.kind !== 'agency') {
    throw new HttpError(400, 'The Agency plan is for agency workspaces. Create one from Settings → Workspace.');
  }
  if (product.id.startsWith('plan:yatri') && principal.workspace.kind !== 'personal') {
    throw new HttpError(400, 'Agency workspaces use the Agency plan.');
  }
  return product;
}

export async function createOrder(db: Database, principal: Principal, productId: string, ip: string) {
  requirePermission(principal, 'billing.manage');
  if (config.payments.mode === 'off') throw new HttpError(503, 'Payments are not enabled on this server.');
  const product = assertSellable(principal, productId);
  const receipt = newId('rcpt');

  let orderId: string;
  if (config.payments.mode === 'razorpay') {
    const order = await razorpay<{ id: string; amount: number; currency: string }>('POST', '/orders', {
      amount: product.amountPaise,
      currency: 'INR',
      receipt,
      notes: { workspace_id: principal.workspace.id, product: product.id },
    });
    if (order.amount !== product.amountPaise || order.currency !== 'INR') throw new HttpError(502, 'The gateway created a mismatched order. Nothing was charged.');
    orderId = order.id;
  } else {
    orderId = `demo_${receipt.slice(5)}`;
  }

  db.run('INSERT INTO billing_orders (id, workspace_id, product, amount_paise, currency, gateway, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
    orderId,
    principal.workspace.id,
    product.id,
    product.amountPaise,
    'INR',
    config.payments.mode,
    'created',
    principal.user.id,
    nowIso(),
  ]);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'billing.order_created', target: orderId, meta: { product: product.id, amountPaise: product.amountPaise }, ip });

  return {
    gateway: config.payments.mode,
    orderId,
    amountPaise: product.amountPaise,
    currency: 'INR',
    label: product.label,
    keyId: config.payments.mode === 'razorpay' ? config.payments.keyId : null,
    prefill: { name: principal.user.name, email: principal.user.email, contact: principal.user.phone ?? '' },
  };
}

/** Called after Razorpay Checkout returns. The signature proves the browser did not invent the payment. */
export async function verifyCheckout(db: Database, principal: Principal, input: { orderId: string; paymentId: string; signature: string }, ip: string) {
  requirePermission(principal, 'billing.manage');
  if (config.payments.mode !== 'razorpay') throw new HttpError(400, 'Live checkout is not enabled on this server.');
  const order = db.one<OrderRow>('SELECT * FROM billing_orders WHERE id = ? AND workspace_id = ?', [input.orderId, principal.workspace.id]);
  if (!order) throw new HttpError(404, 'Order not found for this workspace.');

  const expected = hmacSha256Hex(config.payments.keySecret, `${order.id}|${input.paymentId}`);
  if (!safeEqual(expected, input.signature)) throw new HttpError(400, 'The payment signature did not verify.');

  // Never trust the browser for amount or status: ask the gateway.
  const payment = await razorpay<{ id: string; order_id: string; amount: number; currency: string; status: string }>('GET', `/payments/${encodeURIComponent(input.paymentId)}`);
  if (payment.order_id !== order.id || payment.amount !== order.amount_paise || payment.currency !== order.currency) {
    throw new HttpError(400, 'The payment does not match this order.');
  }
  if (payment.status === 'authorized') {
    // Auto-capture is on in the dashboard; the webhook completes it within seconds.
    return { status: 'pending' as const };
  }
  if (payment.status !== 'captured') throw new HttpError(400, `Payment is ${payment.status}. Nothing was applied.`);
  fulfilOrder(db, order.id, payment.id, payment.amount, payment.currency, 'checkout', ip);
  return { status: 'paid' as const };
}

/** Demo gateway only: completes an order without money moving, so the whole flow can be tried locally. */
export function completeDemoOrder(db: Database, principal: Principal, orderId: string, ip: string) {
  requirePermission(principal, 'billing.manage');
  if (config.payments.mode !== 'demo') throw new HttpError(404, 'Not found.');
  const order = db.one<OrderRow>("SELECT * FROM billing_orders WHERE id = ? AND workspace_id = ? AND gateway = 'demo'", [orderId, principal.workspace.id]);
  if (!order) throw new HttpError(404, 'Order not found for this workspace.');
  fulfilOrder(db, order.id, `demo_pay_${order.id.slice(5)}`, order.amount_paise, order.currency, 'demo', ip);
  return { status: 'paid' as const };
}

/**
 * Razorpay webhooks: the safety net when the browser closes before
 * verification. Signed over the raw body; each event id is processed once.
 */
export function handleWebhook(db: Database, rawBody: Buffer, signature: string | undefined, eventId: string | undefined) {
  if (!config.payments.webhookSecret) throw new HttpError(503, 'Webhook secret is not configured.');
  if (!signature || !safeEqual(hmacSha256Hex(config.payments.webhookSecret, rawBody), signature)) throw new HttpError(400, 'Invalid webhook signature.');

  const event = JSON.parse(rawBody.toString('utf8')) as {
    event: string;
    payload?: { payment?: { entity?: { id: string; order_id: string; amount: number; currency: string; status: string } } };
  };
  const id = eventId ?? `${event.event}:${event.payload?.payment?.entity?.id ?? 'unknown'}`;
  const fresh = db.run('INSERT OR IGNORE INTO webhook_events (id, type, received_at) VALUES (?, ?, ?)', [id, event.event, nowIso()]).changes > 0;
  if (!fresh) return { status: 'duplicate' };

  const payment = event.payload?.payment?.entity;
  if ((event.event === 'payment.captured' || event.event === 'order.paid') && payment?.status === 'captured') {
    const order = db.one<OrderRow>('SELECT * FROM billing_orders WHERE id = ?', [payment.order_id]);
    if (order) fulfilOrder(db, order.id, payment.id, payment.amount, payment.currency, 'webhook', null);
  }
  return { status: 'ok' };
}

/** Idempotent: checkout verification and the webhook may both arrive; the order is applied once. */
function fulfilOrder(db: Database, orderId: string, paymentId: string, amount: number, currency: string, via: string, ip: string | null) {
  const applied = db.tx(() => {
    const order = db.one<OrderRow>('SELECT * FROM billing_orders WHERE id = ?', [orderId]);
    if (!order) throw new HttpError(404, 'Order not found.');
    if (order.status === 'paid') {
      if (order.payment_id !== paymentId) throw new HttpError(409, 'This order was already paid by another payment.');
      return null;
    }
    if (amount !== order.amount_paise || currency !== order.currency) throw new HttpError(400, 'Paid amount does not match the order.');

    db.run("UPDATE billing_orders SET status = 'paid', payment_id = ?, paid_at = ? WHERE id = ? AND status = 'created'", [paymentId, nowIso(), order.id]);

    if (order.product === DEEP_PACK.id) {
      db.run('INSERT INTO credits (workspace_id, deep_credits) VALUES (?, ?) ON CONFLICT(workspace_id) DO UPDATE SET deep_credits = deep_credits + excluded.deep_credits', [
        order.workspace_id,
        DEEP_PACK.credits,
      ]);
    } else {
      const [, planId, interval] = order.product.split(':') as [string, PlanId, BillingInterval];
      const current = db.one<SubscriptionRow>('SELECT * FROM subscriptions WHERE workspace_id = ?', [order.workspace_id]);
      // Renewing the same plan early stacks on the remaining time; anything else starts today.
      const stacks = current?.plan_id === planId && current.current_period_end && current.current_period_end > nowIso();
      const start = stacks ? current!.current_period_start! : nowIso();
      const from = stacks ? new Date(current!.current_period_end!) : new Date();
      const end = addDaysIso(interval === 'year' ? 365 : 30, from);
      db.run(
        `INSERT INTO subscriptions (workspace_id, plan_id, billing_interval, current_period_start, current_period_end, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET plan_id = excluded.plan_id, billing_interval = excluded.billing_interval,
           current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end, updated_at = excluded.updated_at`,
        [order.workspace_id, planId, interval, start, end, nowIso()],
      );
    }
    audit(db, { workspaceId: order.workspace_id, userId: order.created_by, action: 'billing.paid', target: order.id, meta: { product: order.product, amountPaise: amount, via }, ip });
    return order;
  });

  if (applied) {
    const user = findUser(db, applied.created_by);
    const workspace = findWorkspace(db, applied.workspace_id);
    if (user && workspace) {
      sendMail(db, user.email, 'Payment received: Raahgir', `Thank you. ${productOf(applied.product)?.label ?? applied.product} is now active for ${workspace.name}.\nAmount: ₹${(amount / 100).toLocaleString('en-IN')} (inclusive of GST)\nPayment: ${paymentId}`);
    }
  }
}

export function listOrders(db: Database, workspaceId: string) {
  return db
    .all<OrderRow & { created_at: string; paid_at: string | null }>("SELECT * FROM billing_orders WHERE workspace_id = ? AND status = 'paid' ORDER BY paid_at DESC LIMIT 100", [workspaceId])
    .map((order) => ({
      id: order.id,
      label: productOf(order.product)?.label ?? order.product,
      amountPaise: order.amount_paise,
      currency: order.currency,
      gateway: order.gateway,
      paymentId: order.payment_id,
      paidAt: order.paid_at,
      invoiceNumber: `RG-${(order.paid_at ?? order.created_at).slice(0, 7).replace('-', '')}-${order.id.slice(-6).toUpperCase()}`,
    }));
}
