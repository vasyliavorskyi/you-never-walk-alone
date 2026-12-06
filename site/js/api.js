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
      version: '1.0.0', ext: Ext.version()
    };
  }
  return {
    async init() {
      await Store.load();
      engine = new Engine(Store, (ch, payload) => { if (ch === 'status') emit('status', payload); if (ch === 'data') emit('data', state()); });
      window.__engine = engine;
      // Older photo materials: add crop-aware hashes from the stored thumbnail.
      let changed = false;
      for (const m of Store.data.materials) if (m.kind === 'photo' && !m.hashes && m.thumb) { m.hashes = await Hash.variants(m.thumb); changed = true; }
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
    refresh() { engine.run({ force: true }); return true; },
    login(net) { return Ext.call('openLogin', { net }).catch(() => window.open(net === 'IG' ? 'https://www.instagram.com/accounts/login/' : 'https://www.facebook.com/login/', '_blank')); },
    async loginStatus() { try { return await Ext.call('loginStatus'); } catch (e) { return { IG: false, FB: false }; } },
    open(url) { window.open(url, '_blank', 'noopener'); },
    async exportReport(month) { const rep = Store.data.reports[month] || engine.buildReport(month); await exportReportXlsx(rep); return true; },
    exportBackup() { download(new Blob([JSON.stringify(Store.data)], { type: 'application/json' }), `You never walk alone backup ${new Date().toISOString().slice(0, 10)}.json`); },
    async importBackup(file) { const d = JSON.parse(await file.text()); if (!d || !Array.isArray(d.resources) || !Array.isArray(d.materials)) throw new Error('Це не файл резервної копії'); await Store.replace(d); return state(); },
    on(ch, fn) { (handlers[ch] = handlers[ch] || []).push(fn); }
  };
})();
