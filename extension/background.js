// You never walk alone · helper extension.
// It opens Instagram / Facebook pages in a background window, the way a person would,
// and hands back what is visible on them. All decisions live on the site.

const ALLOWED = ['https://vasyliavorskyi.github.io', 'http://localhost', 'http://127.0.0.1'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const originOf = (u) => { try { return new URL(u).origin; } catch (e) { return ''; } };
const allowed = (u) => { const o = originOf(u); return ALLOWED.some((a) => o === a || o.startsWith(a + ':')); };

// ---------- the page reader (runs inside the opened page) ----------
async function extractPage(opts) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const re = opts.hrefPattern ? new RegExp(opts.hrefPattern) : null;
  const anchors = new Map();
  const collect = () => {
    if (!re) return;
    document.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href') || '';
      if (!re.test(href)) return;
      const text = (a.innerText || '').trim().slice(0, 80);
      const img = a.querySelector('img');
      const ex = anchors.get(href);
      if (!ex) anchors.set(href, { href, text, img: img ? (img.currentSrc || img.src) : null, order: anchors.size });
      else if (text && !ex.text) ex.text = text;
    });
  };
  collect();
  const stop = opts.stopCodes || [];
  for (let i = 0; i < (opts.maxScrolls || 0); i++) {
    if (stop.length && stop.every((c) => [...anchors.keys()].some((h) => h.includes(c)))) break;
    const before = document.body.scrollHeight;
    window.scrollTo(0, before);
    await sleep(1600 + Math.random() * 900);
    collect();
    if (document.body.scrollHeight === before) {
      await sleep(1500); collect();
      if (document.body.scrollHeight === before) break;
    }
  }
  let durations = [];
  const until = Date.now() + (opts.videoWaitMs || 0);
  do {
    durations = [...document.querySelectorAll('video')].map((v) => v.duration).filter((d) => isFinite(d) && d > 0);
    if (durations.length || !opts.videoWaitMs) break;
    await sleep(400);
  } while (Date.now() < until);
  // Values the page carries in its own code (duration, date, counts), readable even in a background tab.
  const found = {};
  if (opts.patterns) {
    const src = document.documentElement.innerHTML;
    for (const [name, pat] of Object.entries(opts.patterns)) {
      try { const re = new RegExp(pat, 'g'); const out = []; let m; while ((m = re.exec(src)) && out.length < 5) out.push(m[1] ?? m[0]); found[name] = out; } catch (e) { found[name] = []; }
    }
  }
  const metas = {};
  document.querySelectorAll('meta[name], meta[property]').forEach((m) => { metas[m.getAttribute('property') || m.getAttribute('name')] = m.content; });
  return {
    url: location.href,
    title: document.title,
    metas,
    anchors: [...anchors.values()],
    times: [...document.querySelectorAll('time[datetime]')].map((t) => t.getAttribute('datetime')),
    durations,
    hasVideo: !!document.querySelector('video'),
    labels: [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') || '').filter((t) => /\d/.test(t)).slice(0, 80),
    text: (document.body ? document.body.innerText : '').slice(0, opts.textChars || 4000),
    found,
    visible: document.visibilityState,
    loginForm: !!document.querySelector('input[name="username"], input[name="email"][type="text"], input#email')
  };
}

