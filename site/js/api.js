// The same "api" the desktop version had, now running entirely in the browser.
const api = (() => {
  const handlers = {};
  const emit = (ch, p) => (handlers[ch] || []).forEach((f) => f(p));
  let engine = null;
  function state() {
    const d = Store.data, cur = currentMonth();
    return {
      resources: d.resources, materials: d.materials, settings: d.settings, status: engine.status, currentMonth: cur,
      current: engine.buildReport(cur),
      reports: Object.values(d.reports).sort((a, b) => (a.month < b.month ? 1 : -1)),
      openMonths: [...new Set(d.materials.map((m) => engine.materialMonth(m)))].filter((k) => k < cur && !d.reports[k]).map((k) => engine.buildReport(k)),
      version: (document.querySelector('meta[name=build]') || {}).content || 'dev', ext: Ext.version()
    };
  }
  return {
    async init() {
      await Store.load();
      engine = new Engine(Store, (ch, payload) => { if (ch === 'status') emit('status', payload); if (ch === 'data') emit('data', state()); if (ch === 'log') emit('log'); });
      window.__engine = engine;
      // Older photo materials: add crop-aware hashes from the stored thumbnail.
      let changed = false;
      // A new version of the site: re-read the statistics of every open month and search again
      // for anything not found, so fixes apply to materials that were added before them.
      const build = (document.querySelector('meta[name=build]') || {}).content || 'dev';
      if (Store.data.lastBuild !== build && !build.startsWith('__')) {
        const cur = currentMonth();
        for (const m of Store.data.materials) {
          if (m.post && m.stats && !Store.data.reports[engine.materialMonth(m)]) m.stats.at = new Date(0).toISOString();
          if (m.status === 'searching') { delete m.deepDone; const sc = Store.data.scans[m.resourceId]; if (sc) sc.lastSearch = null; }
        }
        Store.data.lastBuild = build; changed = true;
      }
      // Facebook views read from the feed were the post's age ("4 год"): drop them and read again from the reels list.
      if (!Store.data.fixFbViews) {
        for (const [rid, posts] of Object.entries(Store.data.posts)) if (rid.startsWith('fb:')) for (const p of Object.values(posts)) if (p.kind === 'video') p.views = null;
        for (const m of Store.data.materials) if (m.resourceId.startsWith('fb:') && m.kind !== 'photo' && m.stats) { m.stats.views = null; m.stats.at = new Date(0).toISOString(); }
        Store.data.fixFbViews = true; changed = true;
      }
      // Hashing changed: posts get new hashes on the next search; old frame comparisons are dropped.
      if (Store.data.hashV !== Hash.VERSION) {
        for (const posts of Object.values(Store.data.posts)) for (const p of Object.values(posts)) { delete p.imgHash; delete p.frameDist; }
        for (const sc of Object.values(Store.data.scans)) sc.lastSearch = null;
        for (const m of Store.data.materials) if (m.status === 'searching') delete m.deepDone;
        Store.data.hashV = Hash.VERSION; changed = true;
      }
      for (const m of Store.data.materials) if (m.kind === 'photo' && m.hashV !== Hash.VERSION && m.thumb) { m.hashes = await Hash.variants(m.thumb); m.hashV = Hash.VERSION; if (m.status === 'searching') { const s = Store.data.scans[m.resourceId]; if (s) s.lastSearch = null; } changed = true; }
      if (changed) await Store.save();
      return engine;
    },
    engine: () => engine,
    state: async () => state(),
    async addMaterials(list) { const added = await engine.addMaterials(list); setTimeout(() => engine.run({ forceRes: list[0] && list[0].resourceId }), 300); return { state: state(), ids: added.map((m) => m.id) }; },
    async updateMaterial(id, patch) {
      const m = Store.data.materials.find((x) => x.id === id);
      if (m) {
        for (const k of ['type', 'link', 'resourceId']) if (k in patch) m[k] = patch[k];
        if ('link' in patch || 'resourceId' in patch) { m.post = null; m.stats = null; m.status = 'searching'; m.note = null; }
        await Store.save(); setTimeout(() => engine.run({ forceRes: m.resourceId }), 500);
      }
      return state();
    },
    async deleteMaterial(id) { Store.data.materials = Store.data.materials.filter((x) => x.id !== id); await Store.save(); return state(); },
    async saveResource(r) {
      const list = Store.data.resources;
      const i = list.findIndex((x) => x.id === r.id);
      if (i >= 0) list[i] = { ...list[i], ...r }; else list.push({ ...r, id: (r.net === 'IG' ? 'ig:' : 'fb:') + r.handle });
      await Store.save(); return state();
    },
    async deleteResource(id) {
      if (Store.data.materials.some((m) => m.resourceId === id)) { const r = Store.data.resources.find((x) => x.id === id); if (r) r.paused = true; }
      else Store.data.resources = Store.data.resources.filter((x) => x.id !== id);
      await Store.save(); return state();
    },
    async inspectResource(link) { try { return await Pages.inspectPage(link); } catch (e) { return { error: e.message === 'Розширення не встановлене' ? 'Спершу встановіть розширення' : 'Не вдалося відкрити сторінку. Перевірте посилання.' }; } },
    async settings(patch) { Object.assign(Store.data.settings, patch); await Store.save(); return state(); },
    refresh(opts = {}) { engine.run({ force: true, ...opts }); return true; },
    login(net) { return Ext.call('openLogin', { net }).catch(() => window.open(net === 'IG' ? 'https://www.instagram.com/accounts/login/' : 'https://www.facebook.com/login/', '_blank')); },
    async loginStatus() { try { return await Ext.call('loginStatus'); } catch (e) { return { IG: false, FB: false }; } },
    open(url) { window.open(url, '_blank', 'noopener'); },
    async exportReport(month) { const rep = Store.data.reports[month] || engine.buildReport(month); await exportReportXlsx(rep); return true; },
    exportBackup() { download(new Blob([JSON.stringify(Store.data)], { type: 'application/json' }), `You never walk alone backup ${new Date().toISOString().slice(0, 10)}.json`); },
    async importBackup(file) { const d = JSON.parse(await file.text()); if (!d || !Array.isArray(d.resources) || !Array.isArray(d.materials)) throw new Error('Це не файл резервної копії'); await Store.replace(d); return state(); },
    candidates(id) { const m = Store.data.materials.find((x) => x.id === id); return m ? engine.candidates(m) : []; },
    async pickPost(id, code) { const m = Store.data.materials.find((x) => x.id === id); if (m) await engine.pickPost(m, code); return state(); },
    log: () => (Store.data.log || []).slice().reverse(),
    // Quick check: can the extension open one Instagram and one Facebook page and see posts?
    async diagnose(onStep) {
      const out = [];
      const add = (ok, text) => { out.push({ ok, text }); onStep && onStep(out); };
      if (!Ext.available()) { add(false, 'Розширення не знайдено на цій сторінці. Перевірте, що воно увімкнене, і оновіть сторінку.'); return out; }
      add(true, `Розширення підключене, версія ${Ext.version()}.`);
      try { const l = await Ext.call('loginStatus'); add(l.IG, l.IG ? 'Instagram: вхід виконано.' : 'Instagram: у Chrome не виконано вхід.'); add(l.FB, l.FB ? 'Facebook: вхід виконано.' : 'Facebook: у Chrome не виконано вхід.'); } catch (e) { add(false, 'Не вдалося перевірити вхід: ' + e.message); }
      const pending = Store.data.materials.filter((m) => m.status === 'searching').map((m) => m.resourceId);
      const pick = (net) => Store.data.resources.find((r) => r.net === net && !r.paused && pending.includes(r.id)) || Store.data.resources.find((r) => r.net === net && !r.paused);
      for (const net of ['IG', 'FB']) {
        const r = pick(net);
        if (!r) continue;
        try {
          const t0 = Date.now();
          const g = await Pages.grid(r, { maxScrolls: 1, photos: true, videos: true });
          const nv = g.items.filter((x) => x.kind !== 'photo').length, np = g.items.length - nv;
          add(g.items.length > 0 && !g.loginWall, `${r.net} · ${r.name}: видно ${nv} відео і ${np} фото за ${Math.round((Date.now() - t0) / 1000)} с${g.loginWall ? ' (сторінка просить увійти)' : ''}.`);
        } catch (e) { add(false, `${r.net} · ${r.name}: помилка: ${e.message}`); }
      }
      try { await Ext.call('release'); } catch (e) {}
      return out;
    },
    on(ch, fn) { (handlers[ch] = handlers[ch] || []).push(fn); }
  };
})();
