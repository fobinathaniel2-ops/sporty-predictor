'use strict';
/**
 * Data quality: where each fixture and number came from, how fresh it is, what is missing, what conflicts,
 * and whether the evidence is thin enough that the site should abstain. Nothing here invents data: when something
 * is not available it says "not available".
 */
const HOUR = 3600e3, DAY = 24 * HOUR;
const MIN_PLAYED = 5;      // each team needs this many matches in our data
const MIN_LEAGUE = 30;     // matches the model learned from, per competition
const STALE_STATS = 7 * DAY;

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(fc|cf|afc|sc|ac|as|ssc|fk|sk|bk|if|cd|ud|club|de|la)\b/g, '').replace(/[^a-z0-9]+/g, '');

function sourceOf(m) {
  if (m.web) return { key: 'web', name: 'Gemini web search', verified: false };
  if (String(m.id).startsWith('af_')) return { key: 'api-sports', name: 'API-Sports', verified: true };
  if (m.demo || m.league === 'DEMO') return { key: 'demo', name: 'Demo data', verified: false };
  return { key: 'football-data', name: 'football-data.org', verified: true };
}
const age = (iso, now) => (iso ? now - new Date(iso).getTime() : null);

/** Duplicate and conflicting fixtures across the whole database. */
function scan(d, { now = Date.now() } = {}) {
  const ms = Object.values(d.matches);
  const buckets = {};
  for (const m of ms) (buckets[`${norm(m.home?.name)}|${norm(m.away?.name)}`] || (buckets[`${norm(m.home?.name)}|${norm(m.away?.name)}`] = [])).push(m);
  const duplicates = [], conflicts = [];
  for (const list of Object.values(buckets)) {
    if (list.length < 2) continue;
    list.sort((a, b) => (a.date < b.date ? -1 : 1));
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i], gap = Math.abs(new Date(b.date) - new Date(a.date));
      if (a.id !== b.id && gap < 36 * HOUR) {
        duplicates.push({ ids: [a.id, b.id], match: `${a.home.name} v ${a.away.name}`, sources: [sourceOf(a).name, sourceOf(b).name] });
        if (gap > 2 * HOUR) conflicts.push({ kind: 'kickoff', ids: [a.id, b.id], match: `${a.home.name} v ${a.away.name}`, detail: `Kick-off differs by ${(gap / HOUR).toFixed(1)} hours between sources` });
        if (a.ft && b.ft && (a.ft[0] !== b.ft[0] || a.ft[1] !== b.ft[1])) conflicts.push({ kind: 'score', ids: [a.id, b.id], match: `${a.home.name} v ${a.away.name}`, detail: `Scores differ: ${a.ft.join('-')} and ${b.ft.join('-')}` });
      }
    }
  }
  const missing = [], stale = [];
  for (const m of ms) {
    if (m.status === 'FINISHED' && !(Array.isArray(m.ft) && m.ft.length === 2 && m.ft.every((x) => Number.isInteger(x) && x >= 0))) missing.push({ id: m.id, match: `${m.home?.name} v ${m.away?.name}`, detail: 'Finished but no valid final score' });
    if (m.status === 'SCHEDULED' && now - new Date(m.date) > 6 * HOUR) stale.push({ id: m.id, match: `${m.home?.name} v ${m.away?.name}`, detail: 'Kick-off passed more than 6 hours ago but there is no result yet' });
  }
  const orphans = Object.values(d.predictions).filter((p) => !d.matches[p.matchId]).length;
  return {
    at: new Date(now).toISOString(), fixtures: ms.length,
    duplicates: { count: duplicates.length, sample: duplicates.slice(0, 10) },
    conflicts: { count: conflicts.length, sample: conflicts.slice(0, 10) },
    missing: { count: missing.length, sample: missing.slice(0, 10) },
    stale: { count: stale.length, sample: stale.slice(0, 10) },
    orphanPredictions: orphans,
    bySource: ms.reduce((o, m) => { const k = sourceOf(m).name; o[k] = (o[k] || 0) + 1; return o; }, {}),
  };
}

