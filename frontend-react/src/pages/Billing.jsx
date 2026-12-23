// src/pages/Billing.jsx — plan, usage, self-serve subscription management and history
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon, Status, Loader, Alert } from '../components/ui';
import { PLANS, planName } from '../lib/plans';

const METHOD = { stripe: 'Card', paypal: 'PayPal', paypal_subscription: 'PayPal', manual_admin: 'Manual' };
const fmtDate = iso => iso ? new Date(iso.endsWith('Z') ? iso : iso + 'Z').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '';

const REASONS = [
  ['too_expensive',   'It costs too much'],
  ['not_using',       'I’m not using it enough'],
  ['ai_quality',      'The replies weren’t good enough'],
  ['setup_hard',      'Setting it up was too hard'],
  ['missing_feature', 'A feature I need is missing'],
  ['switching',       'I’m moving to another tool'],
  ['other',           'Something else'],
];

function CancelModal({ data, onClose, onDone, onNav, showToast }) {
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const sub = data.subscription || {};
  const name = planName(data.plan);
  const ends = fmtDate(sub.current_period_end);
  const canDowngrade = ['growth', 'business'].includes(data.plan) && sub.provider === 'stripe';

  async function cancel() {
    setBusy(true);
    try {
      const d = await api('/billing/cancel', { method: 'POST', body: JSON.stringify({ reason: reason || 'other', feedback }) });
      showToast(d.message, 'success'); onDone();
    } catch (e) { showToast(e.message, 'error'); setBusy(false); }
  }
  async function downgrade() {
    setBusy(true);
    try {
      const d = await api('/billing/create-stripe-session', { method: 'POST', body: JSON.stringify({ plan: 'starter', interval: sub.interval === 'year' ? 'year' : 'month' }) });
      showToast(d.message || 'Switched to Starter.', 'success'); onDone();
    } catch (e) { showToast(e.message, 'error'); setBusy(false); }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal cancel-modal" role="dialog" aria-modal="true" aria-labelledby="cancel-title" onClick={e => e.stopPropagation()}>
        <header><div><h3 id="cancel-title">Cancel your {name} plan</h3><small>{ends ? `You keep everything until ${ends}.` : 'You keep access until the end of the period you paid for.'}</small></div>
          <button onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button></header>
        <div className="modal-body">
          <p className="cancel-lead">What’s the main reason? It helps us improve Royaa.</p>
          <div className="reason-list">
            {REASONS.map(([k, label]) => (
              <label key={k} className={reason === k ? 'active' : ''}>
                <input type="radio" name="reason" value={k} checked={reason === k} onChange={() => setReason(k)} />{label}
              </label>
            ))}
          </div>

          {reason === 'too_expensive' && canDowngrade && (
            <div className="save-offer"><Icon name="spark" size={16} />
              <p><b>Keep email and WhatsApp for $9 a month</b><small>Switch to Starter instead. The unused part of this period is credited to your next invoice.</small></p>
              <button className="btn soft" onClick={downgrade} disabled={busy}>Switch to Starter</button></div>
          )}
          {reason === 'ai_quality' && (
            <div className="save-offer"><Icon name="book" size={16} />
              <p><b>Replies improve with your own details</b><small>Add your prices, policies and common questions in Knowledge, and rules in AI configuration. Royaa only answers from what you give it.</small></p>
              <button className="btn soft" onClick={() => { onClose(); onNav('knowledge'); }}>Open Knowledge</button></div>
          )}
          {reason === 'setup_hard' && (
            <div className="save-offer"><Icon name="settings" size={16} />
              <p><b>Connecting usually takes one click</b><small>Use “Continue with Google” or “Continue with Microsoft” in Settings, then upload one file about your business.</small></p>
              <button className="btn soft" onClick={() => { onClose(); onNav('settings'); }}>Open Settings</button></div>
          )}

          <label className="field"><span>Anything else we should know? (optional)</span>
            <textarea value={feedback} onChange={e => setFeedback(e.target.value)} maxLength={2000} placeholder="What would have made Royaa worth keeping?" /></label>
          <p className="cancel-note">After {ends || 'the period ends'} your account moves to the Free plan (50 AI messages a month, email only). Your settings, files and history are kept, and you won’t be charged again.</p>
        </div>
        <footer className="modal-actions">
          <button className="btn primary" onClick={onClose} disabled={busy}>Keep my plan</button>
          <button className="btn danger-soft" onClick={cancel} disabled={busy || !reason}>{busy ? 'Cancelling…' : 'Cancel renewal'}</button>
        </footer>
      </div>
    </div>
  );
}

