// src/pages/Landing.jsx — Royaa public landing page (English)
import { useState, useEffect } from 'react';
import AuthModal from './AuthModal';

const STATS = [
  ['80%', 'Time Saved'],
  ['< 30s', 'Response Time'],
  ['98%', 'AI Accuracy'],
  ['3 Languages', 'AR / EN / FR'],
];

const FEATURES = [
  { icon: '🤖', title: 'AI Auto-Reply', desc: 'Powered by LLaMA 3.3 — generates professional, context-aware replies automatically on your behalf.' },
  { icon: '💬', title: 'WhatsApp AI Auto-Reply', desc: 'Receive WhatsApp messages and let AI reply instantly via the Meta Cloud API — available on Starter, Growth & Business plans.' },
  { icon: '🌐', title: 'Trilingual Support', desc: 'Auto-detects Arabic, English, or French and replies in the same language with proper formatting.' },
  { icon: '📊', title: 'Smart Classification', desc: 'Categorizes every email instantly: Support, Complaint, Inquiry, Sales, or Spam.' },
  { icon: '📚', title: 'Knowledge Base', desc: 'Upload your company docs so the AI answers product-specific questions with pinpoint accuracy.' },
  { icon: '🔒', title: 'Enterprise Security', desc: 'OAuth 2.0 email connections, AES-256 encryption at rest, TLS 1.3 in transit. Your data stays yours.' },
];

const HOW_IT_WORKS = [
  { step: '01', icon: '📧', title: 'Connect Your Inbox', desc: 'Link Gmail, Outlook, Yahoo, or any IMAP email in under 2 minutes — no technical skills needed.' },
  { step: '02', icon: '📚', title: 'Train the AI', desc: 'Upload your product docs, FAQs, or price lists. The AI learns your business and speaks in your voice.' },
  { step: '03', icon: '⚡', title: 'Watch It Work', desc: 'The AI reads every incoming email, classifies it, and replies professionally — in under 30 seconds, 24/7.' },
];

const COMPARE = [
  { feature: 'Auto-reply in < 30 seconds', royaa: true,  fresh: false, zen: false, human: false },
  { feature: 'Arabic / RTL support',        royaa: true,  fresh: '⚠️', zen: '⚠️', human: true  },
  { feature: 'Works 24/7 without breaks',   royaa: true,  fresh: false, zen: false, human: false },
  { feature: 'WhatsApp AI Auto-Reply',      royaa: true,  fresh: false, zen: false, human: false },
  { feature: 'Knowledge Base training',     royaa: true,  fresh: true,  zen: true,  human: false },
  { feature: 'Monthly cost (starter)',      royaa: '$19', fresh: '$19/agent', zen: '$55/agent', human: '$800+' },
  { feature: 'Setup time',                  royaa: '2 min', fresh: 'Days', zen: 'Days', human: 'Weeks' },
];

const FAQS = [
  { q: 'Will my customers know it\'s AI?', a: 'No. Royaa writes in a natural, human tone using your company voice and knowledge base. Customers experience it as a professional staff member.' },
  { q: 'Does it really support Arabic?', a: 'Yes — full RTL support with proper formatting. It auto-detects Arabic, English, or French and replies in the same language.' },
  { q: 'What if the AI is unsure?', a: 'You set a Confidence Threshold (default 80%). Below that, the email lands in your inbox for manual review — you always stay in control.' },
  { q: 'Can I edit replies before sending?', a: 'Absolutely. Every AI draft appears in your inbox. You can edit, regenerate in a different language, escalate, or delete before sending.' },
  { q: 'What email providers are supported?', a: 'Gmail, Outlook, Yahoo, Zoho, and any custom IMAP/SMTP server — including corporate hosting like cPanel and DirectAdmin.' },
  { q: 'Is the Free plan really free forever?', a: 'Yes — the Free plan is $0 forever with no credit card required. You get 50 emails/month to try Royaa risk-free with no time limit.' },
  { q: 'Which plans include WhatsApp AI Auto-Reply?', a: 'WhatsApp AI Auto-Reply is available on Starter ($19/mo), Growth ($49/mo), and Business ($99/mo) plans. The Free plan covers email only.' },
  { q: 'How does WhatsApp AI Auto-Reply work?', a: 'Connect your WhatsApp Business number via the Meta Cloud API. Royaa receives incoming messages, classifies them, generates an AI reply, and sends it back — all in under 30 seconds, 24/7.' },
];

