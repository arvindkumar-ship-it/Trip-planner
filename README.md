# Raahgir

**A trip plan that works for every person in an Indian family, hour by hour.**

Families in India rarely travel as one kind of traveller. A grandparent tires in
the heat and cannot climb ramparts, a child needs something fun, a teenager wants
photographs, a parent wants the history. Planners today produce one itinerary for
one imaginary person, so somebody's day is always ruined.

Raahgir does one thing: it plans each hour around each person, and when a stop
suits only some of the group, it **splits the group for that hour and brings
everyone back together at the exit**. While Papa and Riya climb Amber Fort,
Dadi and Mummy see the hand-printing museum two minutes away. While the family
is at Jantar Mantar, Dadi and Mummy take darshan at Govind Dev Ji next door.

## What makes the plan good

| Question a family asks | How Raahgir answers it |
| --- | --- |
| Will everyone enjoy it? | A taste profile per person, learned from a few "this or that?" answers, and an objective that protects the person having the worst day. |
| Will Dadi cope? | A per-person energy budget that heat, effort and walking drain and rest restores. Tired people enjoy less; exhausted people cost the whole plan. |
| Why at this hour? | Time-of-day models for temperature, crowds and traffic. Exposed forts move to cool mornings; temples avoid aarti crushes for those who dislike crowds. |
| Can we split safely? | Family rules: a child always stays with an able-bodied adult, children, teens and anyone with limited mobility never go alone, and a side trip must fit inside the group's visit, travel included. |
| Will it survive traffic? | Every day is replayed thousands of times with random delays; the plan shows how often every stop still happens and when you are back in 9 days out of 10. |
| Is any day too much? | Every day gets an estimated effort (easy, full or heavy) from road time, early starts, late returns, stops, effort, heat and who is in the group, and a warning when a day has more than 5 hours on the road or more stops than the most relaxed person enjoys. It only tells you: nothing in the plan is changed. |
| Can I trust it? | Every stop carries plain reasons computed from the same numbers the optimizer used. No language model writes the explanations. |

## How it works

```
profiles ──► taste learning (Bradley–Terry, active questions)
trip     ──► shortlist ──► ALNS search over days, order, rests ──► split decisions per slot
                                                                   └─► Monte Carlo traffic replay ──► explanations
```

1. **Taste learning** (`engine/src/taste.ts`). Each place is a vector over 15 tags.
   P(person prefers A over B) = σ(w · (xA − xB)). Weights are fitted by MAP around a
   prior from age and stated likes. The next question maximises p(1−p) · dᵀΣd under a
   Laplace posterior, i.e. the pair we are least sure about in the direction we know
   least about. Eight answers recover a hidden preference in the tests.
2. **Experience model** (`engine/src/experience.ts`). Per visit, per person: enjoyment
   from taste, scaled by visit length and fatigue, minus crowd and heat penalties,
   plus meal value (lunch window, diet, "still full"). Energy capacity depends on age,
   pace and mobility.
3. **Group day** (`engine/src/groupDay.ts`). Simulates a day: opening hours, midday
   temple closures, weekday closures, waits, lunch, return time. At each slot it
   decides whether a minority should split for a nearby café or place, valuing energy
   saved for later in the day. Welfare = total + 0.5 · n · worst member's score.
4. **Search** (`engine/src/search.ts`). Adaptive Large Neighbourhood Search with
   random, worst and geographically related removal, greedy and regret-2 repair,
   adaptive operator weights and simulated annealing. Must-see places carry a heavy
   penalty if missed.
5. **Robustness** (`engine/src/robustness.ts`). Log-normal delays per leg, wider at
   rush hour; the day is replayed with the same skip rules a family would follow.
6. **Explanations** (`engine/src/explain.ts`).

Results are deterministic: the random seed comes from the request, so a reported
plan can always be reproduced.

## The product

Raahgir is a full SaaS around the planning engine:

