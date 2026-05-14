// src/App.jsx — Main app shell with routing
import { useState, useEffect, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import Toast from './components/Toast';
import Dashboard from './pages/Dashboard';
import Inbox from './pages/Inbox';
import Knowledge from './pages/Knowledge';
import Settings from './pages/Settings';
import Billing from './pages/Billing';
import Notifications from './pages/Notifications';
import Landing from './pages/Landing';
import Onboarding from './pages/Onboarding';
import Admin from './pages/Admin';
import { getToken, getCompany, api } from './api';

export default function App() {
  // ── Admin panel: if URL starts with /admin, render admin panel ──
  if (window.location.pathname.startsWith('/admin')) {
    return <Admin />;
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
    <>
      <Landing onLogin={handleLogin} />
      {toast && <Toast key={toast.key} msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
    </>
  );

  // ── Onboarding wizard (new users) ──
  if (needsOnboard) return (
    <>
      <Onboarding company={company} onDone={handleOnboardingDone} />
      {toast && <Toast key={toast.key} msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
    </>
  );

  const pageProps = { showToast };

  return (
    <div className="app-shell">
      <Sidebar page={page} onNav={setPage} />

      <div className="main">
        {/* Topbar */}
        <div className="topbar">
          <div style={{ fontWeight:800, fontSize:'1rem', color:'#7C3AED', letterSpacing:'-.01em' }}>✦ Royaa</div>
          <div className="notif-btn" onClick={() => setPage('notifications')} title="Notifications">
            🔔
            {unread > 0 && <span className="notif-dot" />}
          </div>
        </div>

        {page === 'dashboard'     && <Dashboard     key="dashboard"     {...pageProps} />}
        {page === 'inbox'         && <Inbox         key="inbox"         {...pageProps} />}
        {page === 'knowledge'     && <Knowledge     key="knowledge"     {...pageProps} />}
        {page === 'settings'      && <Settings      key="settings"      {...pageProps} />}
        {page === 'billing'       && <Billing       key="billing"       {...pageProps} />}
        {page === 'notifications' && <Notifications key="notifications" notifications={notifications} onRefresh={loadNotifications} />}
      </div>

      {toast && <Toast key={toast.key} msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
