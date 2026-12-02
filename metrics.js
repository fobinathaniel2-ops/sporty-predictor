'use strict';
/**
 * Quality of the full 1X2 probability distribution (not just the picked outcome), on COMPLETED matches only.
 * Brier score (lower is better, 0.667 = knowing nothing) and log loss are compared with a simple baseline:
 * "the league's historical home/draw/away rates", using only matches played BEFORE each match (no hindsight).
 */
const PRIOR = { '1': 0.45, X: 0.27, '2': 0.28 }, PRIOR_N = 20;
const res = (ft) => (ft[0] > ft[1] ? '1' : ft[0] === ft[1] ? 'X' : '2');
const brier = (p, r) => ['1', 'X', '2'].reduce((s, k) => s + (p[k] - (k === r ? 1 : 0)) ** 2, 0);
const logloss = (p, r) => -Math.log(Math.max(1e-6, p[r]));
const round = (x, n = 4) => (x == null ? null : +x.toFixed(n));

function distribution(d, { includeDemo = false } = {}) {
  const finished = Object.values(d.matches).filter((m) => m.ft && m.status === 'FINISHED' && (includeDemo || !d.leagues[m.league]?.demo))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  // expanding league base rates
  const counts = {}, base = {}; // base[matchId] = baseline distribution that existed before that match
  for (const m of finished) {
    const c = counts[m.league] || (counts[m.league] = { '1': 0, X: 0, '2': 0, n: 0 });
    base[m.id] = { '1': (c['1'] + PRIOR['1'] * PRIOR_N) / (c.n + PRIOR_N), X: (c.X + PRIOR.X * PRIOR_N) / (c.n + PRIOR_N), '2': (c['2'] + PRIOR['2'] * PRIOR_N) / (c.n + PRIOR_N) };
    c[res(m.ft)]++; c.n++;
  }
  const rows = [];
  for (const p of Object.values(d.predictions)) {
    const m = d.matches[p.matchId];
    if (!m || !base[m.id] || p.late || p.web || p.void || !p.pm) continue;
    const dist = { '1': p.pm['1'], X: p.pm.X, '2': p.pm['2'] };
    if (!(dist['1'] > 0 && dist.X > 0 && dist['2'] > 0)) continue;
    const r = res(m.ft);
    rows.push({ league: m.league, name: d.leagues[m.league]?.name || m.league, hit: ['1', 'X', '2'].sort((a, b) => dist[b] - dist[a])[0] === r,
      bm: brier(dist, r), lm: logloss(dist, r), bb: brier(base[m.id], r), lb: logloss(base[m.id], r),
      baseHit: ['1', 'X', '2'].sort((a, b) => base[m.id][b] - base[m.id][a])[0] === r });
  }
  const agg = (xs) => {
    const n = xs.length, avg = (f) => (n ? xs.reduce((s, x) => s + f(x), 0) / n : null);
    const bm = avg((x) => x.bm), bb = avg((x) => x.bb);
    return { n, model: { brier: round(bm), logLoss: round(avg((x) => x.lm)), accuracy: n ? round(100 * xs.filter((x) => x.hit).length / n, 1) : null },
      baseline: { brier: round(bb), logLoss: round(avg((x) => x.lb)), accuracy: n ? round(100 * xs.filter((x) => x.baseHit).length / n, 1) : null },
      skill: n && bb ? round(1 - bm / bb) : null }; // > 0 means better than the baseline, 0 equal, < 0 worse
  };
  const byLeague = {};
  for (const x of rows) (byLeague[x.league] || (byLeague[x.league] = { name: x.name, xs: [] })).xs.push(x);
  return { ...agg(rows), note: 'Completed matches only. 1X2 probabilities from the statistics model, before kick-off.',
    byLeague: Object.entries(byLeague).map(([code, v]) => ({ code, name: v.name, ...agg(v.xs) })).sort((a, b) => b.n - a.n).slice(0, 30) };
}
module.exports = { distribution };
