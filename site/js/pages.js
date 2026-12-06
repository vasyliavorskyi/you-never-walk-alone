// How to read Instagram / Facebook pages. Lives on the site, so when Meta changes
// its pages only this file needs a fix, and the extension stays as it is.
const Pages = (() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const jitter = (a, b) => sleep(a + Math.random() * (b - a));

  // "3,9 тис." "12.5K" "1 204 500" "1,234" "2 млн" -> number
  function parseCount(str) {
    if (str == null) return null;
    const s = String(str).toLowerCase().replace(/[  ]/g, ' ').trim();
    const m = s.match(/(\d[\d\s.,]*)\s*(k|тис|тыс|m|млн|b|млрд)?/);
    if (!m) return null;
    let num = m[1].trim();
    const suf = m[2];
    if (suf) {
      num = num.replace(/\s/g, '').replace(',', '.');
      const mult = /^(k|тис|тыс)/.test(suf) ? 1e3 : /^(m|млн)/.test(suf) ? 1e6 : 1e9;
      return Math.round(parseFloat(num) * mult);
    }
    const digits = num.replace(/[^\d]/g, '');
    return digits ? parseInt(digits, 10) : null;
  }

  const IG_HREF = '/(reel|p)/[A-Za-z0-9_-]+';
  const FB_HREF = '/reel/\\d+';

  function fbGridUrl(handle) {
    return handle.startsWith('profile.php') ? `https://www.facebook.com/${handle}&sk=reels_tab` : `https://www.facebook.com/${handle}/reels/`;
  }

  async function grid(resource, { maxScrolls = 6, stopCodes = [] } = {}) {
    const urls = resource.net === 'IG'
      ? [`https://www.instagram.com/${resource.handle}/reels/`, `https://www.instagram.com/${resource.handle}/`]
      : [fbGridUrl(resource.handle)];
    const out = [];
    let loginWall = false;
    for (const url of urls) {
      const p = await Ext.read({ url, waitMs: 4000, hrefPattern: resource.net === 'IG' ? IG_HREF : FB_HREF, maxScrolls, stopCodes });
      for (const a of p.anchors) {
        const m = resource.net === 'IG' ? a.href.match(/\/(reel|p)\/([A-Za-z0-9_-]+)/) : a.href.match(/\/reel\/(\d+)/);
        if (!m) continue;
        const code = resource.net === 'IG' ? m[2] : m[1];
        const kind = resource.net === 'IG' && m[1] === 'p' ? 'photo' : 'video';
        const ex = out.find((o) => o.code === code);
        if (!ex) out.push({ code, kind, viewsText: a.text, img: a.img });
        else if (!ex.viewsText && a.text) ex.viewsText = a.text;
      }
      if (p.loginForm && !p.anchors.length) { loginWall = true; break; }
      await jitter(1200, 3000);
    }
    for (const it of out) it.views = it.kind === 'video' ? parseCount(it.viewsText) : null;
    return { items: out, loginWall };
  }

  async function detail(resource, code, kind) {
    if (resource.net === 'IG') {
      const url = `https://www.instagram.com/${resource.handle}/${kind === 'photo' ? 'p' : 'reel'}/${code}/`;
      const p = await Ext.read({ url, waitMs: 3000, videoWaitMs: kind === 'photo' ? 0 : 6000 });
      const desc = p.metas['description'] || p.metas['og:description'] || '';
      let likes = null, comments = null, caption = '';
      if (desc) {
        const head = desc.split(' - ')[0];
        const parts = head.split(/,\s+/).map((x) => x.trim());
        likes = parseCount(parts[0]);
        if (parts.length >= 2) comments = parseCount(parts[parts.length - 1]);
        const q = desc.match(/[:：]\s*["“«](.*)/s);
        caption = q ? q[1].replace(/["”»]\.?\s*$/, '') : '';
      }
      const times = (p.times || []).slice().sort();
      await jitter(1500, 3500);
      return { url, kind: p.hasVideo ? 'video' : kind, duration: p.durations[0] || null, published: times.length ? times[times.length - 1] : null,
        likes, comments, shares: null, caption: caption.slice(0, 200), image: p.metas['og:image'] || null };
    }
    const url = `https://www.facebook.com/reel/${code}/`;
    const p = await Ext.read({ url, waitMs: 3500, videoWaitMs: 7000 });
    const pick = (re) => { const l = p.labels.find((t) => re.test(t)); return l ? parseCount(l.replace(/^[^\d]*/, '')) : null; };
    await jitter(1500, 3500);
    return { url, kind: 'video', duration: p.durations[0] || null, published: null,
      likes: pick(/^(like|подобається|нравится|reactions?)/i), comments: pick(/^(comment|коментар|комментар)/i),
      shares: pick(/^(share|поширити|поделиться)/i), caption: '', image: null };
  }

  async function resolveLink(link) {
    let u;
    try { u = new URL(link.trim()); } catch (e) { return null; }
    const host = u.hostname.replace(/^www\.|^m\./, '');
    if (host.endsWith('instagram.com')) {
      const m = u.pathname.match(/\/(?:([^/]+)\/)?(reel|reels|p)\/([A-Za-z0-9_-]+)/);
      if (!m) return null;
      return { net: 'IG', handle: m[1] && !['reel', 'reels', 'p'].includes(m[1]) ? m[1] : null, code: m[3], kind: m[2] === 'p' ? 'photo' : 'video' };
    }
    if (host.endsWith('facebook.com') || host === 'fb.watch') {
      let m = u.pathname.match(/\/reel\/(\d+)/);
      if (m) return { net: 'FB', code: m[1], kind: 'video' };
      const p = await Ext.read({ url: link, waitMs: 3000 });
      m = p.url.match(/\/reel\/(\d+)/) || p.url.match(/[?&]v=(\d+)/) || p.url.match(/\/videos\/(\d+)/);
      if (m) return { net: 'FB', code: m[1], kind: 'video' };
    }
    return null;
  }

  async function inspectPage(link) {
    let raw = String(link || '').trim();
    if (!raw) return { error: 'Вставте посилання' };
    if (!/^https?:\/\//.test(raw)) raw = 'https://' + raw;
    let u;
    try { u = new URL(raw); } catch (e) { return { error: 'Це не схоже на посилання' }; }
    const host = u.hostname.replace(/^(www|m|web)\./, '');
    const net = host.endsWith('instagram.com') ? 'IG' : (host.endsWith('facebook.com') || host === 'fb.com' || host === 'fb.me') ? 'FB' : null;
    if (!net) return { error: 'Підтримуються лише посилання на Instagram або Facebook' };
    const p = await Ext.read({ url: raw, waitMs: 3500 });
    let final;
    try { final = new URL(p.url); } catch (e) { final = u; }
    const seg = final.pathname.split('/').filter(Boolean);
    let handle;
    if (final.pathname.startsWith('/profile.php')) handle = 'profile.php?id=' + final.searchParams.get('id');
    else handle = seg[0] || null;
    if (!handle || ['reel', 'reels', 'p', 'share', 'watch', 'login', 'accounts', 'stories', 'groups'].includes(handle)) {
      return { error: net === 'IG' ? 'Вставте посилання на сам акаунт, наприклад instagram.com/barcafvns' : 'Вставте посилання на саму сторінку, наприклад facebook.com/tribuna.bayern' };
    }
    let name = p.metas['og:title'] || p.title || handle;
    name = name.replace(/^\(\d+\)\s*/, '').replace(/\s*[|•·]\s*(Facebook|Instagram).*$/i, '').replace(/\s*\(@[^)]+\)\s*$/, '').replace(/\s+on Instagram.*$/i, '').trim();
    const t = p.text || '';
    const f = t.match(/(\d[\d.,\s ]*\s*(?:тис\.|млн|K|M)?)\s*(?:followers|читачі|читачів|підписник)/i) || t.match(/(?:читачі|followers)\s*:?\s*(\d[\d.,\s ]*\s*(?:тис\.|млн|K|M)?)/i);
    let followers = f ? f[1].trim() : null;
    const desc = p.metas['description'] || '';
    if (!followers) { const m = desc.match(/^([\d.,\s ]+[KMkm]?)\s*(Followers|читач|підписник)/i); if (m) followers = m[1].trim(); }
    return { net, handle, name: name || handle, followers, url: final.href.split('?')[0] };
  }

  async function imageHash(url) {
    const dataUrl = await Ext.call('fetchImage', { url });
    return Hash.fromUrl(dataUrl);
  }

  return { parseCount, grid, detail, resolveLink, inspectPage, imageHash };
})();

// 64-bit difference hash of an image, using a canvas.
const Hash = (() => {
  function fromImage(img) {
    const c = document.createElement('canvas');
    c.width = 9; c.height = 8;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 9, 8);
    const d = g.getImageData(0, 0, 9, 8).data;
    const v = [];
    for (let i = 0; i < 72; i++) v.push(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
    let bits = '';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += v[y * 9 + x] > v[y * 9 + x + 1] ? '1' : '0';
    return BigInt('0b' + bits).toString(16).padStart(16, '0');
  }
  const fromUrl = (url) => new Promise((res) => {
    if (!url) return res(null);
    const im = new Image();
    im.onload = () => { try { res(fromImage(im)); } catch (e) { res(null); } };
    im.onerror = () => res(null);
    im.src = url;
  });
  function hamming(a, b) {
    if (!a || !b) return 99;
    let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0;
    while (x) { n += Number(x & 1n); x >>= 1n; }
    return n;
  }
  return { fromUrl, hamming };
})();
