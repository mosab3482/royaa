// src/App.jsx — Main app shell with routing
import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import Sidebar from './components/Sidebar';
import Toast from './components/Toast';
import AccountBanner from './components/AccountBanner';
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
  const [summary,       setSummary]       = useState(null);

  const loadSummary = useCallback(() => {
    api('/account/summary').then(setSummary).catch(() => {});
  }, []);

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type, key: Date.now() });
  }, []);

  const nav = useCallback((p) => {
    setPage(p); setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Social sign-in returns the session in the URL fragment (never sent to servers or logs)
    const frag = new URLSearchParams(window.location.hash.slice(1));

    // ── Handle Google/Microsoft social login redirect ──
    const socialToken = frag.get('social_token');
    if (socialToken) {
      const socialEmail = frag.get('social_email') || '';
      const socialName  = frag.get('social_name')  || '';
      const needOnboard = frag.get('onboarding') === '1';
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
    loadSummary();
    const iv = setInterval(loadNotifications, 30000);
    const iv2 = setInterval(loadSummary, 120000);
    return () => { clearInterval(iv); clearInterval(iv2); };
  }

  // Refresh plan/usage/connection status whenever the user moves between pages
  useEffect(() => { if (authed && !needsOnboard) loadSummary(); }, [page]);

  function handleRedirects(params) {
    params = params || new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    const oauth   = params.get('oauth');
    const target  = params.get('page');   // deep links from Royaa's emails, e.g. /?page=billing
    if (target && NAV.some(n => n[0] === target)) {
      history.replaceState(null, '', '/');
      setPage(target);
    }

    if (payment) {
      history.replaceState(null, '', '/');
      // Open Billing only after the payment is recorded, so it shows the new plan
      const done = () => { loadSummary(); setPage('billing'); };
      if (payment === 'stripe_success') {
        api('/billing/confirm-stripe-payment', { method:'POST', body: JSON.stringify({ session_id: params.get('session_id') }) })
          .then(d => showToast(d.message || 'Payment confirmed!', 'success'))
          .catch(e => showToast('We couldn’t confirm the payment yet: ' + e.message, 'error'))
          .finally(done);
      } else if (payment === 'paypal_success') {
        api('/billing/capture-paypal-order', { method:'POST', body: JSON.stringify({ order_id: params.get('token'), plan: params.get('plan') }) })
          .then(d => showToast(d.message, 'success'))
          .catch(e => showToast('PayPal payment not completed: ' + e.message, 'error'))
          .finally(done);
      } else if (payment === 'paypal_sub_success') {
        api('/billing/activate-paypal-subscription', { method:'POST', body: JSON.stringify({ subscription_id: params.get('subscription_id'), plan: params.get('plan') }) })
          .then(d => showToast(d.message, 'success'))
          .catch(e => showToast('PayPal subscription not active yet: ' + e.message, 'error'))
          .finally(done);
      } else if (payment === 'cancelled') {
        showToast('Checkout was cancelled. Nothing was charged.', 'error');
        setPage('billing');
      }
    }
    if (oauth) {
      history.replaceState(null, '', '/');
      if (oauth === 'success') {
        showToast(`${params.get('provider')} connected: ${params.get('email')}. Royaa will start replying within a minute.`, 'success');
        loadSummary();
        setPage('dashboard');
      } else {
        const why = {
          account_exists: 'An account with this email already exists. Sign in with your password, then connect Google or Microsoft in Settings.',
          no_refresh_token: 'The provider didn’t grant offline access. Please try connecting again and approve all permissions.',
          invalid_state: 'That sign-in link expired. Please try again.',
          access_denied: 'Permission was not granted, so nothing was connected.',
        }[params.get('reason')] || 'Sign-in failed (' + (params.get('reason') || 'unknown') + '). Please try again.';
        showToast(why, 'error');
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

  const pageProps = { showToast, onNav: nav, company, summary, onSummary: loadSummary };
  const live = summary?.live;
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
            <button className={`live-pill ${live ? 'on' : 'off'}`} onClick={() => nav(live ? 'inbox' : 'settings')}
              title={live ? 'Royaa is replying on your connected channels' : 'Connect a channel so Royaa can start replying'}>
              <span className="active-dot" />{summary ? (live ? 'Live' : 'Not connected') : '…'}
            </button>
            <button onClick={() => nav('notifications')} aria-label="Notifications">
              <Icon name="bell" />{unread > 0 && <i />}
            </button>
            <span className="avatar">{initials(company?.name || 'Royaa')}</span>
          </div>
        </header>

        <AccountBanner summary={summary} page={page} onNav={nav} />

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
