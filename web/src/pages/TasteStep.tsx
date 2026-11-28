import { useEffect, useState } from 'react';
import { api, type CitySummary, type PlaceCard, type Question } from '../api';
import { Button, Notice, PageIntro, SectionTitle, Segmented, memberTint } from '../components/ui';
import type { DraftMember, DraftTrip } from '../draft';
import { CATEGORY_LABELS, TAG_LABELS, THEME_CATEGORY } from '../labels';

interface TasteStepProps {
  draft: DraftTrip;
  city: CitySummary;
  onChange: (draft: DraftTrip) => void;
  onBack: () => void;
  onPlan: () => void;
}

/** Six answers are usually enough for a clear picture; more always helps. */
const SUGGESTED_ANSWERS = 6;

export function TasteStep({ draft, city, onChange, onBack, onPlan }: TasteStepProps) {
  const [activeKey, setActiveKey] = useState(draft.members[0]?.key);
  const activeIndex = Math.max(0, draft.members.findIndex((member) => member.key === activeKey));
  const active = draft.members[activeIndex]!;

  const answer = (member: DraftMember, preferred: PlaceCard, other: PlaceCard) => {
    const comparisons = [...member.comparisons, { preferred: preferred.id, other: other.id }];
    onChange({ ...draft, members: draft.members.map((m) => (m.key === member.key ? { ...m, comparisons } : m)) });

    // The moment someone reaches six answers, move on to the next person who still has questions.
    if (comparisons.length === SUGGESTED_ANSWERS) {
      const total = draft.members.length;
      for (let step = 1; step < total; step++) {
        const next = draft.members[(draft.members.indexOf(member) + step) % total]!;
        if (next.comparisons.length < SUGGESTED_ANSWERS) {
          setActiveKey(next.key);
          break;
        }
      }
    }
  };
  const everyoneDone = draft.members.every((member) => member.comparisons.length >= SUGGESTED_ANSWERS);

  return (
    <div className="page">
      <PageIntro
        title="Quick taste check"
        description="Pick the place each person would enjoy more. Every answer sharpens their taste profile; the planner chooses the next question to learn the most from it."
      />

      <div className="taste-layout">
        <div className="tabs" role="tablist" aria-label="Travellers">
          {draft.members.map((member, index) => (
            <button
              key={member.key}
              type="button"
              role="tab"
              aria-selected={member.key === active.key}
              className="tabs__tab"
              onClick={() => setActiveKey(member.key)}
            >
              <span className="tabs__dot" style={{ background: memberTint(index).color }} aria-hidden="true" />
              {member.name}
              <span className="tabs__count">{member.comparisons.length >= SUGGESTED_ANSWERS ? ' ' : `${member.comparisons.length}/${SUGGESTED_ANSWERS}`}</span>
            </button>
          ))}
        </div>

        {everyoneDone ? <Notice tone="success">Everyone has answered. Build the plan, or keep answering to sharpen it further.</Notice> : null}
        <MemberQuestions key={active.key} member={active} cityId={city.id} onAnswer={(preferred, other) => answer(active, preferred, other)} />
      </div>

      <section className="panel rg-band rg-band--lavender" aria-labelledby="depth-heading">
        <SectionTitle
          id="depth-heading"
          title="How hard should the planner search?"
          description="Both search day orders, rest breaks and group splits, then replay every day against random traffic delays."
        />
        <Segmented
          label="Search depth"
          value={draft.depth}
          options={[
            { value: 'standard', label: 'Standard, a few seconds' },
            { value: 'deep', label: 'Deep, about half a minute' },
          ]}
          onChange={(depth) => onChange({ ...draft, depth })}
        />
      </section>

      <div className="action-bar">
        <Button variant="secondary" onClick={onBack}>
          Back
        </Button>
        <Button variant="primary" onClick={onPlan}>
          Build the plan
        </Button>
      </div>
    </div>
  );
}

function MemberQuestions({ member, cityId, onAnswer }: { member: DraftMember; cityId: string; onAnswer: (preferred: PlaceCard, other: PlaceCard) => void }) {
  const [question, setQuestion] = useState<Question | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setQuestion(null);
    api.nextQuestion(cityId, member).then(
      (next) => current && setQuestion(next),
      (failure: Error) => current && setError(failure.message),
    );
    return () => {
      current = false;
    };
  }, [cityId, member]);

  if (error) return <Notice tone="error">{error}</Notice>;

  return (
    <section className="question" aria-live="polite" aria-busy={!question}>
      <div className="question__header">
        <h2>Which would {member.name} enjoy more?</h2>
        <p className="meta">
          {question && question.topTags.length > 0
            ? `So far: ${question.topTags.map((tag) => TAG_LABELS[tag].toLowerCase()).join(', ')}`
            : 'No answers yet'}
        </p>
      </div>

      {!question ? (
        <p className="muted">Choosing a useful question…</p>
      ) : !question.pair ? (
        <Notice tone="success">That is everything we can learn for {member.name} from this city.</Notice>
      ) : (
        <div className="question__options">
          {question.pair.map((place, index) => (
            <button
              key={place.id}
              type="button"
              className="choice-card rg-card"
              data-cat={THEME_CATEGORY[place.category]}
              onClick={() => onAnswer(place, question.pair![1 - index]!)}
            >
              <span className="rg-photo" data-cat={THEME_CATEGORY[place.category]} aria-hidden="true" />
              <span className="rg-chip" data-cat={THEME_CATEGORY[place.category]}>
                {CATEGORY_LABELS[place.category]}
              </span>
              <span className="choice-card__name">{place.name}</span>
              <span className="choice-card__description">{place.description}</span>
              <span className="choice-card__tags">{place.tags.map((tag) => TAG_LABELS[tag]).join(' · ')}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
