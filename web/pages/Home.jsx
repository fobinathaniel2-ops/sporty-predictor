import Icon from '../ui/Icon';
import { A, Async, Crest, Empty, ErrorState, Note, Section, Skel, SkelCards, SkelList, Tag } from '../ui/base';
import { LiveCard, MatchList, PickCard } from '../ui/match';
import { useApi, useApp } from '../lib/app';
import { addDays, greeting, startOfDay } from '../lib/format';

const enc = encodeURIComponent;

function SlipCard() {
  const t = startOfDay(new Date());
  const q = useApi(`/api/recommended?from=${enc(t.toISOString())}&to=${enc(addDays(t, 1).toISOString())}`, { poll: 120000 });
  const r = q.data;
  return (
    <A to="/slip" className="card glow lift" style={{ display: 'block' }}>
      <div className="between"><span className="xs muted" style={{ fontWeight: 800, letterSpacing: '.06em' }}>{greeting().toUpperCase()} · TODAY'S SLIP</span><span className="g">→</span></div>
      {!r ? <Skel h={44} r={10} style={{ marginTop: 8 }} /> : r.slip.ids.length ? (
        <div className="row" style={{ marginTop: 8, gap: 18 }}>
          <div><div className="num" style={{ fontSize: 30, fontWeight: 900 }}>{r.slip.ids.length}</div><div className="xs muted">safe picks</div></div>
          <div><div className="num" style={{ fontSize: 30, fontWeight: 900 }}>{Math.round(r.slip.combined * 100)}%</div><div className="xs muted">all win</div></div>
          <div className="grow"><div className="sm">Chosen for you from {r.considered} matches</div><div className="xs muted">Estimates only, never guaranteed</div></div>
        </div>
      ) : <p className="sm muted" style={{ marginTop: 8 }}>No pick passed today's safety checks. Check back after the next update.</p>}
    </A>
  );
}

function ForYou({ favTeams, favLeagues }) {
  const t = startOfDay(new Date());
  const q = useApi(`/api/fixtures?from=${enc(t.toISOString())}&to=${enc(addDays(t, 7).toISOString())}`);
  if (!q.data) return null;
  const list = q.data.filter((m) => m.status !== 'FINISHED' && (favTeams.includes(m.home.id) || favTeams.includes(m.away.id) || favLeagues.includes(m.league.code))).slice(0, 6);
  if (!list.length) return null;
  return <Section title="For you" icon="star"><MatchList matches={list} grouped={false} /></Section>;
}

export default function Home() {
  const { status, prefs } = useApp();
  const t = startOfDay(new Date());
  const dash = useApi(`/api/dashboard?from=${enc(t.toISOString())}&to=${enc(addDays(t, 1).toISOString())}`, { poll: prefs.dataSaver ? 120000 : 45000 });
  const leagues = useApi('/api/leagues');
  const d = dash.data;
  const next = d?.today.find((m) => m.status === 'SCHEDULED');
  const hasFav = prefs.favTeams.length || prefs.favLeagues.length;

  return (
    <div>
      <SlipCard />
      <div className="card between" style={{ marginTop: 10, padding: '10px 6px', textAlign: 'center' }}>
        {[[d ? d.live.length : '–', 'Live'], [d ? d.today.length : '–', 'Today'], [status ? status.counts.upcoming : '–', 'Upcoming'], [status ? status.counts.verified : '–', 'Verified']].map(([v, l]) => <div key={l} style={{ flex: 1 }}><div className="num" style={{ fontSize: 20, fontWeight: 900 }}>{v}</div><div className="xs muted">{l}</div></div>)}
      </div>

      {status && !status.configured && <div style={{ marginTop: 16 }}><Note>No football data source is configured. Start the server with <b>FOOTBALL_DATA_KEY</b> set to load real fixtures.</Note></div>}
      {dash.error && !d && <div style={{ marginTop: 16 }}><ErrorState error={dash.error} onRetry={dash.reload} /></div>}

      <Section title="Live now" icon="live" to="/live">
        {dash.loading && !d ? <SkelCards n={2} h={120} /> : d?.live.length ? (
          <div className="hscroll">{d.live.map((m) => <LiveCard key={m.id} m={m} />)}</div>
        ) : <Empty icon="live" title="No live matches right now">{next ? `Next kick-off: ${next.home.name} vs ${next.away.name} at ${new Date(next.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : 'Live scores will appear here during match time.'}</Empty>}
      </Section>

      <Section title="Top picks" icon="spark" to="/ai" more="All picks">
        {dash.loading && !d ? <SkelCards n={2} h={170} /> : d?.picks.length ? (
          <div className="hscroll">{d.picks.map((m) => <PickCard key={m.id} m={m} />)}</div>
        ) : <Empty icon="spark" title="No picks yet">Picks appear once enough results are loaded for a competition.</Empty>}
      </Section>

      {hasFav ? <ForYou favTeams={prefs.favTeams} favLeagues={prefs.favLeagues} /> : null}

      <div className="cols">
        <div>
          <Section title="Today's fixtures" icon="calendar" to="/fixtures">
            {dash.loading && !d ? <SkelList n={4} /> : d?.today.length ? <MatchList matches={d.today} /> : <Empty icon="calendar" title="No matches today">Check the fixtures page for the rest of the week.</Empty>}
          </Section>
          <Section title="Recently completed" icon="results" to="/results">
            {dash.loading && !d ? <SkelList n={3} /> : d?.recent.length ? <MatchList matches={d.recent} /> : <Empty icon="results" title="No results yet">Finished matches will show here.</Empty>}
          </Section>
        </div>
      </div>
    </div>
  );
}
