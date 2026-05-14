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
  { icon: '🌐', title: 'Trilingual Support', desc: 'Auto-detects Arabic, English, or French and replies in the same language with proper formatting.' },
  { icon: '📊', title: 'Smart Classification', desc: 'Categorizes every email instantly: Support, Complaint, Inquiry, Sales, or Spam.' },
  { icon: '📚', title: 'Knowledge Base', desc: 'Upload your company docs so the AI answers product-specific questions with pinpoint accuracy.' },
  { icon: '🔔', title: 'Real-time Dashboard', desc: 'Charts, stats, and a live inbox — monitor everything from one elegant interface.' },
  { icon: '🔒', title: 'Enterprise Security', desc: 'OAuth 2.0 email connections, AES-256 encryption at rest, TLS 1.3 in transit. Your data stays yours.' },
];

const TESTIMONIALS = [
  { name: 'Ahmed Al-Zahrani', role: 'Customer Service Manager, E-commerce', text: 'We used to spend 5 hours daily on emails. With Royaa, our team now focuses entirely on sales and growth.' },
  { name: 'Sara M.', role: 'Operations Lead, SaaS Startup', text: 'Royaa replies faster than any human. Our response time dropped from 4 hours to under 30 seconds.' },
  { name: 'Karim Ben Youssef', role: 'Founder, Consulting Firm', text: 'The replies are so professional that clients can\'t tell it\'s AI. We saved the cost of 3 full-time employees.' },
];

