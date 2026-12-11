// Finding published posts, matching them to the person's files, refreshing stats,
// and closing each month's report on the 1st. Runs in the browser.
const DAY = 86400000;
const monthKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
const currentMonth = () => monthKey(Date.now());
const scraper = Pages;
const hamming = Hash.hamming;

class Engine {
  constructor(store, notify) {
    this.store = store;
    this.notify = notify || (() => {});
    this.running = false;
    this.status = { running: false, text: '', at: null, error: null, loginWall: [] };
  }
  get d() { return this.store.data; }
  res(id) { return this.d.resources.find((r) => r.id === id); }
  log(text, level = 'info') {
    const d = this.d;
    d.log = d.log || [];
    d.log.push({ at: new Date().toISOString(), level, text });
    if (d.log.length > 300) d.log.splice(0, d.log.length - 300);
    this.notify('log');
  }
  setStatus(patch) { Object.assign(this.status, patch); this.notify('status', this.status); }

  postsOf(rid) { return (this.d.posts[rid] = this.d.posts[rid] || {}); }
  scanOf(rid) { return (this.d.scans[rid] = this.d.scans[rid] || {}); }

  materialMonth(m) { return monthKey(m.post && m.post.published ? m.post.published : m.addedAt); }

  // ---------- adding ----------
  async addMaterials(list) {
    const now = new Date().toISOString();
    const added = [];
    for (const it of list) {
      const m = {
        id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        resourceId: it.resourceId, type: it.type, kind: it.kind,
        fileName: it.fileName, size: it.size,
        duration: it.duration || null, width: it.width || null, height: it.height || null,
        thumb: it.thumb || null,
        hash: it.hash || null, hashes: it.hashes || null, frameAt: it.frameAt || null,
        ocrText: it.ocrText || '', ocrWords: OCR.words(it.ocrText || ''), hashV: it.hashes ? Hash.VERSION : null,
        link: (it.link || '').trim() || null,
        addedAt: now, status: 'searching', post: null, stats: null, history: []
      };
      this.d.materials.push(m);
      added.push(m);
    }
    await this.store.save();
    return added;
  }

  // ---------- one full pass ----------
  async run({ force = false, forceRes = null, visible = false } = {}) {
    if (!Ext.available()) { this.setStatus({ running: false, text: 'Розширення не встановлене', error: null }); return; }
    if (Ext.outdated()) { this.setStatus({ running: false, text: 'Оновіть розширення', error: null }); return; }
    if (this.running) { this.again = { force: this.again?.force || force, forceRes: forceRes || this.again?.forceRes }; return; }
    this.running = true;
    this.setStatus({ running: true, text: 'Починаю оновлення…', error: null, loginWall: [], needVisible: false });
    this.log(`Оновлення почалося${force ? ' (вручну)' : ''}. Розширення ${Ext.version()}.`);
    try {
      await this.resolveLinks();
      await this.search(force, forceRes, visible);
      await this.refreshStats(force);
      await this.closeMonths();
      this.d.settings.lastRun = new Date().toISOString();
      await this.store.save();
      this.setStatus({ running: false, text: 'Оновлено', at: this.d.settings.lastRun });
      const ms = this.d.materials;
      this.log(`Оновлення завершено. Знайдено ${ms.filter((m) => m.status === 'found').length}, шукаємо ${ms.filter((m) => m.status === 'searching').length}, перевірити ${ms.filter((m) => m.status === 'check').length}.`);
    } catch (e) {
      await this.store.save();
      this.setStatus({ running: false, text: 'Помилка оновлення', error: String(e && e.message || e) });
      this.log('Помилка: ' + String(e && e.message || e), 'error');
    } finally {
      try { await Ext.call('release'); } catch (e) {}
      this.running = false;
      this.notify('data');
      if (this.again) { const a = this.again; this.again = null; setTimeout(() => this.run(a), 500); }
    }
  }

