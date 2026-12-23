// src/pages/Landing.jsx — Royaa public landing page (Royaa redesign)
import { useEffect, useState } from 'react';
import AuthPage from './AuthModal';
import { Icon, Logo } from '../components/ui';
import { PLANS } from '../lib/plans';

const FEATURES = [
  ['messenger', 'Every channel, one inbox', 'Email, WhatsApp, Facebook Messenger and Instagram Direct messages get an AI reply in the same place.'],
  ['file', 'Answers from your own documents', 'Upload price lists, policies and FAQs (PDF, Word, Excel or text). Replies use your facts, not guesses.'],
  ['globe', 'Arabic, English and French', 'Royaa detects the customer’s language and answers in it, with proper right-to-left Arabic.'],
  ['spark', 'You decide what sends itself', 'Send every reply automatically, only the routine ones, or approve each one first.'],
  ['alert', 'It tells you why it waited', 'Complaints, refund requests and questions your documents don’t cover come to you with a one-line reason.'],
  ['lock', 'Your credentials stay encrypted', 'Email passwords and channel tokens are stored encrypted, and you can disconnect any channel in one click.'],
];

const STEPS = [
  ['01', 'Connect your channels', 'Gmail and Outlook connect in one click. Yahoo, Zoho and company mailboxes work too, plus WhatsApp, Messenger and Instagram.'],
  ['02', 'Upload what you know', 'Add your policies, products and FAQs so every answer is about your business.'],
  ['03', 'Pick how much to automate', 'Routine questions get answered for you. Anything sensitive waits in your inbox.'],
];

const FAQS = [
  ['What happens when the free trial ends?', 'Your account moves to the Free plan automatically: 50 AI messages a month on email. Nothing is charged, because we never ask for a card during the trial. Choose a paid plan only if you want more.'],
  ['Can I cancel any time?', 'Yes, from Billing, in two clicks. Your plan stays active until the end of the period you paid for, then moves to Free. Your settings, files and history are kept, and card plans can be resumed before they end.'],
  ['Which channels does Royaa answer?', 'Email on every plan. WhatsApp from Starter. Facebook Messenger and Instagram Direct on Pro and Business; Instagram needs a professional account linked to your Facebook Page.'],
  ['How do Gmail and Outlook connect?', 'Click “Continue with Google” or “Continue with Microsoft” and approve access on their own sign-in page. Royaa never sees your password, and you can disconnect at any time. Other providers connect with an app password.'],
  ['Does Royaa support Arabic and right-to-left text?', 'Yes. It writes natural Arabic, the editors handle right-to-left text, and it replies in the language the customer wrote in: Arabic, English or French.'],
  ['What happens when the AI isn’t sure?', 'The message waits in your inbox with the draft and a short reason, such as “partly covered by your documents” or “customer is asking for a refund exception”. Nothing is sent until you approve it.'],
  ['Is my data used to train AI?', 'No. Your messages and files are used only to write your replies. We don’t sell data or use it for advertising, and Gmail data follows Google’s Limited Use rules. Details are in our Privacy Policy.'],
  ['What counts as an AI message?', 'Each customer message Royaa writes a reply for, on any channel. When you reach your monthly limit, new messages still arrive in your Royaa inbox and wait for you; nothing is lost.'],
  ['Can I edit replies before sending?', 'Yes. You can edit any draft, regenerate it in another language, escalate it or delete it.'],
];