export default function Landing({ onLogin }) {
  const [modal, setModal] = useState(null);
  const [authTab, setAuthTab] = useState('register');
  const [animIdx, setAnimIdx] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setAnimIdx(i => (i + 1) % TESTIMONIALS.length), 4500);
    return () => clearInterval(t);
  }, []);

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

      {/* ── Testimonials ── */}
      <section style={{ padding: '4rem 6%', background: 'rgba(255,255,255,.02)' }}>
        <h2 style={{ textAlign: 'center', fontSize: '1.8rem', fontWeight: 800, color: '#F1F5F9', marginBottom: '2.5rem' }}>What Our Customers Say</h2>
        <div style={{ maxWidth: 680, margin: '0 auto', position: 'relative', minHeight: 170 }}>
          {TESTIMONIALS.map((t, i) => (
            <div key={i} style={{ position: i === animIdx ? 'relative' : 'absolute', opacity: i === animIdx ? 1 : 0, transition: 'opacity .6s', top: 0, left: 0, right: 0, background: 'rgba(124,58,237,.08)', border: '1px solid rgba(124,58,237,.25)', borderRadius: 20, padding: '2rem', textAlign: 'center' }}>
              <p style={{ fontSize: '1.05rem', color: '#C4B5FD', fontStyle: 'italic', lineHeight: 1.8, marginBottom: '1.2rem' }}>"{t.text}"</p>
              <div style={{ fontWeight: 700, color: '#F1F5F9', fontSize: '.9rem' }}>{t.name}</div>
              <div style={{ color: '#64748B', fontSize: '.82rem', marginTop: '.2rem' }}>{t.role}</div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '.5rem', marginTop: '1.5rem' }}>
          {TESTIMONIALS.map((_, i) => (
            <div key={i} onClick={() => setAnimIdx(i)} style={{ width: i === animIdx ? 24 : 8, height: 8, borderRadius: 4, background: i === animIdx ? '#7C3AED' : 'rgba(255,255,255,.2)', cursor: 'pointer', transition: 'all .3s' }} />
          ))}
        </div>
      </section>

      {/* ── Pricing ── */}
      <section style={{ padding: '5rem 6%' }}>
        <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
          <div style={{ display: 'inline-block', background: 'rgba(124,58,237,.15)', border: '1px solid rgba(124,58,237,.3)', borderRadius: 20, padding: '.3rem .9rem', fontSize: '.75rem', fontWeight: 700, color: '#C4B5FD', marginBottom: '1rem', textTransform: 'uppercase', letterSpacing: '.08em' }}>Transparent Pricing</div>
          <h2 style={{ fontSize: '2rem', fontWeight: 800, color: '#F1F5F9', marginBottom: '.7rem' }}>Choose Your Growth Plan</h2>
          <p style={{ color: '#64748B', fontSize: '.95rem' }}>No hidden fees. Cancel anytime. Start free for 14 days.</p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.5rem', maxWidth: 900, margin: '0 auto' }}>
          {[
            { name: 'Starter', price: 'Free', period: '14-day trial', features: ['100 emails / month', 'AI auto-replies', 'Email dashboard', '1 knowledge file'], popular: false },
            { name: 'Basic', price: '$29', period: '/ month', features: ['500 emails / month', 'AI auto-replies', 'Priority support', '10 knowledge files', 'Analytics'], popular: false },
            { name: 'Pro', price: '$79', period: '/ month', features: ['Unlimited emails', 'Unlimited files', '24/7 priority support', 'Advanced analytics', 'Multiple inboxes'], popular: true },
          ].map(p => (
            <div key={p.name} style={{ background: p.popular ? 'linear-gradient(135deg,rgba(124,58,237,.15),rgba(79,70,229,.1))' : 'rgba(255,255,255,.04)', border: `2px solid ${p.popular ? '#7C3AED' : 'rgba(255,255,255,.08)'}`, borderRadius: 20, padding: '2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '.8rem', position: 'relative' }}>
              {p.popular && <div style={{ position: 'absolute', top: -12, left: '50%', transform: 'translateX(-50%)', background: 'linear-gradient(135deg,#7C3AED,#4F46E5)', color: '#fff', fontSize: '.72rem', fontWeight: 700, padding: '.3rem 1rem', borderRadius: 20, whiteSpace: 'nowrap' }}>🌟 Most Popular</div>}
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#F1F5F9' }}>{p.name}</div>
              <div style={{ fontSize: '2.5rem', fontWeight: 900, color: p.popular ? '#A78BFA' : '#F1F5F9', lineHeight: 1 }}>{p.price}<span style={{ fontSize: '.88rem', fontWeight: 500, color: '#64748B' }}> {p.period}</span></div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '.4rem', flex: 1 }}>
                {p.features.map(f => <li key={f} style={{ fontSize: '.87rem', color: '#94A3B8' }}>✅ {f}</li>)}
              </ul>
              <button onClick={() => openAuth('register')}
                style={{ background: p.popular ? 'linear-gradient(135deg,#7C3AED,#4F46E5)' : 'none', border: p.popular ? 'none' : '1.5px solid rgba(255,255,255,.2)', color: '#fff', borderRadius: 10, padding: '.75rem 1rem', cursor: 'pointer', fontWeight: 700, fontSize: '.9rem', boxShadow: p.popular ? '0 4px 16px rgba(124,58,237,.4)' : 'none', fontFamily: 'inherit' }}>
                Get Started
              </button>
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
            🔒 No credit card required &nbsp;·&nbsp; ✅ 14-day free trial &nbsp;·&nbsp; ❌ No contracts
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
          <span style={{ cursor: 'pointer', color: '#A78BFA', textDecoration: 'underline' }} onClick={() => setModal('privacy')}>Privacy Policy</span>
          <span style={{ cursor: 'pointer', color: '#A78BFA', textDecoration: 'underline' }} onClick={() => setModal('terms')}>Terms of Service</span>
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

      {/* ── Privacy Modal ── */}
      {modal === 'privacy' && (
        <div style={S.overlay} onClick={() => setModal(null)}>
          <div style={S.modalBox} onClick={e => e.stopPropagation()}>
            <button onClick={() => setModal(null)} style={{ position: 'absolute', top: '1.2rem', right: '1.2rem', background: 'none', border: 'none', color: '#64748B', fontSize: '1.5rem', cursor: 'pointer' }}>×</button>
            <h2 style={{ color: '#A78BFA', marginBottom: '1.5rem', fontSize: '1.4rem', fontWeight: 800 }}>🔒 Privacy Policy</h2>
            <p style={{ color: '#94A3B8', fontSize: '.82rem', marginBottom: '1.5rem' }}>Effective Date: January 1, 2025</p>
            {[
              ['1. Information We Collect', 'We collect your company name and email address at registration. We also collect email metadata (sender, subject, body) from your connected inbox to provide our AI auto-reply service.'],
              ['2. How We Use Your Data', 'Your email data is used exclusively to generate AI responses on your behalf. We never sell, share, or use your data for advertising.'],
              ['3. Data Security', 'All data is encrypted in transit (TLS 1.3) and at rest (AES-256). We use OAuth 2.0 for email connections. Passwords are hashed with bcrypt.'],
              ['4. Data Retention', 'Email records are retained for 90 days then automatically deleted. You may request immediate deletion at support@royaa.site.'],
              ['5. Contact', 'For privacy inquiries: privacy@royaa.site'],
            ].map(([title, text]) => (
              <div key={title} style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ color: '#E2E8F0', fontWeight: 700, fontSize: '.95rem', marginBottom: '.5rem' }}>{title}</h3>
                <p style={{ color: '#64748B', fontSize: '.88rem', lineHeight: 1.75 }}>{text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Terms Modal ── */}
      {modal === 'terms' && (
        <div style={S.overlay} onClick={() => setModal(null)}>
          <div style={S.modalBox} onClick={e => e.stopPropagation()}>
            <button onClick={() => setModal(null)} style={{ position: 'absolute', top: '1.2rem', right: '1.2rem', background: 'none', border: 'none', color: '#64748B', fontSize: '1.5rem', cursor: 'pointer' }}>×</button>
            <h2 style={{ color: '#A78BFA', marginBottom: '1.5rem', fontSize: '1.4rem', fontWeight: 800 }}>📋 Terms of Service</h2>
            <p style={{ color: '#94A3B8', fontSize: '.82rem', marginBottom: '1.5rem' }}>Effective Date: January 1, 2025</p>
            {[
              ['1. Acceptance of Terms', 'By creating an account on Royaa, you agree to these Terms of Service.'],
              ['2. Acceptable Use', 'You agree not to use Royaa to send spam or illegal content. Abuse will result in immediate termination.'],
              ['3. Subscription & Billing', 'Paid plans are billed monthly. Cancellations take effect at the end of the billing period. 14-day free trial, no credit card required.'],
              ['4. Limitation of Liability', 'Royaa is not liable for damages from AI-generated responses. You are responsible for reviewing replies before they are sent.'],
              ['5. Contact', 'Questions? Contact us at: legal@royaa.site'],
            ].map(([title, text]) => (
              <div key={title} style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ color: '#E2E8F0', fontWeight: 700, fontSize: '.95rem', marginBottom: '.5rem' }}>{title}</h3>
                <p style={{ color: '#64748B', fontSize: '.88rem', lineHeight: 1.75 }}>{text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}
