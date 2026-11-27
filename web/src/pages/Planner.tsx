import { useEffect, useState, type ReactNode } from 'react';
import type { Plan } from '@raahgir/engine';
import { api, type CitySummary } from '../api';
import type { DraftTrip } from '../draft';
import { loadDraft, saveDraft } from '../draft';
import { Link, navigate, useDocumentTitle } from '../router';
import { useSession } from '../session';
import { Loading, LoadError, useLoad } from '../components/kit';
import { GroupStep, type SavedTraveller } from './GroupStep';
import { TasteStep } from './TasteStep';
import { TripStep } from './TripStep';
import { PlanView } from './PlanView';
import { PENDING_TRY_KEY } from './auth/AuthPages';

type Step = 'trip' | 'group' | 'tastes';
const STEPS: Array<{ id: Step; label: string }> = [
  { id: 'trip', label: 'Trip' },
  { id: 'group', label: 'Who is going' },
  { id: 'tastes', label: 'Tastes' },
];

interface PlannerProps {
  draft: DraftTrip;
  onChange: (draft: DraftTrip) => void;
  onPlan: () => void;
  family?: SavedTraveller[];
  /** Shown above the steps: title fields, notices. */
  header?: ReactNode;
  initialStep?: Step;
}

/** The three-step wizard (trip, group, tastes), shared by "try it", new trips and editing a saved trip. */
export function Planner({ draft, onChange, onPlan, family, header, initialStep = 'trip' }: PlannerProps) {
  const { state, reload } = useLoad<CitySummary[]>(api.cities);
  const [step, setStep] = useState<Step>(initialStep);
  const reached = STEPS.findIndex((entry) => entry.id === step);

  if (state.status === 'loading') return <Loading label="Loading places…" />;
  if (state.status === 'failed') return <LoadError error={state.error} onRetry={() => void reload()} />;
  const cities = state.data;
  const city = cities.find((candidate) => candidate.id === draft.cityId) ?? cities[0]!;

  return (
    <div className="planner">
      {header}
      <nav aria-label="Planning steps" className="planner__steps">
        <ol className="steps">
          {STEPS.map((entry, index) => (
            <li key={entry.id}>
              <button type="button" className="steps__item" aria-current={entry.id === step ? 'step' : undefined} disabled={index > reached} onClick={() => setStep(entry.id)}>
                <span className="steps__number">{index + 1}</span>
                {entry.label}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      {step === 'trip' ? (
        <TripStep draft={draft} cities={cities} city={city} onChange={onChange} onNext={() => setStep('group')} />
      ) : step === 'group' ? (
        <GroupStep draft={draft} family={family} onChange={onChange} onBack={() => setStep('trip')} onNext={() => setStep('tastes')} />
      ) : (
        <TasteStep draft={draft} city={city} onChange={onChange} onBack={() => setStep('group')} onPlan={onPlan} />
      )}
    </div>
  );
}

type TryState = { status: 'editing' } | { status: 'loading' } | { status: 'ready'; plan: Plan } | { status: 'failed'; message: string };

/** "Try it without an account": the original planner, plus a way to keep the result. */
export function TryPlanner() {
  useDocumentTitle('Try a family plan');
  const { session } = useSession();
  const [draft, setDraft] = useState<DraftTrip>(loadDraft);
  const [state, setState] = useState<TryState>({ status: 'editing' });
  const cities = useLoad<CitySummary[]>(api.cities);
  useEffect(() => saveDraft(draft), [draft]);

  const build = () => {
    setState({ status: 'loading' });
    api.plan(draft).then(
      (plan) => setState({ status: 'ready', plan }),
      (error: Error) => setState({ status: 'failed', message: error.message }),
    );
  };

  const keep = () => {
    if (session) {
      void api.createTrip({ draft }).then((trip) => navigate(`/app/trips/${trip.id}`));
      return;
    }
    localStorage.setItem(PENDING_TRY_KEY, '1');
    navigate('/signup');
  };

  const city = cities.state.status === 'ready' ? cities.state.data.find((c) => c.id === draft.cityId) : undefined;

  return (
    <div className="content">
      {state.status === 'editing' ? (
        <Planner
          draft={draft}
          onChange={setDraft}
          onPlan={build}
          header={
            <div className="notice notice--info try-banner">
              You are trying Raahgir without an account: standard plans up to 3 days. <Link to="/signup">Create a free account</Link> to save trips and your family.
            </div>
          }
        />
      ) : city ? (
        <div className="page">
          {state.status === 'ready' ? (
            <div className="keep-banner rg-band">
              <div>
                <strong>Like this plan?</strong>
                <p className="meta">Save it, share it with the family, and replan any time. Free, no card.</p>
              </div>
              <div className="button-row">
                <button type="button" className="button button--secondary" onClick={() => setState({ status: 'editing' })}>
                  Change details
                </button>
                <button type="button" className="button button--primary" onClick={keep}>
                  {session ? 'Save to my trips' : 'Save this plan free'}
                </button>
              </div>
            </div>
          ) : null}
          <PlanView
            state={state.status === 'ready' ? { status: 'ready', plan: state.plan } : state.status === 'failed' ? { status: 'failed', message: state.message } : { status: 'loading' }}
            draft={draft}
            city={city}
            onEditGroup={() => setState({ status: 'editing' })}
            onReplan={build}
          />
        </div>
      ) : (
        <Loading />
      )}
    </div>
  );
}
