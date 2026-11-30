# Keeping the free server awake

Raahgir runs as two pieces:

- **Web app**: static files on Vercel. It never sleeps. `vercel.json` sends every `/api/*`
  request on to Render, so the browser sees one site and the login cookie stays first-party.
- **API**: one Node service on Render's free plan. It sleeps after 15 minutes without a request,
  and the first request after that waits while it starts (up to about a minute).

Three things together make the wait rare and, when it happens, pleasant.

## 1. Ping the health check (the main fix)

The server answers `GET` and `HEAD` at `/health`, `/healthz` and `/api/health` with
`{"status":"ok"}`, before any routing, database work or logging, so pings cost nothing and do not
fill the traffic tables.

Ping Render directly, not the Vercel site:

```
https://trip-planner-wqdk.onrender.com/health
```

**Main pinger: cron-job.org** (free)

1. Create an account and choose *Create cronjob*.
2. URL: the address above. Schedule: **every 10 minutes**. Use 10 rather than 14: if one ping is
   late or fails, the gap still stays under 15 minutes.
3. Under notifications, turn on *on failure* so you hear when the server is down.

**Backup pinger: UptimeRobot** (free)

Add an HTTP(s) monitor for the same URL, every 5 minutes. It keeps the server awake if
cron-job.org misses a run, and emails you when the site goes down. Two pingers do not use more
free hours: Render counts the hours the service runs, not the number of requests.

**Free hours.** Render gives a workspace 750 instance hours a month, and a 31-day month has 744.
That keeps exactly **one** service awake all month. Keep Raahgir to this one service.

**Do not use a GitHub Actions schedule as the main pinger.** Scheduled runs can be late by many
minutes, and GitHub stops them in a repository with no activity for 60 days.

**Be aware.** Render's staff have said that keeping a free service awake with artificial requests
is not what the free tier is for. It works today, but it is not guaranteed. When real users
arrive, Render's Starter plan ($7 a month) removes sleeping altogether.

**Check that it works**

- In cron-job.org's history, every answer after the first should take well under a second.
- In Render's logs, "Raahgir listening on …" should not appear every 15 to 20 minutes.
- The next morning, open the site in a private window: places and routes should open at once.

## 2. The web app stays separate

This is already done: the web app is on Vercel, which never sleeps, so the page itself always
opens at once. Only the API can be cold. Nothing to change.

## 3. The waiting screen (in the app)

- The page asks `/api/health` the moment it opens (`web/src/lib/wake.ts`), while the family is
  still reading.
- The **start page never waits**: nothing on it needs the server. If the server is asleep, a quiet
  line says so while the family fills in their trip, and disappears once it is ready.
- Every other page waits behind a gate (`web/src/components/WakeGate.tsx`) that **appears only if
  the server has not answered within 1.2 seconds**. A warm server never shows it.
- The gate says honestly what is happening, shows a progress bar paced for about a minute, and
  offers a small game: catch the brass stars, each of which turns over a true fact about Rajasthan.
  The best score is kept in the browser.
- When the server wakes, "Raahgir is ready" counts down five seconds (or *Continue* goes in at
  once), so nobody is pulled out of the game mid-catch.
- After two minutes without an answer it says so, keeps what was typed, and offers *Try again*.
- Any answer from the API marks the server warm for five minutes in that tab, so moving between
  pages never checks again.
