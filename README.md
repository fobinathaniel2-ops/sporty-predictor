# Predictx v7

Online hosting (GitHub + Vercel): see `DEPLOY.md`.

Football analytics: live scores, match centre, league tables, team profiles, statistics, and an AI analyst
(Gemini picks + web research) on real data from football-data.org. Runs on Node 18+ with no npm packages.

## Termux
    termux-setup-storage
    pkg update -y && pkg install -y nodejs unzip
    unzip -o ~/storage/downloads/sporty-predictor.zip -d ~
    cd ~/sporty-predictor
    termux-wake-lock
    export FOOTBALL_DATA_KEY=your_key
    export GEMINI_API_KEY=your_key     # optional
    node server.js
Open http://localhost:3000 in the phone browser (add to home screen to install it). No `npm install` is needed.

## Options (environment variables)
API-Sports (`API_SPORTS_KEY`) adds more football leagues from your list (the ones the football-data.org feed does not cover). See DEPLOY.md.

Competitions are fixed to the list in `competitions.js`. LEAGUES (e.g. PL,PD,CL or ALL, limited to that list) · PIPELINE_HOURS · HORIZON_DAYS (days ahead to pick, default 28) · GEMINI_MODEL · AI_SEARCH=0 · AI_WEB=0 (turn off web match discovery) · AI_WEB_DAYS (default 4) · AI_WEB_MAX (picks per run, default 24) · AI_ESPORTS=0 (turn off eFootball) · AI_ES_HOURS (default 8) · AI_ES_PICKS (per run, default 12) · AI_DAILY_CAP · PORT · DATA_DIR · LIVE_POLL_SEC · DEMO_MODE=1 (simulated data, for testing only)

## Notes
- Picks are saved before kick-off and never changed. Accuracy counts only picks verified against real results.
- Early payout picks (1UP / 2UP) are included as markets; they are settled exactly when the goal timeline is available.
- Data is stored in `data/` as JSON files. Keys stay on the server.
- To edit the interface: `web/` holds the React source; `./build.sh` rebuilds `public/app.js` (needs esbuild).

## Notifications
A bell in the top bar lists goals, kick-offs, full-time scores, pick results and 30-minute reminders. Under Profile → Notifications
a device can switch on phone alerts that also arrive when the app is closed (Web Push; keys are created automatically,
or set VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT). Alerts follow your starred teams and leagues, or all matches.
On Vercel the scheduler's "live" step sends them, so alerts can be a few minutes behind (see DEPLOY.md for a once-a-minute option).
Browsers need HTTPS for push: the Vercel address works; on Termux alerts work in the open app and on localhost.


## v10 changes
- New dark "pro" interface (near-black, gold accent). Menu cut down to Home, Matches, Recommended, Daily slip, All picks, Leagues, Teams, Scoreboard, Settings.
- Removed: football news feed (it used Gemini quota), the Statistics page, the duplicate track record tab, popular leagues / featured teams blocks.
- Model v4 (team stats): opponent-adjusted attack/defence, rest days and congestion, team style rates (clean sheets, BTTS, 3+ goal games). Switch off with `MODEL_TEAMSTATS=off`.
- Daily slip is frozen at kick-off, shows won/lost per pick, and the Scoreboard keeps a slip record.

## v10.1
- Daily slips are saved through the preference store, so they persist on Vercel.

## v10.2: safer recommended picks
- Recommended picks are calibrated against the site's own verified results (every finished match tests every safe market), need 8+ matches of data for both teams, and are dropped if recent form or Gemini points the other way.
- Channel slips were removed.

## v11: analytics platform upgrade
- `metrics.js`: Brier score and log loss of the full 1X2 distribution vs a "league base rates" baseline (completed matches only).
- `quality.js`: source identification, freshness, duplicate/conflict/missing-data detection, abstain rules, and explicit "not available" labels (xG, injuries, suspensions).
- Light, dark and automatic themes (Settings).
