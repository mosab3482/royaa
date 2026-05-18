// src/App.jsx — Main app shell with routing
import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import Sidebar from './components/Sidebar';
import Toast from './components/Toast';

// ── Lazy-load all pages (loaded only when first visited) ──────────────────────
const Dashboard     = lazy(() => import('./pages/Dashboard'));
const Inbox         = lazy(() => import('./pages/Inbox'));
const Knowledge     = lazy(() => import('./pages/Knowledge'));
const Settings      = lazy(() => import('./pages/Settings'));
const Billing       = lazy(() => import('./pages/Billing'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Landing       = lazy(() => import('./pages/Landing'));
const Onboarding    = lazy(() => import('./pages/Onboarding'));
const Admin         = lazy(() => import('./pages/Admin'));
import { getToken, getCompany, api } from './api';

const PAGE_NAMES = {
  dashboard:     '📊 Dashboard',
  inbox:         '📥 Inbox',
  knowledge:     '📚 Knowledge Base',
  settings:      '⚙️ Settings',
  billing:       '💳 Billing',
  notifications: '🔔 Notifications',
};

// ── Minimal full-screen loader shown while a lazy chunk loads ─────────────────
function PageLoader() {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      minHeight: '100vh', background: '#0D0E21',
    }}>
      <div style={{
        width: 40, height: 40, borderRadius: '50%',
        border: '3px solid rgba(124,58,237,.2)',
        borderTopColor: '#7C3AED',
        animation: 'spin 0.7s linear infinite',
      }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export default function App() {
  // ── Admin panel: if URL starts with /admin, render admin panel ──
  if (window.location.pathname.startsWith('/admin')) {
    return <Suspense fallback={<PageLoader />}><Admin /></Suspense>;
  }

  const [page,          setPage]          = useState('dashboard');

  const [toast,         setToast]         = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unread,        setUnread]        = useState(0);
  const [authed,        setAuthed]        = useState(false);
  const [needsOnboard,  setNeedsOnboard]  = useState(false);
  const [company,       setCompany]       = useState(null);

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type, key: Date.now() });
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    // ── Handle Google/Microsoft social login redirect ──
    const socialToken = params.get('social_token');
    if (socialToken) {
      const socialEmail = params.get('social_email') || '';
      const socialName  = params.get('social_name')  || '';
      const needOnboard = params.get('onboarding') === '1';
      const co = { name: socialName, email: socialEmail, onboarding_complete: !needOnboard };
      localStorage.setItem('token', socialToken);
      localStorage.setItem('company', JSON.stringify(co));
      history.replaceState(null, '', '/');
      setCompany(co);
      setAuthed(true);
      if (needOnboard) { setNeedsOnboard(true); return; }
      handleRedirects(params);
      startNotifications();
      return;
    }

    const token = getToken();
    if (!token) { setAuthed(false); return; }

    const c = getCompany();
    setCompany(c);
    setAuthed(true);

    if (!c?.onboarding_complete) { setNeedsOnboard(true); return; }

    handleRedirects(params);
    startNotifications();
  }, []);

  function startNotifications() {
    loadNotifications();
    const iv = setInterval(loadNotifications, 30000);
    return () => clearInterval(iv);
  }

  function handleRedirects(params) {
    params = params || new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    const oauth   = params.get('oauth');

    if (payment) {
      history.replaceState(null, '', '/');
      if (payment === 'stripe_success') {
        const sessionId = params.get('session_id');
        const plan = params.get('plan');
        api('/billing/confirm-stripe-payment', { method:'POST', body: JSON.stringify({ session_id: sessionId, plan }) })
          .then(d => showToast(d.message || 'Payment confirmed!', 'success'))
          .catch(e => showToast('Confirmation failed: ' + e.message, 'error'));
        setPage('billing');
      } else if (payment === 'paypal_success') {
        const orderId = params.get('token');
        const plan    = params.get('plan');
        api('/billing/capture-paypal-order', { method:'POST', body: JSON.stringify({ order_id: orderId, plan }) })
          .then(d => showToast(d.message, 'success'))
          .catch(e => showToast('PayPal failed: ' + e.message, 'error'));
        setPage('billing');
      } else if (payment === 'cancelled') {
        showToast('Payment was cancelled.', 'error');
      }
    }
    if (oauth) {
      history.replaceState(null, '', '/');
      if (oauth === 'success') {
        showToast(`✅ ${params.get('provider')} connected! Email: ${params.get('email')}`, 'success');
        setPage('settings');
      } else {
        showToast('OAuth failed: ' + (params.get('reason') || 'unknown'), 'error');
      }
    }
  }

  async function loadNotifications() {
    try {
      const d = await api('/notifications');
      setNotifications(d.notifications || []);
      setUnread(d.unread_count || 0);
    } catch { /* ignore */ }
  }

  function handleLogin() {
    const token = getToken();
    if (!token) return;
    const c = getCompany();
    setCompany(c);
    setAuthed(true);
    if (!c?.onboarding_complete) { setNeedsOnboard(true); return; }
    startNotifications();
  }

  function handleOnboardingDone() {
    const c = getCompany();
    if (c) {
      c.onboarding_complete = true;
      localStorage.setItem('company', JSON.stringify(c));
      setCompany(c);
    }
    setNeedsOnboard(false);
    startNotifications();
    setPage('dashboard');
  }

  // ── Unauthenticated ──
  if (!authed) return (
    <Suspense fallback={<PageLoader />}>
      <Landing onLogin={handleLogin} />
      {toast && <Toast key={toast.key} msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
    </Suspense>
  );

  // ── Onboarding wizard (new users) ──
  if (needsOnboard) return (
    <Suspense fallback={<PageLoader />}>
      <Onboarding company={company} onDone={handleOnboardingDone} />
      {toast && <Toast key={toast.key} msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
    </Suspense>
  );

  const pageProps = { showToast, onNav: setPage };

  return (
    <div className="app-shell">
      <Sidebar page={page} onNav={setPage} />

      <div className="main">
        {/* Topbar */}
        <div className="topbar">
          <div className="topbar-left">
            <div className="topbar-logo" style={{ display:'flex', alignItems:'center', gap:'.45rem' }}>
              <img src="/royaa_logo.png" alt="Royaa" style={{ width:28, height:28, borderRadius:7, objectFit:'cover' }} />
              <span>Royaa</span>
            </div>
            <span className="mobile-page-name">{PAGE_NAMES[page] || 'Royaa'}</span>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:'1rem' }}>
            {company?.name && (
              <span className="topbar-company">{company.name}</span>
            )}
            <div className="notif-btn" onClick={() => setPage('notifications')} title="Notifications">
              🔔
              {unread > 0 && <span className="notif-dot" />}
            </div>
          </div>
        </div>

        <Suspense fallback={<PageLoader />}>
          {page === 'dashboard'     && <Dashboard     key="dashboard"     {...pageProps} />}
          {page === 'inbox'         && <Inbox         key="inbox"         {...pageProps} />}
          {page === 'knowledge'     && <Knowledge     key="knowledge"     {...pageProps} />}
          {page === 'settings'      && <Settings      key="settings"      {...pageProps} />}
          {page === 'billing'       && <Billing       key="billing"       {...pageProps} />}
          {page === 'notifications' && <Notifications key="notifications" notifications={notifications} onRefresh={loadNotifications} />}
        </Suspense>
      </div>

      {toast && <Toast key={toast.key} msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
