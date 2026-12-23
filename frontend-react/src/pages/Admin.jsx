// src/pages/Admin.jsx — Royaa admin console (Royaa redesign)
import { useState, useEffect, useCallback, useRef } from 'react';
import Toast from '../components/Toast';
import { Icon, Logo, Field, Alert, Status } from '../components/ui';
import { initials } from '../lib/shared';
import AiProvidersPanel from '../components/AiProvidersPanel';

const BASE = '/api/admin';

function adminApi(path, opts = {}) {
  const token = sessionStorage.getItem('admin_token');
  return fetch(BASE + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token, ...opts.headers },
  }).then(async r => {
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
    return d;
  });
}

const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '—');

function LoginPage({ onLogin }) {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setLoading(true); setErr('');
    try {
      const d = await fetch(BASE + '/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: pass }),
      }).then(r => r.json());
      if (!d.token) throw new Error(d.detail || 'Login failed');
      sessionStorage.setItem('admin_token', d.token);
      onLogin();
    } catch (e) { setErr(e.message); }
    setLoading(false);
  }

  return (
    <div className="admin-login">
      <form onSubmit={submit}>
        <Logo />
        <span className="kicker">ADMIN CONSOLE</span>
        <h1>Sign in</h1>
        <Field label="Admin email"><input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></Field>
        <Field label="Password"><input type="password" value={pass} onChange={e => setPass(e.target.value)} required /></Field>
        <Alert>{err}</Alert>
        <button className="btn primary full" disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}