  // Materials with a pasted link: go straight to that post.
  async resolveLinks() {
    for (const m of this.d.materials.filter((x) => x.link && !x.post)) {
      const r = this.res(m.resourceId);
      if (!r) continue;
      try {
      this.setStatus({ text: `Відкриваю посилання: ${m.fileName}` });
      const info = await scraper.resolveLink(m.link);
      if (!info || info.net !== r.net) { m.status = 'check'; m.note = 'Посилання не з цього ресурсу'; this.log(`${m.fileName}: посилання не розпізнано або воно з іншої мережі.`, 'warn'); continue; }
      if (info.net === 'IG' && info.handle && info.handle.toLowerCase() !== r.handle.toLowerCase()) {
        m.status = 'check'; m.note = `Посилання веде на @${info.handle}, а не на @${r.handle}`; continue;
      }
      const det = await scraper.detail(r, info.code, info.kind);
      this.log(`${m.fileName}: за посиланням прочитано лайки ${det.likes ?? '—'}, коментарі ${det.comments ?? '—'}, тривалість ${det.duration ? det.duration.toFixed(2) + ' с' : '—'}.`);
      const post = this.savePost(r, info.code, { kind: info.kind }, det);
      this.attach(m, post, 'link');
      if (m.kind === 'video' && m.duration && post.duration && Math.abs(post.duration - m.duration) > 0.6) {
        m.status = 'check'; m.note = 'Тривалість відео за посиланням не збігається з файлом';
      }
      await this.store.save(); this.notify('data');
      } catch (e) { this.log(`${r.net + " · " + r.name}: помилка: ${e && e.message || e}`, 'error'); }
    }
  }

  savePost(r, code, gridItem, det) {
    const posts = this.postsOf(r.id);
    const p = posts[code] || { code, firstSeen: new Date().toISOString() };
    Object.assign(p, {
      kind: det.kind || gridItem.kind, url: det.url, duration: det.duration ?? p.duration,
      published: det.published || p.published || null, caption: det.caption || p.caption || '',
      likes: det.likes ?? p.likes, comments: det.comments ?? p.comments, shares: det.shares ?? p.shares, videoUrl: det.videoUrl || p.videoUrl || null,
      views: gridItem.views ?? det.views ?? p.views ?? null, detailAt: new Date().toISOString()
    });
    if (det.image && !p.imgHash) p.image = det.image;
    posts[code] = p;
    return p;
  }

  // Fingerprint and caption text of a post's picture (photo or video cover), downloaded once.
  async analyse(p, url, wantText, langs) {
    if (!url) return;
    const needHash = !p.imgHash, needText = wantText && p.ocr == null;
    if (!needHash && !needText) return;
    try {
      const info = await scraper.imageInfo(url, needText, langs);
      if (needHash && info.hash) p.imgHash = info.hash;
      if (needText) p.ocr = info.text || '';
    } catch (e) { if (needText) p.ocr = ''; }
  }
  textSim(m, p) { return m.ocrWords && m.ocrWords.length >= 3 ? OCR.similarity(m.ocrWords, `${p.ocr || ''} ${p.caption || ''}`) : null; }

  // Compares the post's own video with the material frame by frame (same seconds).
  // Saved per material in p.frameDist: small = the same video, large = a different one.
  async frameCheck(p, m) {
    p.frameDist = p.frameDist || {};
    if (p.frameDist[m.id] !== undefined || !m.frameAt || !m.frameAt.length || !p.videoUrl) return p.frameDist[m.id];
    if (p.duration && m.duration && Math.abs(p.duration - m.duration) > 1.5) return undefined; // clearly a different video
    try {
      const frames = await Pages.videoFrameHashes(p.videoUrl, m.frameAt.map((x) => x.t));
      p.frameDist[m.id] = Hash.framesDistance(m.frameAt, frames);
    } catch (e) { p.frameDist[m.id] = null; }
    return p.frameDist[m.id];
  }

