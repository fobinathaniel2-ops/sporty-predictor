'use strict';
/**
 * Recommended picks for one day.
 *
 * Nothing here can make a pick certain. The aim is to be picky: only matches where the
 * statistics model is clearly confident AND it has enough data, using simple markets, and
 * with the bar raised automatically if our own verified history shows the model is
 * over-confident. If few matches qualify, the list is short (or empty) instead of padded.
 */
const accuracy = require('./accuracy');
const engine = require('./engine');
const quality = require('./quality');
const metrics = require('./metrics');

// Simple, low-noise markets only (no correct score, HT/FT, BTTS, early payout).
// FIRM picks: simple markets a bettor knows, chosen to be reliable first and still pay a little more than the near-certain 1.1 picks.
const SAFE = new Set(['1', '2', '1X', 'X2', 'DNB 1', 'DNB 2', 'Over 1.5', 'Under 3.5']);
const FIRM_MAX = 0.84; // above this the pick pays almost nothing (fair odds under about 1.2)
// If the AI's pick is on the left, it also backs everything listed on the right.
const IMPLIES = { 1: ['1X', '12', 'DNB 1'], 2: ['X2', '12', 'DNB 2'], 'DNB 1': ['1X'], 'DNB 2': ['X2'], 'Over 2.5': ['Over 1.5', 'Over 0.5'], 'Over 1.5': ['Over 0.5'], 'Under 2.5': ['Under 3.5', 'Under 4.5'], 'Under 3.5': ['Under 4.5'] };
const SIDE = { 1: 'H', '1X': 'H', 'DNB 1': 'H', 2: 'A', X2: 'A', 'DNB 2': 'A' }; // which team a pick backs
const BASE_MIN = 0.70, MAX_P = 0.93, MAX_PICKS = 60; // minimum chance AFTER calibration. 70% to 84% means fair odds of roughly 1.2 to 1.45
const MIN_PLAYED = 8; // both teams need at least this many matches in our data
const K_POOL = 30, K_ID = 20, MIN_HISTORY = 40;

// Opposite goals directions: Gemini says Over a, we say Under b (or the reverse) with b <= a + 1
const goalsConflict = (x, y) => {
  const px = /^(Over|Under) (\d)\.5$/.exec(x), py = /^(Over|Under) (\d)\.5$/.exec(y);
  if (!px || !py || px[1] === py[1]) return false;
  const over = px[1] === 'Over' ? +px[2] : +py[2], under = px[1] === 'Under' ? +px[2] : +py[2];
  return under <= over + 1;
};
const agrees = (bestId, id) => bestId === id || (IMPLIES[bestId] || []).includes(id);

/** How far our verified hit rate falls short of the probabilities we claimed (0 when not enough history). */
function overconfidence(acc) {
  const rows = (acc.calibration || []).filter((b) => b.n > 0 && b.predicted != null && b.actual != null);
  const n = rows.reduce((s, b) => s + b.n, 0);
  if (n < 30) return { gap: 0, n };
  const pred = rows.reduce((s, b) => s + b.predicted * b.n, 0) / n, act = rows.reduce((s, b) => s + b.actual * b.n, 0) / n;
  return { gap: Math.max(0, pred - act), n };
}

/**
 * Self-check per market: if a pick type has at least 10 verified results and its real hit rate is
 * more than 8 points below the chance we claimed for it, stop recommending that type.
 */
function weakMarkets(d) {
  const t = {};
  for (const p of Object.values(d.predictions)) {
    const b = p.best;
    if (!b || typeof b.correct !== 'boolean' || p.late || p.web) continue;
    const x = t[b.id] || (t[b.id] = { n: 0, hit: 0, sum: 0 });
    x.n++; x.hit += b.correct ? 1 : 0; x.sum += b.p;
  }
  return new Set(Object.entries(t).filter(([, x]) => x.n >= 10 && x.hit / x.n < x.sum / x.n - 0.08).map(([id]) => id));
}

/**
 * Calibration from our own verified history. Every finished match with a stored prediction is a test of EVERY safe
 * market (not just the one that was picked), so there is plenty of data. For a market id and a stated chance p we ask:
 * how often did similar chances really happen? The result is pulled toward p when there is little data and can only
 * lower a chance a little more than it can raise it, so the site never becomes more confident than the model.
 */
function buildCalibration(d, includeDemo) {
  const pool = {}, per = {};
  let matches = 0;
  for (const p of Object.values(d.predictions)) {
    const m = d.matches[p.matchId];
    if (!p.pm || !m || !m.ft || p.late || p.web || p.void) continue;
    if (!includeDemo && d.leagues[m.league]?.demo) continue;
    matches++;
    for (const id of SAFE) {
      const v = p.pm[id];
      if (v == null || v < 0.5) continue;
      const r = engine.settleId(id, m.ft, m.ht);
      if (r === null) continue;
      const b = Math.min(9, Math.floor(v * 20)); // 5%-wide buckets
      const a = pool[b] || (pool[b] = { n: 0, hit: 0 }); a.n++; if (r) a.hit++;
      const x = per[id] || (per[id] = { n: 0, hit: 0, sum: 0 }); x.n++; x.sum += v; if (r) x.hit++;
    }
  }
  const enough = matches >= MIN_HISTORY;
  const cal = (id, v) => {
    if (!enough) return v;
    const b = Math.min(9, Math.floor(v * 20)), a = pool[b];
    let c = a ? (a.hit + K_POOL * v) / (a.n + K_POOL) : v;       // how often chances like this come true
    const x = per[id];
    if (x) c += (x.hit - x.sum) / (x.n + K_ID);                    // this market's own bias (can be negative or positive)
    return Math.min(v + 0.03, Math.max(v - 0.3, c));
  };
  return { cal, enough, matches };
}

