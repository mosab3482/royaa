// src/lib/meta.js — Facebook JS SDK loader + Embedded Signup / Facebook Login helpers
let sdkPromise = null;

export function loadFacebookSdk(appId, version) {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve(window.FB);
    };
    const s = document.createElement('script');
    s.src = 'https://connect.facebook.net/en_US/sdk.js';
    s.async = true; s.defer = true; s.crossOrigin = 'anonymous';
    s.onerror = () => { sdkPromise = null; reject(new Error('Could not load Facebook. Check your connection or ad blocker.')); };
    document.body.appendChild(s);
  });
  return sdkPromise;
}

/**
 * WhatsApp Embedded Signup (v4). Resolves with { code, phone_number_id, waba_id }.
 * The code comes from FB.login, the IDs from the WA_EMBEDDED_SIGNUP message event.
 */
export function runEmbeddedSignup(FB, configId) {
  return new Promise((resolve, reject) => {
    let ids = null, code = null, done = false;
    const finish = () => {
      if (done || !ids || !code) return;
      done = true; window.removeEventListener('message', onMessage);
      resolve({ code, ...ids });
    };
    function onMessage(event) {
      if (!String(event.origin).endsWith('facebook.com')) return;
      let data; try { data = JSON.parse(event.data); } catch { return; }
      if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (data.event === 'FINISH' || data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
        ids = { phone_number_id: data.data?.phone_number_id || '', waba_id: data.data?.waba_id || '' };
        finish();
      } else if (data.event === 'CANCEL') {
        done = true; window.removeEventListener('message', onMessage);
        reject(new Error('Setup was closed before it finished.'));
      } else if (data.event === 'ERROR') {
        done = true; window.removeEventListener('message', onMessage);
        reject(new Error(data.data?.error_message || 'Meta reported an error.'));
      }
    }
    window.addEventListener('message', onMessage);
    FB.login((res) => {
      code = res?.authResponse?.code || null;
      if (!code) {
        if (!done) { done = true; window.removeEventListener('message', onMessage); reject(new Error('Setup was cancelled.')); }
        return;
      }
      finish();
      // Some flows send the IDs a moment after the login callback.
      setTimeout(() => { if (!done) { done = true; window.removeEventListener('message', onMessage); reject(new Error('Meta did not return your number. Please try again.')); } }, 15000);
    }, { config_id: configId, response_type: 'code', override_default_response_type: true, extras: { setup: {} } });
  });
}

/** Facebook Login for Messenger + Instagram. Resolves with the exchangeable code. */
export function loginForPages(FB, configId) {
  const opts = configId
    ? { config_id: configId, response_type: 'code', override_default_response_type: true }
    : { scope: 'pages_show_list,pages_messaging,pages_manage_metadata,instagram_basic,instagram_manage_messages,business_management',
        response_type: 'code', override_default_response_type: true };
  return new Promise((resolve, reject) => {
    FB.login((res) => res?.authResponse?.code ? resolve(res.authResponse.code) : reject(new Error('Login was cancelled.')), opts);
  });
}