  // Posts seen on the material's page, most similar first, for picking by hand.
  candidates(m) {
    const taken = new Set(this.d.materials.filter((x) => x.post && x.id !== m.id && x.resourceId === m.resourceId).map((x) => x.post.code));
    const list = Object.values(this.postsOf(m.resourceId)).filter((p) => !taken.has(p.code) && (m.kind === 'photo' ? p.kind === 'photo' : p.kind !== 'photo'));
    const visOf = (p) => (p.imgHash ? Hash.best(m.hashes || [m.hash], p.imgHash) : 99);
    const frOf = (p) => (p.frameDist && p.frameDist[m.id] != null ? p.frameDist[m.id] : null);
    const txOf = (p) => this.textSim(m, p);
    const score = (p) => (m.kind === 'photo' ? visOf(p) : frOf(p) != null ? frOf(p) - 100 : p.duration && m.duration ? Math.abs(p.duration - m.duration) * 20 : 60 + visOf(p) / 10);
    return list.map((p) => ({ code: p.code, url: p.url, image: p.image || null, duration: p.duration || null, published: p.published || p.firstSeen, caption: p.caption || p.ocr || '', score: score(p) - 200 * (txOf(p) || 0), vis: visOf(p), frames: frOf(p), text: txOf(p) }))
      .sort((a, b) => a.score - b.score).slice(0, 30);
  }
  async pickPost(m, code) {
    const post = this.postsOf(m.resourceId)[code];
    if (!post) return;
    this.attach(m, post, 'manual');
    this.log(`${m.fileName}: публікацію вибрано вручну: ${post.url}`);
    await this.store.save();
    await this.refreshList([m]);
  }

  attach(m, post, by) {
    m.post = { code: post.code, url: post.url, published: post.published || (post.baseline ? m.addedAt : post.firstSeen), caption: post.caption, matchedBy: by };
    m.status = 'found';
    m.note = null;
    this.snapshot(m, post);
  }

  snapshot(m, post) {
    const s = { views: post.views ?? null, likes: post.likes ?? null, comments: post.comments ?? null, shares: post.shares ?? null, at: new Date().toISOString() };
    m.stats = s;
    m.history.push(s);
    if (m.history.length > 40) m.history.shift();
  }

  // Look through resources that still have unpublished materials.
  // How far back a material's publication can be: up to six months before it was added.
  boundFor(m) { const d = new Date(m.addedAt); return new Date(d.getFullYear(), d.getMonth() - 6, 1).getTime(); }