// ---------- keeping a background tab awake ----------
// Chrome stops drawing tabs that are not on screen, and Facebook / Instagram then never load
// older posts however far the page is scrolled. While a list is being scrolled, the tab gets a
// stream of tiny screenshots requested through Chrome's debugging interface, which keeps it drawn.
// Chrome shows a bar at the top while this is on; it goes away when the search ends.
const awake = new Set();
chrome.debugger.onEvent.addListener((src, method, params) => {
  if (method === 'Page.screencastFrame') chrome.debugger.sendCommand(src, 'Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
});
chrome.debugger.onDetach.addListener((src) => awake.delete(src.tabId));
async function keepAwake(tabId) {
  if (awake.has(tabId)) return;
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
    awake.add(tabId);
    const t = { tabId };
    await chrome.debugger.sendCommand(t, 'Page.enable');
    await chrome.debugger.sendCommand(t, 'Page.setWebLifecycleState', { state: 'active' }).catch(() => {});
    await chrome.debugger.sendCommand(t, 'Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
    await chrome.debugger.sendCommand(t, 'Page.startScreencast', { format: 'jpeg', quality: 5, maxWidth: 160, maxHeight: 160, everyNthFrame: 2 });
  } catch (e) { /* not available (e.g. the person declined): scrolling still tries without it */ }
}
async function letSleep(tabId) {
  if (!awake.has(tabId)) return;
  awake.delete(tabId);
  try { await chrome.debugger.sendCommand({ tabId }, 'Page.stopScreencast'); } catch (e) {}
  try { await chrome.debugger.detach({ tabId }); } catch (e) {}
}

// ---------- worker window ----------
// A minimized window with one tab; if a window can't be used, a background tab instead.
async function currentWorkerTab(name = 'main') {
  const { workers = {} } = await chrome.storage.session.get('workers');
  const worker = workers[name];
  if (!worker) return null;
  try {
    if (worker.windowId != null) { const [t] = await chrome.tabs.query({ windowId: worker.windowId }); if (t) return t.id; }
    if (worker.tabId != null) { await chrome.tabs.get(worker.tabId); return worker.tabId; }
  } catch (e) {}
  return null;
}
async function setWorker(name, w) {
  const { workers = {} } = await chrome.storage.session.get('workers');
  workers[name] = w;
  await chrome.storage.session.set({ workers });
}
async function workerTab(url, state, watch, name = 'main') {
  const existing = await currentWorkerTab(name);
  if (existing) { watch.setTab(existing); await chrome.tabs.update(existing, { url }); return existing; }
  if (state === 'normal') {
    try {
      const win = await chrome.windows.create({ url, state: 'normal', focused: false, width: 520, height: 820 });
      await sleep(200);
      const [t] = await chrome.tabs.query({ windowId: win.id });
      if (t) { watch.setTab(t.id, true); await setWorker(name, { windowId: win.id }); return t.id; }
    } catch (e) {}
  }
  // Default: a background tab at the end of the current window. It never takes focus.
  let windowId;
  try { const w = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }); windowId = w.id; } catch (e) {}
  const tab = await chrome.tabs.create({ url, active: false, ...(windowId ? { windowId } : {}) });
  watch.setTab(tab.id, true);
  await setWorker(name, { tabId: tab.id });
  return tab.id;
}

// Resolves when the worker tab finishes loading.
function loadWatcher(timeout = 25000) {
  let target = null, done = false, resolve;
  const promise = new Promise((r) => (resolve = r));
  const finish = () => { if (!done) { done = true; chrome.tabs.onUpdated.removeListener(l); resolve(); } };
  const l = (id, info) => { if (id === target && info.status === 'complete') finish(); };
  chrome.tabs.onUpdated.addListener(l);
  setTimeout(finish, timeout);
  return {
    promise,
    // For a freshly created tab the load may already be over: check once.
    setTab: async (id, fresh) => { target = id; if (fresh) { try { const t = await chrome.tabs.get(id); if (t.status === 'complete') finish(); } catch (e) {} } }
  };
}
let queue = Promise.resolve();
function read(args) {
  const job = queue.then(async () => {
    const watch = loadWatcher();
    const name = args.worker || 'main';
    let tabId = await workerTab(args.url, args.windowState, watch, name);
    try { await chrome.tabs.update(tabId, { muted: true }); } catch (e) {}
    await watch.promise;
    if (name === 'list') await keepAwake(tabId);
    await sleep(args.waitMs ?? 3500);
    tabId = (await currentWorkerTab(name)) || tabId; // the tab can be swapped while loading
    const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: extractPage, args: [args] });
    return res.result;
  });
  queue = job.catch(() => {});
  return job;
}
// Scroll further on the page that is already open and return everything now on it.
async function more(args) {
  const job = queue.then(async () => {
    const tabId = await currentWorkerTab(args.worker || 'main');
    if (!tabId) throw new Error('Сторінка для гортання вже закрита');
    await keepAwake(tabId);
    const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: extractPage, args: [{ ...args, waitMs: 0 }] });
    return res.result;
  });
  queue = job.catch(() => {});
  return job;
}
async function releaseWorker() {
  const { workers = {}, worker } = await chrome.storage.session.get(['workers', 'worker']);
  const all = Object.values(workers).concat(worker ? [worker] : []);
  for (const id of [...awake]) await letSleep(id);
  for (const w of all) { try { if (w.windowId != null) await chrome.windows.remove(w.windowId); else await chrome.tabs.remove(w.tabId); } catch (e) {} }
  await chrome.storage.session.remove(['workers', 'worker']);
}

