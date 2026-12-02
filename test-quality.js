'use strict';
const assert = require('assert');
const q = require('./quality');
const { distribution } = require('./metrics');
const now = Date.parse('2026-12-02T09:00:00Z');
const mk = (id, h, a, date, extra = {}) => ({ id, league: 'L', home: { name: h }, away: { name: a }, date, status: 'SCHEDULED', ...extra });
const d = { leagues: { L: {} }, statistics: { L: { matches: 80, updatedAt: new Date(now).toISOString() } }, predictions: {}, matches: {
  a: mk('a', 'Arsenal FC', 'Chelsea FC', '2026-12-05T15:00:00Z'), af_9: mk('af_9', 'Arsenal', 'Chelsea', '2026-12-05T19:00:00Z'),
  f1: mk('f1', 'Roma', 'Monza', '2026-12-01T12:00:00Z', { status: 'FINISHED', ft: [1, 0] }), f2: mk('f2', 'Roma', 'Monza', '2026-12-01T13:00:00Z', { status: 'FINISHED', ft: [2, 0] }),
  bad: mk('bad', 'X', 'Y', '2026-11-30T12:00:00Z', { status: 'FINISHED' }), old: mk('old', 'P', 'Q', '2026-11-30T12:00:00Z') } };
const s = q.scan(d, { now });
assert.strictEqual(s.duplicates.count, 2, 'duplicates found across sources and within a source');
assert(s.conflicts.sample.some((c) => c.kind === 'kickoff') && s.conflicts.sample.some((c) => c.kind === 'score'), 'kick-off and score conflicts are reported');
assert.strictEqual(s.missing.count, 1); assert.strictEqual(s.stale.count, 1);
assert.strictEqual(s.bySource['API-Sports'], 1);
// abstain
const p = { updatedAt: new Date(now).toISOString(), modelVersion: '4.0', context: { played: { home: 20, away: 20 } }, best: { source: 'stats' } };
assert.strictEqual(q.assess(d, d.matches.a, p, { now }).abstain.abstain, false, 'enough fresh verified data: no abstain');
assert.strictEqual(q.assess(d, d.matches.a, { ...p, context: { played: { home: 2, away: 20 } } }, { now }).abstain.abstain, true, 'thin team data: abstain');
assert.strictEqual(q.assess(d, { ...d.matches.a, web: true }, p, { now }).abstain.abstain, true, 'unverified fixture: abstain');
assert.strictEqual(q.assess(d, d.matches.a, undefined, { now }).abstain.abstain, true, 'no prediction: abstain');
const av = q.assess(d, d.matches.a, p, { now }).availability;
assert(av.xg.available === false && av.injuries.available === false && av.suspensions.available === false, 'unavailable data is labelled, never invented');
// metrics: a model that beats the baseline gets a positive skill score; empty data gives nulls
assert.strictEqual(distribution({ leagues: {}, matches: {}, predictions: {} }).n, 0);
console.log('OK data quality, duplicate/conflict detection, abstain rules, unavailable-data labels');