export default function Billing({ showToast, onNav }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState('');
  const [yearly, setYearly] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const fetchBilling = () => api('/billing').then(d => {
    setData(d); setError('');
    if (d.subscription?.interval === 'year') setYearly(true);
  }).catch(e => setError(e.message));

  useEffect(() => { fetchBilling(); }, []);

  async function choose(plan) {
    const sub = data.subscription || {};
    const interval = yearly ? 'year' : 'month';
    const p = PLANS.find(x => x.id === plan);
    if (sub.provider === 'stripe' && PLANS.find(x => x.id === data.plan)?.monthly > 0) {
      const price = yearly ? `$${p.yearly} a year` : `$${p.monthly} a month`;
      const up = p.monthly > (PLANS.find(x => x.id === data.plan)?.monthly || 0);
      if (!window.confirm(`Switch to ${p.name} for ${price}?\n\n${up ? 'The prorated difference for the rest of this period is charged to your card now.' : 'The unused part of this period is credited to your next invoice.'}`)) return;
    }
    setLoading('stripe-' + plan);
    try {
      const d = await api('/billing/create-stripe-session', { method: 'POST', body: JSON.stringify({ plan, interval }) });
      if (d.checkout_url) { window.location.assign(d.checkout_url); return; }
      showToast(d.message || 'Plan updated.', 'success'); fetchBilling();
    } catch (e) { showToast(e.message, 'error'); }
    setLoading('');
  }

  async function payPaypal(plan) {
    setLoading('paypal-' + plan);
    try {
      const d = await api('/billing/create-paypal-order', { method: 'POST', body: JSON.stringify({ plan }) });
      if (d.approval_url) { window.location.assign(d.approval_url); return; }
      showToast('PayPal did not return an approval link. Please try again.', 'error');
    } catch (e) { showToast('PayPal error: ' + e.message, 'error'); }
    setLoading('');
  }

  async function portal() {
    setLoading('portal');
    try { const d = await api('/billing/portal', { method: 'POST' }); window.location.assign(d.url); }
    catch (e) { showToast(e.message, 'error'); setLoading(''); }
  }

  async function resume() {
    setLoading('resume');
    try { const d = await api('/billing/resume', { method: 'POST' }); showToast(d.message, 'success'); fetchBilling(); }
    catch (e) { showToast(e.message, 'error'); }
    setLoading('');
  }

  if (error && !data) return <main className="page"><div className="empty-state"><span><Icon name="alert" size={30} /></span><h3>Couldn’t load billing</h3><p>{error}</p><button className="btn primary" onClick={fetchBilling}>Try again</button></div></main>;
  if (!data) return <Loader label="Loading billing…" />;

  const sub = data.subscription || {};
  const current = PLANS.find(p => p.id === data.plan);
  const paid = current && current.monthly > 0;
  const unlimited = !data.emails_limit || data.emails_limit >= 999999;
  const usagePct = unlimited ? 5 : Math.min(100, (data.emails_used / data.emails_limit) * 100);
  const remaining = unlimited ? null : Math.max(0, data.emails_limit - data.emails_used);
  const ends = fmtDate(sub.current_period_end);
  const stripeSub = sub.provider === 'stripe' && paid;
  const paypalRenewing = sub.provider === 'paypal' && sub.renews;
  const history = data.payment_history || [];

  let status;
  if (data.plan === 'trial') status = `Free trial: ${data.trial_days_left} day${data.trial_days_left === 1 ? '' : 's'} left. Nothing is charged; afterwards you move to Free unless you choose a plan.`;
  else if (data.plan === 'free') status = 'Free plan: 50 AI messages a month on email. Upgrade any time.';
  else if (sub.provider === 'manual') status = ends ? `Active until ${ends}. Set up by the Royaa team, so it doesn’t renew automatically.` : 'Active. Set up by the Royaa team.';
  else if (sub.cancel_at_period_end) status = `Ends on ${ends}. You won’t be charged again.`;
  else if (sub.provider === 'paypal_once') status = `Paid until ${ends} (one-time PayPal payment). Pay again before then to add another month.`;
  else if (sub.renews) status = `Renews on ${ends}${sub.interval === 'year' ? ' (yearly)' : ''} · ${sub.provider === 'paypal' ? 'PayPal' : 'Card'}`;
  else if (ends) status = `Active until ${ends}.`;
  else status = 'Active.';

  return (
    <main className="page">
      <div className="page-title"><div><h1>Billing</h1><p>Your plan, usage, payments and receipts.</p></div></div>

      {sub.payment_failed && (
        <Alert>Your last payment didn’t go through. {sub.portal ? 'Update your card to keep your plan running.' : 'Please pay again to keep your plan.'}</Alert>
      )}

      <section className="current-plan">
        <div>
          <span className="kicker">CURRENT PLAN</span>
          <h2>{planName(data.plan)} {paid && <b>${sub.interval === 'year' ? `${current.yearly} / year` : `${current.monthly} / month`}</b>}</h2>
          <p>{status}</p>
          <div className="plan-actions">
            {sub.can_resume && <button className="btn light" onClick={resume} disabled={!!loading}>{loading === 'resume' ? 'Resuming…' : 'Resume plan'}</button>}
            {sub.portal && <button className="btn ghost" onClick={portal} disabled={!!loading}><Icon name="card" size={14} /> {loading === 'portal' ? 'Opening…' : 'Payment method & invoices'}</button>}
            {sub.can_cancel && <button className="link-btn" onClick={() => setCancelOpen(true)}>Cancel plan</button>}
          </div>
        </div>
        <div>
          <span>AI messages this month <b>{data.emails_used.toLocaleString()} / {unlimited ? 'Unlimited' : data.emails_limit.toLocaleString()}</b></span>
          <div className="progress"><i style={{ width: `${usagePct}%`, background: usagePct >= 80 ? 'var(--primary)' : undefined }} /></div>
          <small>{remaining !== null ? `${remaining.toLocaleString()} left. Resets on the 1st of the month.${usagePct >= 80 ? ' At the limit, Royaa stops writing replies until then.' : ''}` : 'Unlimited'}</small>
        </div>
      </section>

      <div className="page-subhead" id="plans">
        <h2>{paid ? 'Change plan' : 'Choose a plan'}</h2>
        <p>{stripeSub ? 'Switching takes effect right away and is prorated.' : 'Cards renew automatically and you can cancel any time from this page. PayPal is a one-time payment for one month.'}</p>
        {data.yearly_available && (
          <div className="billing-toggle" role="group" aria-label="Billing period">
            <button className={!yearly ? 'active' : ''} onClick={() => setYearly(false)}>Monthly</button>
            <button className={yearly ? 'active' : ''} onClick={() => setYearly(true)}>Yearly <em>2 months free</em></button>
          </div>
        )}
      </div>
      {paypalRenewing && <Alert type="info">You pay by PayPal subscription. To switch plans, cancel it first, then choose the new plan once it ends.</Alert>}
      <div className="billing-plans">
        {PLANS.map(p => {
          const isCurrent = p.id === data.plan && (!stripeSub || (sub.interval === 'year') === yearly);
          const isFree = p.id === 'free';
          return (
            <article key={p.id} className={isCurrent ? 'current' : p.recommended ? 'popular' : ''}>
              {isCurrent && <b className="plan-label">CURRENT PLAN</b>}
              {!isCurrent && p.recommended && <b className="plan-label">RECOMMENDED</b>}
              <h3>{p.name}</h3>
              <p className="plan-for">{p.for}</p>
              <div className="price">${yearly && !isFree ? Math.round(p.yearly / 12) : p.monthly}<small>{isFree ? ' forever' : ' / month'}</small></div>
              {yearly && !isFree && <small className="billed-note">${p.yearly} billed yearly</small>}
              <ul>{p.features.map(f => <li key={f}><Icon name="check" size={14} />{f}</li>)}</ul>
              {isCurrent ? (
                <button className="btn soft" disabled>Your current plan</button>
              ) : isFree ? (
                <button className="btn soft" disabled>{paid ? 'Cancel your plan to move here' : 'Free forever'}</button>
              ) : (
                <>
                  <button className={`btn ${p.recommended ? 'primary' : 'soft'}`} onClick={() => choose(p.id)} disabled={!!loading || paypalRenewing}>
                    <Icon name="card" size={14} /> {loading === 'stripe-' + p.id ? 'Working…' : stripeSub ? `Switch to ${p.name}` : 'Pay by card'}
                  </button>
                  {!yearly && !stripeSub && <button className="paypal" onClick={() => payPaypal(p.id)} disabled={!!loading || paypalRenewing}>
                    {loading === 'paypal-' + p.id ? 'Redirecting to PayPal…' : 'Pay with PayPal (1 month)'}
                  </button>}
                </>
              )}
            </article>
          );
        })}
      </div>
      <p className="pricing-note">Prices in US dollars. Secure card payments by Stripe.{sub.portal ? ' Download invoices from “Payment method & invoices”.' : ''}</p>

      <section className="payment-history card">
        <div className="card-head"><div><h3>Payment history</h3><p>Every payment on this account.</p></div></div>
        {history.length === 0 ? (
          <div className="muted-empty" style={{ paddingBottom: 20 }}><b>No payments yet</b>Your receipts will appear here.</div>
        ) : history.map((p, i) => (
          <div className="payment-row" key={i}>
            <span>{fmtDate(p.paid_at)}</span>
            <b>{planName(p.plan)} plan</b>
            <span>${Number(p.amount).toFixed(2)}</span>
            <span>{METHOD[p.method] || p.method}</span>
            <Status code={p.status === 'completed' ? 'completed' : 'pending'}>{p.status === 'completed' ? 'Paid' : p.status}</Status>
            <span />
          </div>
        ))}
      </section>

      {cancelOpen && <CancelModal data={data} onClose={() => setCancelOpen(false)} onDone={() => { setCancelOpen(false); fetchBilling(); }} onNav={onNav} showToast={showToast} />}
    </main>
  );
}