// ---------- other commands ----------
async function loginStatus() {
  const [ig, fb] = await Promise.all([
    chrome.cookies.get({ url: 'https://www.instagram.com', name: 'sessionid' }),
    chrome.cookies.get({ url: 'https://www.facebook.com', name: 'c_user' })
  ]);
  return { IG: !!ig, FB: !!fb };
}
async function fetchImage(url) {
  const res = await fetch(url, { credentials: 'omit' });
  const buf = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return `data:${res.headers.get('content-type') || 'image/jpeg'};base64,${btoa(bin)}`;
}

async function handle(msg, sender) {
  const a = msg.args || {};
  switch (msg.cmd) {
    case 'ping': return { version: chrome.runtime.getManifest().version };
    case 'read': return read(a);
    case 'more': return more(a);
    case 'release': return releaseWorker();
    case 'loginStatus': return loginStatus();
    case 'openLogin': await chrome.tabs.create({ url: a.net === 'IG' ? 'https://www.instagram.com/accounts/login/' : 'https://www.facebook.com/login/' }); return true;
    case 'fetchImage': return fetchImage(a.url);
    case 'register': await chrome.storage.local.set({ siteUrl: a.url.split('?')[0].split('#')[0] }); return true;
    case 'backup': await chrome.storage.local.set({ backup: a.data, backupAt: new Date().toISOString() }); return true;
    case 'restore': return (await chrome.storage.local.get(['backup', 'backupAt']));
    case 'closeMe': if (sender.tab) { await releaseWorker(); const w = await chrome.windows.get(sender.tab.windowId, { populate: true }); if (w.tabs.length <= 1) await chrome.windows.remove(w.id); else await chrome.tabs.remove(sender.tab.id); } return true;
    default: throw new Error('Невідома команда: ' + msg.cmd);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (!sender.tab || !allowed(sender.url || sender.tab.url)) { send({ error: 'Запит не з сайту You never walk alone' }); return false; }
  handle(msg, sender).then((data) => send({ data })).catch((e) => send({ error: String(e && e.message || e) }));
  return true;
});

// ---------- background updates when the site is closed ----------
function schedule() { chrome.alarms.create('tick', { periodInMinutes: 120, delayInMinutes: 3 }); }
chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(schedule);
chrome.alarms.onAlarm.addListener(async (al) => {
  if (al.name !== 'tick') return;
  const { siteUrl } = await chrome.storage.local.get('siteUrl');
  if (!siteUrl) return;
  const tabs = await chrome.tabs.query({});
  if (tabs.some((t) => t.url && t.url.startsWith(siteUrl))) return; // the site is open and runs itself
  let windowId;
  try { windowId = (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id; } catch (e) { return; } // no Chrome window open: wait
  await chrome.tabs.create({ url: siteUrl + '?auto=1', active: false, windowId });
});
chrome.action.onClicked.addListener(async () => {
  const { siteUrl } = await chrome.storage.local.get('siteUrl');
  chrome.tabs.create({ url: siteUrl || 'https://vasyliavorskyi.github.io/you-never-walk-alone/' });
});
