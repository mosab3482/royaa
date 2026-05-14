// src/pages/Billing.jsx
import { useEffect, useState } from 'react';
import { api } from '../api';

const PLANS = [
  {
    id: 'trial', icon: '🆓', name: 'Free Trial', price: '$0', period: '/14 days',
    features: ['100 emails / month', '1 knowledge file', 'AI auto-replies', 'Email dashboard', '❌ Priority support', '❌ Analytics'],
  },
  {
    id: 'basic', icon: '⚡', name: 'Basic', price: '$29', period: '/month',
    features: ['500 emails / month', '10 knowledge files', 'AI auto-replies', 'Email dashboard', 'Priority support', 'Analytics'],
  },
  {
    id: 'pro', icon: '🚀', name: 'Pro', price: '$79', period: '/month', popular: true,
    features: ['Unlimited emails', 'Unlimited knowledge files', 'AI auto-replies', 'Email dashboard', '24/7 Priority support', 'Advanced analytics'],
  },
];

export default function Billing({ showToast }) {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState('');

  const fetchBilling = () => api('/billing').then(setData).catch(() => {});

  useEffect(() => {
    fetchBilling();

    const params    = new URLSearchParams(window.location.search);
    const payment   = params.get('payment');
    const plan      = params.get('plan');
    const sessionId = params.get('session_id');
    // PayPal redirect-back appends ?token=ORDER_ID&PayerID=... to the return_url
    const paypalToken = params.get('token');

    if (!payment) return;
    window.history.replaceState({}, '', window.location.pathname);

    if (payment === 'cancelled') {
      showToast('Payment cancelled. No charges were made.', 'error');
      return;
    }

    // ── Stripe ────────────────────────────────────────────────────────────────
    if (payment === 'stripe_success' && sessionId && plan) {
      api('/billing/confirm-stripe-payment', {
        method: 'POST',
        body: JSON.stringify({ session_id: sessionId, plan }),
      })
        .then(r  => { showToast(r.message || '✅ Stripe subscription activated!', 'success'); fetchBilling(); })
        .catch(e => showToast('Stripe confirmation failed: ' + e.message, 'error'));
      return;
    }

    // ── PayPal redirect-back ──────────────────────────────────────────────────
    if (payment === 'paypal_success' && plan) {
      const orderId = paypalToken; // PayPal appends ?token=ORDER_ID to return_url
      if (!orderId) {
        showToast('PayPal returned without an order token. Please try again.', 'error');
        return;
      }
      api('/billing/capture-paypal-order', {
        method: 'POST',
        body: JSON.stringify({ order_id: orderId, plan }),
      })
        .then(r  => { showToast(r.message || '✅ PayPal payment confirmed!', 'success'); fetchBilling(); })
        .catch(e => showToast('PayPal confirmation failed: ' + e.message, 'error'));
    }
  }, []);

  // ── Stripe checkout ─────────────────────────────────────────────────────────
  async function payStripe(plan) {
    setLoading('stripe-' + plan);
    try {
      const d = await api('/billing/create-stripe-session', {
        method: 'POST',
        body: JSON.stringify({ plan }),
      });
      if (d.checkout_url) window.location.href = d.checkout_url;
      else showToast('Could not create Stripe session.', 'error');
    } catch (e) {
      showToast('Stripe error: ' + e.message, 'error');
    } finally { setLoading(''); }
  }

  // ── PayPal redirect checkout ─────────────────────────────────────────────────
  async function payPaypal(plan) {
    setLoading('paypal-' + plan);
    try {
      const d = await api('/billing/create-paypal-order', {
        method: 'POST',
        body: JSON.stringify({ plan }),
      });
      if (d.approval_url) {
        // Full-page redirect to PayPal standard checkout (no subscription/billing-agreement)
        window.location.href = d.approval_url;
      } else {
        showToast('PayPal did not return an approval URL. Check PayPal configuration.', 'error');
      }
    } catch (e) {
      showToast('PayPal error: ' + e.message, 'error');
    } finally { setLoading(''); }
  }

  if (!data) return <div style={{ padding: '2rem', color: 'var(--sub)' }}>Loading billing…</div>;

  const usagePct = Math.min(100, (data.emails_used / data.emails_limit) * 100);
  const renewal  = data.auto_renewal?.active
    ? `✅ Active (${data.auto_renewal.provider === 'paypal' ? 'PayPal' : 'Stripe'})`
    : data.plan === 'trial' ? 'Not active' : '✅ Active';

  return (
    <div className="page-content">
      <h2 className="page-title">Billing &amp; Subscription</h2>

      {/* Current usage */}
      <div className="card" style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '2rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.5rem' }}>
            <span style={{ fontWeight: 700 }}>
              Current Plan: <span style={{ color: 'var(--p)', textTransform: 'uppercase' }}>{data.plan}</span>
            </span>
            {data.trial_days_left !== null && (
              <span style={{ color: 'var(--orange)', fontWeight: 600, fontSize: '.85rem' }}>
                ⏳ {data.trial_days_left} days left
              </span>
            )}
          </div>
          <div style={{ fontSize: '.85rem', color: 'var(--sub)', marginBottom: '.5rem' }}>
            Emails used this month: <strong>{data.emails_used} / {data.emails_limit}</strong>
          </div>
          <div className="usage-bar"><div className="usage-fill" style={{ width: usagePct + '%' }} /></div>
        </div>
        <div style={{ textAlign: 'center', padding: '1rem 2rem', background: '#F8FAFC', borderRadius: 12 }}>
          <div style={{ fontSize: '.75rem', color: 'var(--sub)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: '.3rem' }}>Auto-Renewal</div>
          <div style={{ fontWeight: 700, fontSize: '.9rem', color: renewal.startsWith('✅') ? 'var(--green)' : 'var(--sub)' }}>
            {renewal}
          </div>
        </div>
      </div>

      {/* Plan cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '1.5rem', marginBottom: '2rem' }}>
        {PLANS.map(plan => {
          const isCurrent       = plan.id === data.plan;
          const isLoadingStripe = loading === 'stripe-' + plan.id;
          const isLoadingPaypal = loading === 'paypal-' + plan.id;
          return (
            <div key={plan.id} className={`plan-card ${plan.popular ? 'featured' : ''} ${isCurrent ? 'current' : ''}`}>
              {isCurrent && <div className="plan-badge current">✓ Current Plan</div>}
              {plan.popular && !isCurrent && <div className="plan-badge popular">🌟 Most Popular</div>}
              <div style={{ fontSize: '2.2rem' }}>{plan.icon}</div>
              <div className="plan-name">{plan.name}</div>
              <div className="plan-price">{plan.price}<span>{plan.period}</span></div>
              <ul className="plan-features">
                {plan.features.map(f => <li key={f}>{f.startsWith('❌') ? f : '✅ ' + f}</li>)}
              </ul>

              {!isCurrent && plan.id !== 'trial' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
                  {/* Stripe */}
                  <button
                    className="btn btn-primary"
                    style={{ width: '100%', opacity: isLoadingStripe ? .6 : 1 }}
                    onClick={() => payStripe(plan.id)}
                    disabled={!!loading}
                  >
                    {isLoadingStripe ? '⏳ Redirecting…' : `💳 Pay by Card — ${plan.price}/mo`}
                  </button>

                  {/* PayPal */}
                  <button
                    className="btn-paypal"
                    onClick={() => payPaypal(plan.id)}
                    disabled={!!loading}
                    style={{ opacity: isLoadingPaypal ? .6 : 1 }}
                  >
                    <img
                      src="https://www.paypalobjects.com/webstatic/mktg/logo/pp_cc_mark_37x23.jpg"
                      height={16} alt="PayPal"
                    />
                    {isLoadingPaypal ? '⏳ Redirecting to PayPal…' : 'Pay with PayPal'}
                  </button>
                </div>
              )}

              {isCurrent  && <button className="btn btn-outline" disabled style={{ opacity: .45 }}>✓ Active Plan</button>}
              {!isCurrent && plan.id === 'trial' && <button className="btn btn-outline" disabled style={{ opacity: .45 }}>Free</button>}
            </div>
          );
        })}
      </div>

      <div style={{ textAlign: 'center', marginBottom: '2rem', fontSize: '.82rem', color: 'var(--sub)' }}>
        💳 Card payments via <strong>Stripe</strong> — auto-renews monthly &nbsp;|&nbsp;
        🔵 <strong>PayPal</strong> secure checkout &nbsp;|&nbsp; 🔒 Fully encrypted
      </div>

      {/* Payment history */}
      <div className="card">
        <h3 style={{ marginBottom: '1rem' }}>Payment History</h3>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Method</th><th>Status</th></tr></thead>
            <tbody>
              {data.payment_history?.length === 0 ? (
                <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--sub)', padding: '2rem' }}>No payments yet</td></tr>
              ) : data.payment_history?.map((p, i) => (
                <tr key={i}>
                  <td>{p.paid_at?.slice(0, 10)}</td>
                  <td style={{ textTransform: 'capitalize' }}>{p.plan}</td>
                  <td><strong>${p.amount}</strong></td>
                  <td>{({ stripe: '💳', paypal: '🔵', paypal_subscription: '🔵', card: '💳' })[p.method] || '💰'} {p.method}</td>
                  <td><span className={`badge badge-${p.status === 'completed' ? 'green' : 'orange'}`}>{p.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
