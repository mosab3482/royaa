// src/pages/Landing.jsx — Royaa public landing page (Royaa redesign)
import { useState } from 'react';
import AuthPage from './AuthModal';
import { Icon, Logo } from '../components/ui';

const FEATURES = [
  ['spark', 'AI Auto-Reply', 'Drafts accurate replies from your business knowledge in seconds.'],
  ['whatsapp', 'WhatsApp AI Auto-Reply', 'Bring the same intelligence to your most active channel.'],
  ['book', 'Trilingual Support', 'Native Arabic, English and French—with thoughtful RTL support.'],
  ['inbox', 'Smart Classification', 'Sort support, complaints, sales, inquiries and spam automatically.'],
  ['file', 'Knowledge Base', 'Upload your own policies, catalogues and FAQs. Royaa learns the details.'],
  ['settings', 'Enterprise Security', 'Strong encryption and human review controls keep you in charge.'],
];

const STEPS = [
  ['01', 'Connect your inbox', 'Securely connect Gmail, Outlook, Zoho, Yahoo or your company email.'],
  ['02', 'Train with your documents', 'Upload your policies, product details and FAQs so every answer is yours.'],
  ['03', 'Watch it work', 'Royaa replies instantly or queues messages for review based on AI confidence.'],
];

const PLANS = [
  ['Free', '$0', 'forever', '50 emails / month', '1 knowledge file', 'Email support'],
  ['Starter', '$19', '/ month', '300 emails / month', '5 knowledge files', 'WhatsApp included'],
  ['Growth', '$49', '/ month', '2,000 emails / month', 'Unlimited files', 'Custom AI instructions'],
  ['Business', '$99', '/ month', 'Unlimited emails', 'Multi-user & API access', 'Dedicated support & SLA'],
];

const FAQS = [
  ['Will my customers know the reply is AI-generated?', 'No. Royaa writes in a natural, human tone using your company voice and knowledge base. Customers experience it as a professional staff member.'],
  ['Does Royaa support Arabic and right-to-left text?', 'Yes. Royaa understands and writes natural Arabic, and every message and reply editor is fully optimised for right-to-left content. It auto-detects Arabic, English or French and replies in the same language.'],
  ['What happens when the AI is unsure?', 'You set a confidence threshold. Below it, the message lands in your inbox for manual review — you always stay in control.'],
  ['Can I edit replies before sending?', 'Absolutely. Every AI draft appears in your inbox. You can edit, regenerate in a different language, escalate, or delete before sending.'],
  ['Which email providers are supported?', 'Gmail, Outlook, Yahoo, Zoho, and any custom IMAP/SMTP server — including corporate hosting like cPanel and DirectAdmin.'],
  ['Is the Free plan free forever?', 'Yes — the Free plan is $0 forever with no credit card required. You get 50 emails a month to try Royaa risk-free.'],
  ['Which plans include WhatsApp?', 'Starter ($19/mo), Growth ($49/mo) and Business ($99/mo). The Free plan covers email only.'],
  ['How does WhatsApp auto-reply work?', 'Connect your WhatsApp Business number via the Meta Cloud API. Royaa receives incoming messages, classifies them, generates an AI reply and sends it back — in under 30 seconds, 24/7.'],
];

function Slider({ label, value, min, max, prefix = '', onChange }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="slider">
      <span>{label}<b>{prefix}{value.toLocaleString()}</b></span>
      <input type="range" min={min} max={max} value={value}
        style={{ background: `linear-gradient(90deg,#d55c3f ${pct}%,#e7e5df ${pct}%)` }}
        onChange={e => onChange(Number(e.target.value))} />
      <small><i>{prefix}{min}</i><i>{prefix}{max.toLocaleString()}</i></small>
    </label>
  );
}