| Surface | What is there |
| --- | --- |
| Marketing site | Landing page (`/`), pricing with a full limits table (`/pricing`), agency page with API example (`/agencies`), privacy and terms, and `/try` to plan without an account (standard depth, up to 3 days, rate-limited per visitor). A tried plan is saved as the first trip on sign-up. |
| Accounts | Sign in with Google (optional, server-side OAuth code + PKCE), sign up, sign in, sign out, forgot and reset password, email verification, invitations. Sessions are random tokens in an `HttpOnly; SameSite=Lax` cookie, stored as SHA-256 and revocable. Passwords use scrypt. |
| Profile | Name, mobile, home city, about, veg default, mail preference; download all your data as JSON; delete your account (DPDP Act 2023: access and erasure). |
| Security | Change password (signs out other devices), list signed-in devices, sign one or all of them out. |
| Workspaces | Each person has a personal workspace and can create agency workspaces. Roles: owner, admin, planner, viewer. Invite by email (link also shown to copy), change roles, remove, leave, transfer ownership, delete. Seats are counted against the plan, pending invites included. |
| Trips | Save, edit, plan, replan (standard or deep), version history with fit comparison, archive, duplicate, delete, print/PDF, calendar export (`.ics`, IST, split lanes in the description). |
| Family | Saved travellers with their tastes and "this or that" answers; new trips start with them, and any trip's people can be saved in one click. |
| Sharing | Read-only links for WhatsApp with expiry, view counts and revocation. They show first names and age bands only. Agency plans show the agency's name, colour and phone instead of Raahgir. |
| After the trip | Per-stop, per-person ratings with an explicit consent box for model tuning (business model point 4). |
| Billing | Explorer (free), Yatri, Agency, plus a one-off Trip pass of deep-plan credits. Razorpay Orders with server-side signature check, payment fetch and webhook; a demo gateway for development. Invoice numbers per payment. |
| API | `/api/v1` with workspace keys (`rgk_…`, shown once, stored hashed, 60 requests a minute) to create and plan trips from a CRM. |
| Activity log | Every sign-in, plan, share, invite, role change, payment and key, with actor and IP. |
| Platform admin | Users, workspaces, revenue (real and demo kept apart), plans per day, plan mix, suspend/restore a workspace, and the mail outbox. Enabled by `RAAHGIR_ADMIN_EMAILS`. |

### Business logic worth knowing

- **Quotas are reserved, not counted after.** Before any CPU is spent, one transaction (`BEGIN IMMEDIATE`) checks the running-plan limit and does `UPDATE … SET used = used + 1 WHERE used < limit RETURNING`, so two parallel requests cannot both take the last slot. If planning fails the run is refunded to the exact bucket it came from (monthly allowance or Trip pass credit). Runs left `running` by a crash are refunded at start-up.
- **Spending order:** the month's allowance first, then Trip pass credits (deep plans only). Months follow IST.
- **Prepaid passes, not auto-debit.** Most families pay by UPI, where autopay mandates add friction and failed renewals. A pass ends, the workspace drops to Explorer, nothing is deleted. Renewing the same plan early stacks time.
- **Payments are never trusted from the browser.** Checkout signature (HMAC of `order_id|payment_id`), then the payment is fetched from Razorpay and amount, currency, order and `captured` status are compared with the stored order. Fulfilment is idempotent: checkout and webhook may both arrive, the order is applied once. Webhooks are verified over the raw body and de-duplicated by event id. Payment rows survive workspace deletion for accounting.
- **Plan limits are checked before reserving**, so a 4-day trip on Explorer is refused with `402 upgrade_required` without using a plan.
- **Isolation:** every trip query is scoped by workspace; another workspace's trip id answers 404, not 403.
- **CSRF:** every browser write needs the `x-raahgir-csrf: 1` header (cross-site pages cannot add it without CORS, and none is sent) and a matching `Origin`. Applies to sign-in too.
- **Headers:** CSP (own scripts plus Razorpay Checkout), `X-Frame-Options: DENY`, `nosniff`, HSTS in production.

