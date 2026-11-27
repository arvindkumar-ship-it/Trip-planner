import { Link, useDocumentTitle } from '../../router';
import { useSession } from '../../session';
import { MemberChip } from '../../components/ui';
import { PricingCards } from './Pricing';

const PAINS = [
  { who: 'Dadi', what: 'climbs Amber Fort at 1 pm in 38°C because it was "next on the list".', tint: 0 },
  { who: 'Chintu', what: 'is dragged through a third museum and sulks till dinner.', tint: 3 },
  { who: 'Riya', what: 'wanted sunset at Nahargarh, but the plan had you back at the hotel by 6.', tint: 1 },
];

const STEPS = [
  { title: 'Tell us who is going', body: 'Age, walking, pace, heat and crowds, veg or not. Saved once per person, reused on every trip.' },
  { title: 'Six "this or that" taps each', body: 'Amber Fort or the hand-printing museum? Each answer is chosen to teach the planner the most about that person.' },
  { title: 'Raahgir searches thousands of days', body: 'Day orders, rest breaks and group splits, then every day is replayed against a thousand rounds of random traffic.' },
  { title: 'Share it to the family group', body: 'A clean link for WhatsApp, every stop with its reasons, and a calendar file for every phone.' },
];

const TRUST = [
  { title: 'A taste profile per person', body: 'Learned from your answers with a Bradley–Terry model, not guessed from one "interests" box for the whole family.' },
  { title: 'An energy budget per person', body: 'Heat, steps and walking drain it, rest restores it. A tired grandparent enjoys less, an exhausted one costs the whole day.' },
  { title: 'Heat and crowds by the hour', body: 'Exposed forts move to cool mornings. Temples avoid the aarti rush for people who dislike crowds.' },
  { title: 'Family rules for splitting', body: 'Children always stay with an able adult. Nobody with limited mobility goes alone. A side trip must fit inside the main visit.' },
  { title: 'Tested against traffic', body: 'Every day is replayed with random delays, so the plan can tell you: "back by 8:40 pm on 9 days out of 10".' },
  { title: 'Reasons you can check', body: 'Each stop says why it is at that hour, computed from the same numbers the planner used. No chatbot writes them.' },
];

const COMPARE: Array<[string, string, string, string]> = [
  ['Plans for each person, not an average traveller', 'Yes', 'No', 'Sometimes'],
  ['Splits the group for an hour and regroups at the exit', 'Yes', 'No', 'Rarely'],
  ['Moves forts and climbs out of the midday heat', 'Yes, by forecast hour', 'No', 'From experience'],
  ['Knows temple midday closures and weekly offs', 'Yes', 'Often wrong', 'Yes'],
  ['Shows how likely each stop is to happen', 'Yes, 1,000+ traffic runs', 'No', 'No'],
  ['Same answer every time for the same family', 'Yes, reproducible', 'Changes per prompt', 'Depends on the agent'],
];

/** Step numbers are shown in Devanagari, as on a painted manuscript; screen readers hear the Latin digit. */
const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

const FAQ = [
  { q: 'Which cities can I plan?', a: 'All of Rajasthan: Jaipur, Udaipur, Jodhpur, Jaisalmer, Pushkar and Ajmer, Mount Abu, Bikaner, Chittorgarh, Ranthambore, Bundi, Kota, Bharatpur, Alwar and Sariska, and Shekhawati, with day trips such as Kumbhalgarh, Ranakpur, Nathdwara, Sam dunes and Khatu Shyam Ji. Varanasi and Goa are next. Each city is added with timings, closures and crowd curves rather than scraped lists, so it takes time.' },
  { q: 'Is this an AI chatbot itinerary?', a: 'No. Raahgir is an optimiser. It scores every person at every hour and searches for the day that protects the person having the worst time. The explanations come from those numbers.' },
  { q: 'What does a split look like?', a: 'At Amber Fort, Papa and Riya climb the ramparts while Dadi and Mummy see the Anokhi hand-printing museum two minutes away. The plan shows both lanes and the time everyone meets at the exit.' },
  { q: 'Do you sell my family’s data?', a: 'No. Revenue comes from subscriptions, Trip passes and agency seats. Shared links show first names only, and you can export or delete everything from your profile.' },
  { q: 'How do I pay?', a: 'UPI, cards and netbanking through Razorpay. Plans are prepaid passes for a month or a year, so nothing renews without you choosing it. Prices include GST.' },
];

