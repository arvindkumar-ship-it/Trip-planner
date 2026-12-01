import type { ReactNode } from 'react';
import { Link, useDocumentTitle } from '../../router';
import { useSession } from '../../session';

export function Agencies() {
  useDocumentTitle('For travel agents');
  const { session } = useSession();
  const start = session ? '/app/settings/workspace?create=agency' : '/signup?intent=agency';
  return (
    <>
      <section className="hero hero--compact rg-ground rg-ground--jaal">
        <div className="hero__inner hero__inner--single">
          <p className="eyebrow">Raahgir for agencies</p>
          <h1>Family and pilgrimage groups, planned in minutes under your own name</h1>
          <p className="hero__lead">
            Families are your core business, and they are the hardest itineraries to get right. Raahgir does the hour-by-hour work for every person, and your
            client sees your agency on the plan.
          </p>
          <div className="hero__actions">
            <Link to={start} className="button button--primary hero__cta">
              Create an agency workspace
            </Link>
            <Link to="/pricing" className="button button--secondary hero__cta">
              See Agency pricing
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section__inner trust-grid">
          {[
            ['Seats with roles', 'Owner, admins, planners and viewers. Planners make trips; viewers can only read. Remove someone and their API keys stop working too.'],
            ['Client names on every trip', 'Search trips by family or client. Duplicate last year’s Sharma family trip and replan it for this December in one click.'],
            ['Your brand on shared plans', 'The WhatsApp link your client opens shows your agency’s name, colour and phone number, not ours.'],
            ['A cab plan that makes sense', 'Splits tell your driver exactly where to drop the smaller group and when to pick everyone up.'],
            ['REST API', 'Create and plan trips from your CRM or booking system with a workspace API key. Every call is metered and logged.'],
            ['Activity log', 'Who planned, shared, invited or paid, with time and IP. Useful when a client asks what changed.'],
          ].map(([title, body]) => (
            <article key={title} className="trust rg-card">
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section section--band">
        <div className="section__inner split-feature">
          <div>
            <div className="rg-section-title">
              <h2>Plan from your own systems</h2>
            </div>
            <p className="section__lead">One call creates a trip and plans it. The answer is the full hour-by-hour plan, with every split and every reason.</p>
            <p className="muted">Keys start with rgk_, are shown once and stored hashed. Limit: 60 requests a minute per key.</p>
          </div>
          <pre className="code rg-card">
            <code>{`curl https://raahgir.in/api/v1/trips \\
  -H "Authorization: Bearer rgk_xxxxxxxx_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Sharma family, Dec",
    "clientName": "Sharma",
    "plan": "standard",
    "draft": {
      "cityId": "jaipur", "startDate": "2026-12-18",
      "days": 2, "dayStart": "08:30", "dayEnd": "21:00",
      "mustSee": ["amber-fort"], "exclude": [],
      "depth": "standard",
      "members": [{ "name": "Dadi", "ageBand": "senior",
        "mobility": "limited", "pace": "relaxed",
        "vegetarian": true, "heatTolerance": 0.15,
        "crowdTolerance": 0.3, "feelings": { "spiritual": "like" },
        "comparisons": [] }]
    }
  }'`}</code>
          </pre>
        </div>
      </section>
    </>
  );
}

function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  useDocumentTitle(title);
  return (
    <section className="section">
      <article className="section__inner legal rg-card">
        <h1>{title}</h1>
        <p className="meta">Last updated {updated}</p>
        {children}
      </article>
    </section>
  );
}

export function Privacy() {
  return (
    <LegalPage title="Privacy" updated="26 November 2026">
      <p>Raahgir plans trips. To do that we keep what you tell us about the people travelling, and nothing we do not need.</p>
      <h2>What we keep</h2>
      <ul>
        <li>Your account: name, email, and optionally phone and home city.</li>
        <li>Travellers you save: a first name, age band, walking ability, pace, heat and crowd comfort, food preference, and their “this or that” answers.</li>
        <li>Trips, the plans made from them, and feedback you choose to give after a trip.</li>
        <li>Payment records from Razorpay (order and payment ids, amount). We never see or store card or UPI details.</li>
        <li>Security records: sign-in sessions with device and IP, and an activity log for each workspace.</li>
      </ul>
      <h2>What we do not do</h2>
      <ul>
        <li>We do not sell or rent personal data, and we do not run third-party advertising trackers.</li>
        <li>Shared links show first names and age bands only, never tolerances, tastes or answers.</li>
        <li>Post-trip feedback is used to tune the planner only when you tick the consent box for it.</li>
      </ul>
      <h2>Your rights</h2>
      <p>
        Under the Digital Personal Data Protection Act, 2023 you can access, correct and erase your data. Profile → Your data lets you download everything as
        JSON or delete your account. For anything else, write to privacy@raahgir.in.
      </p>
    </LegalPage>
  );
}

export function Terms() {
  return (
    <LegalPage title="Terms" updated="1 December 2026">
      <p>By using Raahgir you agree to these terms.</p>
      <h2>The plan is advice</h2>
      <p>
        Timings, closures, prices and crowd levels come from our city data and models. They can be wrong or change. Check opening hours and conditions before
        you travel, and use your own judgement about what each person can manage, especially heat and walking for older travellers and children.
      </p>
      <h2>Accounts and workspaces</h2>
      <p>Keep your password private. Workspace owners are responsible for the people they invite and for the API keys they create.</p>
      <h2>Payments</h2>
      <p>Plans are prepaid for the period shown at checkout and do not renew automatically. Prices are in INR and include GST. If a plan run fails on our side its credit is returned automatically.</p>
      <h2>Fair use</h2>
      <p>Do not scrape, resell plans in bulk without an Agency plan, or attempt to break the service. We may suspend workspaces that do.</p>
      <h2>Ownership</h2>
      <p>
        Raahgir, its name and logo, its design, text, maps and software are owned by Arvind Kumar and protected by the Copyright Act, 1957 and other laws of
        India. Your trips and the details you enter stay yours.
      </p>
      <p>
        You may not copy, reproduce, modify, reverse engineer, decompile or republish any part of the service, its design or its code, or build a copy of it,
        without written permission. Doing so may lead to legal action and to your account being closed.
      </p>
    </LegalPage>
  );
}

export function NotFound() {
  useDocumentTitle('Not found');
  return (
    <section className="section">
      <div className="section__inner">
        <div className="rg-empty rg-card empty">
          <h1>This road does not go anywhere</h1>
          <p>The page you wanted is not here. It may have moved, or the link was mistyped.</p>
          <Link to="/" className="button button--primary">
            Back to Raahgir
          </Link>
        </div>
      </div>
    </section>
  );
}
