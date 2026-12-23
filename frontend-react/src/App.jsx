// src/App.jsx — Main app shell with routing
import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import Sidebar from './components/Sidebar';
import Toast from './components/Toast';
import { Icon, Loader } from './components/ui';
import { NAV, initials } from './lib/shared';
import { getToken, getCompany, api, logout } from './api';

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

const PageLoader = () => <Loader full />;

export default function App() {
  // ── Admin panel: if URL starts with /admin, render admin panel ──
  if (window.location.pathname.startsWith('/admin')) {
    return <Suspense fallback={<PageLoader />}><Admin /></Suspense>;
  }
  return <MainApp />;
}

function MainApp() {
  const [page,          setPage]          = useState('dashboard');
  const [toast,         setToast]         = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unread,        setUnread]        = useState(0);
  const [authed,        setAuthed]        = useState(false);
  const [needsOnboard,  setNeedsOnboard]  = useState(false);
  const [company,       setCompany]       = useState(null);
  const [menuOpen,      setMenuOpen]      = useState(false);

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type, key: Date.now() });
  }, []);

  const nav = useCallback((p) => {
    setPage(p); setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
      return startNotifications();
    }

    const token = getToken();
    if (!token) { setAuthed(false); return; }

    const c = getCompany();
    setCompany(c);
    setAuthed(true);

    if (!c?.onboarding_complete) { setNeedsOnboard(true); return; }

    handleRedirects(params);
    return startNotifications();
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
        showToast(`${params.get('provider')} connected! Email: ${params.get('email')}`, 'success');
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

  const toastEl = toast && <Toast key={toast.key} msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />;

  // ── Unauthenticated ──
  if (!authed) return (
    <Suspense fallback={<PageLoader />}>
      <Landing onLogin={handleLogin} />
      {toastEl}
    </Suspense>
  );

  // ── Onboarding wizard (new users) ──
  if (needsOnboard) return (
    <Suspense fallback={<PageLoader />}>
      <Onboarding company={company} onDone={handleOnboardingDone} />
      {toastEl}
    </Suspense>
  );

  const pageProps = { showToast, onNav: nav, company };
  const title = NAV.find(n => n[0] === page)?.[2] || 'Dashboard';

  return (
    <div className="app-shell">
      <Sidebar page={page} onNav={nav} unread={unread} />

      <div className="app-main">
        <header className="topbar">
          <div>
            <button className="mobile-menu" onClick={() => setMenuOpen(o => !o)} aria-label="Menu"><Icon name="menu" /></button>
            <h2>{title}</h2>
          </div>
          <div className="top-actions">
            <span className="active-dot" />
            <small>AI is active</small>
            <button onClick={() => nav('notifications')} aria-label="Notifications">
              <Icon name="bell" />{unread > 0 && <i />}
            </button>
            <span className="avatar">{initials(company?.name || 'Royaa')}</span>
          </div>
        </header>

        <Suspense fallback={<Loader />}>
          {page === 'dashboard'     && <Dashboard     key="dashboard"     {...pageProps} />}
          {page === 'inbox'         && <Inbox         key="inbox"         {...pageProps} />}
          {page === 'knowledge'     && <Knowledge     key="knowledge"     {...pageProps} />}
          {page === 'settings'      && <Settings      key="settings"      {...pageProps} />}
          {page === 'billing'       && <Billing       key="billing"       {...pageProps} />}
          {page === 'notifications' && <Notifications key="notifications" notifications={notifications} onRefresh={loadNotifications} />}
        </Suspense>
      </div>

      {menuOpen && (
        <div className="mobile-sheet" onClick={() => setMenuOpen(false)}>
          <div onClick={e => e.stopPropagation()}>
            <button onClick={() => nav('notifications')}><Icon name="bell" size={18} /> Notifications {unread > 0 && `(${unread})`}</button>
            <button onClick={logout}><Icon name="logout" size={18} /> Logout</button>
          </div>
        </div>
      )}

      {toastEl}
    </div>
  );
}