  async search(force, forceRes, visible) {
    const pending = this.d.materials.filter((m) => m.status === 'searching' && !m.link);
    const byRes = {};
    pending.forEach((m) => (byRes[m.resourceId] = byRes[m.resourceId] || []).push(m));
    for (const rid of Object.keys(byRes)) {
      const r = this.res(rid);
      if (!r || r.paused) continue;
      try {
        const scanInfo = this.scanOf(rid);
        if (!force && rid !== forceRes && scanInfo.lastSearch && Date.now() - new Date(scanInfo.lastSearch) < 2 * 3600000) continue;
        const mats = byRes[rid];
        const posts = this.postsOf(rid);
        const wantPhotos = mats.some((m) => m.kind === 'photo');
        const wantVideos = mats.some((m) => m.kind !== 'photo');
        const bound = Math.min(...mats.map((m) => this.boundFor(m)));
        const wantText = mats.some((m) => m.ocrWords && m.ocrWords.length >= 3);
        // Already searched all the way back for these materials: newer posts are at the top.
        const deep = mats.some((m) => !m.deepDone) || visible;
        let looked = 0, oldest = Infinity;
        this.setStatus({ text: `Шукаю публікації: ${r.net} · ${r.name}` });
        const res = await scraper.scan(r, { photos: wantPhotos, videos: wantVideos, maxRounds: deep ? 200 : 3, windowState: visible ? 'normal' : 'tab' }, async (items) => {
          for (const it of items) {
            looked++;
            if (it.kind === 'photo') {
              const p = posts[it.code] || this.savePost(r, it.code, it, { kind: 'photo', url: r.net === 'IG' ? `https://www.instagram.com/${r.handle}/p/${it.code}/` : `https://www.facebook.com/photo.php?fbid=${it.code}`, image: it.img });
              if (it.img && !p.image) p.image = it.img;
              await this.analyse(p, it.img || p.image, wantText, OCR.langsOf(r));
            } else {
              // Videos: hash the cover first; the post page (duration, date) is opened below.
              const p = posts[it.code] || (posts[it.code] = { code: it.code, kind: 'video', firstSeen: new Date().toISOString(), url: r.net === 'IG' ? `https://www.instagram.com/${r.handle}/reel/${it.code}/` : `https://www.facebook.com/reel/${it.code}/` });
              if (it.views != null) p.views = it.views;
              if (it.img && !p.image) p.image = it.img;
              await this.analyse(p, p.image, wantText, OCR.langsOf(r));
            }
          }
          // Open the post pages: first those whose cover looks like one of the materials, then the rest.
          const vids = items.filter((it) => it.kind !== 'photo').map((it) => posts[it.code]);
          const pend = mats.filter((m) => m.status === 'searching' && m.kind !== 'photo');
          const vis = (p) => Math.min(99, ...pend.map((m) => Hash.best(m.hashes || [m.hash], p.imgHash) - 40 * (this.textSim(m, p) || 0)));
          vids.sort((a, b) => vis(a) - vis(b)); // a similar cover is checked first; the frames decide
          // While scrolling, open only posts whose cover or caption looks like a material (the cover is always a frame).
          const plausible = (p) => !p.imgHash || pend.some((m) => Hash.best(m.hashes || [m.hash], p.imgHash) <= 22 || (this.textSim(m, p) || 0) >= 0.4);
          for (const p of vids) {
            if (!pend.length) break;
            if (!plausible(p)) continue;
            if (!(p.detailAt && p.duration)) {
              const det = await scraper.detail(r, p.code, 'video');
              this.savePost(r, p.code, { kind: 'video' }, det);
              await this.analyse(p, p.image, wantText, OCR.langsOf(r));
            }
            if (p.published) oldest = Math.min(oldest, new Date(p.published).getTime());
            for (const m of pend) if (m.status === 'searching') await this.frameCheck(p, m);
            if (vis(p) <= 12 || pend.some((m) => (p.frameDist && p.frameDist[m.id] != null && p.frameDist[m.id] <= 12) || (this.textSim(m, p) || 0) >= 0.7)) { this.match(r, mats); if (!mats.some((m) => m.status === 'searching' && m.kind !== 'photo')) break; }
          }
          this.match(r, mats);
          await this.store.save(); this.notify('data');
          const left = mats.filter((m) => m.status === 'searching').length;
          this.setStatus({ text: `Шукаю: ${r.net} · ${r.name} · переглянуто ${looked} публікацій${left ? `, ще шукаю ${left}` : ''}` });
          if (!left) return true; // everything found: stop scrolling
          if (oldest < bound) return true; // went back further than any of these could be
          return false;
        });
        if (mats.some((m) => m.status === 'searching' && m.kind !== 'photo')) {
          const pendV = mats.filter((m) => m.status === 'searching' && m.kind !== 'photo');
          const rest = Object.values(posts).filter((p) => p.kind === 'video' && !(p.detailAt && p.duration))
            .sort((a, b) => Math.min(...pendV.map((m) => Hash.best(m.hashes || [m.hash], a.imgHash))) - Math.min(...pendV.map((m) => Hash.best(m.hashes || [m.hash], b.imgHash))))
            .slice(0, 80);
          let n = 0;
          for (const p of rest) {
            this.setStatus({ text: `Перевіряю решту відео: ${r.net} · ${r.name} · ${++n} з ${rest.length}` });
            const det = await scraper.detail(r, p.code, 'video');
            this.savePost(r, p.code, { kind: 'video' }, det);
            await this.analyse(p, p.image, wantText, OCR.langsOf(r));
            for (const m of pendV) if (m.status === 'searching') await this.frameCheck(p, m);
            this.match(r, mats);
            if (!pendV.some((m) => m.status === 'searching')) break;
          }
          await this.store.save();
        }
        this.match(r, mats, true);
        const nv = res.items.filter((x) => x.kind !== 'photo').length, np = res.items.length - nv;
        this.log(`${r.net} · ${r.name}: переглянуто ${nv} відео і ${np} фото${res.stopped ? '' : ', до кінця доступного'}${res.loginWall ? ', але сторінка просить увійти' : ''}.`, res.items.length ? 'info' : 'warn');
        if (res.loginWall) { this.status.loginWall.push(r.net); continue; }
        if (res.stuck && !visible) { this.status.needVisible = true; this.log(`${r.net} · ${r.name}: у фоновій вкладці сторінка не довантажує старші пости. Натисніть «Шукати глибше» на головній.`, 'warn'); }
        scanInfo.baselineDone = true;
        scanInfo.lastSearch = new Date().toISOString();
        for (const m of mats) {
          if (m.status !== 'searching') { m.searchNote = null; this.log(`${m.fileName}: знайдено публікацію ${m.post && m.post.url}`); continue; }
          if (deep && !res.stuck) m.deepDone = true;
          const ps = Object.values(posts);
          if (m.kind === 'photo') {
            const withHash = ps.filter((p) => p.kind === 'photo' && p.imgHash);
            const bestD = Math.min(99, ...withHash.map((p) => Hash.best(m.hashes || [m.hash], p.imgHash)));
            m.searchNote = { at: new Date().toISOString(), text: withHash.length ? `Переглянуто ${withHash.length} фото на сторінці, схожого немає (найближче: відмінність ${bestD} з 64, потрібно ≤ 12).` : 'На сторінці не видно жодного фото.' };
            this.log(`${m.fileName}: ${m.searchNote.text}`, 'warn');
          } else {
            const ds = ps.filter((p) => p.kind === 'video' && p.duration).map((p) => p.duration);
            const near = ds.length ? Math.min(...ds.map((d) => Math.abs(d - (m.duration || 0)))) : null;
            const checked = ps.filter((p) => p.frameDist && p.frameDist[m.id] != null);
            const bestF = checked.length ? Math.min(...checked.map((p) => p.frameDist[m.id])) : null;
            m.searchNote = { at: new Date().toISOString(), text: ds.length ? `Переглянуто ${ds.length} відео на сторінці${checked.length ? `, у ${checked.length} з подібною тривалістю порівняно кадри (найближче: відмінність ${bestF} з 64, потрібно ≤ 12)` : near != null ? `, жодного з подібною тривалістю (найближча різниця ${near.toFixed(2)} с)` : ''}. Схожого немає.` : 'На сторінці не видно жодного відео.' };
            this.log(`${m.fileName}: ${m.searchNote.text}`, 'warn');
          }
        }
        const fresh = mats.filter((m) => m.status !== 'searching' && m.post);
        if (fresh.length) await this.refreshList(fresh);
        await this.store.save(); this.notify('data');
      } catch (e) { this.log(`${r.net + " · " + r.name}: помилка: ${e && e.message || e}`, 'error'); }
    }
  }

