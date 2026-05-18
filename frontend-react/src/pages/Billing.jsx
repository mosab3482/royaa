// src/pages/Billing.jsx
import { useEffect, useState } from 'react';
import { api } from '../api';

const PLANS = [
  {
    id: 'free',
    icon: '🆓',
    name: 'Free',
    price: '$0',
    period: 'forever',
    desc: 'Perfect to try Royaa risk-free',
    features: ['50 emails / month', 'AI auto-replies', 'Live inbox dashboard', '1 knowledge file', 'Email support'],
    locked: ['WhatsApp AI Auto-Reply', 'Advanced analytics', 'Priority support'],
  },
  {
    id: 'starter',
    icon: '⚡',
    name: 'Starter',
    price: '$19',
    period: '/month',
    desc: 'For small teams handling daily support',
    features: ['300 emails / month', 'AI auto-replies', 'Full inbox dashboard', '5 knowledge files', 'Priority support', 'Analytics', 'WhatsApp AI Auto-Reply ✅'],
    whatsappAI: true,
  },
  {
    id: 'growth',
    icon: '🚀',
    name: 'Growth',
    price: '$49',
    period: '/month',
    popular: true,
    desc: 'The smart choice for growing businesses',
    features: ['2,000 emails / month', 'AI auto-replies', 'Full inbox + analytics', 'Unlimited knowledge files', '24/7 priority support', 'Custom AI instructions', 'Reply language control', 'WhatsApp AI Auto-Reply ✅'],
    whatsappAI: true,
  },
  {
    id: 'business',
    icon: '🏢',
    name: 'Business',
    price: '$99',
    period: '/month',
    desc: 'For teams that need full control',
    features: ['Unlimited emails', 'Everything in Growth', 'Multi-user access', 'API access', 'Dedicated support', 'SLA guarantee', 'WhatsApp AI Auto-Reply ✅'],
    whatsappAI: true,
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

      {/* WhatsApp AI Upsell Banner — shown only to free plan users */}
      {(data.plan === 'free' || data.plan === 'trial') && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(37,211,102,.12) 0%, rgba(18,140,126,.08) 100%)',
          border: '1px solid rgba(37,211,102,.3)',
          borderRadius: 16,
          padding: '1.4rem 1.8rem',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1.5rem',
          flexWrap: 'wrap',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ width: 52, height: 52, minWidth: 52, borderRadius: 14, background: '#25D366', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.6rem', boxShadow: '0 4px 16px rgba(37,211,102,.35)' }}>💬</div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text)', marginBottom: '.25rem' }}>
                🚀 WhatsApp AI Auto-Reply — <span style={{ color: '#34D399' }}>Unlock on Starter+</span>
              </div>
              <div style={{ fontSize: '.84rem', color: 'var(--sub)', lineHeight: 1.6 }}>
                Reply to WhatsApp customer messages <strong>automatically</strong>, 24/7 — in Arabic, English, or French.
                Businesses using WhatsApp AI see <strong style={{ color: '#34D399' }}>3× faster response rates</strong>.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '.5rem', flexShrink: 0 }}>
            <div style={{ fontSize: '.75rem', color: '#34D399', fontWeight: 700, textAlign: 'center' }}>Starting at $19/mo</div>
            <button
              className="btn btn-primary"
              style={{ background: 'linear-gradient(135deg, #25D366, #128C7E)', boxShadow: '0 4px 16px rgba(37,211,102,.35)', whiteSpace: 'nowrap', padding: '.65rem 1.4rem' }}
              onClick={() => document.getElementById('plan-starter')?.scrollIntoView({ behavior: 'smooth' })}
            >
              💬 Get WhatsApp AI
            </button>
          </div>
        </div>
      )}

      {/* Plan cards */}
      <div className="plans-grid">
        {PLANS.map(plan => {
          const isCurrent       = plan.id === data.plan;
          const isLoadingStripe = loading === 'stripe-' + plan.id;
          const isLoadingPaypal = loading === 'paypal-' + plan.id;
          const isFree          = plan.id === 'free';
          return (
            <div key={plan.id} id={`plan-${plan.id}`} className={`plan-card ${plan.popular ? 'featured' : ''} ${isCurrent ? 'current' : ''}`}>
              {isCurrent && <div className="plan-badge current">✓ Current Plan</div>}
              {plan.popular && !isCurrent && <div className="plan-badge popular">🌟 Most Popular</div>}
              <div style={{ fontSize: '2rem' }}>{plan.icon}</div>
              <div className="plan-name">{plan.name}</div>
              {plan.desc && <div style={{ fontSize: '.78rem', color: 'var(--sub)', marginTop: '-.3rem' }}>{plan.desc}</div>}
              <div className="plan-price">{plan.price}<span>{plan.period}</span></div>
              <ul className="plan-features">
                {plan.features.map(f => <li key={f} style={{ display:'flex', gap:'.4rem', alignItems:'flex-start' }}><span style={{ color:'var(--green)', flexShrink:0 }}>✓</span>{f}</li>)}
                {plan.locked?.map(f => <li key={f} style={{ display:'flex', gap:'.4rem', alignItems:'flex-start', opacity:.45 }}><span style={{ color:'var(--sub)', flexShrink:0 }}>🔒</span><span style={{ textDecoration:'line-through', color:'var(--sub)' }}>{f}</span></li>)}
              </ul>

              {plan.whatsappAI && !isCurrent && (
                <div style={{ background: 'rgba(37,211,102,.08)', border: '1px solid rgba(37,211,102,.2)', borderRadius: 8, padding: '.5rem .8rem', marginBottom: '.6rem', fontSize: '.78rem', color: '#34D399', fontWeight: 600 }}>
                  💬 Includes WhatsApp AI Auto-Reply
                </div>
              )}

              {!isCurrent && !isFree && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
                  <button className="btn btn-primary" style={{ width: '100%', opacity: isLoadingStripe ? .6 : 1 }} onClick={() => payStripe(plan.id)} disabled={!!loading}>
                    {isLoadingStripe ? '⏳ Redirecting…' : `💳 Pay by Card — ${plan.price}/mo`}
                  </button>
                  <button className="btn-paypal" onClick={() => payPaypal(plan.id)} disabled={!!loading} style={{ opacity: isLoadingPaypal ? .6 : 1 }}>
                    <img src="https://www.paypalobjects.com/webstatic/mktg/logo/pp_cc_mark_37x23.jpg" height={16} alt="PayPal" />
                    {isLoadingPaypal ? '⏳ Redirecting to PayPal…' : 'Pay with PayPal'}
                  </button>
                </div>
              )}

              {isCurrent && <button className="btn btn-outline" disabled style={{ opacity: .45 }}>✓ Active Plan</button>}
              {!isCurrent && isFree && <button className="btn btn-outline" disabled style={{ opacity: .45 }}>Free Forever</button>}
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
