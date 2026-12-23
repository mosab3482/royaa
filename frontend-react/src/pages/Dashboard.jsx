// src/pages/Dashboard.jsx — overview (Royaa redesign)
import { useEffect, useMemo, useState } from 'react';
import { api, timeAgo } from '../api';
import { Icon, Status, Loader } from '../components/ui';
import { initials, senderName } from '../lib/shared';
import ReviewPanel from '../components/ReviewPanel';

const DONUT_COLORS = ['var(--primary)', '#426d5b', '#e1b86a', '#8ca6b0', '#dfe3dd'];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function toDate(iso) {
  return iso ? new Date(iso.endsWith('Z') || iso.includes('+') ? iso : iso + 'Z') : null;
}

function VolumeChart({ daily = [] }) {
  const { line, area, last, ticks, labels } = useMemo(() => {
    const W = 700, H = 175;
    const counts = daily.map(d => d.count);
    const top = Math.max(4, Math.ceil(Math.max(0, ...counts) / 3) * 3);
    const n = Math.max(daily.length, 2);
    const pts = (daily.length ? daily : [{ count: 0 }, { count: 0 }]).map((d, i) => [
      (i / (n - 1)) * W,
      H - (d.count / top) * (H - 12),
    ]);
    // smooth path (Catmull-Rom → cubic Bézier)
    let path = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      path += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)},${c2[0].toFixed(1)} ${c2[1].toFixed(1)},${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    const fmt = s => new Date(s + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const idx = daily.length ? [0, 0.25, 0.5, 0.75, 1].map(f => Math.round(f * (daily.length - 1))) : [];
    return {
      line: path,
      area: `${path} L${W} 190 L0 190Z`,
      last: pts[pts.length - 1],
      ticks: [top, (top * 2) / 3, top / 3, 0].map(v => Math.round(v)),
      labels: idx.map(i => fmt(daily[i].day)),
    };
  }, [daily]);

  return (
    <div className="line-chart">
      {ticks.map((t, i) => <span key={i}>{t}</span>)}
      <svg viewBox="0 0 700 190" preserveAspectRatio="none" role="img" aria-label="Email volume over the last 30 days">
        <defs>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#d55c3f" stopOpacity=".22" />
            <stop offset="1" stopColor="#d55c3f" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className="area" d={area} />
        <path className="line" d={line} />
        <circle cx={last[0]} cy={last[1]} r="5" />
      </svg>
      <div>{labels.map((l, i) => <span key={i}>{l}</span>)}</div>
    </div>
  );
}

function CategoryDonut({ categories = [] }) {
  const total = categories.reduce((s, c) => s + c.count, 0);
  const sorted = [...categories].sort((a, b) => b.count - a.count);
  const top = sorted.slice(0, 4);
  const rest = sorted.slice(4).reduce((s, c) => s + c.count, 0);
  const rows = rest ? [...top, { category: 'Other', count: rest }] : top;
  let acc = 0;
  const stops = rows.map((r, i) => {
    const from = acc; acc += (r.count / (total || 1)) * 100;
    return `${DONUT_COLORS[i]} ${from}% ${acc}%`;
  });
  return (
    <div className="donut-wrap">
      <div className="donut" style={{ background: total ? `conic-gradient(${stops.join(',')})` : '#edf0eb' }}>
        <span><b>{total.toLocaleString()}</b><small>Total</small></span>
      </div>
      <ul>
        {rows.length ? rows.map((r, i) => (
          <li className={`d${i}`} key={r.category}><i />{r.category}<b>{Math.round((r.count / total) * 100)}%</b></li>
        )) : <li>No emails categorized yet</li>}
      </ul>
    </div>
  );
}

