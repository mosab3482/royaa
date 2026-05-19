// src/pages/Admin.jsx — Royaa Admin Panel
import { useState, useEffect } from 'react';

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

// ── Toast ──────────────────────────────────────────────────────────────────────
function useToast() {
  const [toast, setToast] = useState(null);
  function show(msg, type = 'success') {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }
  return [toast, show];
}

// ── Plan badge ─────────────────────────────────────────────────────────────────
const planColor = {
  trial:    '#F59E0B',
  free:     '#94A3B8',
  starter:  '#3B82F6',
  growth:   '#8B5CF6',
  business: '#EC4899',
  basic:    '#3B82F6',  // legacy
  pro:      '#8B5CF6',  // legacy
};
function PlanBadge({ plan }) {
  const color = planColor[plan] || '#64748B';
  return (
    <span style={{ background: color + '22', color: color, border: `1px solid ${color}44`, borderRadius: 20, padding: '2px 10px', fontSize: '.75rem', fontWeight: 700 }}>
      {plan?.toUpperCase()}
    </span>
  );
}

// ── Login screen ───────────────────────────────────────────────────────────────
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
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: pass }),
      }).then(r => r.json());
      if (!d.token) throw new Error(d.detail || 'Login failed');
      sessionStorage.setItem('admin_token', d.token);
      onLogin();
    } catch (e) { setErr(e.message); }
    setLoading(false);
  }

  return (
    <div style={{ minHeight: '100vh', background: '#0A0A14', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 380, background: '#13131F', border: '1px solid #2D2D44', borderRadius: 16, padding: '2.5rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{ fontSize: 32, fontWeight: 900, color: '#A78BFA', letterSpacing: -1 }}>Royaa</div>
          <div style={{ color: '#64748B', fontSize: '.85rem', marginTop: 4 }}>Admin Panel</div>
        </div>
        <form onSubmit={submit}>
          <input style={iStyle} type="email" placeholder="Admin email" value={email} onChange={e => setEmail(e.target.value)} required />
          <input style={{ ...iStyle, marginTop: '.75rem' }} type="password" placeholder="Password" value={pass} onChange={e => setPass(e.target.value)} required />
          {err && <div style={{ color: '#F87171', fontSize: '.8rem', marginTop: '.5rem' }}>{err}</div>}
          <button style={btnStyle} type="submit" disabled={loading}>{loading ? 'Signing in…' : 'Sign In'}</button>
        </form>
      </div>
    </div>
  );
}

const iStyle = { width: '100%', background: '#1E1E32', border: '1px solid #2D2D44', borderRadius: 8, padding: '.75rem 1rem', color: '#E2E8F0', fontSize: '.9rem', outline: 'none', boxSizing: 'border-box' };
const btnStyle = { width: '100%', marginTop: '1.2rem', background: 'linear-gradient(135deg,#7C3AED,#5B21B6)', color: '#fff', border: 'none', borderRadius: 8, padding: '.85rem', fontWeight: 700, fontSize: '.95rem', cursor: 'pointer' };

// ── Main Admin Dashboard ───────────────────────────────────────────────────────
export default function Admin() {
  const [loggedIn, setLoggedIn] = useState(!!sessionStorage.getItem('admin_token'));
  const [tab, setTab] = useState('companies');
  const [stats, setStats] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [payments, setPayments] = useState([]);
  const [smtp, setSmtp] = useState({ smtp_host: '', smtp_port: 465, smtp_user: '', smtp_password: '' });
  const [smtpLoaded, setSmtpLoaded] = useState(false);
  const [toast, showToast] = useToast();
  const [filterPlan, setFilterPlan] = useState('');
  const [search, setSearch] = useState('');
  const [activating, setActivating] = useState({});
  const [smtpSaving, setSmtpSaving] = useState(false);

  function logout() { sessionStorage.removeItem('admin_token'); setLoggedIn(false); }

  async function loadStats() {
    try { setStats(await adminApi('/stats')); } catch {}
  }
  async function loadCompanies() {
    try { setCompanies(await adminApi('/companies' + (filterPlan ? `?plan=${filterPlan}` : ''))); } catch {}
  }
  async function loadPayments() {
    try { setPayments(await adminApi('/payments')); } catch {}
  }
  async function loadSmtp() {
    try { const d = await adminApi('/system-settings'); setSmtp(s => ({ ...s, smtp_host: d.smtp_host, smtp_port: d.smtp_port, smtp_user: d.smtp_user })); setSmtpLoaded(true); } catch {}
  }

  useEffect(() => {
    if (!loggedIn) return;
    loadStats();
    loadCompanies();
  }, [loggedIn, filterPlan]);

  useEffect(() => { if (loggedIn && tab === 'payments') loadPayments(); }, [tab, loggedIn]);
  useEffect(() => { if (loggedIn && tab === 'settings') loadSmtp(); }, [tab, loggedIn]);

  async function activatePlan(companyId, plan, companyName) {
    const planLabel = { starter: 'Starter ($19)', growth: 'Growth ($49)', business: 'Business ($99)' }[plan] || plan;
    const confirmed = window.confirm(
      `⚠️ Confirm Plan Activation\n\nYou are about to activate the ${planLabel} plan for:\n"${companyName}"\n\nThis will override their current subscription.\nContinue?`
    );
    if (!confirmed) return;
    setActivating(a => ({ ...a, [companyId + plan]: true }));
    try {
      const d = await adminApi(`/companies/${companyId}/activate-subscription`, {
        method: 'POST', body: JSON.stringify({ plan }),
      });
      showToast(d.message, 'success');
      loadCompanies();
    } catch (e) { showToast(e.message, 'error'); }
    setActivating(a => ({ ...a, [companyId + plan]: false }));
  }

  async function toggleSuspend(companyId) {
    try {
      const d = await adminApi(`/companies/${companyId}/suspend`, { method: 'PATCH', body: '{}' });
      showToast(d.message, 'success');
      loadCompanies();
    } catch (e) { showToast(e.message, 'error'); }
  }

  async function extendTrial(companyId, days = 7) {
    try {
      const d = await adminApi(`/companies/${companyId}/extend-trial?days=${days}`, { method: 'PATCH', body: '{}' });
      showToast(d.message, 'success');
      loadCompanies();
    } catch (e) { showToast(e.message, 'error'); }
  }

  async function saveSmtp(e) {
    e.preventDefault(); setSmtpSaving(true);
    try {
      await adminApi('/system-settings', { method: 'PUT', body: JSON.stringify(smtp) });
      showToast('✅ SMTP settings saved!', 'success');
    } catch (e) { showToast(e.message, 'error'); }
    setSmtpSaving(false);
  }

  const filtered = companies.filter(c =>
    !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.email.toLowerCase().includes(search.toLowerCase())
  );

  if (!loggedIn) return <LoginPage onLogin={() => setLoggedIn(true)} />;

  const S = stats;

  return (
    <div style={{ minHeight: '100vh', background: '#0A0A14', color: '#E2E8F0', fontFamily: "'Inter', sans-serif" }}>
      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', top: 20, right: 20, zIndex: 9999, background: toast.type === 'success' ? '#059669' : '#DC2626', color: '#fff', padding: '.8rem 1.4rem', borderRadius: 10, fontWeight: 600, fontSize: '.9rem', boxShadow: '0 4px 20px rgba(0,0,0,.4)' }}>
          {toast.msg}
        </div>
      )}

      {/* Sidebar */}
      <div style={{ display: 'flex', minHeight: '100vh' }}>
        <div style={{ width: 220, background: '#0D0D1A', borderRight: '1px solid #1E1E32', display: 'flex', flexDirection: 'column', padding: '1.5rem 1rem' }}>
          <div style={{ fontSize: 22, fontWeight: 900, color: '#A78BFA', letterSpacing: -1, marginBottom: '.25rem' }}>Royaa</div>
          <div style={{ fontSize: '.72rem', color: '#475569', marginBottom: '2rem', fontWeight: 600 }}>ADMIN PANEL</div>
          {[['companies', '🏢', 'Companies'], ['payments', '💳', 'Payments'], ['settings', '⚙️', 'System Settings']].map(([k, icon, label]) => (
            <button key={k} onClick={() => setTab(k)} style={{ display: 'flex', alignItems: 'center', gap: '.6rem', background: tab === k ? 'rgba(124,58,237,.2)' : 'none', border: 'none', color: tab === k ? '#A78BFA' : '#64748B', padding: '.65rem .9rem', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: '.85rem', width: '100%', marginBottom: '.25rem', borderLeft: tab === k ? '3px solid #7C3AED' : '3px solid transparent' }}>
              {icon} {label}
            </button>
          ))}
          <div style={{ marginTop: 'auto' }}>
            <button onClick={logout} style={{ background: 'none', border: '1px solid #2D2D44', color: '#64748B', borderRadius: 8, padding: '.5rem .9rem', cursor: 'pointer', fontSize: '.8rem', width: '100%' }}>Sign Out</button>
          </div>
        </div>

        {/* Main */}
        <div style={{ flex: 1, padding: '2rem', overflow: 'auto' }}>

          {/* Stats row */}
          {S && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '1rem', marginBottom: '2rem' }}>
              {[
                { label: 'Total Companies', val: S.companies.total, color: '#A78BFA' },
                { label: 'Paid Subscribers', val: S.companies.active, color: '#10B981' },
                { label: 'Trial Users', val: S.companies.trial, color: '#F59E0B' },
                { label: 'Monthly Revenue', val: `$${S.revenue.monthly.toFixed(0)}`, color: '#3B82F6' },
              ].map(c => (
                <div key={c.label} style={{ background: '#13131F', border: '1px solid #1E1E32', borderRadius: 12, padding: '1.2rem 1.4rem' }}>
                  <div style={{ fontSize: 26, fontWeight: 900, color: c.color }}>{c.val}</div>
                  <div style={{ fontSize: '.78rem', color: '#475569', marginTop: 4 }}>{c.label}</div>
                </div>
              ))}
            </div>
          )}

          {/* ── Companies Tab ──────────────────────────────────────── */}
          {tab === 'companies' && (
            <div style={{ background: '#13131F', border: '1px solid #1E1E32', borderRadius: 14 }}>
              <div style={{ padding: '1.2rem 1.5rem', borderBottom: '1px solid #1E1E32', display: 'flex', gap: '.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', flex: 1 }}>Companies ({filtered.length})</h3>
                <input placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)}
                  style={{ ...iStyle, width: 180, padding: '.5rem .8rem' }} />
                <select value={filterPlan} onChange={e => setFilterPlan(e.target.value)}
                  style={{ ...iStyle, width: 140, padding: '.5rem .8rem', colorScheme: 'dark' }}>
                  <option value="" style={{ background: '#1E1E32', color: '#E2E8F0' }}>All Plans</option>
                  <option value="trial"    style={{ background: '#1E1E32', color: '#E2E8F0' }}>Trial</option>
                  <option value="free"     style={{ background: '#1E1E32', color: '#E2E8F0' }}>Free</option>
                  <option value="starter"  style={{ background: '#1E1E32', color: '#E2E8F0' }}>Starter</option>
                  <option value="growth"   style={{ background: '#1E1E32', color: '#E2E8F0' }}>Growth</option>
                  <option value="business" style={{ background: '#1E1E32', color: '#E2E8F0' }}>Business</option>
                </select>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #1E1E32' }}>
                      {['Company', 'Email', 'Plan', 'Emails', 'Trial', 'Status', 'Actions'].map(h => (
                        <th key={h} style={{ padding: '.75rem 1rem', textAlign: 'left', fontSize: '.78rem', color: '#475569', fontWeight: 700 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(c => (
                      <tr key={c.id} style={{ borderBottom: '1px solid #1E1E32' }}>
                        <td style={{ padding: '.85rem 1rem', fontWeight: 600, fontSize: '.88rem' }}>{c.name}</td>
                        <td style={{ padding: '.85rem 1rem', color: '#94A3B8', fontSize: '.82rem' }}>{c.email}</td>
                        <td style={{ padding: '.85rem 1rem' }}><PlanBadge plan={c.plan} /></td>
                        <td style={{ padding: '.85rem 1rem', fontSize: '.82rem', color: '#94A3B8' }}>{c.emails_used_this_month}/{c.emails_limit}</td>
                        <td style={{ padding: '.85rem 1rem', fontSize: '.78rem', color: c.trial_expired ? '#F87171' : '#94A3B8' }}>
                          {c.plan === 'trial' ? (c.trial_expired ? '⚠ Expired' : `${c.trial_days_left}d left`) : '—'}
                        </td>
                        <td style={{ padding: '.85rem 1rem' }}>
                          <span style={{ color: c.is_active ? '#10B981' : '#F87171', fontWeight: 700, fontSize: '.78rem' }}>
                            {c.is_active ? '● Active' : '● Suspended'}
                          </span>
                        </td>
                        <td style={{ padding: '.85rem 1rem' }}>
                          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                            <button onClick={() => activatePlan(c.id, 'starter', c.name)} disabled={activating[c.id + 'starter']}
                              style={{ background: '#1D4ED822', color: '#60A5FA', border: '1px solid #3B82F666', borderRadius: 6, padding: '.3rem .6rem', cursor: 'pointer', fontSize: '.72rem', fontWeight: 700 }}>
                              {activating[c.id + 'starter'] ? '…' : '⚡ Starter'}
                            </button>
                            <button onClick={() => activatePlan(c.id, 'growth', c.name)} disabled={activating[c.id + 'growth']}
                              style={{ background: '#5B21B622', color: '#A78BFA', border: '1px solid #7C3AED66', borderRadius: 6, padding: '.3rem .6rem', cursor: 'pointer', fontSize: '.72rem', fontWeight: 700 }}>
                              {activating[c.id + 'growth'] ? '…' : '🚀 Growth'}
                            </button>
                            <button onClick={() => activatePlan(c.id, 'business', c.name)} disabled={activating[c.id + 'business']}
                              style={{ background: '#BE185D22', color: '#F472B6', border: '1px solid #EC489966', borderRadius: 6, padding: '.3rem .6rem', cursor: 'pointer', fontSize: '.72rem', fontWeight: 700 }}>
                              {activating[c.id + 'business'] ? '…' : '🏢 Business'}
                            </button>
                            <button onClick={() => extendTrial(c.id)}
                              style={{ background: '#78350F22', color: '#FCD34D', border: '1px solid #F59E0B66', borderRadius: 6, padding: '.3rem .6rem', cursor: 'pointer', fontSize: '.72rem', fontWeight: 700 }}>
                              +7d Trial
                            </button>
                            <button onClick={() => toggleSuspend(c.id)}
                              style={{ background: c.is_active ? '#7F1D1D22' : '#14532D22', color: c.is_active ? '#FCA5A5' : '#6EE7B7', border: `1px solid ${c.is_active ? '#EF444466' : '#10B98166'}`, borderRadius: 6, padding: '.3rem .6rem', cursor: 'pointer', fontSize: '.72rem', fontWeight: 700 }}>
                              {c.is_active ? 'Suspend' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── Payments Tab ──────────────────────────────────────── */}
          {tab === 'payments' && (
            <div style={{ background: '#13131F', border: '1px solid #1E1E32', borderRadius: 14 }}>
              <div style={{ padding: '1.2rem 1.5rem', borderBottom: '1px solid #1E1E32' }}>
                <h3 style={{ margin: 0, fontSize: '1rem' }}>Recent Payments</h3>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #1E1E32' }}>
                      {['Company', 'Amount', 'Plan', 'Method', 'Status', 'Date'].map(h => (
                        <th key={h} style={{ padding: '.75rem 1rem', textAlign: 'left', fontSize: '.78rem', color: '#475569', fontWeight: 700 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map(p => (
                      <tr key={p.id} style={{ borderBottom: '1px solid #1E1E32' }}>
                        <td style={{ padding: '.8rem 1rem', fontSize: '.85rem', fontWeight: 600 }}>{p.company_name}</td>
                        <td style={{ padding: '.8rem 1rem', color: '#10B981', fontWeight: 700 }}>${p.amount}</td>
                        <td style={{ padding: '.8rem 1rem' }}><PlanBadge plan={p.plan} /></td>
                        <td style={{ padding: '.8rem 1rem', color: '#94A3B8', fontSize: '.8rem' }}>{p.method}</td>
                        <td style={{ padding: '.8rem 1rem' }}>
                          <span style={{ color: p.status === 'completed' ? '#10B981' : '#F59E0B', fontWeight: 700, fontSize: '.78rem' }}>
                            {p.status}
                          </span>
                        </td>
                        <td style={{ padding: '.8rem 1rem', color: '#64748B', fontSize: '.78rem' }}>
                          {new Date(p.paid_at).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── Settings Tab ──────────────────────────────────────── */}
          {tab === 'settings' && (
            <div style={{ maxWidth: 560 }}>
              <div style={{ background: '#13131F', border: '1px solid #1E1E32', borderRadius: 14, padding: '1.8rem' }}>
                <h3 style={{ margin: '0 0 .5rem', fontSize: '1rem' }}>⚙️ System Email (SMTP)</h3>
                <p style={{ color: '#64748B', fontSize: '.82rem', margin: '0 0 1.5rem' }}>
                  Royaa uses this email to send OTP verification codes and password reset codes to users. Changes take effect immediately.
                </p>
                {smtpLoaded && (
                  <form onSubmit={saveSmtp}>
                    <label style={lStyle}>SMTP Host</label>
                    <input style={{ ...iStyle, marginBottom: '.9rem' }} value={smtp.smtp_host} onChange={e => setSmtp(s => ({ ...s, smtp_host: e.target.value }))} placeholder="smtp.gmail.com" />

                    <label style={lStyle}>SMTP Port</label>
                    <input style={{ ...iStyle, marginBottom: '.9rem' }} type="number" value={smtp.smtp_port} onChange={e => setSmtp(s => ({ ...s, smtp_port: parseInt(e.target.value) }))} placeholder="465" />

                    <label style={lStyle}>Sender Email</label>
                    <input style={{ ...iStyle, marginBottom: '.9rem' }} type="email" value={smtp.smtp_user} onChange={e => setSmtp(s => ({ ...s, smtp_user: e.target.value }))} placeholder="noreply@royaa.com" />

                    <label style={lStyle}>Email Password / App Password</label>
                    <input style={{ ...iStyle, marginBottom: '.5rem' }} type="password" value={smtp.smtp_password} onChange={e => setSmtp(s => ({ ...s, smtp_password: e.target.value }))} placeholder="Leave blank to keep existing password" />
                    <div style={{ fontSize: '.75rem', color: '#475569', marginBottom: '1.2rem' }}>
                      💡 For Gmail: use an App Password from myaccount.google.com → Security → App Passwords
                    </div>

                    <button type="submit" disabled={smtpSaving} style={{ ...btnStyle, width: 'auto', padding: '.75rem 2rem' }}>
                      {smtpSaving ? '⏳ Saving…' : '💾 Save SMTP Settings'}
                    </button>
                  </form>
                )}
                {!smtpLoaded && <div style={{ color: '#475569' }}>Loading…</div>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const lStyle = { display: 'block', fontSize: '.8rem', color: '#94A3B8', fontWeight: 600, marginBottom: '.4rem' };
