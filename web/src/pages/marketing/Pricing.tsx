import { useState } from 'react';
import { api, type Catalog, type PlanDefinition } from '../../api';
import { Link, useDocumentTitle } from '../../router';
import { useSession } from '../../session';
import { Badge, Loading, formatInr, useLoad } from '../../components/kit';
import { Segmented } from '../../components/ui';

type Interval = 'month' | 'year';

export function priceLine(plan: PlanDefinition, interval: Interval) {
  if (plan.pricePaise.month === 0) return { main: '₹0', sub: 'free forever' };
  if (interval === 'year') return { main: formatInr(plan.pricePaise.year), sub: `a year · ${formatInr(Math.round(plan.pricePaise.year / 12))}/month` };
  return { main: formatInr(plan.pricePaise.month), sub: 'a month' };
}

export const yearlySaving = (plan: PlanDefinition) => (plan.pricePaise.month === 0 ? 0 : Math.round((1 - plan.pricePaise.year / (plan.pricePaise.month * 12)) * 100));

/** Plan cards, read from the server's catalogue so the page can never disagree with checkout. */
export function PricingCards({ compact = false, onChoose, currentPlan }: { compact?: boolean; onChoose?: (plan: PlanDefinition, interval: Interval) => void; currentPlan?: string }) {
  const { state } = useLoad<Catalog>(api.pricing);
  const { session } = useSession();
  const [interval, setBillingInterval] = useState<Interval>('year');

  if (state.status !== 'ready') return state.status === 'loading' ? <Loading label="Loading prices…" /> : <p className="muted">Prices could not be loaded.</p>;
  const { plans, deepPack } = state.data;

  return (
    <div className="pricing">
      <div className="pricing__toggle">
        <Segmented
          label="Billing"
          value={interval}
          options={[
            { value: 'month', label: 'Monthly' },
            { value: 'year', label: `Yearly, save ${yearlySaving(plans[1]!)}%` },
          ]}
          onChange={setBillingInterval}
        />
      </div>
      <div className="pricing__grid">
        {plans.map((plan) => {
          const price = priceLine(plan, interval);
          const featured = plan.id === 'yatri';
          const current = currentPlan === plan.id;
          return (
            <article key={plan.id} className={`price-card rg-card${featured ? ' price-card--featured' : ''}`}>
              {featured ? <span className="price-card__ribbon">Most families</span> : null}
              <h3>{plan.name}</h3>
              <p className="muted">{plan.tagline}</p>
              <p className="price-card__price">
                <span>{price.main}</span> <span className="meta">{price.sub}</span>
              </p>
              <ul className="checklist checklist--small">
                {plan.features.slice(0, compact ? 4 : undefined).map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
              <div className="price-card__action">
                {current ? (
                  <Badge tone="success">Your current plan</Badge>
                ) : onChoose && plan.id !== 'free' ? (
                  <button type="button" className={`button ${featured ? 'button--primary' : 'button--secondary'}`} onClick={() => onChoose(plan, interval)}>
                    Choose {plan.name}
                  </button>
                ) : onChoose ? null : (
                  <Link
                    to={session ? (plan.id === 'free' ? '/app' : '/app/settings/billing') : plan.id === 'agency' ? '/signup?intent=agency' : '/signup'}
                    className={`button ${featured ? 'button--primary' : 'button--secondary'}`}
                  >
                    {plan.id === 'free' ? 'Start free' : plan.id === 'agency' ? 'Start an agency workspace' : `Get ${plan.name}`}
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <p className="pricing__pass rg-band">
        <strong>Travel once a year?</strong> A {deepPack.name} gives {deepPack.credits} deep plans for {formatInr(deepPack.pricePaise)}, and they never expire. Works on any plan, Explorer included.
      </p>
    </div>
  );
}

const MATRIX: Array<[string, (plan: PlanDefinition) => string]> = [
  ['Plans a month', (p) => p.limits.standardPlansPerMonth.toLocaleString('en-IN')],
  ['Deep plans a month', (p) => (p.limits.deepPlansPerMonth ? p.limits.deepPlansPerMonth.toLocaleString('en-IN') : 'With a Trip pass')],
  ['Longest trip', (p) => `${p.limits.maxDays} days`],
  ['Travellers per trip', (p) => String(p.limits.maxTravellers)],
  ['People who can edit', (p) => String(p.limits.seats)],
  ['Saved family profiles', (p) => p.limits.savedTravellers.toLocaleString('en-IN')],
  ['Plans running at once', (p) => String(p.limits.concurrentPlans)],
  ['Share links', () => 'Yes'],
  ['Calendar export (.ics)', (p) => (p.limits.calendarExport ? 'Yes' : 'No')],
  ['Your brand on shared plans', (p) => (p.limits.branding ? 'Yes' : 'No')],
  ['REST API and keys', (p) => (p.limits.apiAccess ? 'Yes' : 'No')],
];

export function Pricing() {
  useDocumentTitle('Pricing');
  const { state } = useLoad<Catalog>(api.pricing);
  return (
    <>
      <section className="hero hero--compact rg-ground rg-ground--jaal">
        <div className="hero__inner hero__inner--single">
          <p className="eyebrow">Pricing</p>
          <h1>Free for your next trip. Fair when you travel often.</h1>
          <p className="hero__lead">Prepaid passes for a month or a year: pay by UPI, nothing renews behind your back, prices include GST.</p>
        </div>
      </section>
      <section className="section">
        <div className="section__inner">
          <PricingCards />
        </div>
      </section>
      {state.status === 'ready' ? (
        <section className="section section--band">
          <div className="section__inner">
            <div className="rg-section-title">
              <h2>Compare every limit</h2>
            </div>
            <div className="table-wrap rg-card">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Included</th>
                    {state.data.plans.map((plan) => (
                      <th key={plan.id} scope="col">
                        {plan.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {MATRIX.map(([label, value]) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      {state.data.plans.map((plan) => (
                        <td key={plan.id}>{value(plan)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}
      <section className="section">
        <div className="section__inner faq">
          <div className="rg-section-title">
            <h2>Billing questions</h2>
          </div>
          {[
            ['What is a deep plan?', 'The same planner searching five times longer, with five times more traffic simulations. It finds better splits and rest breaks for big or difficult groups. Standard plans are already good for most trips.'],
            ['What happens when my pass ends?', 'Your workspace moves to Explorer. Every trip, plan and family profile stays; you just get Explorer’s limits until you renew.'],
            ['Can I renew early?', 'Yes. Renewing the same plan adds the new month or year after the time you already have.'],
            ['Do you give GST invoices?', 'Every payment has an invoice number in Plan & billing. Add your GSTIN by writing to billing@raahgir.in.'],
            ['Refunds?', 'If a plan run fails on our side, the credit is returned automatically. For anything else, write to us within 7 days of paying.'],
          ].map(([q, a]) => (
            <details key={q} className="faq__item rg-card">
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
