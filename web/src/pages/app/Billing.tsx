import { useState } from 'react';
import { api, type BillingInfo, type Order } from '../../api';
import { useDocumentTitle, useLocation } from '../../router';
import { useSession, useSignedIn } from '../../session';
import { Badge, Loading, LoadError, Modal, UsageMeter, formatInr, formatWhen, useAction, useLoad } from '../../components/kit';
import { Button, Notice } from '../../components/ui';
import { PricingCards } from '../marketing/Pricing';

/* ------------------------------------------------------------------------------------------
 * Razorpay Checkout: loaded only when someone pays, verified on the server.
 * ---------------------------------------------------------------------------------------- */

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, handler: (response: { error: { description: string } }) => void) => void };
  }
}

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load the payment window. Check your connection.'));
    document.head.appendChild(script);
  });
}

function openRazorpay(order: Order): Promise<RazorpayResponse> {
  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay!({
      key: order.keyId,
      amount: order.amountPaise,
      currency: order.currency,
      order_id: order.orderId,
      name: 'Raahgir',
      description: order.label,
      prefill: order.prefill,
      theme: { color: '#9b2f1f' },
      handler: resolve,
      modal: { ondismiss: () => reject(new Error('Payment window closed. Nothing was charged.')) },
    });
    checkout.on('payment.failed', (response) => reject(new Error(response.error.description || 'The payment failed. Nothing was charged.')));
    checkout.open();
  });
}

/**
 * Paid plans are not on sale yet. Checkout stays wired (demo or Razorpay) so it can be switched back on
 * by setting this to false; while it is true, any purchase stops before an order is made.
 */
const PLANS_PAUSED = true;

