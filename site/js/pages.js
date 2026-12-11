// How to read Instagram / Facebook pages. Lives on the site, so when Meta changes
// its pages only this file needs a fix, and the extension stays as it is.
const Pages = (() => {
  // Pages open in a quiet background tab. Durations, dates and counts are taken from the
  // page's own code, which is there even when the tab is never shown.
  const read = (args) => Ext.read({ windowState: 'tab', ...args });
  const first = (p, k) => (p.found && p.found[k] && p.found[k].length ? p.found[k][0] : null);
  const num = (v) => (v == null ? null : Number(v));
  const isoDur = (v) => { if (!v) return null; const m = String(v).match(/PT(?:(\d+)H)?(?:(\d+)M)?([\d.]+)S/); return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + parseFloat(m[3]) : null; };
  const unix = (v) => (v ? new Date(Number(v) * 1000).toISOString() : null);
  const IG_PATTERNS = {
    dur: 'mediaPresentationDuration=\\\\*"(PT[0-9HMS.]+)',
    taken: '"taken_at":(\\d{9,11})',
    likes: '"like_count":(\\d+)',
    comments: '"comment_count":(\\d+)',
    plays: '"(?:ig_play_count|play_count|view_count)":(\\d+)',
    video: '"video_versions":\\[\\{"type":\\d+,"url":"([^"]+)"'
  };
  const FB_PATTERNS = {
    dur: '"length_in_second":([0-9.]+)',
    created: '"creation_time":(\\d{9,11})',
    comments: '"total_comment_count":(\\d+)',
    reactors: '"unified_reactors":\\{"count":(\\d+)',
    shares: '"share_count_reduced":"([^"]+)"',
    thumb: '"preferred_thumbnail":\\{[^}]{0,80}"uri":"([^"]+)"',
    video: '"mime_type":"video\\\\\\/mp4","codecs":"[^"]*","base_url":"([^"]+)"'
  };
  const unjson = (u) => (u ? u.replace(/\\\//g, '/').replace(/\\u0025/g, '%').replace(/&amp;/g, '&') : null);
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

  const UA_MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
  const EN_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  // "субота, 5 грудня 2026 р. о 17:30" or "Saturday, December 5, 2026 at 5:30 PM"
  function parseFbDate(text) {
    let m = text.match(/(\d{1,2})\s+(січня|лютого|березня|квітня|травня|червня|липня|серпня|вересня|жовтня|листопада|грудня)\s+(\d{4})[^\d]{0,8}(\d{1,2}):(\d{2})/i);
    if (m) return new Date(+m[3], UA_MONTHS.indexOf(m[2].toLowerCase()), +m[1], +m[4], +m[5]).toISOString();
    m = text.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})\s+at\s+(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (m) { let h = +m[4] % 12; if ((m[6] || '').toUpperCase() === 'PM') h += 12; return new Date(+m[3], EN_MONTHS.indexOf(m[1].toLowerCase()), +m[2], h, +m[5]).toISOString(); }
    return null;
  }
  function fbCaption(text) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const i = lines.findIndex((l) => /\d{4}\s*р\.\s*о\s*\d|\d{4}\s+at\s+\d/i.test(l));
    if (i < 0) return '';
    const cap = lines.slice(i + 1).find((l) => l.length > 3 && !/^(·|\d+ (год|хв|дн)|\d+[hmd])$/i.test(l) && !/^\d[\d\s.,]*$/.test(l));
    return (cap || '').slice(0, 200);
  }

  const IG_HREF = '/(reel|p)/[A-Za-z0-9_-]+';
  const FB_HREF = '/reel/\\d+';

  function fbGridUrl(handle) {
    return handle.startsWith('profile.php') ? `https://www.facebook.com/${handle}&sk=reels_tab` : `https://www.facebook.com/${handle}/reels/`;
  }

  const FB_PHOTO_HREF = 'photo(\\.php)?/?\\?fbid=\\d+';
  function fbPhotosUrl(handle) {
    return handle.startsWith('profile.php') ? `https://www.facebook.com/${handle}&sk=photos` : `https://www.facebook.com/${handle}/photos`;
  }
  // The page itself: photo posts in the feed link straight to each photo.
  function fbFeedUrl(handle) { return `https://www.facebook.com/${handle}`; }

  function listUrls(resource, { photos, videos, feed = true }) {
    return resource.net === 'IG'
      ? [`https://www.instagram.com/${resource.handle}/reels/`, photos ? `https://www.instagram.com/${resource.handle}/` : null].filter(Boolean)
      : [videos ? fbGridUrl(resource.handle) : null, feed ? fbFeedUrl(resource.handle) : null, photos ? fbPhotosUrl(resource.handle) : null].filter(Boolean);
  }
  function hrefFor(resource, url) {
    const fbPage = resource.net === 'FB' && !url.includes('reels');
    return resource.net === 'IG' ? IG_HREF : fbPage ? `(${FB_PHOTO_HREF}|/reel/\\d+|/videos/\\d+)` : FB_HREF;
  }
  function parseAnchors(resource, url, anchors, { photos, videos }) {
    const fbPage = resource.net === 'FB' && !url.includes('reels');
    const out = [];
    for (const [i, a] of anchors.entries()) {
      let m, code, kind;
      if (resource.net === 'IG') { m = a.href.match(/\/(reel|p)\/([A-Za-z0-9_-]+)/); if (!m) continue; code = m[2]; kind = m[1] === 'p' ? 'photo' : 'video'; }
      else if (fbPage && /\/(reel|videos)\/\d+/.test(a.href)) { m = a.href.match(/\/(?:reel|videos)\/(\d+)/); code = m[1]; kind = 'video'; } // video posts in the feed
      else if (fbPage) { m = a.href.match(/fbid=(\d+)/); if (!m || !a.img || (i === 0 && /set=a\./.test(a.href))) continue; code = m[1]; kind = 'photo'; } // the first album photo is the cover
      else { m = a.href.match(/\/reel\/(\d+)/); if (!m) continue; code = m[1]; kind = 'video'; }
      if (kind === 'photo' && !photos) continue;
      if (kind === 'video' && !videos) continue;
      const ex = out.find((o) => o.code === code);
      const showsViews = kind === 'video' && !fbPage && !(resource.net === 'IG' && !url.includes('/reels/')) && !/\d+\s*(год|хв|дн|тиж|h|m|d|w|hr|min)\b|:\d\d/i.test(a.text || '');
      const views = showsViews ? parseCount(a.text) : null;
      if (!ex) out.push({ code, kind, viewsText: a.text, img: a.img, views });
      else if (ex.views == null && views != null) { ex.viewsText = a.text; ex.views = views; }
    }
    return out;
  }

  // Goes through a page's lists (reels, feed, photos) and keeps scrolling further back.
  // onBatch(newItems) is called after every step; when it returns true, scanning stops.
  async function scan(resource, { photos = false, videos = true, feed = true, windowState = 'tab', maxRounds = 60 } = {}, onBatch) {
    const seen = new Map();
    let loginWall = false, stuck = false, rounds = 0;
    const canMore = !Ext.less(Ext.version(), '1.0.3');
    for (const url of listUrls(resource, { photos, videos, feed })) {
      const href = hrefFor(resource, url);
      let p = await read({ url, waitMs: 4000, hrefPattern: href, maxScrolls: canMore ? 0 : 4, worker: 'list', windowState });
      if (p.loginForm && !p.anchors.length) { loginWall = true; break; }
      let still = 0;
      for (let round = 0; ; round++) {
        const fresh = parseAnchors(resource, url, p.anchors, { photos, videos }).filter((it) => {
          const ex = seen.get(it.code);
          if (ex) { if (ex.views == null && it.views != null) ex.views = it.views; return false; }
          seen.set(it.code, it); return true;
        });
        rounds++;
        if (fresh.length) { still = 0; if (await onBatch(fresh, { url, round })) return { items: [...seen.values()], loginWall, stuck, rounds, stopped: true }; }
        else if (++still >= 3) { if (round <= 3 && p.visible === 'hidden') stuck = true; break; } // give slow pages a few more tries
        if (!canMore || round >= maxRounds) break;
        p = await Ext.more({ hrefPattern: href, maxScrolls: 3, worker: 'list' });
      }
      await jitter(800, 2000);
    }
    return { items: [...seen.values()], loginWall, stuck, rounds, stopped: false };
  }

  // The first screen only (used for the quick self-check).
  async function grid(resource, { photos = false, videos = true } = {}) {
    const r = await scan(resource, { photos, videos, maxRounds: 0 }, async () => false);
    return { items: r.items, loginWall: r.loginWall };
  }

  async function detail(resource, code, kind) {
    if (resource.net === 'IG') {
      const url = `https://www.instagram.com/${resource.handle}/${kind === 'photo' ? 'p' : 'reel'}/${code}/`;
      const p = await read({ url, waitMs: 2500, patterns: IG_PATTERNS, worker: 'post' });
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
      const dur = isoDur(first(p, 'dur')) || p.durations[0] || null;
      return { url, kind: dur ? 'video' : kind, duration: dur, published: unix(first(p, 'taken')) || (times.length ? times[times.length - 1] : null),
        likes: num(first(p, 'likes')) ?? likes, comments: num(first(p, 'comments')) ?? comments, views: num(first(p, 'plays')), videoUrl: unjson(first(p, 'video')),
        shares: null, caption: caption.slice(0, 200), image: p.metas['og:image'] || null };
    }
    if (kind === 'photo') {
      const url = `https://www.facebook.com/photo.php?fbid=${code}`;
      const p = await read({ url, waitMs: 3500, textChars: 3000, patterns: FB_PATTERNS, worker: 'post' });
      let likes = 0, any = false;
      for (const l of p.labels) {
        const mm = l.match(/:\s*([\d\s.,\u00a0]+(?:тис\.?|K|M|млн)?)\s*(людей|людини|людина|people|person)/i);
        if (mm) { likes += parseCount(mm[1]) || 0; any = true; }
      }
      const shareL = p.labels.find((t) => /поширен|share/i.test(t));
      const shares = shareL ? parseCount((shareL.match(/(\d[\d\s.,]*\s*(?:тис\.?|K)?)\s*(поширен|share)/i) || [])[1]) : null;
      const cm = p.text.match(/(\d[\d\s.,]*\s*(?:тис\.?|K)?)\s*(коментар|comments?)/i);
      const comments = cm ? parseCount(cm[1]) : /немає коментарів|no comments/i.test(p.text) ? 0 : null;
      await jitter(1500, 3500);
      return { url, kind: 'photo', duration: null, published: unix(first(p, 'created')) || parseFbDate(p.text), likes: num(first(p, 'reactors')) ?? (any ? likes : null),
        comments: num(first(p, 'comments')) ?? comments, shares: shares ?? parseCount(first(p, 'shares')), caption: fbCaption(p.text), image: null };
    }
    const url = `https://www.facebook.com/reel/${code}/`;
    const p = await read({ url, waitMs: 2500, patterns: FB_PATTERNS, worker: 'post' });
    const pick = (re) => { const l = p.labels.find((t) => re.test(t)); return l ? parseCount(l.replace(/^[^\d]*/, '')) : null; };
    await jitter(700, 1800);
    return { url, kind: 'video', duration: num(first(p, 'dur')) || p.durations[0] || null, published: unix(first(p, 'created')),
      likes: num(first(p, 'reactors')) ?? pick(/^(like|подобається|нравится|reactions?)/i), comments: num(first(p, 'comments')) ?? pick(/^(comment|коментар|комментар)/i),
      shares: pick(/^(share|поширити|поделиться)/i) ?? parseCount(first(p, 'shares')), caption: '', image: unjson(first(p, 'thumb')), videoUrl: unjson(first(p, 'video')) };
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
      const p = await read({ url: link, waitMs: 3000 });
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
    const p = await read({ url: raw, waitMs: 3500 });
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

  // Downloads a post's video (smallest quality) and hashes its frames at the given seconds.
  async function videoFrameHashes(url, times) {
    if (!url) return null;
    const dataUrl = await Ext.call('fetchImage', { url }, 120000);
    const blob = await (await fetch(dataUrl)).blob();
    const src = URL.createObjectURL(blob);
    try { return await Hash.framesAt(src, times); } finally { URL.revokeObjectURL(src); }
  }

  // Downloads a post's picture once and returns its fingerprint and, when asked, its text.
  async function imageInfo(url, withText, langs) {
    const dataUrl = await Ext.call('fetchImage', { url });
    const hash = await Hash.fromUrl(dataUrl);
    const text = withText ? await OCR.read(dataUrl, langs) : null;
    return { hash, text };
  }

  async function imageHash(url) {
    const dataUrl = await Ext.call('fetchImage', { url });
    return Hash.fromUrl(dataUrl);
  }

  return { parseCount, parseFbDate, grid, scan, detail, videoFrameHashes, imageInfo, resolveLink, inspectPage, imageHash };
})();

// 64-bit difference hash of an image, using a canvas.
const Hash = (() => {
  // Difference hashes of a rectangle of an image: a coarse 8×8 one and a detailed 16×16 one,
  // stored together as "coarse:detailed". Both must agree for two pictures to count as the same.
  function bitsOf(g, w, h) {
    const d = g.getImageData(0, 0, w, h).data;
    const v = [];
    for (let i = 0; i < w * h; i++) v.push(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
    let bits = '';
    for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) bits += v[y * w + x] > v[y * w + x + 1] ? '1' : '0';
    return BigInt('0b' + bits).toString(16).padStart(bits.length / 4, '0');
  }
  function rectHash(img, sx, sy, sw, sh) {
    // Shrink smoothly in steps: going straight to a tiny size picks up noise that differs
    // between a file and the re-encoded copy a social network shows.
    const m = document.createElement('canvas');
    m.width = 68; m.height = 64;
    const gm = m.getContext('2d');
    gm.imageSmoothingEnabled = true; gm.imageSmoothingQuality = 'high';
    gm.fillStyle = '#fff'; gm.fillRect(0, 0, 68, 64); // transparent pictures compare as on white
    gm.drawImage(img, sx, sy, sw, sh, 0, 0, 68, 64);
    const out = [];
    for (const [w, h] of [[9, 8], [17, 16]]) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(m, 0, 0, w, h);
      out.push(bitsOf(g, w, h));
    }
    return out.join(':');
  }
  const size = (img) => [img.naturalWidth || img.width, img.naturalHeight || img.height];
  function fromImage(img) { const [W, H] = size(img); return rectHash(img, 0, 0, W, H); }

  // Finds the picture inside a screenshot: cuts off plain borders and margins around it.
  function contentBox(img) {
    const [W, H] = size(img);
    const k = Math.min(1, 240 / Math.max(W, H));
    const w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const L = (x, y) => { const i = (y * w + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
    const flat = (vals) => { const m = vals.reduce((a, b) => a + b, 0) / vals.length; return Math.sqrt(vals.reduce((a, b) => a + (b - m) * (b - m), 0) / vals.length) < 6; };
    const row = (y) => Array.from({ length: w }, (_, x) => L(x, y));
    const col = (x) => Array.from({ length: h }, (_, y) => L(x, y));
    let t = 0, b = h - 1, l = 0, r = w - 1;
    while (t < h * 0.35 && flat(row(t))) t++;
    while (b > h * 0.65 && flat(row(b))) b--;
    while (l < w * 0.35 && flat(col(l))) l++;
    while (r > w * 0.65 && flat(col(r))) r--;
    return { x: l / k, y: t / k, w: (r - l + 1) / k, h: (b - t + 1) / k };
  }

  // Many hashes of one picture: trimmed and not, the centre crops social networks use for
  // thumbnails, and slightly zoomed versions (screenshots are rarely framed exactly).
  function manyHashes(img) {
    const [W, H] = size(img);
    const boxes = [{ x: 0, y: 0, w: W, h: H }];
    const cb = contentBox(img);
    if (cb.w < W * 0.98 || cb.h < H * 0.98) boxes.push(cb);
    const out = [];
    for (const box of boxes) {
      for (const ratio of [null, 1, 4 / 5, 3 / 4, 9 / 16]) {
        let { x, y, w, h } = box;
        if (ratio) { if (w / h > ratio) { const nw = h * ratio; x += (w - nw) / 2; w = nw; } else { const nh = w / ratio; y += (h - nh) / 2; h = nh; } }
        for (const z of [1, 0.94, 0.88]) out.push(rectHash(img, x + (w * (1 - z)) / 2, y + (h * (1 - z)) / 2, w * z, h * z));
      }
    }
    return [...new Set(out)];
  }
  const load = (url) => new Promise((res) => {
    if (!url) return res(null);
    const im = new Image();
    im.crossOrigin = /^https?:/.test(url) && !url.startsWith(location.origin) ? 'anonymous' : null;
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });
  const fromUrl = async (url) => { const im = await load(url); try { return im ? fromImage(im) : null; } catch (e) { return null; } };
  const variants = async (url) => { const im = await load(url); try { return im ? manyHashes(im) : []; } catch (e) { return []; } };
  const best = (hashes, h) => Math.min(99, ...(hashes || []).map((x) => hamming(x, h)));
  const bitDiff = (a, b) => { let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; };
  // Distance on a 0–64 scale. With both hashes present the detailed one must agree too.
  function hamming(a, b) {
    if (!a || !b) return 99;
    const [a8, a16] = a.split(':'), [b8, b16] = b.split(':');
    const d8 = bitDiff(a8, b8);
    return a16 && b16 ? Math.max(d8, Math.round(bitDiff(a16, b16) / 5)) : d8;
  }
  // A picture counts as found when it is very close, or clearly closer than every other one.
  function pick(scored) {
    const s = scored.slice().sort((a, b) => a.d - b.d);
    if (!s.length) return null;
    const [b1, b2] = s;
    if (b1.d <= 12) return b1;
    // A little further, but only when there are enough pictures to compare and it stands far apart from all of them.
    if (b1.d <= 16 && s.length >= 6 && b2.d - b1.d >= 12) return b1;
    return null;
  }
  // Hashes of a video's frames at the given seconds (whole frame), for frame-by-frame comparison.
  function framesAt(src, times) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.muted = true; v.preload = 'auto';
      const out = [];
      let k = 0;
      const done = () => { clearTimeout(timer); v.removeAttribute('src'); v.load(); resolve(out); };
      const timer = setTimeout(done, 60000);
      const c = document.createElement('canvas');
      v.onloadedmetadata = () => { if (!times.length) return done(); v.currentTime = Math.min(times[0], v.duration - 0.05); };
      v.onseeked = () => {
        try {
          c.width = 180; c.height = Math.round(180 * v.videoHeight / v.videoWidth) || 320;
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          out.push({ t: times[k], h: fromImage(c) });
        } catch (e) {}
        k++;
        if (k < times.length && times[k] < v.duration) v.currentTime = Math.min(times[k], v.duration - 0.05); else done();
      };
      v.onerror = done;
      v.src = src;
    });
  }
  // Typical difference between two lists of frame hashes taken at the same seconds.
  function framesDistance(a, b) {
    const d = [];
    for (const x of a || []) { const y = (b || []).find((z) => Math.abs(z.t - x.t) < 0.02); if (y) d.push(hamming(x.h, y.h)); }
    if (d.length < 3) return null;
    d.sort((p, q) => p - q);
    return d[Math.floor(d.length / 2)];
  }
  return { fromUrl, variants, best, hamming, pick, framesAt, framesDistance, VERSION: 4 };
})();
