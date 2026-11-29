import { useEffect, useRef, useState } from 'react';
import { api, type AuditEntry, type DeviceSession, type Members, type Role } from '../../api';
import { navigate, useDocumentTitle, useLocation } from '../../router';
import { hasRole, useSession, useSignedIn } from '../../session';
import { Avatar, Badge, CopyField, EmptyState, ErrorOrUpgrade, Loading, LoadError, Modal, formatWhen, timeAgo, useAction, useLoad } from '../../components/kit';
import { Button, Field, Notice } from '../../components/ui';

function SettingsHeading({ title, description }: { title: string; description: string }) {
  return (
    <header className="app-heading">
      <div>
        <p className="eyebrow">Settings</p>
        <h1>{title}</h1>
        <p className="muted">{description}</p>
      </div>
    </header>
  );
}

/* ==========================================================================================
 * Profile
 * ======================================================================================== */

export function Profile() {
  useDocumentTitle('Profile');
  const session = useSignedIn();
  const { set } = useSession();
  const { user } = session;
  const [form, setForm] = useState({ name: user.name, phone: user.phone ?? '', homeCity: user.homeCity ?? '', bio: user.bio ?? '', defaultVegetarian: user.defaultVegetarian, marketingOptIn: user.marketingOptIn });
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { busy, error, run } = useAction();
  const update = (patch: Partial<typeof form>) => {
    setSaved(false);
    setForm({ ...form, ...patch });
  };

  return (
    <div className="page">
      <section className="profile-hero rg-hero rg-hero--compact">
        <Avatar name={user.name} size={88} />
        <div>
          <h1>{user.name}</h1>
          <p className="muted">
            {user.email} {user.emailVerified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Not verified</Badge>}
          </p>
          <p className="meta">
            Member since {formatWhen(user.createdAt)} · {session.workspaces.length} workspace{session.workspaces.length === 1 ? '' : 's'}
            {user.homeCity ? ` · from ${user.homeCity}` : ''}
          </p>
          {user.bio ? <p className="profile-hero__bio">{user.bio}</p> : null}
        </div>
      </section>

      <section className="panel rg-card" aria-labelledby="about-title">
        <div className="panel__heading">
          <h2 id="about-title">About you</h2>
        </div>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {saved ? <Notice tone="success">Profile saved.</Notice> : null}
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              set(await api.updateMe({ name: form.name, phone: form.phone || null, homeCity: form.homeCity || null, bio: form.bio || null, defaultVegetarian: form.defaultVegetarian, marketingOptIn: form.marketingOptIn }));
              setSaved(true);
            });
          }}
        >
          <Field label="Name">{(id) => <input id={id} className="input" maxLength={60} value={form.name} onChange={(e) => update({ name: e.target.value })} />}</Field>
          <Field label="Mobile" hint="For trip-day messages. Never shown on share links.">
            {(id) => <input id={id} className="input" inputMode="tel" placeholder="+91 98765 43210" maxLength={20} value={form.phone} onChange={(e) => update({ phone: e.target.value })} />}
          </Field>
          <Field label="Home city">{(id) => <input id={id} className="input" maxLength={60} placeholder="Bareilly" value={form.homeCity} onChange={(e) => update({ homeCity: e.target.value })} />}</Field>
          <Field label="About" hint="A line about how your family travels.">
            {(id) => <textarea id={id} className="input textarea" maxLength={280} rows={3} value={form.bio} onChange={(e) => update({ bio: e.target.value })} />}
          </Field>
          <label className="checkbox">
            <input type="checkbox" checked={form.defaultVegetarian} onChange={(e) => update({ defaultVegetarian: e.target.checked })} />
            New travellers are vegetarian by default
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={form.marketingOptIn} onChange={(e) => update({ marketingOptIn: e.target.checked })} />
            Email me when a new city opens
          </label>
          <div className="form-actions">
            <Button type="submit" variant="primary" loading={busy}>
              Save profile
            </Button>
          </div>
        </form>
      </section>

      <section className="panel rg-card" aria-labelledby="data-title">
        <div className="panel__heading">
          <h2 id="data-title">Your data</h2>
          <p className="muted">Download everything Raahgir keeps about you, or delete your account. Under the DPDP Act 2023 this is your right, and it is two clicks.</p>
        </div>
        <div className="button-row">
          <a className="button button--secondary" href="/api/me/export" download>
            Download my data (JSON)
          </a>
          <Button variant="danger" onClick={() => setDeleting(true)}>
            Delete my account
          </Button>
        </div>
      </section>
      {deleting ? <DeleteAccount onClose={() => setDeleting(false)} /> : null}
    </div>
  );
}