## The journey (Look C, "Lake Palace")

The app opens on the journey flow:

1. **Start** (`/`): one bar (from, dates, who, budget) and six "feel" photo tiles.
2. **Places** (`/plan/places`): photo cards, landmarks first. Hover opens a detail card (why it is
   famous, what not to miss, best time, what to wear, what to eat nearby, how it suits each person,
   open now, ticket, weather). "Choosing for" picks a must-see for everyone or for one person.
3. **Three routes** (`/plan/routes`): Relaxed, Balanced and Fast, each on a real map with the road
   between cities. Anyone can preview; choosing one saves the trip (signup carries the choice over).
4. **The trip** (`/app/trips/:id`): days in roman numerals, the day's itinerary and a framed MapLibre
   map with the real road route, photo pins, the hotel and the station pickup. "A change?" replans
   only when asked, and nothing changes until an alternative is approved.
   **Visit in 3D** replays the day on a tilted map with buildings and terrain, the family moving
   along the roads and splitting where the plan splits, with a lane for each person.
   **Live** turns on location sharing for the day (owner only); every phone on the trip or its share
   link (`/s/:token`) shows everyone on the map, the next stop, the drive time and when to leave.

Free services behind it (all optional, see `.env.example`): OpenFreeMap tiles and Mapterhorn terrain
(no key), OSRM or openrouteservice for roads, Open-Meteo or MET Norway for weather, Ola Maps or
TomTom for live traffic on the day, Wikimedia Commons for photos (credited on every page), LiteAPI
for hotel prices and BestTime for crowds. Without a key each falls back to Raahgir's own estimate,
and the label on the figure says so. Answers are cached in the `geo_cache` table. Live positions are
kept in memory only and forgotten when sharing stops or at midnight (India time).

Hosting on Render's free plan: see [docs/keep-awake.md](docs/keep-awake.md) for keeping the API awake and the waiting screen.

## Project layout

```
engine/    pure TypeScript planner, no I/O, unit tested
catalog/   city data (14 Rajasthan cities, one file each) and modelled crowd curves
server/    dependency-free Node HTTP server; planning runs in worker threads
  src/app.ts            server factory (used by main.ts and the tests)
  src/router.ts         routes, auth modes (public, optional, user, apiKey, webhook), CSRF
  src/routes.ts         every endpoint
  src/db.ts             SQLite via node:sqlite, migrations, transactions
  src/plans.ts          plans, limits and prices: one source of truth
  src/services/         accounts, billing (quotas, checkout, webhook), trips, platform (keys, audit, admin)
  test/saas.test.ts     integration tests over HTTP
web/       React + Vite app with its own design system (CSS tokens)
  src/pages/marketing/  landing, pricing, agencies, legal
  src/pages/auth/       sign in, sign up, recovery, verification, invitations
  src/pages/app/        dashboard, trips, family, settings, billing, admin
  src/pages/            the planner steps, plan view, shared page
  src/styles/saas.css   styles for everything above, on the same tokens and theme
  src/styles/heritage.css   the folio look of every component (loaded last)
  public/fonts/         Cardo and Crimson Text (SIL Open Font License)
  scripts/ornaments.py  draws the theme's bands, frames and small ornaments
  scripts/patterns.py   draws the dense grounds: ogee jaal, chintz, paisley, damask, tiles
web/public/raahgir-theme/   Rajasthani folio theme: chintz-printed wasli paper, ogee jaal, paisley,
                            damask, blue-pottery tiles, hashiya margins, kinari, gota-patti,
                            leheriya, bandhani, Ajrakh, mandana and a Pichwai lotus pond (original SVG)
docs/theme.md               the crafts behind the theme and how its rg-* classes are used
```

The theme is loaded from `web/index.html` (`/raahgir-theme/theme.css` and
`<body class="rg-theme">`). `web/src/styles/raahgir.css` fits the app's layout to
it and `web/src/styles/heritage.css` dresses each component. Place kinds map onto the
theme's six pigment categories in `web/src/labels.ts`.