/** Quality report for one fixture + its prediction. */
function assess(d, m, p, { now = Date.now(), dup = false } = {}) {
  const src = sourceOf(m), checks = [], reasons = [];
  const add = (key, status, detail) => checks.push({ key, status, detail });
  const lg = d.statistics?.[m.league];
  const statsAge = age(lg?.updatedAt, now), modelAge = age(p?.updatedAt, now);
  const played = p?.context?.played;

  add('source', src.verified ? 'ok' : 'warn', src.verified ? `Fixture from ${src.name}` : `Fixture from ${src.name}: not confirmed by a football data provider`);
  if (!src.verified) reasons.push(`The fixture comes from ${src.name} and is not confirmed by a data provider`);

  if (!p) { add('prediction', 'missing', 'No prediction has been made for this match yet'); reasons.push('No prediction yet'); }
  else {
    if (lg) add('league-data', lg.matches >= MIN_LEAGUE ? 'ok' : 'warn', `${lg.matches} finished matches in this competition were used to learn team strengths`);
    else add('league-data', 'missing', 'No competition statistics are stored');
    if (lg && lg.matches < MIN_LEAGUE) reasons.push(`Only ${lg.matches} finished matches of data for this competition (need ${MIN_LEAGUE})`);
    if (!lg) reasons.push('No competition statistics');
    if (statsAge != null) { add('freshness', statsAge > STALE_STATS ? 'warn' : 'ok', `Competition statistics updated ${Math.round(statsAge / HOUR)} hours ago`); if (statsAge > STALE_STATS) reasons.push('Competition statistics are older than 7 days'); }
    if (played) {
      const low = Math.min(played.home || 0, played.away || 0);
      add('team-data', low >= MIN_PLAYED ? 'ok' : 'warn', `Matches in our data: ${m.home.name} ${played.home || 0}, ${m.away.name} ${played.away || 0}`);
      if (low < MIN_PLAYED) reasons.push(`A team has fewer than ${MIN_PLAYED} matches in our data`);
    } else add('team-data', 'missing', 'Number of matches per team is not recorded');
    if (modelAge != null) add('prediction-age', modelAge > 3 * DAY ? 'warn' : 'ok', `Prediction last updated ${Math.round(modelAge / HOUR)} hours ago`);
  }
  if (dup) { add('duplicate', 'warn', 'Another fixture with the same teams exists within 36 hours'); reasons.push('Possible duplicate fixture'); }
  if (m.status === 'SCHEDULED' && now - new Date(m.date) > 6 * HOUR) { add('status', 'warn', 'Kick-off has passed but no result is stored yet'); }

  const research = p?.research;
  return {
    source: { fixture: src.name, verified: src.verified, result: m.resultSource || (m.status === 'FINISHED' ? src.name : null), prediction: p ? `Statistics model ${p.modelVersion || ''}`.trim() + (p.best?.source === 'ai' ? ' + Gemini choice from the model\'s own candidate list' : '') : null },
    updated: { competitionStats: lg?.updatedAt || null, prediction: p?.updatedAt || null, research: research?.at || null },
    checks,
    // what we do and do not have. "Not available" means no connected source provides it: it is never estimated by the AI.
    availability: {
      xg: { available: false, note: 'Real expected-goals data is not provided by our data sources. The "expected goals" shown are the model\'s own estimate from goals scored and conceded.' },
      injuries: { available: false, note: research?.notes?.length ? 'Not provided by a data source. Any news shown is from a Gemini web search and is unverified.' : 'Not provided by our data sources.' },
      suspensions: { available: false, note: 'Not provided by our data sources.' },
      standings: { available: !!lg },
      headToHead: { available: true },
      form5and10: { available: !!played && Math.min(played.home || 0, played.away || 0) >= 5 },
    },
    abstain: { abstain: reasons.length > 0 && (!src.verified || !p || (lg && lg.matches < MIN_LEAGUE) || !lg || (played && Math.min(played.home || 0, played.away || 0) < MIN_PLAYED) || (statsAge != null && statsAge > STALE_STATS)), reasons },
  };
}
module.exports = { assess, scan, sourceOf, norm, MIN_PLAYED, MIN_LEAGUE };
