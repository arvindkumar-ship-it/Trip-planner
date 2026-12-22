import { useState } from 'react';
import { TAGS, type AgeBand, type Tag } from '@raahgir/engine/model';
import { api, type SavedTraveller } from '../../api';
import { newMember, type DraftMember } from '../../draft';
import { useDocumentTitle } from '../../router';
import { hasRole, useSession, useSignedIn } from '../../session';
import { Avatar, Badge, EmptyState, ErrorOrUpgrade, Loading, LoadError, Modal, UsageMeter, timeAgo, useAction, useLoad } from '../../components/kit';
import { Button, Field, Segmented } from '../../components/ui';
import { TAG_LABELS } from '../../labels';

const AGE_LABEL: Record<AgeBand, string> = { child: 'Child', teen: 'Teen', adult: 'Adult', senior: '60+' };
const MOBILITY_LABEL = { full: 'Walks and climbs easily', limited: 'Short walks, few stairs', wheelchair: 'Uses a wheelchair' } as const;

export function Family() {
  const session = useSignedIn();
  const { refresh } = useSession();
  const agency = session.workspace.kind === 'agency';
  useDocumentTitle(agency ? 'Travellers' : 'Family');
  const list = useLoad<SavedTraveller[]>(api.travellers, [session.workspace.id]);
  const [editing, setEditing] = useState<SavedTraveller | 'new' | null>(null);
  const canEdit = hasRole(session, 'planner');

  return (
    <div className="page">
      <header className="app-heading">
        <div>
          <h1>{agency ? 'Saved travellers' : 'Your family'}</h1>
          <p className="muted">Save each person once with their pace, comfort and tastes. Every new trip starts with them, already filled in.</p>
        </div>
        {canEdit ? (
          <Button variant="primary" onClick={() => setEditing('new')}>
            Add a person
          </Button>
        ) : null}
      </header>

      <div className="panel rg-card">
        <UsageMeter label="Saved profiles" used={session.usage.savedTravellers.used} limit={session.usage.savedTravellers.limit} />
      </div>

      {list.state.status === 'loading' ? (
        <Loading />
      ) : list.state.status === 'failed' ? (
        <LoadError error={list.state.error} onRetry={() => void list.reload()} />
      ) : list.state.data.length === 0 ? (
        <div className="family-empty">
          <EmptyState title="Nobody saved yet" action={canEdit ? <Button variant="primary" onClick={() => setEditing('new')}>Add Dadi, Papa, everyone</Button> : undefined}>
            Or plan a trip first and press “Save travellers to family” on it.
          </EmptyState>
        </div>
      ) : (
        <div className="people-grid">
          {list.state.data.map((saved, index) => {
            const likes = (Object.keys(saved.member.feelings) as Tag[]).filter((tag) => saved.member.feelings[tag] === 'like');
            return (
              <article key={saved.id} className="person rg-card">
                <div className="person__top">
                  <Avatar name={saved.member.name} tint={index} size={44} />
                  <div>
                    <h3>{saved.member.name}</h3>
                    <p className="meta">
                      {saved.relation ? `${saved.relation} · ` : ''}
                      {AGE_LABEL[saved.member.ageBand]} · {saved.member.pace}
                    </p>
                  </div>
                </div>
                <p className="meta">{MOBILITY_LABEL[saved.member.mobility]}{saved.member.vegetarian ? ' · vegetarian' : ''}</p>
                <div className="chip-row">
                  {likes.slice(0, 5).map((tag) => (
                    <Badge key={tag} tone="accent">
                      {TAG_LABELS[tag]}
                    </Badge>
                  ))}
                  {saved.member.comparisons.length ? <Badge tone="split">{saved.member.comparisons.length} answers</Badge> : null}
                </div>
                <p className="meta">Updated {timeAgo(saved.updatedAt)}</p>
                {canEdit ? (
                  <div className="button-row">
                    <Button size="sm" onClick={() => setEditing(saved)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void api.deleteTraveller(saved.id).then(() => { void list.reload(); void refresh(); })}>
                      Remove
                    </Button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <TravellerModal
          saved={editing === 'new' ? null : editing}
          defaultVegetarian={session.user.defaultVegetarian}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void list.reload();
            void refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function TravellerModal({ saved, defaultVegetarian, onClose, onSaved }: { saved: SavedTraveller | null; defaultVegetarian: boolean; onClose: () => void; onSaved: () => void }) {
  const [member, setMember] = useState<DraftMember>(() => saved?.member ?? { ...newMember('adult', []), name: '', vegetarian: defaultVegetarian });
  const [relation, setRelation] = useState(saved?.relation ?? '');
  const { busy, error, run } = useAction();
  const update = (patch: Partial<DraftMember>) => setMember({ ...member, ...patch });
  const cycle = (tag: Tag) => {
    const feelings = { ...member.feelings };
    const now = feelings[tag];
    if (!now) feelings[tag] = 'like';
    else if (now === 'like') feelings[tag] = 'dislike';
    else delete feelings[tag];
    update({ feelings });
  };

  return (
    <Modal
      title={saved ? `Edit ${saved.member.name}` : 'Add a person'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!member.name.trim()} onClick={() => void run(async () => { await api.saveTraveller(member, relation || null, saved?.id); onSaved(); })}>
            Save
          </Button>
        </>
      }
    >
      <ErrorOrUpgrade error={error} code={error?.includes('saves up to') ? 'upgrade_required' : undefined} />
      <div className="form-grid">
        <Field label="Name">{(id) => <input id={id} className="input" maxLength={40} value={member.name} onChange={(e) => update({ name: e.target.value })} />}</Field>
        <Field label="Relation" hint="Optional: Dadi, Papa, client’s son…">{(id) => <input id={id} className="input" maxLength={40} value={relation} onChange={(e) => setRelation(e.target.value)} />}</Field>
      </div>
      <div className="form-grid form-grid--dense">
        <Segmented label="Age" value={member.ageBand} options={(Object.keys(AGE_LABEL) as AgeBand[]).map((value) => ({ value, label: AGE_LABEL[value] }))} onChange={(ageBand) => update({ ageBand })} />
        <Segmented label="Pace" value={member.pace} options={[{ value: 'relaxed', label: 'Relaxed' }, { value: 'balanced', label: 'Balanced' }, { value: 'packed', label: 'Packed' }]} onChange={(pace) => update({ pace })} />
        <Field label="Walking">
          {(id) => (
            <select id={id} className="input" value={member.mobility} onChange={(e) => update({ mobility: e.target.value as DraftMember['mobility'] })}>
              {Object.entries(MOBILITY_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Segmented label="In the heat" value={member.heatTolerance} options={[{ value: 0.15, label: 'Struggles' }, { value: 0.5, label: 'Manages' }, { value: 0.85, label: 'Unbothered' }]} onChange={(heatTolerance) => update({ heatTolerance })} />
        <Segmented label="In crowds" value={member.crowdTolerance} options={[{ value: 0.2, label: 'Avoids' }, { value: 0.5, label: 'Fine' }, { value: 0.85, label: 'Enjoys' }]} onChange={(crowdTolerance) => update({ crowdTolerance })} />
        <label className="checkbox">
          <input type="checkbox" checked={member.vegetarian} onChange={(e) => update({ vegetarian: e.target.checked })} />
          Vegetarian
        </label>
      </div>
      <fieldset className="tag-feelings">
        <legend className="field__label">
          What do they enjoy? <span className="meta">Tap once for likes, twice for “not for them”.</span>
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
      {member.comparisons.length ? <p className="meta">Keeps {member.comparisons.length} “this or that” answers from earlier trips.</p> : null}
    </Modal>
  );
}