## Run it

Node 22.13 or newer (the server uses the built-in `node:sqlite`; Node prints an
"experimental" warning for it, which is harmless).

```bash
npm install
npm test                 # engine tests + server integration tests
npm run dev              # API on :8787, web on :5173 (proxied /api)
```

Open http://localhost:5173, create an account, pick a Rajasthan city. Without Razorpay keys,
checkout runs in **demo mode** (clearly labelled, no money moves) so every plan can be
tried. Mail (verification, resets, invites) goes to the `outbox` table and the console;
invite links are also shown on screen. To see the admin pages, start with
`RAAHGIR_ADMIN_EMAILS=you@example.com`.

Production: `npm run build && NODE_ENV=production npm start` serves the built app and
the API from one process. Settings are in `.env.example`. In production the server
refuses to start with demo payments; set Razorpay keys or `RAAHGIR_PAYMENTS=off`.

### Deploying

One process, one SQLite file. On Railway or Render: build `npm install && npm run build`,
start `npm start`, mount a volume and point `RAAHGIR_DB` at it, set `NODE_ENV=production`,
`TRUST_PROXY=1`, `RAAHGIR_PUBLIC_URL`, the Razorpay keys and webhook secret, and add the
webhook in the Razorpay dashboard for `payment.captured` and `order.paid`.

### Sign in with Google

Free, no card: an OAuth client in Google Cloud Console needs no billing account. Set `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET`; the "Continue with Google" button appears on `/login` and `/signup` only when both are set.

1. Console → APIs & Services → **OAuth consent screen**: app name, support email, authorized domain, links to `/privacy` and `/terms`. Scopes `openid`, `email`, `profile` only. Set **Publishing status → In production**; with only those scopes no Google review is needed, and any Google account can then sign in (in *Testing* only up to 100 listed test users can).
2. **Credentials → OAuth client ID → Web application**. Authorized redirect URI: `RAAHGIR_PUBLIC_URL` + `/api/auth/google/callback` (add `http://localhost:5173/api/auth/google/callback` for development too). It must match exactly.
3. Put the two values in the server's environment (Render) and redeploy.

How it works: `GET /api/auth/google/start` sets a short-lived HttpOnly cookie (state + PKCE verifier) and redirects to Google; `GET /api/auth/google/callback` checks the state, exchanges the code, requires a verified email, finds the account by Google id (or links an existing one by email) or creates it, starts the usual `rg_session` session and lands on `/auth/google/done`, which finishes the browser side (a plan tried before sign-up still becomes the first trip). No Google script is loaded, so the CSP is unchanged.

Google-only accounts have no password (`password_hash = '!'`). They can set one under Security, and confirm account deletion by typing their email. If someone had registered an address by password without ever verifying it and its real owner later signs in with Google, the password is wiped and its sessions are ended before the accounts are linked.

### API