export default function Landing() {
  const [auth, setAuth] = useState(null);           // null | 'register' | 'login'
  const [emails, setEmails] = useState(120);
  const [minutes, setMinutes] = useState(8);
  const [salary, setSalary] = useState(1200);
  const hours = Math.round((emails * minutes * 30) / 60);
  const cost = Math.round((salary / 176) * hours);

  const open = (tab) => { setAuth(tab); window.scrollTo({ top: 0 }); };

  if (auth) return <AuthPage tab={auth} onBack={() => setAuth(null)} />;

  return (
    <div className="landing">
      <nav className="public-nav">
        <Logo />
        <div className="nav-links"><a href="#how">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a></div>
        <div className="nav-actions">
          <button className="btn ghost" onClick={() => open('login')}>Sign in</button>
          <button className="btn dark" onClick={() => open('register')}>Get started free <Icon name="arrow" size={16} /></button>
        </div>
      </nav>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span><Icon name="spark" size={14} /></span> AI-powered message automation</div>
            <h1>Your inbox,<br /><em>finally under control.</em></h1>
            <p>Royaa reads, classifies and replies in Arabic, English and French—in under 30 seconds. Save 80% of your team’s time without losing the human touch.</p>
            <div className="hero-actions">
              <button className="btn primary xl" onClick={() => open('register')}>Start free trial <Icon name="arrow" size={18} /></button>
              <a className="btn soft xl" href="#how">See how it works</a>
            </div>
            <small>No credit card required · Set up in minutes</small>
          </div>
          <div className="hero-visual" aria-hidden>
            <div className="visual-glow" />
            <div className="floating-chip chip-a"><span className="mini-icon"><Icon name="clock" size={15} /></span><div><b>28 sec</b><small>average reply</small></div></div>
            <div className="floating-chip chip-b"><span className="mini-icon green"><Icon name="check" size={15} /></span><div><b>98%</b><small>AI accuracy</small></div></div>
            <div className="inbox-mock">
              <div className="mock-top"><Logo compact /><div className="mock-search" /><span className="avatar">SA</span></div>
              <div className="mock-body">
                <div className="mock-list">
                  <p>INBOX <b>24</b></p>
                  {[['LM', 'Lina Mansour', 'Delivery question'], ['YK', 'Youssef Khalil', 'طلب تغيير العنوان'], ['NR', 'Nadia Rahal', 'Partnership enquiry']].map((m, i) => (
                    <div className={`mock-row ${i === 1 ? 'active' : ''}`} key={m[1]}><span>{m[0]}</span><div><b>{m[1]}</b><small>{m[2]}</small></div></div>
                  ))}
                </div>
                <div className="mock-message">
                  <div className="mock-tag"><Icon name="spark" size={12} /> AI DRAFT · 92% CONFIDENT</div>
                  <h3>طلب تغيير عنوان التوصيل</h3>
                  <p dir="rtl">مرحباً، أود تغيير عنوان التوصيل للطلب رقم 2841. هل يمكنكم مساعدتي؟</p>
                  <div className="mock-reply" dir="rtl">مرحباً يوسف، بالتأكيد يمكننا مساعدتك. يرجى إرسال العنوان الجديد وسنقوم بتحديث طلبك فوراً.</div>
                  <button tabIndex={-1}>Send reply <Icon name="send" size={14} /></button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="metrics">
          {[['80%', 'time saved'], ['< 30s', 'response time'], ['98%', 'AI accuracy'], ['3', 'languages']].map(x => <div key={x[1]}><strong>{x[0]}</strong><span>{x[1]}</span></div>)}
        </section>

        <section className="value-strip">
          <span>Less monthly overhead</span><i /><span>Instant replies, 24/7</span><i /><span>Encrypted by default</span><i /><span>Accurate to your business</span>
        </section>

        <section className="section">
          <div className="section-head">
            <div><span className="kicker">ONE INBOX. EVERY MESSAGE.</span><h2>Support that runs itself.<br />Oversight when it matters.</h2></div>
            <p>Royaa handles the repetitive work and brings your team in at exactly the right moment.</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map(([icon, title, text], i) => (
              <article className={`feature-card f${i}`} key={title}>
                <span className="feature-icon"><Icon name={icon} /></span>
                {i === 1 && <b className="new">NEW</b>}
                <h3>{title}</h3><p>{text}</p>
                <a href="#how">Learn more <Icon name="arrow" size={14} /></a>
              </article>
            ))}
          </div>
        </section>

        <section className="how section" id="how">
          <div className="how-title"><span className="kicker">THREE SIMPLE STEPS</span><h2>From crowded inbox<br />to calm in minutes.</h2><p>No technical setup, no complicated workflows. Connect, teach, and let Royaa get to work.</p></div>
          <div className="steps">
            {STEPS.map((s, i) => (
              <div className="step" key={s[0]}><span>{s[0]}</span><div className="step-line" /><h3>{s[1]}</h3><p>{s[2]}</p>{i === 2 && <div className="pulse-check"><Icon name="check" /></div>}</div>
            ))}
          </div>
        </section>

        <section className="calculator section">
          <div><span className="kicker">ROI CALCULATOR</span><h2>See what busywork<br />is really costing you.</h2><p>Adjust the sliders for a clear estimate based on your team.</p></div>
          <div className="calc-card">
            <div className="sliders">
              <Slider label="Emails per day" value={emails} min={5} max={500} onChange={setEmails} />
              <Slider label="Minutes per reply" value={minutes} min={1} max={30} onChange={setMinutes} />
              <Slider label="Monthly salary" value={salary} min={200} max={5000} prefix="$" onChange={setSalary} />
            </div>
            <div className="results">
              <small>YOUR ESTIMATED MONTHLY SAVING</small>
              <strong>${Math.max(0, cost - 19).toLocaleString()}</strong>
              <div><span>{hours} hours<small>saved per month</small></span><span>${cost.toLocaleString()}<small>current cost</small></span></div>
              <p>Royaa subscription <b>$19/mo</b></p>
              <button className="btn primary" onClick={() => open('register')}>Start free <Icon name="arrow" size={16} /></button>
            </div>
          </div>
        </section>

        <section className="pricing section" id="pricing">
          <div className="center-head"><span className="kicker">SIMPLE PRICING</span><h2>Start free. Scale when you’re ready.</h2><p>Every plan includes the core Royaa experience. No setup fees.</p></div>
          <div className="plans">
            {PLANS.map((p, i) => (
              <article className={`plan ${i === 2 ? 'popular' : ''}`} key={p[0]}>
                {i === 2 && <b>MOST POPULAR</b>}
                <h3>{p[0]}</h3>
                <div className="price">{p[1]} <small>{p[2]}</small></div>
                <ul>{p.slice(3).map(v => <li key={v}><Icon name="check" size={15} />{v}</li>)}</ul>
                <button className={`btn ${i === 2 ? 'primary' : 'soft'}`} onClick={() => open('register')}>{i === 0 ? 'Start free' : 'Choose plan'}</button>
              </article>
            ))}
          </div>
        </section>

        <section className="faq section" id="faq">
          <div><span className="kicker">COMMON QUESTIONS</span><h2>Everything you<br />might want to know.</h2><p>Can’t find what you need? Email us at <u><a href="mailto:support@royaa.site">support@royaa.site</a></u>.</p></div>
          <div className="accordion">
            {FAQS.map(([q, a], i) => (
              <details key={q} open={i === 1}><summary>{q}<span>+</span></summary><p>{a}</p></details>
            ))}
          </div>
        </section>

        <section className="final-cta">
          <div className="cta-orb" />
          <Logo compact />
          <h2>Ready for a calmer inbox?</h2>
          <p>Join businesses answering customers faster, in every language.</p>
          <button className="btn light xl" onClick={() => open('register')}>Start your free trial <Icon name="arrow" size={18} /></button>
        </section>
      </main>

      <footer>
        <Logo />
        <p>AI-powered customer conversations, built for ambitious businesses.</p>
        <div>
          <a href="/privacy.html" target="_blank" rel="noreferrer">Privacy Policy</a>
          <a href="/terms.html" target="_blank" rel="noreferrer">Terms of Service</a>
          <a href="mailto:support@royaa.site">support@royaa.site</a>
        </div>
        <small>© {new Date().getFullYear()} Royaa. All rights reserved.</small>
      </footer>
    </div>
  );
}