export function Billing() {
  useDocumentTitle('Plan & billing');
  const session = useSignedIn();
  const { refresh } = useSession();
  const { search } = useLocation();
  const info = useLoad<BillingInfo>(api.billing, [session.workspace.id]);
  const [demoOrder, setDemoOrder] = useState<Order | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pausedNote, setPausedNote] = useState(false);
  const { busy, error, run } = useAction();

  if (info.state.status === 'loading') return <Loading />;
  if (info.state.status === 'failed') return <LoadError error={info.state.error} onRetry={() => void info.reload()} />;
  const billing = info.state.data;
  const current = billing.catalog.plans.find((plan) => plan.id === billing.planId)!;
  const agency = session.workspace.kind === 'agency';

  const afterPaid = async (label: string) => {
    setDone(`${label} is active. Thank you!`);
    await Promise.all([info.reload(), refresh()]);
  };

  const buy = (product: string) =>
    void run(async () => {
      if (PLANS_PAUSED) {
        // A quiet note at the top of the page, not an error: bring it into view.
        setPausedNote(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const order = await api.createOrder(product);
      if (order.gateway === 'demo') {
        setDemoOrder(order);
        return;
      }
      await loadRazorpay();
      const response = await openRazorpay(order);
      const result = await api.verifyPayment(response.razorpay_order_id, response.razorpay_payment_id, response.razorpay_signature);
      if (result.status === 'pending') setDone('Payment received. It is being confirmed and will show here in a minute.');
      else await afterPaid(order.label);
    });

  return (
    <div className="page">
      <header className="app-heading">
        <div>
          <p className="eyebrow">Settings · {session.workspace.name}</p>
          <h1>Plan & billing</h1>
          <p className="muted">Prepaid passes: nothing renews without you. Prices include GST.</p>
        </div>
      </header>

      {search.get('welcome') === 'agency' ? <Notice tone="success">Your agency workspace is ready. Choose the Agency plan to add your team, your brand and API access.</Notice> : null}
      {billing.payments === 'demo' && !PLANS_PAUSED ? (
        <Notice tone="info">
          Demo payments are on (no Razorpay keys on this server). Checkout completes without money moving, so you can try every plan. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to take real payments.
        </Notice>
      ) : null}
      {pausedNote ? <Notice tone="info">Paid plans are not open yet. Everything on your current plan keeps working, so you can go on planning trips as usual.</Notice> : null}
      {done ? <Notice tone="success">{done}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <section className="panel rg-card current-plan">
        <div className="panel__heading panel__heading--row">
          <div>
            <h2>
              {current.name} <Badge tone={current.id === 'free' ? 'neutral' : 'accent'}>{billing.interval ? `${billing.interval}ly pass` : 'free'}</Badge>
            </h2>
            <p className="muted">{billing.periodEnd ? `Active until ${formatWhen(billing.periodEnd)}. Renewing now adds time after that date.` : current.tagline}</p>
          </div>
        </div>
        <div className="usage-grid">
          <UsageMeter label="Standard plans this month" used={billing.usage.standard.used} limit={billing.usage.standard.limit} />
          <UsageMeter label="Deep plans this month" used={billing.usage.deep.used} limit={billing.usage.deep.limit} extra={billing.usage.deepCredits ? `+ ${billing.usage.deepCredits} Trip pass credits` : undefined} />
          <UsageMeter label="Seats" used={billing.usage.seats.used} limit={billing.usage.seats.limit} />
          <UsageMeter label="Saved travellers" used={billing.usage.savedTravellers.used} limit={billing.usage.savedTravellers.limit} />
        </div>
      </section>

      {billing.canManage && billing.payments !== 'off' ? (
        <>
          <section aria-labelledby="choose-plan">
            <div className="rg-section-title">
              <h2 id="choose-plan">Change plan</h2>
            </div>
            {agency ? <p className="muted">Agency workspaces use the Agency plan. Yatri is for personal and family workspaces.</p> : null}
            <PricingCards
              currentPlan={billing.planId}
              onChoose={(plan, interval) => {
                if (agency !== (plan.id === 'agency')) {
                  window.alert(agency ? 'Switch to your personal workspace to buy Yatri.' : 'Create an agency workspace (Settings → Workspace) to buy the Agency plan.');
                  return;
                }
                buy(`plan:${plan.id}:${interval}`);
              }}
            />
          </section>
          <section className="panel rg-band">
            <div className="panel__heading panel__heading--row">
              <div>
                <h2>{billing.catalog.deepPack.name}</h2>
                <p className="muted">
                  {billing.catalog.deepPack.credits} deep plans that never expire, on any plan. For the family that travels once a year.
                </p>
              </div>
              <Button variant="primary" loading={busy} onClick={() => buy(billing.catalog.deepPack.id)}>
                Buy for {formatInr(billing.catalog.deepPack.pricePaise)}
              </Button>
            </div>
          </section>
        </>
      ) : !billing.canManage ? (
        <Notice tone="info">Only owners and admins can change the plan.</Notice>
      ) : (
        <Notice tone="warning">Payments are turned off on this server.</Notice>
      )}

      {billing.canManage ? (
        <section className="panel rg-card">
          <div className="panel__heading">
            <h2>Payments and invoices</h2>
          </div>
          {billing.orders.length === 0 ? (
            <p className="muted">No payments yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Invoice</th>
                    <th scope="col">Date</th>
                    <th scope="col">Item</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Payment</th>
                  </tr>
                </thead>
                <tbody>
                  {billing.orders.map((order) => (
                    <tr key={order.id}>
                      <th scope="row">{order.invoiceNumber}</th>
                      <td>{formatWhen(order.paidAt)}</td>
                      <td>{order.label}</td>
                      <td>{formatInr(order.amountPaise)}</td>
                      <td className="meta">
                        {order.paymentId} {order.gateway === 'demo' ? <Badge tone="warning">demo</Badge> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {demoOrder ? (
        <Modal
          title="Demo checkout"
          onClose={() => setDemoOrder(null)}
          footer={
            <>
              <Button onClick={() => setDemoOrder(null)}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  void run(async () => {
                    await api.completeDemoOrder(demoOrder.orderId);
                    const label = demoOrder.label;
                    setDemoOrder(null);
                    await afterPaid(label);
                  })
                }
              >
                Pay {formatInr(demoOrder.amountPaise)} (demo)
              </Button>
            </>
          }
        >
          <div className="demo-checkout">
            <p>
              <strong>{demoOrder.label}</strong>
            </p>
            <p className="demo-checkout__amount">{formatInr(demoOrder.amountPaise)}</p>
            <p className="muted">This server has no payment gateway keys, so this window stands in for Razorpay. Order {demoOrder.orderId} is applied exactly as a real payment would be, without any money moving.</p>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}