Engine (public):

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/cities` | | Cities with their places |
| POST | `/api/taste/next` | `{ cityId, profile: { name, ageBand, liked, disliked, comparisons } }` | Next pair to ask, current top tags |
| POST | `/api/plans` | `{ cityId, startDate, days, dayStart, dayEnd, members[], mustSee, exclude }` | A plan (try-it mode: standard, ≤ 3 days, 5 an hour per visitor) |

Agency API (`Authorization: Bearer rgk_…`):

| Method | Path | Body |
| --- | --- | --- |
| GET | `/api/v1/cities` | |
| GET | `/api/v1/trips?q=` | |
| GET | `/api/v1/trips/:id` | |
| POST | `/api/v1/trips` | `{ title, clientName, draft, plan: "standard" \| "deep" }` |
| POST | `/api/v1/trips/:id/plan` | `{ depth }` |

The app's own endpoints (auth, me, workspace, billing, trips, travellers, admin) are
listed in `server/src/routes.ts`.

Taste weights are always computed on the server from the answers; the client never
sends weights.

## Data

Raahgir plans 14 Rajasthan destinations, one file each in `catalog/src/`, with their
usual day trips folded in:

| City | File | Day trips included |
| --- | --- | --- |
| Jaipur | `jaipur.ts` | Amer, Abhaneri (Chand Baori), Khatu Shyam Ji |
| Udaipur | `udaipur.ts` | Eklingji, Nagda, Nathdwara, Haldighati, Kumbhalgarh, Ranakpur |
| Jodhpur | `jodhpur.ts` | Mandore, Bishnoi villages, Osian |
| Jaisalmer | `jaisalmer.ts` | Bada Bagh, Lodurva, Kuldhara, Khaba, Sam dunes and desert camp |
| Pushkar and Ajmer | `pushkarAjmer.ts` | planned as one trip, 14 km apart |
| Mount Abu | `mountAbu.ts` | Achalgarh, Guru Shikhar |
| Bikaner | `bikaner.ts` | Deshnoke (Karni Mata), Gajner |
| Chittorgarh | `chittorgarh.ts` | Sanwaliya Seth |
| Ranthambore (Sawai Madhopur) | `ranthambore.ts` | Chauth Mata, Surwal |
| Bundi | `bundi.ts` | |
| Kota | `kota.ts` | Garadia Mahadev |
| Bharatpur | `bharatpur.ts` | Deeg |
| Alwar and Sariska | `alwarSariska.ts` | Siliserh, Sariska, Neelkanth, Bhangarh |
| Shekhawati (Mandawa) | `shekhawati.ts` | Nawalgarh, Fatehpur, Dundlod, Jhunjhunu, Salasar Balaji |

Every file is a **sample** for development: coordinates, timings, ticket prices and
climate are approximate, and crowd curves are modelled shapes, not measurements.
Safari shifts, darshan jhankis and show times change by season. Verify every value
against official sources before real users rely on it. Place ids are unique across
all cities, so "this or that" answers a saved traveller gave in one city still shape
their taste in the next. `engine/test/catalog.test.ts` checks every city (ids, tags,
hours that fit a visit, distance from the base, enough meals) and plans a day in each,
so a typo in the data fails the tests. Each model in `engine/src/environment.ts` is isolated so it can be replaced by
real feeds: a maps API for travel times, a weather forecast for the trip dates, and
footfall data for crowds.

## Business model

Revenue comes from the plan being trusted, not from tracking people:

1. **Bookings on the plan.** Tickets, a cab with driver for the day (the natural fit:
   the cab drops the subgroup at the café and picks them up), hotels near the plan's
   centre of gravity. Commission per booking.
2. **Deep plans.** Standard plans are free; deep search, re-planning on the day when
   someone is tired or it rains, and multi-city trips are paid per trip.
3. **Travel agents and tour operators.** Family and pilgrimage groups are their core
   business; a seat licence lets them produce these plans for clients.
4. **Better models from consented feedback.** After the trip, "did Dadi enjoy
   Amber?" with the person's permission tunes the energy and taste models.

## Limits today

- One process: rate limits and the plan worker pool are per instance. Scaling out needs a shared store (Redis) for limits and a queue for plan jobs; SQLite would move to Postgres at that point.
- Email is an outbox table: connect a provider (SES, Postmark, Resend) before launch.
- Privacy and terms pages are a reasonable starting draft, not legal advice; have them reviewed before taking payments.

- Sample city data. Thresholds and weights are tuned by judgement and tests, not yet on
  real trip feedback.
- Travel times use a distance and congestion model, not live traffic: city roads at
  26 km/h with the city's rush hours for the first 12 km, highway at 55 km/h beyond
  (so Sam dunes or Kumbhalgarh get a realistic drive). Each trip stays in one city;
  multi-city routes such as Jaipur → Pushkar → Udaipur are not planned yet.
- Splits use a nearby café or a place within 1 km; real café listings are not yet in
  the catalogue.