function DeleteAccount({ onClose }: { onClose: () => void }) {
  const { set } = useSession();
  const user = useSignedIn().user;
  // Accounts made with Google have no password: they confirm by typing their email instead.
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Modal
      title="Delete your account?"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={!password}
            onClick={() =>
              void run(async () => {
                await api.deleteAccount(user.hasPassword ? { password } : { confirmEmail: password });
                set(null);
                navigate('/');
              })
            }
          >
            Delete everything
          </Button>
        </>
      }
    >
      <p>Your personal workspace, its trips, family profiles and share links are deleted, and you are signed out everywhere. Payment records are kept for accounting, without your name.</p>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {user.hasPassword ? (
        <Field label="Type your password to confirm">{(id) => <input id={id} className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
      ) : (
        <Field label={`Type your email (${user.email}) to confirm`}>{(id) => <input id={id} className="input" type="email" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
      )}
    </Modal>
  );
}

/* ==========================================================================================
 * Security
 * ======================================================================================== */

export function Security() {
  useDocumentTitle('Security');
  const { user } = useSignedIn();
  const { refresh } = useSession();
  const sessions = useLoad<DeviceSession[]>(api.sessions);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  return (
    <div className="page">
      <SettingsHeading title="Security" description="Your password and the devices signed in to your account." />
      <section className="panel rg-card">
        <div className="panel__heading">
          <h2>{user.hasPassword ? 'Change password' : 'Set a password'}</h2>
          <p className="muted">
            {user.hasPassword
              ? 'Changing it signs out every other device.'
              : 'You sign in with Google, so a password is optional. Set one if you also want to sign in with your email. This signs out every other device.'}
          </p>
        </div>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {message ? <Notice tone="success">{message}</Notice> : null}
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const result = await api.changePassword(user.hasPassword ? current : undefined, next);
              void refresh();
              setCurrent('');
              setNext('');
              setMessage(`Password changed. ${result.revokedSessions} other device${result.revokedSessions === 1 ? ' was' : 's were'} signed out.`);
              void sessions.reload();
            });
          }}
        >
          {user.hasPassword ? (
            <Field label="Current password">{(id) => <input id={id} className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}</Field>
          ) : null}
          <Field label="New password" hint="At least 10 characters.">{(id) => <input id={id} className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
          <div className="form-actions">
            <Button type="submit" variant="primary" loading={busy} disabled={(user.hasPassword && !current) || next.length < 10}>
              {user.hasPassword ? 'Change password' : 'Set password'}
            </Button>
          </div>
        </form>
      </section>

      <section className="panel rg-card">
        <div className="panel__heading panel__heading--row">
          <h2>Signed-in devices</h2>
          <Button size="sm" onClick={() => void api.revokeOtherSessions().then(() => sessions.reload())}>
            Sign out all other devices
          </Button>
        </div>
        {sessions.state.status === 'loading' ? (
          <Loading />
        ) : sessions.state.status === 'failed' ? (
          <LoadError error={sessions.state.error} />
        ) : (
          <ul className="list">
            {sessions.state.data.map((device) => (
              <li key={device.id} className="list__row">
                <div>
                  <strong>{device.device}</strong> {device.current ? <Badge tone="success">This device</Badge> : null}
                  <p className="meta">
                    {device.ip} · signed in {formatWhen(device.createdAt)} · active {timeAgo(device.lastSeenAt)}
                  </p>
                </div>
                {!device.current ? (
                  <Button size="sm" variant="danger" onClick={() => void api.revokeSession(device.id).then(() => sessions.reload())}>
                    Sign out
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ==========================================================================================
 * Workspace, people and roles
 * ======================================================================================== */

const ROLE_HELP: Record<Role, string> = {
  owner: 'Everything, including deleting the workspace',
  admin: 'People, billing, keys and every trip',
  planner: 'Create, plan and share trips',
  viewer: 'Read trips only',
};

export function WorkspaceSettings() {
  useDocumentTitle('Workspace & people');
  const session = useSignedIn();
  const { set } = useSession();
  const { search } = useLocation();
  const members = useLoad<Members>(api.members, [session.workspace.id]);
  const isAdmin = hasRole(session, 'admin');
  const isOwner = session.workspace.role === 'owner';
  const agency = session.workspace.kind === 'agency';
  const branding = session.entitlement.limits.branding;

  const [name, setName] = useState(session.workspace.name);
  const [brand, setBrand] = useState({ brandName: session.workspace.brandName ?? '', brandColor: session.workspace.brandColor ?? '#9b2f1f', supportPhone: session.workspace.supportPhone ?? '' });
  const [invite, setInvite] = useState<{ email: string; role: Exclude<Role, 'owner'> }>({ email: '', role: 'planner' });
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [agencyName, setAgencyName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const general = useAction();
  const people = useAction();
  const create = useAction();
  const createRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(session.workspace.name);
    setBrand({ brandName: session.workspace.brandName ?? '', brandColor: session.workspace.brandColor ?? '#9b2f1f', supportPhone: session.workspace.supportPhone ?? '' });
  }, [session.workspace]);
  useEffect(() => {
    if (search.get('create') === 'agency') createRef.current?.focus();
  }, [search]);

  return (
    <div className="page">
      <SettingsHeading title="Workspace & people" description={agency ? 'Your agency, its brand, and your team.' : 'Invite family members who plan with you.'} />

      {isAdmin ? (
        <section className="panel rg-card">
          <div className="panel__heading">
            <h2>{agency ? 'Agency' : 'Workspace'}</h2>
          </div>
          <ErrorOrUpgrade error={general.error} code={general.error?.includes('Agency plan') ? 'upgrade_required' : undefined} />
          <div className="form-grid">
            <Field label="Name">{(id) => <input id={id} className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          </div>
          {agency ? (
            <fieldset className="brand-fieldset" disabled={!branding}>
              <legend className="field__label">
                Brand on shared itineraries {branding ? null : <Badge tone="warning">Agency plan</Badge>}
              </legend>
              <div className="form-grid">
                <Field label="Name clients see">{(id) => <input id={id} className="input" maxLength={80} value={brand.brandName} onChange={(e) => setBrand({ ...brand, brandName: e.target.value })} />}</Field>
                <Field label="Colour">{(id) => <input id={id} className="input input--color" type="color" value={brand.brandColor} onChange={(e) => setBrand({ ...brand, brandColor: e.target.value })} />}</Field>
                <Field label="Phone on the plan">{(id) => <input id={id} className="input" maxLength={20} value={brand.supportPhone} onChange={(e) => setBrand({ ...brand, supportPhone: e.target.value })} />}</Field>
              </div>
            </fieldset>
          ) : null}
          <div className="form-actions">
            <Button
              variant="primary"
              loading={general.busy}
              onClick={() =>
                void general.run(async () =>
                  set(await api.updateWorkspace(agency && branding ? { name, brandName: brand.brandName || null, brandColor: brand.brandColor, supportPhone: brand.supportPhone || null } : { name })),
                )
              }
            >
              Save
            </Button>
          </div>
        </section>
      ) : null}

      <section className="panel rg-card">
        <div className="panel__heading panel__heading--row">
          <h2>People</h2>
          <span className="meta">
            {session.usage.seats.used} of {session.usage.seats.limit} seats
          </span>
        </div>
        <ErrorOrUpgrade error={people.error} code={people.error?.includes('seat') ? 'upgrade_required' : undefined} />
        {members.state.status === 'loading' ? (
          <Loading />
        ) : members.state.status === 'failed' ? (
          <LoadError error={members.state.error} />
        ) : (
          <>
            <ul className="list">
              {members.state.data.members.map((member, index) => (
                <li key={member.userId} className="list__row">
                  <div className="list__who">
                    <Avatar name={member.name} tint={index} size={36} />
                    <div>
                      <strong>{member.name}</strong> {member.userId === session.user.id ? <span className="meta">(you)</span> : null}
                      <p className="meta">
                        {member.email} · joined {formatWhen(member.joinedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="list__actions">
                    {isAdmin && member.role !== 'owner' && member.userId !== session.user.id ? (
                      <>
                        <select
                          className="input input--sm"
                          aria-label={`Role for ${member.name}`}
                          value={member.role}
                          onChange={(e) => void people.run(async () => members.setData(await api.changeRole(member.userId, e.target.value as Exclude<Role, 'owner'>)))}
                        >
                          {(isOwner ? ['admin', 'planner', 'viewer'] : ['planner', 'viewer']).map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        {isOwner && agency && member.role === 'admin' ? (
                          <Button size="sm" variant="tertiary" onClick={() => void people.run(async () => set(await api.transferOwnership(member.userId)))}>
                            Make owner
                          </Button>
                        ) : null}
                        <Button size="sm" variant="danger" onClick={() => void people.run(async () => { await api.removeMember(member.userId); await members.reload(); })}>
                          Remove
                        </Button>
                      </>
                    ) : (
                      <Badge tone={member.role === 'owner' ? 'accent' : 'neutral'}>{member.role}</Badge>
                    )}
                  </div>
                </li>
              ))}
              {members.state.data.invitations.map((pending) => (
                <li key={pending.id} className="list__row list__row--pending">
                  <div>
                    <strong>{pending.email}</strong> <Badge tone="info">Invited as {pending.role}</Badge>
                    <p className="meta">Expires {formatWhen(pending.expiresAt)}</p>
                  </div>
                  {isAdmin ? (
                    <Button size="sm" variant="danger" onClick={() => void people.run(async () => { await api.revokeInvitation(pending.id); await members.reload(); })}>
                      Withdraw
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>

            {isAdmin ? (
              <form
                className="invite-form rg-band"
                onSubmit={(event) => {
                  event.preventDefault();
                  void people.run(async () => {
                    const result = await api.invite(invite.email, invite.role);
                    setInviteUrl(result.inviteUrl);
                    setInvite({ ...invite, email: '' });
                    await members.reload();
                  });
                }}
              >
                <Field label="Invite by email">{(id) => <input id={id} className="input" type="email" required value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />}</Field>
                <Field label="Role" hint={ROLE_HELP[invite.role]}>
                  {(id) => (
                    <select id={id} className="input" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value as Exclude<Role, 'owner'> })}>
                      {(isOwner ? ['admin', 'planner', 'viewer'] : ['planner', 'viewer']).map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Button type="submit" variant="primary" loading={people.busy}>
                  Send invite
                </Button>
              </form>
            ) : null}
            {inviteUrl ? (
              <div className="stack">
                <Notice tone="success">Invitation sent. You can also send this link yourself, for example on WhatsApp. It works once, for 7 days.</Notice>
                <CopyField value={inviteUrl} label="Invitation link" />
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="panel rg-band">
        <div className="panel__heading">
          <h2>Start an agency workspace</h2>
          <p className="muted">For travel agents and tour operators: a separate workspace with its own team, clients, brand and Agency plan. Your personal trips stay where they are.</p>
        </div>
        {create.error ? <Notice tone="error">{create.error}</Notice> : null}
        <form
          className="share-create"
          onSubmit={(event) => {
            event.preventDefault();
            void create.run(async () => {
              set(await api.createAgency(agencyName));
              setAgencyName('');
              navigate('/app/settings/billing?welcome=agency');
            });
          }}
        >
          <Field label="Agency name">{(id) => <input id={id} ref={createRef} className="input" maxLength={80} required placeholder="Meera Travels, Jaipur" value={agencyName} onChange={(e) => setAgencyName(e.target.value)} />}</Field>
          <Button type="submit" loading={create.busy} disabled={!agencyName.trim()}>
            Create agency workspace
          </Button>
        </form>
      </section>

      {!isOwner ? (
        <section className="panel rg-card">
          <div className="panel__heading">
            <h2>Leave {session.workspace.name}</h2>
          </div>
          <Button variant="danger" onClick={() => void people.run(async () => { await api.removeMember(session.user.id); set(await api.me()); navigate('/app'); })}>
            Leave workspace
          </Button>
        </section>
      ) : agency ? (
        <section className="panel rg-card">
          <div className="panel__heading">
            <h2>Delete this agency workspace</h2>
            <p className="muted">Deletes its trips, travellers, share links and keys for everyone. Payment records are kept for accounting.</p>
          </div>
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            Delete workspace
          </Button>
        </section>
      ) : null}
      {confirmDelete ? (
        <Modal
          title={`Delete ${session.workspace.name}?`}
          onClose={() => setConfirmDelete(false)}
          footer={
            <>
              <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
              <Button variant="danger" loading={general.busy} onClick={() => void general.run(async () => { set(await api.deleteWorkspace()); navigate('/app'); })}>
                Delete for everyone
              </Button>
            </>
          }
        >
          <p>This cannot be undone.</p>
        </Modal>
      ) : null}
    </div>
  );
}

/* ==========================================================================================
 * API keys (agency)
 * ======================================================================================== */

export function ApiKeys() {
  useDocumentTitle('API keys');
  const session = useSignedIn();
  const allowed = session.entitlement.limits.apiAccess;
  const keys = useLoad(() => (allowed ? api.apiKeys() : Promise.resolve([])), [session.workspace.id, allowed]);
  const [name, setName] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  return (
    <div className="page">
      <SettingsHeading title="API keys" description="Create and plan trips from your CRM or booking system. A key acts as a planner in this workspace." />
      {!allowed ? <ErrorOrUpgrade error="API access is part of the Agency plan." code="upgrade_required" /> : null}
      {allowed ? (
        <section className="panel rg-card">
          {error ? <Notice tone="error">{error}</Notice> : null}
          <form
            className="share-create"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                setSecret((await api.createApiKey(name)).secret);
                setName('');
                await keys.reload();
              });
            }}
          >
            <Field label="Key name" hint="Where it will be used, e.g. “Zoho CRM”.">{(id) => <input id={id} className="input" maxLength={60} required value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            <Button type="submit" variant="primary" loading={busy}>
              Create key
            </Button>
          </form>
          {keys.state.status === 'ready' && keys.state.data.length > 0 ? (
            <ul className="list">
              {keys.state.data.map((key) => (
                <li key={key.id} className="list__row">
                  <div>
                    <strong>{key.name}</strong> <code className="inline-code">rgk_{key.prefix}_…</code>
                    <p className="meta">
                      Made by {key.createdBy} {timeAgo(key.createdAt)} · {key.lastUsedAt ? `last used ${timeAgo(key.lastUsedAt)}` : 'never used'}
                    </p>
                  </div>
                  <Button size="sm" variant="danger" onClick={() => void api.revokeApiKey(key.id).then(() => keys.reload())}>
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          ) : keys.state.status === 'ready' ? (
            <p className="muted">No keys yet.</p>
          ) : null}
        </section>
      ) : null}
      <section className="panel rg-band">
        <div className="panel__heading">
          <h2>Endpoints</h2>
          <p className="muted">Send Authorization: Bearer rgk_… · JSON in and out · 60 requests a minute per key · plans count against this workspace’s allowance.</p>
        </div>
        <pre className="code">
          <code>{`GET  /api/v1/cities
GET  /api/v1/trips?q=sharma
GET  /api/v1/trips/:id
POST /api/v1/trips            { title, clientName, draft, plan: "standard" | "deep" }
POST /api/v1/trips/:id/plan   { depth: "standard" | "deep" }`}</code>
        </pre>
      </section>
      {secret ? (
        <Modal title="Copy your new key now" onClose={() => setSecret(null)} footer={<Button variant="primary" onClick={() => setSecret(null)}>I have saved it</Button>}>
          <p>This is the only time the full key is shown. Raahgir stores only a hash of it.</p>
          <CopyField value={secret} label="API key" />
        </Modal>
      ) : null}
    </div>
  );
}

/* ==========================================================================================
 * Activity log
 * ======================================================================================== */

const ACTION_LABEL: Record<string, string> = {
  'account.created': 'created the account',
  'workspace.created': 'created the workspace',
  'workspace.updated': 'updated workspace settings',
  'workspace.ownership_transferred': 'transferred ownership',
  'member.invited': 'invited',
  'member.joined': 'joined',
  'member.left': 'left',
  'member.removed': 'removed a member',
  'member.role_changed': 'changed a role',
  'member.invite_revoked': 'withdrew an invitation',
  'trip.created': 'created a trip',
  'trip.updated': 'edited a trip',
  'trip.planned': 'planned a trip',
  'trip.shared': 'shared a trip',
  'trip.share_revoked': 'turned off a share link',
  'trip.archived': 'archived a trip',
  'trip.restored': 'restored a trip',
  'trip.deleted': 'deleted a trip',
  'trip.feedback': 'gave trip feedback',
  'traveller.saved': 'saved a traveller',
  'traveller.deleted': 'removed a traveller',
  'billing.order_created': 'started a checkout',
  'billing.paid': 'paid',
  'subscription.expired': 'plan pass ended',
  'api_key.created': 'created an API key',
  'api_key.revoked': 'revoked an API key',
  'admin.workspace_suspended': 'suspended the workspace (Raahgir support)',
  'admin.workspace_restored': 'restored the workspace (Raahgir support)',
};

export function AuditLog() {
  useDocumentTitle('Activity log');
  const session = useSignedIn();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const first = useLoad(() => api.audit(), [session.workspace.id]);
  const { busy, run } = useAction();
  useEffect(() => {
    if (first.state.status === 'ready') {
      setEntries(first.state.data.entries);
      setNext(first.state.data.nextBefore);
    }
  }, [first.state]);

  return (
    <div className="page">
      <SettingsHeading title="Activity log" description="Who did what in this workspace, newest first." />
      {first.state.status === 'loading' ? (
        <Loading />
      ) : first.state.status === 'failed' ? (
        <LoadError error={first.state.error} />
      ) : entries.length === 0 ? (
        <EmptyState title="Nothing yet" />
      ) : (
        <div className="table-wrap rg-card">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
                <th scope="col">Details</th>
                <th scope="col">IP</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td title={entry.at}>{formatWhen(entry.at, true)}</td>
                  <td>{entry.actor}</td>
                  <td>{ACTION_LABEL[entry.action] ?? entry.action}</td>
                  <td className="meta">{entry.target ?? ''}{entry.meta ? ` ${Object.entries(entry.meta).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${String(v)}`).join(', ')}` : ''}</td>
                  <td className="meta">{entry.ip ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {next ? (
            <div className="table-note">
              <Button size="sm" loading={busy} onClick={() => void run(async () => { const page = await api.audit(next); setEntries([...entries, ...page.entries]); setNext(page.nextBefore); })}>
                Load older
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
