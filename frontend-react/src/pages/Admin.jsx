// src/pages/Admin.jsx — Royaa admin console (Royaa redesign)
import { useState, useEffect, useCallback } from 'react';
import Toast from '../components/Toast';
import { Icon, Logo, Field, Alert, Status } from '../components/ui';
import { initials } from '../lib/shared';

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

const TABS = [['companies', 'dashboard', 'Companies'], ['payments', 'file', 'Payments'], ['settings', 'settings', 'System settings']];

export default function Admin() {
  const [loggedIn, setLoggedIn] = useState(!!sessionStorage.getItem('admin_token'));
  const [tab, setTab] = useState('companies');
  const [stats, setStats] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [payments, setPayments] = useState([]);
  const [smtp, setSmtp] = useState({ smtp_host: '', smtp_port: 465, smtp_user: '', smtp_password: '' });
  const [smtpLoaded, setSmtpLoaded] = useState(false);
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [filterPlan, setFilterPlan] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState({});
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg, type = 'success') => setToast({ msg, type, key: Date.now() }), []);

  function logout() { sessionStorage.removeItem('admin_token'); setLoggedIn(false); }

  async function loadStats() { try { setStats(await adminApi('/stats')); } catch { /* ignore */ } }
  async function loadCompanies() { try { setCompanies(await adminApi('/companies' + (filterPlan ? `?plan=${filterPlan}` : ''))); } catch { /* ignore */ } }
  async function loadPayments() { try { setPayments(await adminApi('/payments')); } catch { /* ignore */ } }
  async function loadSmtp() {
    try { const d = await adminApi('/system-settings'); setSmtp(s => ({ ...s, smtp_host: d.smtp_host, smtp_port: d.smtp_port, smtp_user: d.smtp_user })); setSmtpLoaded(true); } catch { /* ignore */ }
  }

  useEffect(() => { if (loggedIn) { loadStats(); loadCompanies(); } }, [loggedIn, filterPlan]);
  useEffect(() => { if (loggedIn && tab === 'payments') loadPayments(); }, [tab, loggedIn]);
  useEffect(() => { if (loggedIn && tab === 'settings') loadSmtp(); }, [tab, loggedIn]);

  async function act(key, fn) {
    setBusy(b => ({ ...b, [key]: true }));
    try { const d = await fn(); showToast(d.message || 'Done', 'success'); loadCompanies(); loadStats(); }
    catch (e) { showToast(e.message, 'error'); }
    setBusy(b => ({ ...b, [key]: false }));
  }

  function activatePlan(c, plan) {
    const label = { starter: 'Starter ($19)', growth: 'Growth ($49)', business: 'Business ($99)' }[plan] || plan;
    if (!window.confirm(`Confirm plan activation\n\nActivate the ${label} plan for:\n"${c.name}"\n\nThis will override their current subscription. Continue?`)) return;
    act(c.id + plan, () => adminApi(`/companies/${c.id}/activate-subscription`, { method: 'POST', body: JSON.stringify({ plan }) }));
  }
  const extendTrial = (c) => act(c.id + 'trial', () => adminApi(`/companies/${c.id}/extend-trial?days=7`, { method: 'PATCH', body: '{}' }));
  const toggleSuspend = (c) => act(c.id + 'susp', () => adminApi(`/companies/${c.id}/suspend`, { method: 'PATCH', body: '{}' }));

  async function saveSmtp(e) {
    e.preventDefault(); setSmtpSaving(true);
    try { await adminApi('/system-settings', { method: 'PUT', body: JSON.stringify(smtp) }); showToast('SMTP settings saved!', 'success'); }
    catch (e) { showToast(e.message, 'error'); }
    setSmtpSaving(false);
  }

  if (!loggedIn) return <LoginPage onLogin={() => setLoggedIn(true)} />;

  const q = search.toLowerCase();
  const filtered = companies.filter(c => !q || c.name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q));
  const title = TABS.find(t => t[0] === tab)[2];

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
          <div><span className="kicker">ADMIN OVERVIEW</span><h1>{title}</h1></div>
          <button className="avatar" onClick={logout} title="Sign out">AD</button>
        </header>

        {stats && (
          <section className="admin-stats">
            {[
              ['Total companies', stats.companies?.total, ''],
              ['Paid subscribers', stats.companies?.active, stats.companies?.total ? `${((stats.companies.active / stats.companies.total) * 100).toFixed(1)}% conversion` : ''],
              ['Trial users', stats.companies?.trial, ''],
              ['Monthly revenue', `$${Number(stats.revenue?.monthly || 0).toFixed(0)}`, ''],
            ].map(([l, v, s]) => <article key={l}><small>{l}</small><b>{v ?? '—'}</b><span>{s}</span></article>)}
          </section>
        )}

        {tab === 'companies' && <>
          <div className="admin-filters">
            <label><Icon name="search" size={17} /><input placeholder="Search companies…" value={search} onChange={e => setSearch(e.target.value)} /></label>
            <select value={filterPlan} onChange={e => setFilterPlan(e.target.value)}>
              <option value="">All plans</option><option value="trial">Trial</option><option value="free">Free</option>
              <option value="starter">Starter</option><option value="growth">Growth</option><option value="business">Business</option>
            </select>
          </div>
          <section className="admin-table card">
            <div className="admin-head co"><span>Company ({filtered.length})</span><span>Plan</span><span>Emails used</span><span>Trial</span><span>Status</span><span>Actions</span></div>
            {filtered.length === 0 ? <div className="muted-empty"><b>No companies found</b></div> : filtered.map((c, i) => (
              <div className="admin-row co" key={c.id}>
                <span><i className={`sender-avatar a${i % 5}`}>{initials(c.name)}</i><p><b>{c.name}</b><small>{c.email}</small></p></span>
                <span><em>{cap(c.plan)}</em></span>
                <span>{c.emails_used_this_month} / {c.emails_limit >= 999999 ? 'Unlimited' : c.emails_limit}</span>
                <span style={c.trial_expired ? { color: '#a44a39' } : undefined}>{c.plan === 'trial' ? (c.trial_expired ? 'Expired' : `${c.trial_days_left} days`) : '—'}</span>
                <span><Status code={c.is_active ? 'active' : 'suspended'} /></span>
                <span className="actions">
                  {['starter', 'growth', 'business'].map(p => (
                    <button key={p} onClick={() => activatePlan(c, p)} disabled={busy[c.id + p]}>{busy[c.id + p] ? '…' : cap(p)}</button>
                  ))}
                  <button onClick={() => extendTrial(c)} disabled={busy[c.id + 'trial']}>+7d trial</button>
                  <button className={c.is_active ? 'warn' : 'ok'} onClick={() => toggleSuspend(c)} disabled={busy[c.id + 'susp']}>{c.is_active ? 'Suspend' : 'Activate'}</button>
                </span>
              </div>
            ))}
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

      {toast && <Toast key={toast.key} msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
