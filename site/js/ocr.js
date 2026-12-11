/* global Tesseract */
// Reads the caption text drawn on a picture or video frame (English and Ukrainian),
// entirely in the browser. Every post has its own unique text, so it is a strong sign.
const OCR = (() => {
  const base = new URL('.', location.href).href;
  const workers = {};

  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }
  // Languages of the resources: English, German, Italian, French, Spanish, Ukrainian.
  const CODES = { EN: 'eng', DE: 'deu', IT: 'ita', FR: 'fra', ES: 'spa', UA: 'ukr' };
  // One reader per set of languages: the page's own language plus English.
  async function getWorker(langs) {
    const list = [...new Set(['eng', ...(langs || []).map((l) => CODES[l] || l).filter(Boolean)])];
    const key = list.join('+');
    if (!workers[key]) workers[key] = (async () => {
      if (!window.Tesseract) await loadScript(base + 'vendor/ocr/tesseract.min.js');
      return Tesseract.createWorker(list, 1, {
        workerPath: base + 'vendor/ocr/worker.min.js',
        corePath: base + 'vendor/ocr/',
        langPath: base + 'vendor/ocr/lang',
        workerBlobURL: false,
        gzip: true
      });
    })();
    return workers[key];
  }

  const loadImg = (src) => new Promise((res) => { if (!src) return res(null); const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });

  // Enlarges small pictures so the letters are big enough to read.
  function prepare(img) {
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    const k = Math.min(3, Math.max(1, 900 / W));
    const c = document.createElement('canvas');
    c.width = Math.round(W * k); c.height = Math.round(H * k);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  // Text from one picture (URL, data URL or blob URL). Returns '' when nothing is readable.
  async function read(src, langs) {
    try {
      const img = typeof src === 'string' ? await loadImg(src) : src;
      if (!img) return '';
      const w = await getWorker(langs);
      const { data } = await w.recognize(prepare(img));
      return (data && data.text || '').replace(/\s+/g, ' ').trim();
    } catch (e) { return ''; }
  }

  // Words worth comparing: letters and digits, lower case, three characters or more.
  const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'his', 'her', 'has', 'have', 'you', 'але', 'для', 'від', 'щоб', 'про', 'так', 'його', 'яка', 'який', 'які',
    'der', 'die', 'das', 'und', 'mit', 'von', 'den', 'ist', 'les', 'des', 'une', 'pour', 'avec', 'est', 'del', 'los', 'las', 'con', 'por', 'una', 'che', 'per', 'della', 'gli', 'sono']);
  function words(text) {
    return String(text || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}']+/gu, ' ').split(' ').map((w) => w.replace(/'/g, '')).filter((w) => w.length >= 3 && !STOP.has(w));
  }
  function near(a, b) {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    // one letter wrong, missing or extra (OCR slips)
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }
  // Share of the material's words found in the post's text (0–1), or null when the material has too little text.
  function similarity(materialWords, postText) {
    const m = [...new Set(materialWords || [])];
    if (m.length < 3) return null;
    const p = words(postText);
    if (!p.length) return 0;
    let hit = 0;
    for (const w of m) if (p.some((x) => near(w, x))) hit++;
    return hit / m.length;
  }
  // Language codes for a resource: its own language field, or the language named in its group.
  function langsOf(r) {
    if (!r) return [];
    if (r.lang) return String(r.lang).split(/\s+/);
    const g = (r.group || '').toLowerCase();
    const map = [['англ', 'EN'], ['нім', 'DE'], ['італ', 'IT'], ['франц', 'FR'], ['іспан', 'ES'], ['україн', 'UA']];
    return map.filter(([k]) => g.includes(k)).map(([, v]) => v);
  }
  return { read, words, similarity, langsOf, ready: getWorker };
})();
