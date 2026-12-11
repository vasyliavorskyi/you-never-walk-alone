// Talks to the helper extension through window messages (the extension's bridge relays them).
const Ext = (() => {
  let seq = 0;
  const waiting = new Map();
  let version = document.documentElement.dataset.ynwaExt || null;
  const listeners = [];
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.ynwa === 'hello') { version = e.data.version; listeners.forEach((f) => f(version)); }
    if (e.data.ynwa === 'res' && waiting.has(e.data.id)) {
      const { resolve, reject, timer } = waiting.get(e.data.id);
      clearTimeout(timer); waiting.delete(e.data.id);
      e.data.ok ? resolve(e.data.data) : reject(new Error(e.data.error || 'Помилка розширення'));
    }
  });
  function call(cmd, args = {}, timeout = 90000) {
    return new Promise((resolve, reject) => {
      if (!available()) return reject(new Error('Розширення не встановлене'));
      const id = ++seq;
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error('Розширення не відповіло вчасно')); }, timeout);
      waiting.set(id, { resolve, reject, timer });
      window.postMessage({ ynwa: 'req', id, cmd, args }, '*');
    });
  }
  function available() { return !!(version || document.documentElement.dataset.ynwaExt); }
  // Bump together with extension/manifest.json (the publish workflow checks they match).
  const LATEST = '1.0.4';
  const MIN = '1.0.4'; // needed: quiet background tabs (1.0.2), scrolling further back (1.0.3), keeping the list tab awake (1.0.4)
  const less = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
  return {
    LATEST, MIN, less,
    outdated: () => available() && less(version || document.documentElement.dataset.ynwaExt, MIN),
    available,
    version: () => version || document.documentElement.dataset.ynwaExt || null,
    onReady: (f) => listeners.push(f),
    call,
    read: (args) => call('read', args, 180000),
    more: (args) => call('more', args, 180000)
  };
})();