export default function Landing({ onLogin }) {
  const [modal, setModal] = useState(null);
  const [authTab, setAuthTab] = useState('register');
  const [faqOpen, setFaqOpen] = useState(null);
  const [emails, setEmails] = useState(50);
  const [mins, setMins] = useState(5);
  const [wage, setWage] = useState(800);

  const hoursMonth = (emails * mins) / 60;
  const costMonth  = ((wage / 160) * hoursMonth).toFixed(0);
  const saving     = (costMonth - 19).toFixed(0);

  function openAuth(tab) { setAuthTab(tab); setModal('auth'); }

  const S = {
    page: { fontFamily: "'Inter', 'Segoe UI', sans-serif", background: '#0B0F1A', color: '#E2E8F0', minHeight: '100vh', overflowX: 'hidden' },
    nav: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.2rem 6%', borderBottom: '1px solid rgba(255,255,255,.07)', position: 'sticky', top: 0, background: 'rgba(11,15,26,.95)', backdropFilter: 'blur(14px)', zIndex: 100 },
    logo: { display: 'flex', alignItems: 'center', gap: '.6rem', fontWeight: 800, fontSize: '1.4rem', color: '#A78BFA' },
    logoIcon: { background: 'linear-gradient(135deg,#7C3AED,#4F46E5)', borderRadius: 10, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' },
    btnPrimary: { background: 'linear-gradient(135deg,#7C3AED,#4F46E5)', border: 'none', color: '#fff', borderRadius: 10, padding: '.6rem 1.5rem', cursor: 'pointer', fontWeight: 700, fontSize: '.9rem', boxShadow: '0 4px 16px rgba(124,58,237,.4)', transition: 'transform .15s, box-shadow .15s', fontFamily: 'inherit' },
    btnOutline: { background: 'none', border: '1.5px solid rgba(167,139,250,.4)', color: '#A78BFA', borderRadius: 10, padding: '.55rem 1.3rem', cursor: 'pointer', fontWeight: 600, fontSize: '.88rem', fontFamily: 'inherit' },
    overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' },
    modalBox: { background: '#13172B', border: '1px solid rgba(167,139,250,.25)', borderRadius: 20, padding: '2.5rem', maxWidth: 640, width: '100%', maxHeight: '85vh', overflowY: 'auto', position: 'relative', boxShadow: '0 24px 64px rgba(0,0,0,.6)' },
  };

  return (
    <div style={S.page}>

      {/* ── Navbar ── */}
      <nav style={S.nav}>
        <div style={S.logo}>
          <div style={S.logoIcon}><span style={{ fontSize: '1.1rem' }}>✦</span></div>
          Royaa
        </div>
        <div style={{ display: 'flex', gap: '1rem' }}>
          <button onClick={() => openAuth('login')} style={S.btnOutline}>Sign In</button>
          <button onClick={() => openAuth('register')}
            style={S.btnPrimary}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 8px 24px rgba(124,58,237,.55)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = '0 4px 16px rgba(124,58,237,.4)'; }}>
            Get Started Free →
          </button>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section style={{ textAlign: 'center', padding: '6rem 6% 4rem', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 90% 60% at 50% 0%, rgba(124,58,237,.2) 0%, transparent 70%)', pointerEvents: 'none' }} />

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '.5rem', background: 'rgba(124,58,237,.15)', border: '1px solid rgba(124,58,237,.4)', borderRadius: 20, padding: '.4rem 1.1rem', fontSize: '.78rem', fontWeight: 700, color: '#C4B5FD', marginBottom: '1.8rem' }}>
          🚀 AI-Powered Email Automation Platform
        </div>

        <h1 style={{ fontSize: 'clamp(2.4rem, 6vw, 4.2rem)', fontWeight: 900, lineHeight: 1.1, marginBottom: '1.2rem', background: 'linear-gradient(135deg, #fff 40%, #A78BFA)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          Save 80% of Your Team's Time.<br />Let AI Handle Your Inbox.
        </h1>

        <p style={{ fontSize: '1.12rem', color: '#94A3B8', maxWidth: 600, margin: '0 auto 1rem', lineHeight: 1.8 }}>
          Royaa reads, classifies, and replies to customer emails automatically —
          in <strong style={{ color: '#C4B5FD' }}>Arabic, English & French</strong> —
          in under 30 seconds.
        </p>
        <p style={{ fontSize: '.95rem', color: '#64748B', maxWidth: 520, margin: '0 auto 2.5rem', lineHeight: 1.7 }}>
          No more repetitive replies. No more delayed responses. Your team focuses on what actually grows your business.
        </p>

        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap', marginBottom: '3.5rem' }}>
          <button onClick={() => openAuth('register')}
            style={{ ...S.btnPrimary, padding: '1rem 2.4rem', fontSize: '1rem', borderRadius: 12 }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 8px 28px rgba(124,58,237,.55)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = '0 4px 16px rgba(124,58,237,.4)'; }}>
            Start Free Trial — No Credit Card
          </button>
          <button onClick={() => openAuth('login')}
            style={{ ...S.btnOutline, padding: '1rem 2rem', fontSize: '1rem', borderRadius: 12 }}>
            Sign In to Dashboard →
          </button>
        </div>

        {/* Stats */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: '3rem', flexWrap: 'wrap' }}>
          {STATS.map(([v, l]) => (
            <div key={l} style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '2rem', fontWeight: 900, color: '#A78BFA' }}>{v}</div>
              <div style={{ fontSize: '.8rem', color: '#64748B', marginTop: '.2rem' }}>{l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Value Banner ── */}
      <div style={{ background: 'linear-gradient(135deg, rgba(124,58,237,.12), rgba(79,70,229,.08))', borderTop: '1px solid rgba(124,58,237,.2)', borderBottom: '1px solid rgba(124,58,237,.2)', padding: '1.4rem 6%', display: 'flex', justifyContent: 'center', gap: '3rem', flexWrap: 'wrap' }}>
        {['💰 Save thousands monthly', '⚡ Instant replies 24/7', '🔒 Bank-grade encryption', '🎯 98% reply accuracy'].map(t => (
          <span key={t} style={{ fontWeight: 700, color: '#C4B5FD', fontSize: '.9rem' }}>{t}</span>
        ))}
      </div>

      {/* ── Features ── */}
      <section style={{ padding: '5rem 6%' }}>
        <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
          <h2 style={{ fontSize: '2rem', fontWeight: 800, color: '#F1F5F9', marginBottom: '.7rem' }}>Everything You Need, Nothing You Don't</h2>
          <p style={{ color: '#64748B', fontSize: '.95rem' }}>Professional-grade features that make your team 10× more efficient</p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
          {FEATURES.map(f => (
            <div key={f.title}
              style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 16, padding: '1.8rem', transition: 'all .2s', cursor: 'default' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(124,58,237,.5)'; e.currentTarget.style.background = 'rgba(124,58,237,.08)'; e.currentTarget.style.transform = 'translateY(-4px)'; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,.08)'; e.currentTarget.style.background = 'rgba(255,255,255,.04)'; e.currentTarget.style.transform = 'none'; }}>
              <div style={{ fontSize: '2.2rem', marginBottom: '1rem' }}>{f.icon}</div>
              <h3 style={{ fontWeight: 700, fontSize: '1.05rem', marginBottom: '.6rem', color: '#F1F5F9' }}>{f.title}</h3>
              <p style={{ fontSize: '.88rem', color: '#64748B', lineHeight: 1.75 }}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── How It Works ── */}
      <section style={{ padding: '5rem 6%', background: 'rgba(255,255,255,.015)' }}>
        <div style={{ textAlign: 'center', marginBottom: '3.5rem' }}>
          <div style={{ display:'inline-block', background:'rgba(124,58,237,.15)', border:'1px solid rgba(124,58,237,.3)', borderRadius:20, padding:'.3rem .9rem', fontSize:'.75rem', fontWeight:700, color:'#C4B5FD', marginBottom:'1rem', textTransform:'uppercase', letterSpacing:'.08em' }}>How It Works</div>
          <h2 style={{ fontSize: '2rem', fontWeight: 800, color: '#F1F5F9', marginBottom: '.7rem' }}>Up and running in under 5 minutes</h2>
          <p style={{ color: '#64748B', fontSize: '.95rem' }}>No developers needed. No complex setup. Just connect and go.</p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.5rem', maxWidth: 960, margin: '0 auto', position: 'relative' }}>
          {HOW_IT_WORKS.map((h, i) => (
            <div key={h.step} style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(124,58,237,.2)', borderRadius: 20, padding: '2.2rem 1.8rem', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position:'absolute', top:16, right:20, fontSize:'3.5rem', fontWeight:900, color:'rgba(124,58,237,.1)', lineHeight:1, fontFamily:'monospace' }}>{h.step}</div>
              <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>{h.icon}</div>
              <h3 style={{ fontWeight: 700, fontSize: '1.1rem', color: '#F1F5F9', marginBottom: '.6rem' }}>{h.title}</h3>
              <p style={{ fontSize: '.88rem', color: '#64748B', lineHeight: 1.75 }}>{h.desc}</p>
              {i < HOW_IT_WORKS.length - 1 && (
                <div style={{ display:'none' }} className="how-arrow" />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ── ROI Calculator ── */}
      <section style={{ padding: '5rem 6%' }}>
        <div style={{ maxWidth: 820, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
            <div style={{ display:'inline-block', background:'rgba(16,185,129,.12)', border:'1px solid rgba(16,185,129,.3)', borderRadius:20, padding:'.3rem .9rem', fontSize:'.75rem', fontWeight:700, color:'#34D399', marginBottom:'1rem', textTransform:'uppercase', letterSpacing:'.08em' }}>💰 ROI Calculator</div>
            <h2 style={{ fontSize: '2rem', fontWeight: 800, color: '#F1F5F9', marginBottom: '.7rem' }}>How much is email costing you?</h2>
            <p style={{ color: '#64748B', fontSize: '.95rem' }}>Drag the sliders to see your real monthly savings with Royaa.</p>
          </div>
          <div style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 24, padding: '2.5rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2.5rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              {[
                { label: 'Emails per day', val: emails, set: setEmails, min: 5, max: 500, unit: '' },
                { label: 'Minutes to write one reply', val: mins, set: setMins, min: 1, max: 30, unit: ' min' },
                { label: 'Monthly salary of responder', val: wage, set: setWage, min: 200, max: 5000, unit: '$' },
              ].map(({ label, val, set, min, max, unit }) => (
                <div key={label}>
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.5rem' }}>
                    <span style={{ fontSize: '.85rem', color: '#94A3B8', fontWeight: 600 }}>{label}</span>
                    <span style={{ fontSize: '.95rem', color: '#A78BFA', fontWeight: 800 }}>{unit === '$' ? '$' : ''}{val.toLocaleString()}{unit !== '$' ? unit : ''}</span>
                  </div>
                  <input type="range" min={min} max={max} value={val} onChange={e => set(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#7C3AED', cursor: 'pointer' }} />
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', justifyContent: 'center' }}>
              {[
                { label: 'Hours spent on email / month', val: hoursMonth.toFixed(1) + ' hrs', color: '#F59E0B' },
                { label: 'Cost of email replies / month', val: '$' + costMonth, color: '#EF4444' },
                { label: 'Royaa subscription', val: '$19 / mo', color: '#64748B' },
                { label: '💰 Net saving with Royaa', val: saving > 0 ? '$' + saving + ' / mo' : 'Already saving!', color: '#34D399' },
              ].map(({ label, val, color }) => (
                <div key={label} style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.07)', borderRadius: 14, padding: '1rem 1.3rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '.82rem', color: '#94A3B8' }}>{label}</span>
                  <span style={{ fontSize: '1rem', fontWeight: 800, color }}>{val}</span>
                </div>
              ))}
              <button onClick={() => openAuth('register')} style={{ marginTop: '.5rem', background: 'linear-gradient(135deg,#7C3AED,#4F46E5)', border: 'none', color: '#fff', borderRadius: 12, padding: '.85rem', cursor: 'pointer', fontWeight: 800, fontSize: '.95rem', boxShadow: '0 4px 20px rgba(124,58,237,.4)', fontFamily: 'inherit' }}>
                Save ${saving > 0 ? saving : '—'} / month → Start Free
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Comparison Table ── */}
      <section style={{ padding: '5rem 6%', background: 'rgba(255,255,255,.015)' }}>
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <h2 style={{ fontSize: '2rem', fontWeight: 800, color: '#F1F5F9', marginBottom: '.7rem' }}>Why teams choose Royaa</h2>
          <p style={{ color: '#64748B', fontSize: '.95rem' }}>Compared to traditional helpdesk tools and human agents</p>
        </div>
        <div style={{ maxWidth: 860, margin: '0 auto', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.88rem' }}>
            <thead>
              <tr>
                {['Feature', '✦ Royaa', 'Freshdesk', 'Zendesk', 'Human Agent'].map((h, i) => (
                  <th key={h} style={{ padding: '.9rem 1rem', textAlign: i === 0 ? 'left' : 'center', fontSize: '.78rem', fontWeight: 700, color: i === 1 ? '#A78BFA' : '#64748B', borderBottom: '2px solid rgba(255,255,255,.08)', background: i === 1 ? 'rgba(124,58,237,.08)' : 'transparent', borderRadius: i === 1 ? '12px 12px 0 0' : 0, whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((row, ri) => (
                <tr key={ri}>
                  <td style={{ padding: '.85rem 1rem', color: '#94A3B8', borderBottom: '1px solid rgba(255,255,255,.06)', fontWeight: 500 }}>{row.feature}</td>
                  {[row.royaa, row.fresh, row.zen, row.human].map((v, ci) => (
                    <td key={ci} style={{ padding: '.85rem 1rem', textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,.06)', background: ci === 0 ? 'rgba(124,58,237,.05)' : 'transparent', fontWeight: ci === 0 ? 700 : 400, color: ci === 0 ? '#A78BFA' : '#64748B' }}>
                      {v === true ? '✅' : v === false ? '❌' : v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Pricing ── */}
      <section style={{ padding: '5rem 6%' }}>
        <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
          <div style={{ display: 'inline-block', background: 'rgba(124,58,237,.15)', border: '1px solid rgba(124,58,237,.3)', borderRadius: 20, padding: '.3rem .9rem', fontSize: '.75rem', fontWeight: 700, color: '#C4B5FD', marginBottom: '1rem', textTransform: 'uppercase', letterSpacing: '.08em' }}>Transparent Pricing</div>
          <h2 style={{ fontSize: '2rem', fontWeight: 800, color: '#F1F5F9', marginBottom: '.7rem' }}>Simple, Honest Pricing</h2>
          <p style={{ color: '#64748B', fontSize: '.95rem' }}>Start free forever. Upgrade only when you need to. No contracts, cancel anytime.</p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.2rem', maxWidth: 1000, margin: '0 auto' }}>
          {[
            { name: 'Free', price: '$0', period: 'forever', tag: null, highlight: false, features: ['50 emails / month', 'AI auto-replies', 'Live inbox dashboard', '1 knowledge file', 'Email support'], cta: 'Start Free — No Card', desc: 'Perfect to try Royaa risk-free · $0 forever' },
            { name: 'Starter', price: '$19', period: '/ month', tag: null, highlight: false, features: ['300 emails / month', 'AI auto-replies', 'Full inbox dashboard', '5 knowledge files', 'Priority support', 'Analytics', '💬 WhatsApp AI Auto-Reply'], cta: 'Get Started', desc: 'For small teams handling daily support' },
            { name: 'Growth', price: '$49', period: '/ month', tag: '🌟 Most Popular', highlight: true, features: ['2,000 emails / month', 'AI auto-replies', 'Full inbox + analytics', 'Unlimited knowledge files', '24/7 priority support', 'Custom AI instructions', 'Reply language control', '💬 WhatsApp AI Auto-Reply'], cta: 'Start Growth Plan', desc: 'The smart choice for growing businesses' },
            { name: 'Business', price: '$99', period: '/ month', tag: '🏢 Teams', highlight: false, features: ['Unlimited emails', 'Everything in Growth', 'Multi-user access', 'API access', 'Dedicated support', 'Custom onboarding', 'SLA guarantee', '💬 WhatsApp AI Auto-Reply'], cta: 'Contact Sales', desc: 'For teams that need full control' },
          ].map(p => (
            <div key={p.name} style={{ background: p.highlight ? 'linear-gradient(135deg,rgba(124,58,237,.18),rgba(79,70,229,.12))' : 'rgba(255,255,255,.04)', border: `2px solid ${p.highlight ? '#7C3AED' : 'rgba(255,255,255,.08)'}`, borderRadius: 20, padding: '1.8rem 1.4rem', display: 'flex', flexDirection: 'column', gap: '.75rem', position: 'relative', transform: p.highlight ? 'scale(1.03)' : 'none', boxShadow: p.highlight ? '0 16px 48px rgba(124,58,237,.25)' : 'none' }}>
              {p.tag && <div style={{ position: 'absolute', top: -13, left: '50%', transform: 'translateX(-50%)', background: p.highlight ? 'linear-gradient(135deg,#7C3AED,#4F46E5)' : 'rgba(255,255,255,.1)', color: '#fff', fontSize: '.7rem', fontWeight: 700, padding: '.3rem 1rem', borderRadius: 20, whiteSpace: 'nowrap' }}>{p.tag}</div>}
              <div style={{ fontSize: '1rem', fontWeight: 800, color: p.highlight ? '#C4B5FD' : '#F1F5F9' }}>{p.name}</div>
              <div style={{ fontSize: '.75rem', color: '#64748B', marginTop: '-.4rem' }}>{p.desc}</div>
              <div style={{ fontSize: '2.4rem', fontWeight: 900, color: p.highlight ? '#A78BFA' : '#F1F5F9', lineHeight: 1 }}>{p.price}<span style={{ fontSize: '.82rem', fontWeight: 500, color: '#64748B' }}> {p.period}</span></div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '.35rem', flex: 1 }}>
                {p.features.map(f => <li key={f} style={{ fontSize: '.83rem', color: '#94A3B8', display: 'flex', alignItems: 'flex-start', gap: '.4rem' }}><span style={{ color: '#10B981', flexShrink: 0, marginTop: '.05em' }}>✓</span>{f}</li>)}
              </ul>
              <button onClick={() => openAuth('register')} style={{ background: p.highlight ? 'linear-gradient(135deg,#7C3AED,#4F46E5)' : 'none', border: p.highlight ? 'none' : '1.5px solid rgba(255,255,255,.18)', color: p.highlight ? '#fff' : '#94A3B8', borderRadius: 10, padding: '.75rem 1rem', cursor: 'pointer', fontWeight: 700, fontSize: '.88rem', boxShadow: p.highlight ? '0 4px 16px rgba(124,58,237,.4)' : 'none', fontFamily: 'inherit', transition: 'all .2s' }}>{p.cta}</button>
            </div>
          ))}
        </div>
        <p style={{ textAlign: 'center', marginTop: '2rem', fontSize: '.82rem', color: '#475569' }}>🔒 Secured payments via Stripe &amp; PayPal &nbsp;·&nbsp; ✅ Cancel anytime &nbsp;·&nbsp; No hidden fees</p>
      </section>

      {/* ── FAQ ── */}
      <section style={{ padding: '5rem 6%', background: 'rgba(255,255,255,.015)' }}>
        <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
          <h2 style={{ fontSize: '2rem', fontWeight: 800, color: '#F1F5F9', marginBottom: '.7rem' }}>Frequently Asked Questions</h2>
          <p style={{ color: '#64748B', fontSize: '.95rem' }}>Everything you need to know before getting started</p>
        </div>
        <div style={{ maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '.8rem' }}>
          {FAQS.map((f, i) => (
            <div key={i} style={{ background: 'rgba(255,255,255,.04)', border: `1px solid ${faqOpen === i ? 'rgba(124,58,237,.4)' : 'rgba(255,255,255,.07)'}`, borderRadius: 14, overflow: 'hidden', transition: 'border-color .2s' }}>
              <button onClick={() => setFaqOpen(faqOpen === i ? null : i)} style={{ width: '100%', padding: '1.2rem 1.4rem', background: 'none', border: 'none', color: '#F1F5F9', fontWeight: 600, fontSize: '.95rem', textAlign: 'left', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', fontFamily: 'inherit' }}>
                <span>{f.q}</span>
                <span style={{ color: '#7C3AED', fontSize: '1.2rem', transition: 'transform .2s', transform: faqOpen === i ? 'rotate(45deg)' : 'none', flexShrink: 0 }}>+</span>
              </button>
              {faqOpen === i && (
                <div style={{ padding: '0 1.4rem 1.2rem', color: '#94A3B8', fontSize: '.9rem', lineHeight: 1.75 }}>{f.a}</div>
              )}
            </div>
          ))}
        </div>
      </section>


      {/* ── Final CTA ── */}
      <section style={{ textAlign: 'center', padding: '5rem 6%' }}>
        <div style={{ background: 'linear-gradient(135deg, rgba(124,58,237,.2), rgba(79,70,229,.15))', border: '1px solid rgba(124,58,237,.35)', borderRadius: 24, padding: '4rem 2rem', maxWidth: 720, margin: '0 auto' }}>
          <h2 style={{ fontSize: '2.2rem', fontWeight: 900, marginBottom: '1rem', color: '#F1F5F9' }}>
            Ready to reclaim 80% of your team's time?
          </h2>
          <p style={{ color: '#94A3B8', marginBottom: '.7rem', fontSize: '1rem', lineHeight: 1.75 }}>
            Join hundreds of businesses using Royaa to respond faster, smarter, and around the clock.
          </p>
          <p style={{ color: '#64748B', marginBottom: '2.2rem', fontSize: '.9rem' }}>
            🔒 No credit card required &nbsp;·&nbsp; ❌ No contracts &nbsp;·&nbsp; 🆓 Free plan forever
          </p>
          <button onClick={() => openAuth('register')}
            style={{ background: 'linear-gradient(135deg,#7C3AED,#4F46E5)', border: 'none', color: '#fff', borderRadius: 12, padding: '1.1rem 3rem', cursor: 'pointer', fontWeight: 800, fontSize: '1.05rem', boxShadow: '0 6px 24px rgba(124,58,237,.45)', fontFamily: 'inherit' }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 10px 30px rgba(124,58,237,.6)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = '0 6px 24px rgba(124,58,237,.45)'; }}>
            Start Your Free Trial Now →
          </button>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer style={{ borderTop: '1px solid rgba(255,255,255,.07)', padding: '2rem 6%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ fontWeight: 800, color: '#A78BFA', fontSize: '1.1rem' }}>✦ Royaa</div>
        <div style={{ color: '#334155', fontSize: '.82rem' }}>© 2025 Royaa — AI-Powered Email Automation</div>
        <div style={{ display: 'flex', gap: '1.5rem', fontSize: '.82rem' }}>
          <a href="/privacy.html" target="_blank" rel="noopener noreferrer" style={{ cursor: 'pointer', color: '#A78BFA', textDecoration: 'underline' }}>Privacy Policy</a>
          <a href="/terms.html" target="_blank" rel="noopener noreferrer" style={{ cursor: 'pointer', color: '#A78BFA', textDecoration: 'underline' }}>Terms of Service</a>
          <span style={{ color: '#475569' }}>support@royaa.site</span>
        </div>
      </footer>

      {/* ── Auth Modal ── */}
      {modal === 'auth' && (
        <div style={S.overlay} onClick={() => setModal(null)}>
          <div style={S.modalBox} onClick={e => e.stopPropagation()}>
            <button onClick={() => setModal(null)} style={{ position: 'absolute', top: '1.2rem', right: '1.2rem', background: 'none', border: 'none', color: '#64748B', fontSize: '1.5rem', cursor: 'pointer' }}>×</button>
            <AuthModal tab={authTab} onTabChange={setAuthTab} onClose={() => { setModal(null); if (onLogin) onLogin(); }} />
          </div>
        </div>
      )}

    </div>
  );
}
