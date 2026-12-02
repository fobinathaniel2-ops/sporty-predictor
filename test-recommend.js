
const r=require('./recommend');
const ctx={played:{home:20,away:20},form:{home:2,away:1},teamStats:{home:{n:10,over15:.8,over35:.2},away:{n:10,over15:.8,over35:.2}}};
const mk=(i,pm,conf,best)=>({m:{id:'m'+i,league:'L',date:new Date(Date.now()+3600e3*(i+1)).toISOString(),status:'SCHEDULED',home:{name:'H'+i},away:{name:'A'+i}},p:{pm,confidence:conf,best,context:ctx}});
const rows=[mk(1,{'1':.6,'1X':.78,'Over 1.5':.7},'High',{id:'1',source:'ai',p:.6}),mk(2,{'1X':.78},'Low',null),mk(3,{'2':.5,'X2':.78,'1X':.3},'Medium',{id:'1',source:'ai'}),mk(4,{'1X':.6},'High',null)];
const d={leagues:{L:{name:'L'}},statistics:{L:{matches:100,updatedAt:new Date().toISOString()}},matches:{},predictions:{},meta:{},teams:{}};
for(const x of rows){d.matches[x.m.id]=x.m;d.predictions[x.m.id]=Object.assign({league:'L',matchId:x.m.id,kickoff:x.m.date,actual:{}},x.p)}
const out=r.recommend(d,{from:new Date().toISOString(),to:new Date(Date.now()+30*3600e3).toISOString()});
const assert=require('assert');
assert.strictEqual(out.picks.length,1,'only the confident, non-contradicted match qualifies');
assert.strictEqual(out.picks[0].matchId,'m1'); assert.strictEqual(out.picks[0].pick,'1X'); assert.ok(out.picks[0].aiAgrees);
assert.ok(out.minP>=0.70 && out.picks.every((x) => x.p <= 0.84 && x.odds >= 1.19), "firm picks pay about 1.2 or more"); assert.deepStrictEqual(out.slip.ids,['m1']); assert.ok(out.slip.combined>0.7);

// Abstain: stale competition statistics (older than 7 days) -> no recommendation
const d3 = JSON.parse(JSON.stringify(d)); d3.statistics.L.updatedAt = new Date(Date.now() - 10 * 864e5).toISOString();
assert.strictEqual(r.recommend(d3, { from: new Date().toISOString(), to: new Date(Date.now() + 30 * 3600e3).toISOString() }).picks.length, 0, 'stale data means abstain');
// Calibration: history where '1X' claimed 85% but really hit ~50% must stop it from being recommended
const d2 = JSON.parse(JSON.stringify(d));
for (let i = 0; i < 80; i++) {
  const id = 'h' + i; d2.matches[id] = { id, league: 'L', date: new Date(Date.now() - (i + 2) * 864e5).toISOString(), status: 'FINISHED', home: { name: 'x' }, away: { name: 'y' }, ft: i % 2 ? [0, 1] : [1, 0], ht: [0, 0] };
  d2.predictions[id] = { matchId: id, league: 'L', pm: { '1X': 0.78 }, confidence: 'High', best: { id: '1X', p: 0.78, market: 'Double chance', label: '1X', correct: i % 2 === 0, source: 'stats' }, kickoff: d2.matches[id].date, actual: { result: i % 2 ? '2' : '1', ft: d2.matches[id].ft }, settled: true };
}
const out2 = r.recommend(d2, { from: new Date().toISOString(), to: new Date(Date.now() + 30 * 3600e3).toISOString() });
assert.ok(out2.calibrated && !out2.picks.some((p) => p.pick === '1X'), 'an over-confident market is calibrated down and dropped');
console.log('OK recommended picks (low confidence, weak and AI-contradicted matches are skipped)');