  async hashImages(r) {
    for (const p of Object.values(this.postsOf(r.id))) {
      if (p.kind === 'photo' && p.image && !p.imgHash) {
        try { p.imgHash = await scraper.imageHash(p.image); } catch (e) {}
      }
    }
  }

  // final: the scan is over, so weaker matches (same duration, different-looking cover) may be used too.
  match(r, mats, final = false) {
    const posts = Object.values(this.postsOf(r.id));
    const taken = new Set(this.d.materials.filter((m) => m.post && m.resourceId === r.id).map((m) => m.post.code));
    const tol = 0.06; // durations come from the page source with millisecond precision; re-encoding shifts them by a frame at most
    for (const m of mats.sort((a, b) => new Date(a.addedAt) - new Date(b.addedAt))) {
      if (m.status !== 'searching') continue;
      const after = this.boundFor(m);
      const okDate = (p) => !p.published || new Date(p.published).getTime() >= after;
      let cands;
      if (m.kind === 'video') {
        // What is in the picture comes first; the duration confirms it.
        const H = m.hashes || [m.hash];
        const scored = posts.filter((p) => p.kind === 'video' && okDate(p) && !taken.has(p.code)).map((p) => {
          const vis = p.imgHash ? Hash.best(H, p.imgHash) : null;
          const dur = p.duration && m.duration ? Math.abs(p.duration - m.duration) <= tol : null;
          const fr = p.frameDist ? p.frameDist[m.id] : null;
          const tx = this.textSim(m, p);
          let level = 0;
          if (tx != null && tx >= 0.7 && !(fr != null && fr >= 25)) level = 5;     // the same unique caption on the video
          else if (fr != null && fr <= 12) level = 4;                               // the post's own video has the same frames: decisive
          else if (fr != null && fr >= 20) level = 0;                          // frames differ: a different video, whatever the duration or cover
          else if (fr != null) level = 1;                                      // frames only partly alike: offer it for checking at the end
          else if (vis != null && vis <= 12 && dur !== false) level = 3;          // same picture, duration agrees or is unknown
          else if (dur && (vis == null || vis <= 24)) level = 2;              // same duration, picture similar or no cover
          else if (dur) level = 1;                                             // same duration, cover looks different
          if (level >= 3 && tx != null && tx < 0.2 && (p.ocr || '').split(' ').length >= 3) level = 0; // a different caption: not this one
          return { p, vis: vis == null ? 99 : vis, level };
        }).filter((x) => x.level >= 3 || (x.level === 2 && (final || x.vis === 99)) || (x.level === 1 && final)).sort((a, b) => b.level - a.level || a.vis - b.vis);
        if (scored.length) {
          const top = scored.filter((x) => x.level === scored[0].level);
          // Two posts that look the same for this material: let the person check.
          const unsure = top.length > 1 && (scored[0].level < 3 || (scored[0].level === 3 && top[1].vis - top[0].vis < 4));
          cands = unsure ? top.map((x) => x.p) : [top[0].p];
          if (scored[0].level === 1) m.__weak = true;
        } else cands = [];
      } else {
        const all = posts.filter((p) => p.kind === 'photo' && okDate(p) && !taken.has(p.code));
        // The caption on the picture is unique: a clear text match decides.
        const byText = all.map((p) => ({ p, t: this.textSim(m, p) })).filter((x) => x.t != null && x.t >= 0.7).sort((a, b) => b.t - a.t);
        if (byText.length && (byText.length === 1 || byText[0].t - byText[1].t >= 0.15)) cands = [byText[0].p];
        else {
          // Otherwise the picture, but not when its caption is clearly a different one.
          const scored = all.filter((p) => p.imgHash).map((p) => ({ p, d: Hash.best(m.hashes || [m.hash], p.imgHash) }))
            .filter((x) => { const t = this.textSim(m, x.p); return !(t != null && t < 0.2 && (x.p.ocr || '').split(' ').length >= 3); });
          const hit = Hash.pick(scored);
          cands = hit ? [hit.p] : byText.length ? byText.map((x) => x.p) : [];
        }
      }
      if (!cands.length) continue;
      const best = cands[0];
      this.attach(m, best, m.kind === 'video' ? 'video' : 'image');
      if (m.__weak) { m.status = 'check'; m.note = 'Тривалість збігається, але обкладинка не схожа на кадри відео. Перевірте посилання.'; delete m.__weak; }
      if (cands.length > 1) { m.status = 'check'; m.note = `Знайдено ${cands.length} схожі публікації, перевірте посилання`; }
      taken.add(best.code);
    }
  }

