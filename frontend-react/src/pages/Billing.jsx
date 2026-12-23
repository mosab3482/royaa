// src/pages/Billing.jsx — plan, usage, checkout and history (Royaa redesign)
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon, Status, Loader } from '../components/ui';

const PLANS = [
  { id: 'free',     name: 'Free',     price: '$0',  features: ['50 emails / month', '1 knowledge file', 'Email support'] },
  { id: 'starter',  name: 'Starter',  price: '$19', features: ['300 emails / month', '5 knowledge files', 'WhatsApp included', 'Analytics & priority support'] },
  { id: 'growth',   name: 'Growth',   price: '$49', features: ['2,000 emails / month', 'Unlimited files', 'WhatsApp included', 'Custom AI instructions'], popular: true },
  { id: 'business', name: 'Business', price: '$99', features: ['Unlimited emails', 'Multi-user & API', 'WhatsApp included', 'Dedicated support & SLA'] },
];

const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '');

export default function Billing({ showToast }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState('');

  const fetchBilling = () => api('/billing').then(d => { setData(d); setError(''); }).catch(e => setError(e.message));

  useEffect(() => {
    fetchBilling();

    const params    = new URLSearchParams(window.location.search);
    const payment   = params.get('payment');
    const plan      = params.get('plan');
    const sessionId = params.get('session_id');
    const paypalToken = params.get('token');   // PayPal appends ?token=ORDER_ID to return_url

    if (!payment) return;
    window.history.replaceState({}, '', window.location.pathname);

    if (payment === 'cancelled') { showToast('Payment cancelled. No charges were made.', 'error'); return; }

    if (payment === 'stripe_success' && sessionId && plan) {
      api('/billing/confirm-stripe-payment', { method: 'POST', body: JSON.stringify({ session_id: sessionId, plan }) })
        .then(r => { showToast(r.message || 'Stripe subscription activated!', 'success'); fetchBilling(); })
        .catch(e => showToast('Stripe confirmation failed: ' + e.message, 'error'));
      return;
    }

    if (payment === 'paypal_success' && plan) {
      if (!paypalToken) { showToast('PayPal returned without an order token. Please try again.', 'error'); return; }
      api('/billing/capture-paypal-order', { method: 'POST', body: JSON.stringify({ order_id: paypalToken, plan }) })
        .then(r => { showToast(r.message || 'PayPal payment confirmed!', 'success'); fetchBilling(); })
        .catch(e => showToast('PayPal confirmation failed: ' + e.message, 'error'));
    }
  }, []);

  async function payStripe(plan) {
    setLoading('stripe-' + plan);
    try {
      const d = await api('/billing/create-stripe-session', { method: 'POST', body: JSON.stringify({ plan }) });
      if (d.checkout_url) window.location.href = d.checkout_url;
      else showToast('Could not create Stripe session.', 'error');
    } catch (e) { showToast('Stripe error: ' + e.message, 'error'); }
    finally { setLoading(''); }
  }

  async function payPaypal(plan) {
    setLoading('paypal-' + plan);
    try {
      const d = await api('/billing/create-paypal-order', { method: 'POST', body: JSON.stringify({ plan }) });
      if (d.approval_url) window.location.href = d.approval_url;
      else showToast('PayPal did not return an approval URL. Check PayPal configuration.', 'error');
    } catch (e) { showToast('PayPal error: ' + e.message, 'error'); }
    finally { setLoading(''); }
  }

  if (error && !data) return <main className="page"><div className="empty-state"><span><Icon name="alert" size={30} /></span><h3>Couldn’t load billing</h3><p>{error}</p><button className="btn primary" onClick={fetchBilling}>Try again</button></div></main>;
  if (!data) return <Loader label="Loading billing…" />;

  const current = PLANS.find(p => p.id === data.plan);
  const unlimited = !data.emails_limit || data.emails_limit >= 999999;
  const usagePct = unlimited ? 5 : Math.min(100, (data.emails_used / data.emails_limit) * 100);
  const remaining = unlimited ? null : Math.max(0, data.emails_limit - data.emails_used);
  const renewal = data.auto_renewal?.active
    ? `Auto-renewal active (${data.auto_renewal.provider === 'paypal' ? 'PayPal' : 'Stripe'})`
    : data.plan === 'trial' ? 'No subscription yet' : 'Auto-renewal active';
  const history = data.payment_history || [];

  return (
    <main className="page">
      <div className="page-title"><div><h1>Billing</h1><p>Manage your plan, usage and payment history.</p></div></div>

      <section className="current-plan">
        <div>
          <span className="kicker">CURRENT PLAN</span>
          <h2>{current?.name || cap(data.plan)} {current && current.id !== 'free' && <b>{current.price} / month</b>}</h2>
          <p>{data.trial_days_left !== null && data.trial_days_left !== undefined
            ? `Your free trial ends in ${data.trial_days_left} day${data.trial_days_left === 1 ? '' : 's'}. You won’t be charged until you choose a plan.`
            : renewal}</p>
        </div>
        <div>
          <span>Emails used <b>{data.emails_used} / {unlimited ? 'Unlimited' : data.emails_limit}</b></span>
          <div className="progress"><i style={{ width: `${usagePct}%` }} /></div>
          <small>{remaining !== null ? `${remaining} emails remaining this month` : 'Unlimited emails'}</small>
        </div>
        <a className="btn dark" href="#plans" onClick={e => { e.preventDefault(); document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth' }); }}>Manage plan</a>
      </section>

      <div className="page-subhead" id="plans"><h2>Choose the plan that fits</h2><p>Upgrade or downgrade at any time. Card payments via Stripe auto-renew monthly; PayPal is a secure one-time checkout.</p></div>
      <div className="billing-plans">
        {PLANS.map(p => {
          const isCurrent = p.id === data.plan;
          const isFree = p.id === 'free';
          return (
            <article key={p.id} className={isCurrent ? 'current' : p.popular ? 'popular' : ''}>
              {isCurrent && <b className="plan-label">CURRENT PLAN</b>}
              {!isCurrent && p.popular && <b className="plan-label">MOST POPULAR</b>}
              <h3>{p.name}</h3>
              <div className="price">{p.price}<small>{isFree ? ' forever' : ' / month'}</small></div>
              <ul>{p.features.map(f => <li key={f}><Icon name="check" size={14} />{f}</li>)}</ul>
              {isCurrent ? (
                <button className="btn soft" disabled>Your current plan</button>
              ) : isFree ? (
                <button className="btn soft" disabled>Free forever</button>
              ) : (
                <>
                  <button className={`btn ${p.popular ? 'primary' : 'soft'}`} onClick={() => payStripe(p.id)} disabled={!!loading}>
                    <Icon name="card" size={14} /> {loading === 'stripe-' + p.id ? 'Redirecting…' : 'Pay by card'}
                  </button>
                  <button className="paypal" onClick={() => payPaypal(p.id)} disabled={!!loading}>
                    {loading === 'paypal-' + p.id ? 'Redirecting to PayPal…' : 'Pay with PayPal'}
                  </button>
                </>
              )}
            </article>
          );
        })}
      </div>

      <section className="payment-history card">
        <div className="card-head"><div><h3>Payment history</h3><p>Your invoices and receipts.</p></div></div>
        {history.length === 0 ? (
          <div className="muted-empty" style={{ paddingBottom: 20 }}><b>No payments yet</b>Your receipts will appear here.</div>
        ) : history.map((p, i) => (
          <div className="payment-row" key={i}>
            <span>{p.paid_at?.slice(0, 10)}</span>
            <b>{cap(p.plan)} plan</b>
            <span>${Number(p.amount).toFixed(2)}</span>
            <span>{cap(p.method)}</span>
            <Status code={p.status === 'completed' ? 'completed' : 'pending'}>{cap(p.status)}</Status>
            <span />
          </div>
        ))}
      </section>
    </main>
  );
}