const TRUST = [
  ['lock', 'Sign in with Google or Microsoft', 'Gmail and Outlook connect through their official sign-in. We never see or store your password.'],
  ['eye', 'Only used for your replies', 'Messages and files are used to answer your customers. Not sold, not used for ads or AI training.'],
  ['check', 'You stay in control', 'Choose what sends itself, review the rest, and disconnect any channel in one click.'],
  ['trash', 'Leave whenever you want', 'Cancel from Billing, or delete your account and data yourself from Settings.'],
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
  const [emails, setEmails] = useState(40);
  const [minutes, setMinutes] = useState(8);
  const [salary, setSalary] = useState(1200);
  const [yearly, setYearly] = useState(false);
  const [yearlyOk, setYearlyOk] = useState(false);
  useEffect(() => {
    fetch('/api/billing/plans').then(r => r.json()).then(d => setYearlyOk(!!d.yearly_available)).catch(() => {});
  }, []);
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
            <div className="eyebrow"><span><Icon name="spark" size={14} /></span> Email · WhatsApp · Messenger · Instagram</div>
            <h1>Answer every customer,<br /><em>even when you’re busy.</em></h1>
            <p>Royaa replies to your customers in Arabic, English and French using your own price lists and policies. Routine questions get answered for you; anything sensitive waits for your OK.</p>
            <div className="hero-actions">
              <button className="btn primary xl" onClick={() => open('register')}>Start your 14-day free trial <Icon name="arrow" size={18} /></button>
              <a className="btn soft xl" href="#how">See how it works</a>
            </div>
            <small>No credit card required · Every channel included · Moves to the Free plan when it ends, never charged automatically</small>
          </div>
          <div className="hero-visual" aria-hidden>
            <div className="visual-glow" />
            <div className="floating-chip chip-a"><span className="mini-icon green"><Icon name="whatsapp" size={15} /></span><div><b>WhatsApp</b><small>replied</small></div></div>
            <div className="floating-chip chip-b"><span className="mini-icon"><Icon name="instagram" size={15} /></span><div><b>Instagram</b><small>waiting for you</small></div></div>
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
                  <div className="mock-tag"><Icon name="spark" size={12} /> AI DRAFT · READY TO SEND</div>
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
          {[['4', 'channels in one inbox'], ['3', 'languages, auto-detected'], ['24/7', 'replies, nights and weekends'], ['$0', 'to start']].map(x => <div key={x[1]}><strong>{x[0]}</strong><span>{x[1]}</span></div>)}
        </section>

        <section className="value-strip">
          <span>Built for Arabic-speaking businesses</span><i /><span>Answers from your documents</span><i /><span>Sensitive messages wait for you</span><i /><span>Free plan, no card needed</span>
        </section>

        <section className="section">
          <div className="section-head">
            <div><span className="kicker">ONE INBOX. EVERY MESSAGE.</span><h2>The routine questions answered.<br />The tricky ones flagged.</h2></div>
            <p>“How much?”, “Do you deliver?”, “What are your hours?” get answered from your documents. Complaints and exceptions come to you.</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map(([icon, title, text], i) => (
              <article className={`feature-card f${i}`} key={title}>
                <span className="feature-icon"><Icon name={icon} /></span>
                <h3>{title}</h3><p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="how section" id="how">
          <div className="how-title"><span className="kicker">THREE SIMPLE STEPS</span><h2>Set up in an afternoon,<br />not a quarter.</h2><p>No code and no workflows to build. Connect, upload, choose your mode.</p></div>
          <div className="steps">
            {STEPS.map((s, i) => (
              <div className="step" key={s[0]}><span>{s[0]}</span><div className="step-line" /><h3>{s[1]}</h3><p>{s[2]}</p>{i === 2 && <div className="pulse-check"><Icon name="check" /></div>}</div>
            ))}
          </div>
        </section>

        <section className="calculator section">
          <div><span className="kicker">ROI CALCULATOR</span><h2>What do replies<br />cost you today?</h2><p>A rough estimate from your own numbers. Royaa still needs you for the messages it flags.</p></div>
          <div className="calc-card">
            <div className="sliders">
              <Slider label="Customer messages per day" value={emails} min={5} max={500} onChange={setEmails} />
              <Slider label="Minutes per reply" value={minutes} min={1} max={30} onChange={setMinutes} />
              <Slider label="Monthly salary" value={salary} min={200} max={5000} prefix="$" onChange={setSalary} />
            </div>
            <div className="results">
              <small>TIME SPENT ON REPLIES, VALUED AT YOUR SALARY</small>
              <strong>${cost.toLocaleString()}<small> / month</small></strong>
              <div><span>{hours} hours<small>per month on replies</small></span><span>{(emails * 30).toLocaleString()}<small>messages per month</small></span></div>
              <p>Royaa for this volume <b>{emails * 30 <= 500 ? '$9' : emails * 30 <= 2500 ? '$24' : '$59'}/mo</b></p>
              <button className="btn primary" onClick={() => open('register')}>Try it free for 14 days <Icon name="arrow" size={16} /></button>
            </div>
          </div>
        </section>

        <section className="pricing section" id="pricing">
          <div className="center-head"><span className="kicker">SIMPLE PRICING</span><h2>Start free. Pay when it saves you time.</h2><p>Every new account starts with a 14-day free trial of Pro. No setup fees, no contracts.</p>
            {yearlyOk && (
              <div className="billing-toggle" role="group" aria-label="Billing period">
                <button className={!yearly ? 'active' : ''} onClick={() => setYearly(false)}>Monthly</button>
                <button className={yearly ? 'active' : ''} onClick={() => setYearly(true)}>Yearly <em>2 months free</em></button>
              </div>
            )}
          </div>
          <div className="plans">
            {PLANS.map(p => (
              <article className={`plan ${p.recommended ? 'popular' : ''}`} key={p.id}>
                {p.recommended && <b>RECOMMENDED</b>}
                <h3>{p.name}</h3>
                <p className="plan-for">{p.for}</p>
                <div className="price">${yearly && p.monthly ? Math.round(p.yearly / 12) : p.monthly} <small>{p.monthly ? '/ month' : 'forever'}</small></div>
                {yearly && p.monthly > 0 && <small className="billed-note">${p.yearly} billed yearly</small>}
                <ul>{p.features.map(v => <li key={v}><Icon name="check" size={15} />{v}</li>)}</ul>
                <button className={`btn ${p.recommended ? 'primary' : 'soft'}`} onClick={() => open('register')}>{p.monthly ? 'Start with a free trial' : 'Start free'}</button>
              </article>
            ))}
          </div>
          <ul className="risk-list">
            <li><Icon name="check" size={14} /> 14-day Pro trial, no card</li>
            <li><Icon name="check" size={14} /> Never charged unless you choose a plan</li>
            <li><Icon name="check" size={14} /> Cancel any time from Billing</li>
            <li><Icon name="lock" size={14} /> Secure checkout by Stripe or PayPal</li>
          </ul>
          <p className="pricing-note">Prices in US dollars.</p>
        </section>

        <section className="trust section" id="trust">
          <div className="center-head"><span className="kicker">YOUR DATA</span><h2>Handled the way you’d want.</h2><p>Royaa reads your customer messages, so here is exactly what we do with them. <a href="/privacy.html" target="_blank" rel="noreferrer">Read the privacy policy</a>.</p></div>
          <div className="trust-grid">
            {TRUST.map(([icon, title, text]) => (
              <article key={title}><span><Icon name={icon} size={18} /></span><h3>{title}</h3><p>{text}</p></article>
            ))}
          </div>
        </section>

        <section className="faq section" id="faq">
          <div><span className="kicker">COMMON QUESTIONS</span><h2>Everything you<br />might want to know.</h2><p>Can’t find what you need? Email us at <u><a href="mailto:support@royaa.site">support@royaa.site</a></u>.</p></div>
          <div className="accordion">
            {FAQS.map(([q, a], i) => (
              <details key={q} open={i === 0}><summary>{q}<span>+</span></summary><p>{a}</p></details>
            ))}
          </div>
        </section>

        <section className="final-cta">
          <div className="cta-orb" />
          <Logo compact />
          <h2>Your customers are writing right now.</h2>
          <p>Let Royaa answer the routine ones while you handle the rest. Free for 14 days, no card needed.</p>
          <button className="btn light xl" onClick={() => open('register')}>Start your 14-day free trial <Icon name="arrow" size={18} /></button>
        </section>
      </main>

      <footer>
        <Logo />
        <p>AI replies for email, WhatsApp, Messenger and Instagram, in Arabic, English and French.</p>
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