  // Refresh every N days from publication until the month's report is closed.
  async refreshStats(force) {
    const hours = this.d.settings.refreshHours || 5;
    const open = (m) => !this.d.reports[this.materialMonth(m)];
    const due = this.d.materials.filter((m) => m.post && open(m) && (force || !m.stats || Date.now() - new Date(m.stats.at) >= hours * 3600000));
    await this.refreshList(due);
  }

  async refreshList(list) {
    const byRes = {};
    list.forEach((m) => (byRes[m.resourceId] = byRes[m.resourceId] || []).push(m));
    for (const rid of Object.keys(byRes)) {
      const r = this.res(rid);
      if (!r) continue;
      try {
      this.setStatus({ text: `Оновлюю статистику: ${r.net} · ${r.name}` });
      const vids = byRes[rid].filter((m) => m.kind !== 'photo');
      const codes = vids.map((m) => m.post.code);
      // Views exist only for videos, and only in the grid; photos need just their own page.
      // Scroll the reels list until every one of these videos has been seen (views are shown only there).
      const want = new Set(codes);
      const g = codes.length ? await scraper.scan(r, { videos: true, photos: false, feed: false, maxRounds: 200 }, async (items) => { items.forEach((it) => { if (it.views != null) want.delete(it.code); }); return want.size === 0; }) : { items: [], loginWall: false };
      if (g.loginWall) this.status.loginWall.push(r.net);
      if (want.size) this.log(`${r.net} · ${r.name}: перегляди для ${want.size} старих відео не знайдено у списку, решту даних оновлено.`, 'warn');
      const posts = this.postsOf(rid);
      for (const m of byRes[rid]) {
        const gi = g.items.find((x) => x.code === m.post.code) || { kind: m.kind };
        const det = await scraper.detail(r, m.post.code, m.kind === 'photo' ? 'photo' : 'video');
        const p = this.savePost(r, m.post.code, gi, det);
        if (m.post && p.published) m.post.published = p.published;
        if (m.post && p.caption && !m.post.caption) m.post.caption = p.caption;
        this.snapshot(m, p);
      }
      this.scanOf(rid).lastStats = new Date().toISOString();
      await this.store.save(); this.notify('data');
      } catch (e) { this.log(`${r.net + " · " + r.name}: помилка: ${e && e.message || e}`, 'error'); }
    }
  }

