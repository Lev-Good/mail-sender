// Thin bridge between the shared UI and a native host.
// Windows: WebView2 (window.chrome.webview).
// Android: the host exposes window.AndroidMailBridge.postMessage(json) and dispatches
// a "mailsender-message" event on window with the JSON reply as event.detail.

const pending = new Map();
const listeners = new Map();
let seq = 0;
let native = null;

if (typeof window !== 'undefined') {
  if (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function') {
    native = {
      postMessage: (json) => window.chrome.webview.postMessage(json)
    };
    window.chrome.webview.addEventListener('message', (ev) => handleMessage(ev.data));
  } else if (window.AndroidMailBridge && typeof window.AndroidMailBridge.postMessage === 'function') {
    native = {
      postMessage: (json) => window.AndroidMailBridge.postMessage(json)
    };
    window.addEventListener('mailsender-message', (ev) => handleMessage(ev.detail));
  }
}

function handleMessage(raw) {
  let msg = raw;
  try { if (typeof raw === 'string') msg = JSON.parse(raw); } catch { return; }
  if (!msg || typeof msg !== 'object') return;
  if (msg.event) {
    const set = listeners.get(msg.event);
    if (set) for (const fn of set) { try { fn(msg.data); } catch (err) { console.error(err); } }
    return;
  }
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  if (msg.ok) p.resolve(msg.result);
  else p.reject(new Error(msg.error || 'אירעה שגיאה לא ידועה.'));
}

export const bridge = {
  available: () => !!native,
  call(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (!native) {
        reject(new Error('הממשק זקוק למארח האפליקציה (Windows או אנדרואיד) כדי לגשת לנתונים ולשלוח מיילים.'));
        return;
      }
      const id = 'req_' + (++seq);
      pending.set(id, { resolve, reject });
      try {
        native.postMessage(JSON.stringify({ id, method, params }));
      } catch (err) {
        pending.delete(id);
        reject(new Error('לא ניתן לפנות למנוע האפליקציה: ' + (err && err.message ? err.message : err)));
      }
    });
  },
  on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    return () => listeners.get(event)?.delete(fn);
  }
};