/**
 * Second, independent evidence from the teams' own recent matches (last 10), separate from the Poisson model.
 * A pick is only 'firm' when this evidence points the same way.
 */
function supported(id, p) {
  const ts = p.context?.teamStats, f = p.context?.form;
  if (!ts?.home || !ts?.away || ts.home.n < 6 || ts.away.n < 6) return false;
  const H = ts.home, A = ts.away, avg = (a, b) => (a != null && b != null ? (a + b) / 2 : null);
  if (id === 'Over 1.5') return (avg(H.over15, A.over15) ?? 0) >= 0.7;
  if (id === 'Under 3.5') return (avg(H.over35, A.over35) ?? 1) <= 0.3;
  if (!f || f.home == null || f.away == null) return false;
  const side = SIDE[id], d = side === 'H' ? f.home - f.away : f.away - f.home; // recent points per game in this pick's favour
  return id.startsWith('DNB') || id === '1' || id === '2' ? d >= 0.3 : d >= -0.3; // double chance only needs "not clearly worse"
}

function recommend(d, { from, to, now = Date.now(), includeDemo = false }) {
  const weak = weakMarkets(d);
  const C = buildCalibration(d, includeDemo);
  // competitions where the model's own 1X2 chances have been WORSE than a simple baseline (at least 20 completed matches) are skipped
  const weakLeagues = new Set(metrics.distribution(d, { includeDemo }).byLeague.filter((l) => l.n >= 20 && l.skill != null && l.skill < 0).map((l) => l.code));
  const acc = accuracy.compute(d, { includeDemo });
  const oc = overconfidence(acc);
  const minP = Math.min(0.8, BASE_MIN + oc.gap);
  const lo = new Date(from).getTime(), hi = new Date(to).getTime();
  const picks = [];
  let considered = 0;

  for (const m of Object.values(d.matches)) {
    const t = new Date(m.date).getTime();
    if (!(t >= lo && t < hi) || t <= now || m.status === 'LIVE' || m.status === 'FINISHED') continue;
    const p = d.predictions[m.id];
    if (!p || !p.pm || p.late || p.void || p.web) continue;
    if (!includeDemo && d.leagues[m.league]?.demo) continue;
    considered++;
    if (weakLeagues.has(m.league)) continue;
    if (p.confidence === 'Low') continue; // too little data, or the model is not clear
    const pl = p.context?.played;
    if (pl && Math.min(pl.home || 0, pl.away || 0) < MIN_PLAYED) continue; // young season / new team: not enough to trust
    if (quality.assess(d, m, p, { now }).abstain.abstain) continue; // evidence too thin, unverified fixture or stale data
    let best = null;
    for (const id of SAFE) {
      if (weak.has(id)) continue;
      const raw = p.pm[id];
      if (raw == null) continue;
      const v = C.cal(id, raw);
      if (v < minP || v > FIRM_MAX) continue;
      if (!supported(id, p)) continue; // the team statistics must back the pick, not only the model
      if (!best || v > best.p) best = { id, p: v, raw };
    }
    if (!best) continue;
    // a second, independent signal: recent results must not point the other way
    const f = p.context?.form, side = SIDE[best.id];
    if (side && f && f.home != null && f.away != null && (side === 'H' ? f.away - f.home : f.home - f.away) >= 0.8) continue;
    // Gemini must not contradict the pick (different team, or opposite goals direction)
    const ai = p.best?.source === 'ai' ? p.best.id : null;
    if (ai && ((SIDE[ai] && side && SIDE[ai] !== side) || goalsConflict(ai, best.id))) continue;
    const aiAgrees = !!ai && agrees(ai, best.id);
    const band = (acc.calibration || []).find((b) => best.p >= parseInt(b.range, 10) / 100 && best.p < (parseInt(String(b.range).split('-')[1], 10) / 100 || 1));
    picks.push({
      matchId: m.id, league: d.leagues[m.league]?.name || m.league, date: m.date,
      home: m.home.name, away: m.away.name, homeCrest: m.home.crest || null, awayCrest: m.away.crest || null,
      pick: best.id, p: best.p, rawP: best.raw, odds: +(1 / best.p).toFixed(2), confidence: p.confidence,
      aiAgrees, score: best.p + (aiAgrees ? 0.04 : 0) + (p.confidence === 'High' ? 0.02 : 0),
      history: band && band.n >= 10 ? { n: band.n, actual: band.actual } : null,
    });
  }
  picks.sort((a, b) => b.score - a.score);
  // The slip holds every pick that passed the checks (no cap): the day's safe picks, strongest first.
  const slip = picks.map((x) => x.matchId);
  const comb = picks.reduce((a, x) => a * x.p, 1);
  return {
    slip: { ids: slip, combined: slip.length ? +comb.toFixed(4) : null, odds: slip.length ? +(1 / comb).toFixed(2) : null },
    from, to, considered, minP, skippedLeagues: [...weakLeagues].map((c) => d.leagues[c]?.name || c), calibrated: C.enough, calibrationMatches: C.matches, droppedMarkets: [...weak], overconfident: oc.gap > 0.03, history: { verified: acc.best.total, hitRate: acc.best.accuracy },
    picks: picks.slice(0, MAX_PICKS).map(({ score, ...x }) => x),
  };
}
module.exports = { recommend, agrees, SAFE };