const TABS = [['overview', 'dashboard', 'Overview'], ['companies', 'building', 'Companies'], ['payments', 'file', 'Payments'], ['broadcast', 'bell', 'Announcements'], ['ai', 'spark', 'AI providers'], ['settings', 'settings', 'System settings']];
const PLAN_LABEL = { trial: 'Trial', free: 'Free', starter: 'Starter', growth: 'Pro', business: 'Business', basic: 'Basic (legacy)', pro: 'Pro (legacy)' };
const STATUS_FILTERS = [['', 'Any status'], ['paying', 'Paying'], ['expiring', 'Trial ends ≤ 3 days'], ['canceling', 'Cancellation scheduled'], ['payment_failed', 'Payment failed'], ['inbox_error', 'Inbox error'], ['suspended', 'Suspended']];
const REASON_LABEL = { too_expensive: 'Too expensive', not_using: 'Not using it enough', ai_quality: 'Reply quality', setup_hard: 'Setup too hard', missing_feature: 'Missing feature', switching: 'Moving to another tool', other: 'Other' };
const PROVIDER_LABEL = { stripe: 'Card', paypal: 'PayPal sub', paypal_once: 'PayPal once', manual: 'Manual' };
const money = n => `$${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
const ago = iso => {
  if (!iso) return 'Never';
  const d = (Date.now() - new Date(iso.endsWith('Z') ? iso : iso + 'Z')) / 86400000;
  return d < 1 ? 'Today' : d < 2 ? 'Yesterday' : d < 30 ? `${Math.floor(d)} days ago` : new Date(iso).toLocaleDateString();
};
const day = iso => iso ? new Date(iso.endsWith('Z') ? iso : iso + 'Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

function Overview({ stats, onFilter }) {
  if (!stats) return <div className="loader"><span className="spinner" />Loading…</div>;
  const f = stats.conversion?.funnel || [];
  const top = f[0]?.count || 1;
  const reasons = Object.entries(stats.churn?.reasons || {}).sort((a, b) => b[1] - a[1]);
  const att = stats.attention || {};
  const signups = stats.daily_signups || [];   // last 30 days, zero-filled by the server
  const maxDay = Math.max(1, ...signups.map(d => d.count));
  return <>
    <section className="admin-stats six">
      {[
        ['MRR', money(stats.revenue?.mrr), `${stats.companies?.active || 0} paying · ARPU ${money(stats.revenue?.arpu)}`],
        ['Collected this month', money(stats.revenue?.monthly), `${money(stats.revenue?.total)} all time`],
        ['Trial → paid', `${stats.conversion?.trial_to_paid ?? 0}%`, 'accounts older than 14 days that paid'],
        ['Churn (30 days)', `${stats.churn?.rate_30d ?? 0}%`, `${stats.churn?.canceled_30d || 0} cancelled · ${stats.churn?.scheduled || 0} scheduled`],
        ['Accounts', stats.companies?.total ?? 0, `${stats.companies?.new_30d || 0} new in 30 days · ${stats.companies?.trial || 0} on trial`],
        ['Active this week', stats.companies?.active_7d ?? 0, `${stats.emails?.today || 0} emails · ${stats.emails?.chats_today || 0} chats today`],
      ].map(([l, v, s]) => <article key={l}><small>{l}</small><b>{v}</b><span>{s}</span></article>)}
    </section>

    <section className="admin-attention">
      {[
        ['payment_failed', 'card', 'Payment failed', att.payment_failed, 'Card declined; Stripe retries automatically'],
        ['inbox_error', 'alert', 'Inbox disconnected', att.inbox_error, 'Royaa can’t sign in to their mailbox'],
        ['expiring', 'clock', 'Trials ending in 3 days', att.trials_ending_3d, 'Good moment for a personal check-in'],
      ].map(([k, icon, label, n, hint]) => (
        <button key={k} className={n ? 'hot' : ''} onClick={() => onFilter(k)} disabled={!n}>
          <Icon name={icon} size={17} /><p><b>{n || 0} · {label}</b><small>{hint}</small></p>{n > 0 && <Icon name="arrow" size={14} />}
        </button>
      ))}
    </section>

    <div className="admin-grid">
      <section className="card admin-panel">
        <div className="card-head"><div><h3>Activation funnel</h3><p>Share of all sign-ups that reached each step</p></div></div>
        {f.map((s, i) => (
          <div className="funnel-row" key={s.step}>
            <span>{s.step}</span>
            <div><i style={{ width: `${Math.max(2, (s.count / top) * 100)}%` }} /></div>
            <b>{s.count}</b>
            <small>{i === 0 ? '' : `${Math.round((s.count / top) * 100)}%`}</small>
          </div>
        ))}
      </section>
      <section className="card admin-panel">
        <div className="card-head"><div><h3>Why people cancel</h3><p>Reasons given in the cancel form</p></div></div>
        {reasons.length === 0 ? <div className="muted-empty"><b>No cancellations yet</b></div> : reasons.map(([k, n]) => (
          <div className="funnel-row" key={k}><span>{REASON_LABEL[k] || k}</span><div><i className="alt" style={{ width: `${(n / reasons[0][1]) * 100}%` }} /></div><b>{n}</b><small /></div>
        ))}
      </section>
      <section className="card admin-panel">
        <div className="card-head"><div><h3>Sign-ups, last 30 days</h3><p>{signups.reduce((a, d) => a + d.count, 0)} new accounts</p></div></div>
        <div className="mini-bars" role="img" aria-label="Daily sign-ups">
          {signups.map(d => <i key={d.day} title={`${d.day}: ${d.count}`} style={{ height: `${(d.count / maxDay) * 100}%` }} className={d.count ? '' : 'zero'} />)}
        </div>
      </section>
      <section className="card admin-panel">
        <div className="card-head"><div><h3>Accounts by plan</h3></div></div>
        {(stats.plan_distribution || []).sort((a, b) => b.count - a.count).map(p => (
          <div className="funnel-row" key={p.plan}><span>{PLAN_LABEL[p.plan] || p.plan}</span><div><i className="alt2" style={{ width: `${(p.count / Math.max(1, stats.companies?.total)) * 100}%` }} /></div><b>{p.count}</b><small /></div>
        ))}
      </section>
    </div>
  </>;
}

function CompanyDrawer({ id, onClose, onChanged, showToast }) {
  const [c, setC] = useState(null);
  const [busy, setBusy] = useState('');
  const [plan, setPlan] = useState('growth');
  const [months, setMonths] = useState(1);
  const [days, setDays] = useState(7);
  const [limit, setLimit] = useState('');
  const [confirmName, setConfirmName] = useState('');

  const load = useCallback(() => adminApi(`/companies/${id}`).then(d => { setC(d); setLimit(String(d.emails_limit ?? '')); }).catch(e => showToast(e.message, 'error')), [id, showToast]);
  useEffect(() => { load(); }, [load]);

  async function run(key, fn, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(key);
    try { const d = await fn(); showToast(d.message || 'Done', 'success'); await load(); onChanged(); }
    catch (e) { showToast(e.message, 'error'); }
    setBusy('');
  }

  if (!c) return <div className="modal-overlay" onClick={onClose}><div className="modal drawer" onClick={e => e.stopPropagation()}><div className="loader"><span className="spinner" />Loading…</div></div></div>;

  const paidPlan = ['starter', 'growth', 'business'].includes(plan);
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal drawer" role="dialog" aria-modal="true" aria-labelledby="co-title" onClick={e => e.stopPropagation()}>
        <header><div><h3 id="co-title">{c.name}</h3><small>{c.email} · joined {day(c.created_at)} · last seen {ago(c.last_seen_at).toLowerCase()}</small></div>
          <button onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button></header>
        <div className="modal-body">
          <div className="drawer-facts">
            <div><small>Plan</small><b>{PLAN_LABEL[c.plan] || c.plan}{c.mrr ? ` · ${money(c.mrr)}/mo` : ''}</b></div>
            <div><small>Billing</small><b>{PROVIDER_LABEL[c.billing_provider] || '—'}{c.billing_interval === 'year' ? ' · yearly' : ''}</b></div>
            <div><small>{c.plan === 'trial' ? 'Trial ends' : c.cancel_at_period_end ? 'Ends' : 'Renews'}</small><b>{day(c.plan === 'trial' ? c.trial_ends_at : c.current_period_end)}</b></div>
            <div><small>Usage this month</small><b>{c.emails_used_this_month} / {c.emails_limit >= 999999 ? '∞' : c.emails_limit}</b></div>
            <div><small>Channels</small><b>{c.channels?.length ? c.channels.join(', ') : 'None'}</b></div>
            <div><small>Knowledge files</small><b>{c.knowledge_base?.length || 0}</b></div>
          </div>
          {c.payment_failed && <Alert>Last payment failed.</Alert>}
          {c.email_status === 'error' && <Alert>Inbox connection is failing.</Alert>}
          {c.cancel_reason && <div className="alert info"><Icon name="alert" size={15} />Cancel reason: {REASON_LABEL[c.cancel_reason] || c.cancel_reason}{c.cancel_feedback ? ` — “${c.cancel_feedback}”` : ''}</div>}

          <h4>Give a plan manually</h4>
          <div className="drawer-row">
            <select value={plan} onChange={e => setPlan(e.target.value)}>{['starter', 'growth', 'business', 'free', 'trial'].map(p => <option key={p} value={p}>{PLAN_LABEL[p]}</option>)}</select>
            {paidPlan && <select value={months} onChange={e => setMonths(Number(e.target.value))}>{[1, 3, 6, 12, 0].map(m => <option key={m} value={m}>{m === 0 ? 'No end date' : `${m} month${m > 1 ? 's' : ''}`}</option>)}</select>}
            <button className="btn primary" disabled={!!busy} onClick={() => run('plan', () => adminApi(`/companies/${c.id}/activate-subscription`, { method: 'POST', body: JSON.stringify({ plan, months }) }),
              `Set ${c.name} to ${PLAN_LABEL[plan]}${paidPlan ? (months ? ` for ${months} month(s)` : ' with no end date') : ''}? This replaces their current plan and is recorded as a manual payment.`)}>{busy === 'plan' ? 'Saving…' : 'Apply'}</button>
          </div>
          <small className="drawer-hint">Manual plans don’t renew; the account returns to Free when the period ends. Time left on an existing manual plan is kept.</small>

          <h4>Trial and usage</h4>
          <div className="drawer-row">
            <input type="number" min="1" max="90" value={days} onChange={e => setDays(e.target.value)} aria-label="Days to add" />
            <button className="btn soft" disabled={!!busy} onClick={() => run('trial', () => adminApi(`/companies/${c.id}/extend-trial?days=${Number(days) || 7}`, { method: 'PATCH', body: '{}' }))}>Add trial days</button>
          </div>
          <div className="drawer-row">
            <input type="number" min="0" value={limit} onChange={e => setLimit(e.target.value)} aria-label="Monthly message limit" />
            <button className="btn soft" disabled={!!busy || limit === ''} onClick={() => run('limit', () => adminApi(`/companies/${c.id}/usage`, { method: 'PATCH', body: JSON.stringify({ emails_limit: Number(limit) }) }))}>Set monthly limit</button>
            <button className="btn soft" disabled={!!busy} onClick={() => run('reset', () => adminApi(`/companies/${c.id}/usage`, { method: 'PATCH', body: JSON.stringify({ reset_used: true }) }), 'Reset this month’s usage to 0?')}>Reset usage</button>
          </div>

          {c.payments?.length > 0 && <>
            <h4>Recent payments</h4>
            <div className="drawer-list">{c.payments.map((p, i) => <div key={i}><span>{day(p.paid_at)}</span><b>{money(p.amount)}</b><span>{{ stripe: 'Card', paypal: 'PayPal', paypal_subscription: 'PayPal', manual_admin: 'Manual' }[p.method] || p.method}</span><span>{p.status}</span></div>)}</div>
          </>}

          <h4>Access</h4>
          <div className="drawer-row">
            <button className={`btn ${c.is_active ? 'danger-soft' : 'primary'}`} disabled={!!busy} onClick={() => run('susp', () => adminApi(`/companies/${c.id}/suspend`, { method: 'PATCH', body: '{}' }),
              c.is_active ? `Suspend ${c.name}? They can’t sign in and Royaa stops replying for them.` : undefined)}>{c.is_active ? 'Suspend account' : 'Reactivate account'}</button>
          </div>
          <div className="danger-zone">
            <p>Delete cancels any subscription immediately and erases this workspace. Type the company name to confirm.</p>
            <div className="drawer-row">
              <input value={confirmName} onChange={e => setConfirmName(e.target.value)} placeholder={c.name} aria-label="Company name" />
              <button className="btn danger-soft" disabled={!!busy || confirmName !== c.name} onClick={async () => {
                setBusy('del');
                try { await adminApi(`/companies/${c.id}`, { method: 'DELETE' }); showToast('Company deleted', 'success'); onChanged(); onClose(); }
                catch (e) { showToast(e.message, 'error'); setBusy(''); }
              }}>Delete permanently</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Broadcast({ showToast }) {
  const [msg, setMsg] = useState('');
  const [plan, setPlan] = useState('');
  const [kind, setKind] = useState('info');
  const [busy, setBusy] = useState(false);
  async function send(e) {
    e.preventDefault();
    if (!window.confirm(`Post this announcement to ${plan ? PLAN_LABEL[plan] + ' accounts' : 'every active account'}?`)) return;
    setBusy(true);
    try { const d = await adminApi('/broadcast', { method: 'POST', body: JSON.stringify({ message: msg, plan: plan || null, kind }) }); showToast(d.message, 'success'); setMsg(''); }
    catch (e2) { showToast(e2.message, 'error'); }
    setBusy(false);
  }
  return (
    <section className="settings-card card">
      <div className="settings-head"><h2>In-app announcement</h2><p>Appears in each account’s notifications (no email is sent). Use it for new features, planned maintenance or policy changes.</p></div>
      <form onSubmit={send}>
        <Field label="Message" hint={`${msg.length}/500`}><textarea value={msg} maxLength={500} onChange={e => setMsg(e.target.value)} placeholder="New: Royaa now replies on Instagram. Connect it in Settings → Channels." /></Field>
        <div className="form-grid">
          <Field label="Who sees it"><select value={plan} onChange={e => setPlan(e.target.value)}><option value="">Everyone</option>{['trial', 'free', 'starter', 'growth', 'business'].map(p => <option key={p} value={p}>{PLAN_LABEL[p]} only</option>)}</select></Field>
          <Field label="Type"><select value={kind} onChange={e => setKind(e.target.value)}><option value="info">Information</option><option value="success">New feature</option><option value="warning">Warning</option></select></Field>
        </div>
        <button className="btn primary" disabled={busy || msg.trim().length < 3}>{busy ? 'Posting…' : 'Post announcement'}</button>
      </form>
    </section>
  );
}

export default function Admin() {
  const [loggedIn, setLoggedIn] = useState(!!sessionStorage.getItem('admin_token'));
  const [tab, setTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const [companies, setCompanies] = useState(null);
  const [payments, setPayments] = useState([]);
  const [smtp, setSmtp] = useState({ smtp_host: '', smtp_port: 465, smtp_user: '', smtp_password: '' });
  const [smtpLoaded, setSmtpLoaded] = useState(false);
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [filterPlan, setFilterPlan] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);
  const [toast, setToast] = useState(null);
  const [aiAlert, setAiAlert] = useState(null);
  const debounce = useRef();

  const showToast = useCallback((msg, type = 'success') => setToast({ msg, type, key: Date.now() }), []);

  function logout() { sessionStorage.removeItem('admin_token'); setLoggedIn(false); }

  const listQuery = () => {
    const p = new URLSearchParams();
    if (filterPlan) p.set('plan', filterPlan);
    if (filterStatus) p.set('status', filterStatus);
    if (query) p.set('q', query);
    return p.toString() ? `?${p}` : '';
  };

  async function loadStats() {
    try { setStats(await adminApi('/stats')); } catch { /* ignore */ }
    try { setAiAlert((await adminApi('/ai-alert')).alert); } catch { /* ignore */ }
  }
  async function dismissAlert() {
    try { await adminApi('/ai-alert', { method: 'DELETE' }); setAiAlert(null); } catch (e) { showToast(e.message, 'error'); }
  }
  async function loadCompanies() { try { setCompanies(await adminApi('/companies' + listQuery())); } catch (e) { showToast(e.message, 'error'); } }
  async function loadPayments() { try { setPayments(await adminApi('/payments')); } catch { /* ignore */ } }
  async function loadSmtp() {
    try { const d = await adminApi('/system-settings'); setSmtp(s => ({ ...s, smtp_host: d.smtp_host, smtp_port: d.smtp_port, smtp_user: d.smtp_user })); setSmtpLoaded(true); } catch { /* ignore */ }
  }
  async function exportCsv() {
    try {
      const r = await fetch(BASE + '/companies.csv' + listQuery(), { headers: { Authorization: 'Bearer ' + sessionStorage.getItem('admin_token') } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = Object.assign(document.createElement('a'), { href: url, download: `royaa-companies-${new Date().toISOString().slice(0, 10)}.csv` });
      a.click(); URL.revokeObjectURL(url);
    } catch (e) { showToast('Export failed: ' + e.message, 'error'); }
  }

  useEffect(() => { if (loggedIn) loadStats(); }, [loggedIn]);
  useEffect(() => { if (loggedIn && tab === 'companies') loadCompanies(); }, [loggedIn, tab, filterPlan, filterStatus, query]);
  useEffect(() => { if (loggedIn && tab === 'payments') loadPayments(); }, [tab, loggedIn]);
  useEffect(() => { if (loggedIn && tab === 'settings') loadSmtp(); }, [tab, loggedIn]);

  function onSearch(v) {
    setSearch(v);
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => setQuery(v.trim()), 300);
  }

  async function saveSmtp(e) {
    e.preventDefault(); setSmtpSaving(true);
    try { await adminApi('/system-settings', { method: 'PUT', body: JSON.stringify(smtp) }); showToast('SMTP settings saved!', 'success'); }
    catch (e) { showToast(e.message, 'error'); }
    setSmtpSaving(false);
  }

  if (!loggedIn) return <LoginPage onLogin={() => setLoggedIn(true)} />;

  const title = TABS.find(t => t[0] === tab)[2];
  const list = companies || [];

  return (
    <div className="admin">
      <aside>
        <Logo />
        <span>ADMIN CONSOLE</span>
        <nav>
          {TABS.map(([k, icon, label]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}><Icon name={icon} /> {label}</button>)}
        </nav>
        <button onClick={logout}><Icon name="logout" /> Sign out</button>
      </aside>

      <main>
        <header>
          <div><span className="kicker">ADMIN</span><h1>{title}</h1></div>
          <div className="admin-head-actions">
            <button className="btn soft" onClick={() => { loadStats(); if (tab === 'companies') loadCompanies(); }}><Icon name="refresh" size={15} /> Refresh</button>
            <button className="avatar" onClick={logout} title="Sign out">AD</button>
          </div>
        </header>

        {aiAlert && (
          <div className="ai-alert-banner">
            <Icon name="alert" size={18} />
            <p><b>{aiAlert.label} failed {aiAlert.failures} times in a row</b><small>{aiAlert.last_error} · since {new Date(aiAlert.at).toLocaleString()}</small></p>
            {tab !== 'ai' && <button className="btn light" onClick={() => setTab('ai')}>Open AI providers</button>}
            <button className="btn ghost" onClick={dismissAlert}>Dismiss</button>
          </div>
        )}

        {tab === 'overview' && <Overview stats={stats} onFilter={k => { setFilterStatus(k); setFilterPlan(''); setTab('companies'); }} />}

        {tab === 'companies' && <>
          <div className="admin-filters">
            <label><Icon name="search" size={17} /><input placeholder="Search by name or email…" value={search} onChange={e => onSearch(e.target.value)} /></label>
            <select value={filterPlan} onChange={e => setFilterPlan(e.target.value)} aria-label="Plan">
              <option value="">All plans</option>{['trial', 'free', 'starter', 'growth', 'business'].map(p => <option key={p} value={p}>{PLAN_LABEL[p]}</option>)}
            </select>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} aria-label="Status">
              {STATUS_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <button className="btn soft" onClick={exportCsv}><Icon name="upload" size={15} /> Export CSV</button>
          </div>
          <section className="admin-table card">
            <div className="admin-head co2"><span>Company ({list.length})</span><span>Plan</span><span>Renews / ends</span><span>Usage</span><span>Channels</span><span>Last seen</span><span>Status</span></div>
            {companies === null ? <div className="loader"><span className="spinner" />Loading…</div>
              : list.length === 0 ? <div className="muted-empty"><b>No companies match</b></div>
              : list.map((c, i) => {
                const end = c.plan === 'trial' ? c.trial_ends_at : c.current_period_end;
                const pct = c.emails_limit && c.emails_limit < 999999 ? Math.round((c.emails_used_this_month / c.emails_limit) * 100) : 0;
                return (
                  <button className="admin-row co2" key={c.id} onClick={() => setOpenId(c.id)}>
                    <span><i className={`sender-avatar a${i % 5}`}>{initials(c.name)}</i><p><b>{c.name}</b><small>{c.email}</small></p></span>
                    <span><em>{PLAN_LABEL[c.plan] || c.plan}</em>{c.mrr > 0 && <small> {money(c.mrr)}</small>}</span>
                    <span className={c.cancel_at_period_end || c.trial_expired ? 'warn-text' : ''}>
                      {end ? `${c.plan === 'trial' ? (c.trial_expired ? 'Ended' : 'Trial ends') : c.cancel_at_period_end ? 'Ends' : 'Renews'} ${day(end)}` : '—'}
                    </span>
                    <span className={pct >= 80 ? 'warn-text' : ''}>{c.emails_used_this_month} / {c.emails_limit >= 999999 ? '∞' : c.emails_limit}</span>
                    <span className="chan">{c.channels?.length ? c.channels.map(ch => <Icon key={ch} name={ch === 'email' ? 'inbox' : ch} size={14} />) : '—'}</span>
                    <span>{ago(c.last_seen_at)}</span>
                    <span>{c.payment_failed ? <Status code="failed">Payment failed</Status> : c.email_status === 'error' ? <Status code="pending">Inbox error</Status> : <Status code={c.is_active ? 'active' : 'suspended'} />}</span>
                  </button>
                );
              })}
          </section>
        </>}

        {tab === 'payments' && (
          <section className="admin-table card">
            <div className="admin-head pay"><span>Company</span><span>Amount</span><span>Plan</span><span>Method</span><span>Status</span><span>Date</span></div>
            {payments.length === 0 ? <div className="muted-empty"><b>No payments yet</b></div> : payments.map((p, i) => (
              <div className="admin-row pay" key={p.id}>
                <span><i className={`sender-avatar a${i % 5}`}>{initials(p.company_name)}</i><p><b>{p.company_name}</b></p></span>
                <span><b>${p.amount}</b></span>
                <span><em>{cap(p.plan)}</em></span>
                <span>{cap(p.method)}</span>
                <span><Status code={p.status === 'completed' ? 'completed' : 'pending'}>{cap(p.status)}</Status></span>
                <span>{p.paid_at ? new Date(p.paid_at).toLocaleDateString() : '—'}</span>
              </div>
            ))}
          </section>
        )}

        {tab === 'broadcast' && <Broadcast showToast={showToast} />}

        {tab === 'ai' && <AiProvidersPanel api={adminApi} showToast={showToast} />}

        {tab === 'settings' && (
          <section className="settings-card card">
            <div className="settings-head"><h2>System email (SMTP)</h2><p>Royaa uses this account to send verification and password-reset codes. Changes take effect immediately.</p></div>
            {!smtpLoaded ? <div className="loader"><span className="spinner" />Loading…</div> : (
              <form onSubmit={saveSmtp}>
                <div className="form-grid">
                  <Field label="SMTP host"><input value={smtp.smtp_host || ''} onChange={e => setSmtp(s => ({ ...s, smtp_host: e.target.value }))} placeholder="smtp.gmail.com" /></Field>
                  <Field label="SMTP port"><input type="number" value={smtp.smtp_port || ''} onChange={e => setSmtp(s => ({ ...s, smtp_port: parseInt(e.target.value) || '' }))} placeholder="465" /></Field>
                </div>
                <Field label="Sender email"><input type="email" value={smtp.smtp_user || ''} onChange={e => setSmtp(s => ({ ...s, smtp_user: e.target.value }))} placeholder="noreply@royaa.site" /></Field>
                <Field label="Email password / App Password" hint="For Gmail use an App Password (Google Account → Security → App passwords). Leave blank to keep the existing password.">
                  <input type="password" value={smtp.smtp_password} onChange={e => setSmtp(s => ({ ...s, smtp_password: e.target.value }))} placeholder="Leave blank to keep existing" />
                </Field>
                <button className="btn primary" disabled={smtpSaving}>{smtpSaving ? 'Saving…' : 'Save SMTP settings'}</button>
              </form>
            )}
          </section>
        )}
      </main>

      {openId && <CompanyDrawer id={openId} onClose={() => setOpenId(null)} onChanged={() => { loadCompanies(); loadStats(); }} showToast={showToast} />}
      {toast && <Toast key={toast.key} msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
