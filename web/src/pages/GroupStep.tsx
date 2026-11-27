import { TAGS, type AgeBand, type Tag } from '@raahgir/engine/model';
import { Button, Field, PageIntro, Segmented, memberTint } from '../components/ui';
import { newMember, type DraftMember, type DraftTrip, type TagFeeling } from '../draft';
import { TAG_LABELS } from '../labels';

/** A traveller saved to the workspace's family profiles. */
export interface SavedTraveller {
  id: string;
  relation: string | null;
  member: DraftMember;
}

interface GroupStepProps {
  draft: DraftTrip;
  onChange: (draft: DraftTrip) => void;
  onBack: () => void;
  onNext: () => void;
  /** Saved family profiles to add with one tap (signed-in only). */
  family?: SavedTraveller[];
}

const ADD_OPTIONS: Array<{ ageBand: AgeBand; label: string }> = [
  { ageBand: 'senior', label: 'Add grandparent' },
  { ageBand: 'adult', label: 'Add adult' },
  { ageBand: 'teen', label: 'Add teenager' },
  { ageBand: 'child', label: 'Add child' },
];

const MAX_MEMBERS = 12;

export function GroupStep({ draft, onChange, onBack, onNext, family = [] }: GroupStepProps) {
  const setMembers = (members: DraftMember[]) => onChange({ ...draft, members });
  const updateMember = (key: string, patch: Partial<DraftMember>) =>
    setMembers(draft.members.map((member) => (member.key === key ? { ...member, ...patch } : member)));

  const hasChildWithoutAdult = draft.members.some((m) => m.ageBand === 'child') && !draft.members.some((m) => m.ageBand === 'adult');

  return (
    <div className="page">
      <PageIntro
        title="Who is travelling?"
        description="A few details per person are enough. They decide pace, rest, heat and where the group can split for an hour."
        actions={
          <div className="button-row" role="group" aria-label="Add a traveller">
            {ADD_OPTIONS.map((option) => (
              <Button
                key={option.ageBand}
                size="sm"
                disabled={draft.members.length >= MAX_MEMBERS}
                onClick={() => setMembers([...draft.members, newMember(option.ageBand, draft.members)])}
              >
                {option.label}
              </Button>
            ))}
          </div>
        }
      />

      {family.length > 0 ? (
        <section className="family-picker rg-band" aria-labelledby="family-picker-title">
          <div>
            <h2 id="family-picker-title" className="family-picker__title">
              From your family
            </h2>
            <p className="meta">Saved people keep their tastes and answers, so there is nothing to fill in again.</p>
          </div>
          <div className="button-row">
            {family.map((saved) => {
              const added = draft.members.some((member) => member.key.startsWith(`${saved.id}:`));
              return (
                <Button
                  key={saved.id}
                  size="sm"
                  variant={added ? 'tertiary' : 'secondary'}
                  aria-pressed={added}
                  disabled={added || draft.members.length >= MAX_MEMBERS}
                  onClick={() => setMembers([...draft.members, { ...saved.member, key: `${saved.id}:${Date.now().toString(36)}` }])}
                >
                  {added ? 'Added: ' : '+ '}
                  {saved.member.name}
                  {saved.relation ? ` · ${saved.relation}` : ''}
                </Button>
              );
            })}
          </div>
        </section>
      ) : null}

      <ol className="member-list">
        {draft.members.map((member, index) => (
          <li key={member.key} className="member-editor rg-card" style={{ borderLeftColor: memberTint(index).color }}>
            <div className="member-editor__header">
              <span className="member-editor__badge" style={memberTint(index)} aria-hidden="true">
                {member.name.trim().charAt(0).toUpperCase() || '?'}
              </span>
              <Field label="Name">
                {(id) => (
                  <input id={id} className="input" value={member.name} maxLength={40} onChange={(event) => updateMember(member.key, { name: event.target.value })} />
                )}
              </Field>
              <Button
                variant="danger"
                size="sm"
                className="member-editor__remove"
                disabled={draft.members.length === 1}
                onClick={() => setMembers(draft.members.filter((other) => other.key !== member.key))}
              >
                Remove
              </Button>
            </div>

            <div className="form-grid form-grid--dense">
              <Segmented
                label="Age"
                value={member.ageBand}
                options={[
                  { value: 'child', label: 'Child' },
                  { value: 'teen', label: 'Teen' },
                  { value: 'adult', label: 'Adult' },
                  { value: 'senior', label: '60+' },
                ]}
                onChange={(ageBand) => updateMember(member.key, { ageBand })}
              />
              <Segmented
                label="Pace"
                value={member.pace}
                options={[
                  { value: 'relaxed', label: 'Relaxed' },
                  { value: 'balanced', label: 'Balanced' },
                  { value: 'packed', label: 'Packed' },
                ]}
                onChange={(pace) => updateMember(member.key, { pace })}
              />
              <Field label="Walking">
                {(id) => (
                  <select
                    id={id}
                    className="input"
                    value={member.mobility}
                    onChange={(event) => updateMember(member.key, { mobility: event.target.value as DraftMember['mobility'] })}
                  >
                    <option value="full">Walks and climbs easily</option>
                    <option value="limited">Short walks, few stairs</option>
                    <option value="wheelchair">Uses a wheelchair</option>
                  </select>
                )}
              </Field>
              <Segmented
                label="In the heat"
                value={member.heatTolerance}
                options={[
                  { value: 0.15, label: 'Struggles' },
                  { value: 0.5, label: 'Manages' },
                  { value: 0.85, label: 'Unbothered' },
                ]}
                onChange={(heatTolerance) => updateMember(member.key, { heatTolerance })}
              />
              <Segmented
                label="In crowds"
                value={member.crowdTolerance}
                options={[
                  { value: 0.2, label: 'Avoids' },
                  { value: 0.5, label: 'Fine' },
                  { value: 0.85, label: 'Enjoys' },
                ]}
                onChange={(crowdTolerance) => updateMember(member.key, { crowdTolerance })}
              />
              <label className="checkbox">
                <input type="checkbox" checked={member.vegetarian} onChange={(event) => updateMember(member.key, { vegetarian: event.target.checked })} />
                Vegetarian
              </label>
            </div>

            <TagFeelings member={member} onChange={(feelings) => updateMember(member.key, { feelings })} />
          </li>
        ))}
      </ol>

      {hasChildWithoutAdult ? <p className="notice notice--warning">Add at least one adult: children always stay with an adult when the group splits.</p> : null}

      <div className="action-bar">
        <Button variant="secondary" onClick={onBack}>
          Back
        </Button>
        <Button variant="primary" onClick={onNext} disabled={hasChildWithoutAdult || draft.members.some((m) => !m.name.trim())}>
          Continue
        </Button>
      </div>
    </div>
  );
}

const NEXT_FEELING: Record<'none' | TagFeeling, TagFeeling | undefined> = { none: 'like', like: 'dislike', dislike: undefined };

function TagFeelings({ member, onChange }: { member: DraftMember; onChange: (feelings: DraftMember['feelings']) => void }) {
  const cycle = (tag: Tag) => {
    const next = NEXT_FEELING[member.feelings[tag] ?? 'none'];
    const feelings = { ...member.feelings };
    if (next) feelings[tag] = next;
    else delete feelings[tag];
    onChange(feelings);
  };

  return (
    <fieldset className="tag-feelings">
      <legend className="field__label">
        What do they enjoy? <span className="meta">Tap once for likes, twice for "not for them".</span>
      </legend>
      <div className="tag-feelings__list">
        {TAGS.map((tag) => {
          const feeling = member.feelings[tag];
          return (
            <button key={tag} type="button" className={`tag tag--${feeling ?? 'none'}`} aria-pressed={feeling === 'like'} onClick={() => cycle(tag)}>
              {feeling === 'dislike' ? <span className="visually-hidden">Not for them: </span> : null}
              {TAG_LABELS[tag]}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
