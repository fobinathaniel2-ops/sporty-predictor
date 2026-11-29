import { useState } from 'react';
import Icon from '../ui/Icon';
import { A, Async, Crest, Empty, Note, Ring, Section, Seg, Skel, SkelCards, SkelList, Tag } from '../ui/base';
import { Columns } from '../ui/charts';
import { FixtureBrowser, MatchList } from '../ui/match';
import { useApi, useApp } from '../lib/app';
import { GROUPS, groupsFor, pct } from '../lib/format';
import { dayKey, relDay } from '../lib/format';

const acc = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`);

function Rows({ rows, title }) {
  if (!rows?.length) return null;
  return (
    <div className="card">
      <h4 className="muted" style={{ marginBottom: 8 }}>{title}</h4>
      {rows.map((r) => (
        <div key={r.key} className="hbar" style={{ gridTemplateColumns: '1fr 90px 64px', cursor: 'default' }}>
          <span className="n"><span className="ell">{r.key}</span></span>
          <div className="track"><div className="fill top" style={{ width: `${Math.max(3, (r.accuracy || 0) * 100)}%` }} /></div>
          <span className="vv">{acc(r.accuracy)} <span className="xs dim">{r.correct}/{r.total}</span></span>
        </div>
      ))}
    </div>
  );
}

function HowItWorks() {
  const { status } = useApp();
  const steps = [
    ['Data', 'Real fixtures and results are loaded from football-data.org.'],
    ['Statistics', 'Attack, defence, form, head-to-head and Elo ratings are worked out for each team.'],
    ['Probabilities', 'A Poisson goal model turns them into a chance for every market, including early payout (1UP / 2UP).'],
    ['Gemini', status?.ai?.enabled ? 'Gemini makes the predictions: it searches the web for team news, reads our statistics, then chooses a main pick (best chance) and a high-odds pick from our list. It cannot invent a pick. If Gemini is unavailable, the statistics pick is used. Odds shown are fair odds (1 ÷ probability), not bookmaker odds.' : 'Add a Gemini key and it will search the web for team news and choose one pick from the best-rated options.'],
    ['Web finds', status?.ai?.enabled ? 'Gemini also searches the web for top-league and cup matches missing from the data feed, and picks for them. Those percentages are its own estimates, so they are marked WEB.' : 'With a Gemini key it also searches the web for extra top-league and cup matches and picks for them.'],
    ['Live', 'Matches in play get a pick that uses the current score and the minutes left. These are marked LIVE PICK and counted separately.'],
    ['Locked & checked', 'A pick is saved before kick-off and cannot change. After full time it is marked right or wrong from the real result.'],
  ];
  return (
    <div className="card">
      <div className="grid g3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
        {steps.map(([t, d], i) => <div key={t}><div className="g num" style={{ fontWeight: 800 }}>0{i + 1}</div><b>{t}</b><p className="muted sm" style={{ marginTop: 2 }}>{d}</p></div>)}
      </div>
    </div>
  );
}


function Finished() {
  const { status } = useApp();
  const q = useApi('/api/results?picks=1&limit=300', { poll: 120000 });
  const [league, setLeague] = useState('');
  const [res, setRes] = useState('all');
  const [group, setGroup] = useState('All');
  return (
    <Async q={q} skeleton={<SkelList n={5} />}>{(all) => {
      const list = all.filter((m) => m.prediction && (!league || m.league.code === league) && (group === 'All' || m.prediction.best?.market === group)
        && (res === 'all' || (res === 'won' && m.prediction.best?.correct === true) || (res === 'lost' && m.prediction.best?.correct === false) || (res === 'void' && m.prediction.settled && typeof m.prediction.best?.correct !== 'boolean')));
      const won = list.filter((m) => m.prediction.best?.correct === true).length, lost = list.filter((m) => m.prediction.best?.correct === false).length;
      const days = [...new Map(list.map((m) => [dayKey(new Date(m.date)), m.date])).entries()];
      return (
        <div>
          <div className="chips">
            <button className={`chip ${league === '' ? 'on' : ''}`} onClick={() => setLeague('')}>All competitions</button>
            {(status?.competitions || status?.leagues || []).map((l) => <button key={l.code} className={`chip ${league === l.code ? 'on' : ''}`} onClick={() => setLeague(l.code)}><Crest team={{ name: l.name, crest: l.emblem }} size={18} />{l.name}</button>)}
          </div>
          <div className="chips" style={{ marginTop: 8 }}>{groupsFor().map((g) => <button key={g} className={`chip ${group === g ? 'on' : ''}`} onClick={() => setGroup(g)}>{g === 'All' ? 'All markets' : g}</button>)}</div>
          <div className="between" style={{ margin: '12px 0', flexWrap: 'wrap', gap: 8 }}>
            <Seg value={res} onChange={setRes} options={[['all', 'All'], ['won', 'Won'], ['lost', 'Lost']]} />
            <span className="sm muted"><b className="g">{won} won</b> · <b style={{ color: 'var(--red)' }}>{lost} lost</b>{won + lost ? ` · ${Math.round((won / (won + lost)) * 100)}%` : ''} · {list.length} matches</span>
          </div>
          {!list.length ? <Empty icon="results" title="No finished picks here yet">A pick appears here after its match ends and the result has been checked. <A to="/ai" className="g">See upcoming picks</A></Empty> : days.map(([k, iso]) => (
            <div key={k}><div className="sec" style={{ margin: '14px 0 8px' }}><h3 className="muted">{relDay(iso)}</h3></div><MatchList matches={list.filter((m) => dayKey(new Date(m.date)) === k)} grouped={!league} /></div>
          ))}
          <p className="xs dim" style={{ marginTop: 12 }}>Every pick was saved before kick-off, except picks marked LIVE PICK or WEB, which are counted separately in Track record.</p>
        </div>);
    }}</Async>
  );
}

export default function Analyst() {
  const { status } = useApp();
  const q = useApi('/api/analyst', { poll: 120000 });
  const [group, setGroup] = useState('All');
  const [conf, setConf] = useState('All');
  const [view, setView] = useState('picks');
  const ai = status?.ai;
  return (
    <div>
      <div className="between" style={{ margin: '8px 0 4px' }}><h1>Picks</h1><A to="/scoreboard" className="chip">Track record →</A></div>
      <div style={{ margin: '16px 0' }}><Seg value={view} onChange={setView} options={[['picks', 'Picks'], ['finished', 'Finished picks'], ['how', 'How it works']]} /></div>
      {view === 'how' && <><HowItWorks /><div style={{ marginTop: 14 }}><Note>Nothing here is a guarantee. Football is unpredictable, and a pick rated 75% still loses about one time in four. Please gamble responsibly.</Note></div></>}
      {view === 'finished' && <Finished />}
      {view === 'picks' && (
        <FixtureBrowser sortable filterCount={(group !== 'All' ? 1 : 0) + (conf !== 'All' ? 1 : 0)} filterSummary={[group !== 'All' && group, conf !== 'All' && `${conf} confidence`].filter(Boolean).join(' · ')}
          filter={(m) => m.prediction && (group === 'All' || m.prediction.best?.market === group || !groupsFor().includes(group)) && (conf === 'All' || m.prediction.confidence === conf)}
          emptyText="No picks match these filters."
          extra={() => <>
            <div className="chips" style={{ marginTop: 4 }}>{groupsFor().map((g) => <button key={g} className={`chip ${group === g ? 'on' : ''}`} onClick={() => setGroup(g)}>{g === 'All' ? 'All markets' : g}</button>)}</div>
            <div className="chips" style={{ marginTop: 8 }}>{['All', 'High', 'Medium', 'Low'].map((c) => <button key={c} className={`chip ${conf === c ? 'on' : ''}`} onClick={() => setConf(c)}>{c === 'All' ? 'Any confidence' : `${c} confidence`}</button>)}</div>
          </>} />)}
    </div>
  );
}