export default function Dashboard({ showToast, onNav, company }) {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [reviewId, setReviewId] = useState(null);
  const [now, setNow] = useState(new Date());

  async function load() {
    try { setStats(await api('/dashboard/stats')); }
    catch (e) { setError(e.message); }
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  if (error) return <main className="page"><div className="empty-state"><span><Icon name="alert" size={30} /></span><h3>Couldn’t load your dashboard</h3><p>{error}</p><button className="btn primary" onClick={() => { setError(''); load(); }}>Try again</button></div></main>;
  if (!stats) return <Loader label="Loading dashboard…" />;

  const s = stats.summary;
  const trial = stats.plan?.trial_days_left;
  const limitPct = s.emails_limit ? Math.min(100, Math.round((s.total_emails_month / s.emails_limit) * 100)) : 0;
  const recent = stats.recent_emails || [];
  const lastAt = toDate(recent[0]?.received_at);
  const mins = lastAt ? Math.floor((now - lastAt) / 60000) : null;
  const lastLabel = lastAt ? (mins < 1 ? 'just now' : timeAgo(recent[0].received_at)) : 'No emails yet';
  const firstName = (company?.name || '').split(' ')[0];

  const cards = [
    ['Emails this month', `${s.total_emails_month} / ${s.emails_limit}`, '', `${limitPct}% of limit`, 'inbox'],
    ['Auto-replied', String(s.auto_replied), '', `${s.auto_reply_rate}% reply rate`, 'spark'],
    ['Awaiting review', String(s.pending_review), s.pending_review > 0 ? 'Needs attention' : 'All clear', '', 'clock'],
    ['Escalated', String(s.escalated), '', 'Require a human response', 'arrow'],
  ];

  return (
    <main className="page dashboard-page">
      <section className="welcome-bar">
        <div>
          <span className="kicker">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()}</span>
          <h1>{greeting()}{firstName ? `, ${firstName}` : ''}.</h1>
          <p>Here’s what Royaa has been handling while you were away.</p>
        </div>
        <div className="activity">
          <span className="active-dot" style={mins === null || mins > 60 ? { background: '#a0aaa5', boxShadow: '0 0 0 4px #eceeeb' } : undefined} />
          <p><b>AI is active</b><small>Last email {lastLabel}</small></p>
        </div>
      </section>

      {trial !== null && trial !== undefined && (
        <section className="trial-banner">
          <span><Icon name="spark" /></span>
          <p><b>{trial} {trial === 1 ? 'day' : 'days'} left in your trial</b><small>Royaa has auto-replied to {s.auto_replied} emails this month. Keep the momentum going.</small></p>
          <button className="btn dark" onClick={() => onNav('billing')}>View plans <Icon name="arrow" size={15} /></button>
        </section>
      )}

      <section className="stat-grid">
        {cards.map(([label, value, delta, foot, icon], i) => (
          <article key={label}>
            <div><span className={`stat-icon c${i}`}><Icon name={icon} /></span><small>{label}</small></div>
            <strong>{value}</strong>
            {delta && <p className={i === 2 && s.pending_review > 0 ? 'warn' : ''}>{delta}</p>}
            {i === 0 && <div className="progress"><i style={{ width: `${limitPct}%` }} /></div>}
            {foot && <small>{foot}</small>}
          </article>
        ))}
      </section>

      <section className="chart-grid">
        <article className="chart-card">
          <div className="card-head"><div><h3>Email volume</h3><p>Last 30 days</p></div></div>
          <VolumeChart daily={stats.daily_emails} />
        </article>
        <article className="chart-card categories">
          <div className="card-head"><div><h3>Categories</h3><p>All time</p></div></div>
          <CategoryDonut categories={stats.categories} />
        </article>
      </section>

      <section className="recent card">
        <div className="card-head">
          <div><h3>Recent activity</h3><p>Your latest customer conversations</p></div>
          <button onClick={() => onNav('inbox')}>View all <Icon name="arrow" size={14} /></button>
        </div>
        {recent.length === 0 ? (
          <div className="muted-empty"><Icon name="inbox" size={30} /><b>No emails yet</b>Connect your inbox in Settings to get started.</div>
        ) : (
          <div className="activity-list">
            {recent.map((m, i) => {
              const name = senderName(m.sender);
              return (
                <button key={m.id} onClick={() => setReviewId(m.id)}>
                  <span className={`sender-avatar a${i % 5}`}>{initials(name)}</span>
                  <p><b>{name}{i === 0 && <em>LATEST</em>}</b><small>{m.subject || '(no subject)'}</small></p>
                  <Status code={m.status} />
                  <time>{timeAgo(m.received_at)}</time>
                  <Icon name="chevron" size={17} />
                </button>
              );
            })}
          </div>
        )}
      </section>

      {reviewId && <ReviewPanel kind="email" id={reviewId} onClose={() => setReviewId(null)} onRefresh={load} showToast={showToast} />}
    </main>
  );
}
