// Runs on the You never walk alone site only. Passes the site's requests to the
// extension and sends the answers back. It carries data, never code.
(() => {
  const version = chrome.runtime.getManifest().version;
  document.documentElement.dataset.ynwaExt = version;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.ynwa !== 'req') return;
    const { id, cmd, args } = e.data;
    chrome.runtime.sendMessage({ cmd, args }, (res) => {
      const err = chrome.runtime.lastError;
      window.postMessage({ ynwa: 'res', id, ok: !err && res && !res.error, data: res && res.data, error: err ? err.message : res && res.error }, '*');
    });
  });
  window.postMessage({ ynwa: 'hello', version }, '*');
})();