export function Landing() {
  useDocumentTitle('');
  const { session } = useSession();
  const start = session ? '/app/trips/new' : '/signup';

  return (
    <>
      <section className="hero rg-ground rg-ground--jaal">
        <div className="hero__inner">
          <div className="hero__copy rg-mehrab">
            <p className="eyebrow">Family trip planner for India</p>
            <h1>
              One trip plan that works for Dadi, Papa <em>and</em> Riya. Hour by hour.
            </h1>
            <p className="hero__lead">
              Raahgir plans each hour around each person. When a stop suits only some of you, it splits the group for that hour and brings everyone back
              together at the exit.
            </p>
            <div className="hero__actions">
              <Link to={start} className="button button--primary hero__cta">
                Plan your trip free
              </Link>
              <Link to="/try" className="button button--secondary hero__cta">
                Try it without an account
              </Link>
            </div>
            <p className="meta">No card needed · 8 free plans every month · 14 Rajasthan cities live now</p>
          </div>
          <PlanPreview />
        </div>
      </section>

      <section className="section" aria-labelledby="pain-title">
        <div className="section__inner">
          <div className="rg-section-title">
            <h2 id="pain-title">Every planner makes one itinerary for one imaginary person</h2>
          </div>
          <p className="section__lead">Indian families rarely travel as one kind of traveller. So somebody’s day is always the one that gets ruined.</p>
          <div className="pain-grid">
            {PAINS.map((pain) => (
              <article key={pain.who} className="pain rg-card">
                <MemberChip name={pain.who} index={pain.tint} />
                <p>{pain.what}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section rg-ground rg-ground--green" id="how" aria-labelledby="how-title">
        <div className="section__inner">
          <div className="rg-section-title">
            <h2 id="how-title">How it works</h2>
          </div>
          <ol className="steps-grid">
            {STEPS.map((step, index) => (
              <li key={step.title} className="step-card rg-card rg-mehrab">
                <span className="step-card__number">
                  <span aria-hidden="true">{DEVANAGARI_DIGITS[index + 1]}</span>
                  <span className="visually-hidden">Step {index + 1}</span>
                </span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section section--pond" aria-labelledby="split-title">
        <div className="section__inner split-feature">
          <div>
            <p className="eyebrow">The thing nobody else does</p>
            <div className="rg-section-title">
              <h2 id="split-title">Split for an hour. Meet at the exit.</h2>
            </div>
            <p className="section__lead">
              While Papa and Riya climb Amber Fort, Dadi and Mummy see the hand-printing museum two minutes away. While the family is at Jantar Mantar, Dadi
              takes darshan at Govind Dev Ji next door. Nobody waits in the sun, nobody is bored, and everyone has lunch together.
            </p>
            <ul className="checklist">
              <li>Children always stay with an able-bodied adult</li>
              <li>Nobody with limited mobility is ever sent alone</li>
              <li>The side trip, travel included, fits inside the main visit</li>
              <li>A split only happens when it beats staying together, energy saved for later included</li>
            </ul>
          </div>
          <SplitDiagram />
        </div>
      </section>

      <section className="section rg-ground rg-ground--mehrab" aria-labelledby="trust-title">
        <div className="section__inner">
          <div className="rg-section-title">
            <h2 id="trust-title">Why you can trust the plan</h2>
          </div>
          <div className="trust-grid">
            {TRUST.map((item) => (
              <article key={item.title} className="trust rg-card">
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="compare-title">
        <div className="section__inner">
          <div className="rg-section-title">
            <h2 id="compare-title">Raahgir, a chatbot itinerary, and a spreadsheet from an agent</h2>
          </div>
          <div className="table-wrap rg-card">
            <table className="table compare">
              <thead>
                <tr>
                  <th scope="col">What the family needs</th>
                  <th scope="col" className="compare__us">
                    Raahgir
                  </th>
                  <th scope="col">Chatbot itinerary</th>
                  <th scope="col">Agent’s spreadsheet</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE.map(([need, us, chat, agent]) => (
                  <tr key={need}>
                    <th scope="row">{need}</th>
                    <td className="compare__us">{us}</td>
                    <td>{chat}</td>
                    <td>{agent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section rg-ground rg-ground--damask" aria-labelledby="agency-title">
        <div className="section__inner agency-band">
          <div>
            <p className="eyebrow">For travel agents and tour operators</p>
            <h2 id="agency-title">Plan family and pilgrimage groups in minutes, under your own name</h2>
            <p className="section__lead">Seats for your team with roles, client names on every trip, your agency’s name and phone on every shared itinerary, and a REST API for your CRM.</p>
            <Link to="/agencies" className="button button--secondary">
              See the Agency plan
            </Link>
          </div>
          <dl className="agency-stats">
            <div>
              <dt>Seats</dt>
              <dd>15</dd>
            </div>
            <div>
              <dt>Plans a month</dt>
              <dd>1,000</dd>
            </div>
            <div>
              <dt>Deep plans</dt>
              <dd>250</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="section" aria-labelledby="pricing-title">
        <div className="section__inner">
          <div className="rg-section-title rg-section-title--center">
            <h2 id="pricing-title">Simple prices, in rupees</h2>
          </div>
          <PricingCards compact />
        </div>
      </section>

      <section className="section rg-ground rg-ground--paisley" aria-labelledby="faq-title">
        <div className="section__inner faq">
          <div className="rg-section-title">
            <h2 id="faq-title">Questions families ask</h2>
          </div>
          {FAQ.map((item) => (
            <details key={item.q} className="faq__item rg-card">
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="section cta-band">
        <div className="section__inner cta-band__inner rg-bandhani">
          <h2>Your next trip, planned around everyone</h2>
          <p className="muted">Create a free account, save your family once, and plan Jaipur, Udaipur or Jaisalmer in about two minutes.</p>
          <Link to={start} className="button button--primary hero__cta">
            Start planning free
          </Link>
        </div>
      </section>
    </>
  );
}

/** A static picture of what a plan looks like, built from real UI pieces rather than a screenshot. */
function PlanPreview() {
  return (
    <figure className="plan-preview rg-card rg-folio rg-arch" aria-label="Example: a split at Amber Fort">
      <div className="plan-preview__head">
        <span className="rg-chip" data-cat="heritage">
          Day 1 · Sat 19 Dec · Jaipur
        </span>
        <span className="meta">Back by 20:40 on 9 days in 10</span>
      </div>
      <div className="plan-preview__row">
        <time>08:10</time>
        <div className="plan-preview__lanes">
          <div className="plan-preview__lane" data-cat="heritage">
            <div className="plan-preview__who">
              <MemberChip name="Papa" index={1} />
              <MemberChip name="Riya" index={2} />
            </div>
            <strong>Amber Fort</strong>
            <span className="meta">22°C · crowd 30% · ramparts before the heat</span>
          </div>
          <div className="plan-preview__lane plan-preview__lane--side">
            <div className="plan-preview__who">
              <MemberChip name="Dadi" index={0} />
              <MemberChip name="Mummy" index={3} />
            </div>
            <strong>Anokhi Museum of Hand Printing</strong>
            <span className="meta">2 min away · step-light · meets at the exit 10:05</span>
          </div>
        </div>
      </div>
      <div className="plan-preview__row">
        <time>12:40</time>
        <div className="plan-preview__lane" data-cat="food">
          <strong>Lunch together, pure veg</strong>
          <span className="meta">In the lunch window, before anyone is “still full”</span>
        </div>
      </div>
      <div className="plan-preview__row">
        <time>14:00</time>
        <div className="plan-preview__lane plan-preview__lane--rest">
          <strong>Rest at the hotel</strong>
          <span className="meta">Dadi’s energy is at 41%; 37°C outside</span>
        </div>
      </div>
      <figcaption className="plan-preview__fit">
        <span>Fit per person</span>
        <span>Dadi 82 · Papa 88 · Mummy 84 · Riya 91</span>
      </figcaption>
    </figure>
  );
}

/** The split drawn like a route on a painted map: two lanes leave together, part at 08:10 and meet at 10:05. */
function SplitDiagram() {
  const ink = '#2a1d15';
  const muted = '#5c4636';
  const hirmichi = '#9b2f1f';
  const indigo = '#2b3170';
  const gold = '#c39436';
  const label = { fontFamily: 'Cardo, Georgia, serif' };
  const stop = (x: number, y: number, r: number) => (
    <g>
      <circle cx={x} cy={y} r={r + 3} fill="#e6c36f" stroke="#86611d" strokeWidth="1" />
      <circle cx={x} cy={y} r={r} fill="#c8432a" />
      <circle cx={x} cy={y} r={r / 2.6} fill="#d9a12b" />
    </g>
  );
  /** A chhatri: the domed pavilion that marks a fort or a haveli on old maps. */
  const chhatri = (x: number, y: number, colour: string) => (
    <g fill={colour}>
      <path d={`M${x - 14} ${y} h28 v-3 h-28z`} />
      <path d={`M${x - 11} ${y - 3} v-13 h3 v13z M${x + 8} ${y - 3} v-13 h3 v13z M${x - 1.5} ${y - 3} v-13 h3 v13z`} />
      <path d={`M${x - 14} ${y - 16} h28 v-2.5 h-28z`} />
      <path d={`M${x - 11} ${y - 18.5} C${x - 11} ${y - 30} ${x + 11} ${y - 30} ${x + 11} ${y - 18.5}z`} />
      <path d={`M${x} ${y - 27} v-6`} stroke={colour} strokeWidth="1.6" />
      <circle cx={x} cy={y - 34} r="2" />
    </g>
  );
  return (
    <svg className="split-diagram" viewBox="0 0 420 270" role="img" aria-label="The family leaves together, splits into two lanes at 8:10, and regroups at 10:05">
      <rect x="1" y="1" width="418" height="268" fill="#fcf6e9" stroke="#b99766" />
      <rect x="7" y="7" width="406" height="256" fill="none" stroke={gold} strokeWidth="1.5" />
      <rect x="11" y="11" width="398" height="248" fill="none" stroke={hirmichi} strokeWidth="0.75" />
      <g transform="translate(96 30) scale(0.7)">{chhatri(0, 60, hirmichi)}</g>
      <g transform="translate(96 208) scale(0.7)">{chhatri(0, 60, indigo)}</g>
      <path d="M40 140 H120 C160 140 160 80 200 80 H260 C300 80 300 140 340 140 H380" fill="none" stroke={hirmichi} strokeWidth="4" strokeLinecap="round" />
      <path d="M120 140 C160 140 160 200 200 200 H260 C300 200 300 140 340 140" fill="none" stroke={indigo} strokeWidth="4" strokeLinecap="round" strokeDasharray="1 9" />
      {stop(40, 140, 7)}
      {stop(120, 140, 5)}
      {stop(340, 140, 5)}
      {stop(380, 140, 7)}
      <g style={label} textAnchor="middle">
        <text x="40" y="172" fontSize="14" fill={muted}>Hotel</text>
        <text x="120" y="120" fontSize="14" fontWeight="700" fill={hirmichi}>08:10</text>
        <text x="340" y="120" fontSize="14" fontWeight="700" fill={hirmichi}>10:05</text>
        <text x="240" y="66" fontSize="15" fontWeight="700" fill={ink}>Amber Fort · Papa, Riya</text>
        <text x="240" y="244" fontSize="15" fontWeight="700" fill={ink}>Anokhi Museum · Dadi, Mummy</text>
        <text x="380" y="172" fontSize="14" fill={muted}>Lunch</text>
        <text x="340" y="172" fontSize="13" fontStyle="italic" fill={indigo}>regroup</text>
      </g>
    </svg>
  );
}
