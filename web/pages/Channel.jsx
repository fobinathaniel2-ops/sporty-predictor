import { useState } from 'react';
import { Async, Empty, Note, SkelCards, Tag } from '../ui/base';
import { api, useApi, useApp } from '../lib/app';
import { fmtDate, fmtTime } from '../lib/format';

const KEY = 'sp_admin_key';
const readKey = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };

function Owner({ onChange }) {
  const { flash } = useApp();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(readKey());
  const [f, setF] = useState({ code: '', odds: '', selections: '', note: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      try { localStorage.setItem(KEY, key); } catch (e) { /* private mode */ }
      await api('/api/channel-slips', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-admin-key': key }, body: JSON.stringify(f) });
      setF({ code: '', odds: '', selections: '', note: '' }); flash('Slip added'); onChange();
    } catch (e) { flash(e.message || 'Could not add'); }
    setBusy(false);
  };
  return (
    <div className="card">
      <button className="between" style={{ width: '100%' }} onClick={() => setOpen(!open)}><b>Owner: add a slip from the channel</b><span className="muted">{open ? '−' : '+'}</span></button>
      {open && (
        <div className="stack" style={{ marginTop: 12 }}>
          <input className="field" type="password" placeholder="Admin key" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Admin key" />
          <input className="field" placeholder="Booking code (optional)" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} aria-label="Booking code" />
          <input className="field" inputMode="decimal" placeholder="Total odds (200 or more)" value={f.odds} onChange={(e) => setF({ ...f, odds: e.target.value })} aria-label="Total odds" />
          <textarea className="field" rows={6} placeholder={'One selection per line, for example:\nArsenal v Man City: Home'} value={f.selections} onChange={(e) => setF({ ...f, selections: e.target.value })} aria-label="Selections" />
          <input className="field" placeholder="Note (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} aria-label="Note" />
          <button className="btn" disabled={busy || !key || !f.odds} onClick={save}>{busy ? 'Adding…' : 'Add slip'}</button>
          <p className="xs dim">Slips with total odds under 200 are rejected. The key is the ADMIN_KEY (or CRON_SECRET) you set on the server.</p>
        </div>)}
    </div>
  );
}

export default function Channel() {
  const q = useApi('/api/channel-slips', { poll: 120000 });
  const { flash } = useApp();
  const key = readKey();
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); flash('Copied'); } catch (e) { flash('Could not copy'); } };
  const del = async (id) => {
    try { await api('/api/channel-slips', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-admin-key': key }, body: JSON.stringify({ op: 'delete', id }) }); flash('Removed'); q.reload(); } catch (e) { flash(e.message || 'Could not remove'); }
  };
  return (
    <div className="stack" style={{ paddingTop: 8 }}>
      <div><h2>Channel slips</h2><p className="muted sm">Slips with total odds of 200 or more, shared from our Telegram channel.</p></div>
      <Async q={q} skeleton={<SkelCards n={2} h={150} />}>{(d) => (
        <>
          {d.telegram && <a className="card lift between" href={d.telegram} target="_blank" rel="noopener noreferrer"><b>Join the Telegram channel</b><span className="g">→</span></a>}
          {!d.slips.length ? <Empty icon="spark" title="No 200+ slips yet">Slips appear here when they are added from the channel.</Empty> : d.slips.map((s) => (
            <div className="card glow" key={s.id}>
              <div className="between"><div><div className="xs muted">TOTAL ODDS</div><div className="num" style={{ fontSize: 30, fontWeight: 900, color: 'var(--g)' }}>{s.odds.toLocaleString()}</div></div>
                {s.code && <button className="chip" onClick={() => copy(s.code)}>Code <b className="num">{s.code}</b> · copy</button>}</div>
              <div style={{ marginTop: 8 }}>{s.selections.map((x, i) => <div key={i} className="sm" style={{ padding: '5px 0', borderTop: '1px solid var(--line)' }}>{x}</div>)}</div>
              <div className="between xs muted" style={{ marginTop: 8 }}><span>Added {fmtDate(s.at)} {fmtTime(s.at)}{s.note ? ` · ${s.note}` : ''}</span>{key && <button className="chip" onClick={() => del(s.id)}>Remove</button>}</div>
              <div style={{ marginTop: 8 }}><Tag>Not checked by Predictx</Tag></div>
            </div>))}
          <Note>These slips come from a Telegram channel and have not been checked or tested by Predictx. Booking codes belong to SportyBet. A slip with odds of 200 or more wins well under 1 time in 100, and most lose. Never stake more than you can afford to lose. 18+ only.</Note>
          <Owner onChange={q.reload} />
        </>)}
      </Async>
    </div>
  );
}