  // On/after the 1st: final refresh of last month's materials, then freeze the report.
  async closeMonths() {
    const cur = currentMonth();
    const months = [...new Set(this.d.materials.map((m) => this.materialMonth(m)))].filter((k) => k < cur && !this.d.reports[k]);
    for (const k of months.sort()) {
      const mats = this.d.materials.filter((m) => this.materialMonth(m) === k && m.post);
      this.setStatus({ text: `Закриваю звіт за ${k}` });
      await this.refreshList(mats);
      this.d.reports[k] = this.buildReport(k, true);
      await this.store.save(); this.notify('data');
    }
  }

  buildReport(k, closing = false) {
    const mats = this.d.materials.filter((m) => this.materialMonth(m) === k);
    const rows = mats.map((m) => {
      const r = this.res(m.resourceId) || {};
      return {
        id: m.id, fileName: m.fileName, type: m.type, kind: m.kind, resource: `${r.net} · ${r.name}`, handle: r.handle,
        url: m.post ? m.post.url : null, published: m.post ? m.post.published : null, caption: m.post ? m.post.caption : '',
        status: m.status, views: m.stats ? m.stats.views : null, likes: m.stats ? m.stats.likes : null,
        comments: m.stats ? m.stats.comments : null, shares: m.stats ? m.stats.shares : null
      };
    });
    const sum = (f) => rows.reduce((a, r) => a + (r[f] || 0), 0);
    const types = ['Монтаж', 'Кадр самостійний', 'Кадр спільний', 'AI'].map((t) => {
      const rs = rows.filter((r) => r.type === t);
      return { type: t, count: rs.length, views: rs.reduce((a, r) => a + (r.views || 0), 0) };
    });
    return {
      month: k, closedAt: closing ? new Date().toISOString() : null, rows, types,
      totals: { count: rows.length, found: rows.filter((r) => r.url).length, views: sum('views'), likes: sum('likes'), comments: sum('comments'), shares: sum('shares'), hot: rows.filter((r) => (r.views || 0) >= 100000).length }
    };
  }
}

