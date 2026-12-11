const SELF = ['lfcfvns', 'unitedfvns', 'barcafvns', 'madridfvns', 'sportukraineshorts'];

function defaultResources() {
  const fb = (handle, name, group) => ({ id: 'fb:' + handle, net: 'FB', handle, name, group, self: SELF.includes(handle), paused: false });
  const ig = (handle, name, group, lang) => ({ id: 'ig:' + handle, net: 'IG', handle, name, group, lang, self: SELF.includes(handle), paused: false });
  return [
    fb('footballtribuna', 'Tribuna Football', 'Флагман · Tribuna'),
    ig('tribunafootball', 'Tribuna Football', 'Флагман · Tribuna', 'EN'),
    ig('lfcfvns', 'Liverpool', 'Instagram · клуби', 'EN'),
    ig('unitedfvns', 'Manchester United', 'Instagram · клуби', 'EN'),
    ig('barcafvns', 'Barcelona', 'Instagram · клуби', 'EN'),
    ig('madridfvns', 'Real Madrid', 'Instagram · клуби', 'EN'),
    ig('tribuna_ua', 'Tribuna UA', 'Instagram · українська', 'UA'),
    fb('tribuna.liverpool.en', 'Liverpool', 'Facebook · англійська'),
    fb('tribuna.gooners.en', 'Arsenal', 'Facebook · англійська'),
    fb('tribuna.blues.en', 'Chelsea', 'Facebook · англійська'),
    fb('tribuna.united.en', 'Manchester United', 'Facebook · англійська'),
    fb('tribuna.madrid.en', 'Real Madrid', 'Facebook · англійська'),
    fb('tribuna.barcelona.en', 'Barcelona', 'Facebook · англійська'),
    fb('tribuna.dortmund.de', 'Borussia Dortmund', 'Facebook · німецька'),
    fb('tribuna.bayern', 'Bayern', 'Facebook · німецька'),
    fb('tribuna.barcelona.de', 'Barcelona', 'Facebook · німецька'),
    fb('fansdesrmadrid', 'Real Madrid', 'Facebook · німецька'),
    fb('tribuna.nerazzurro', 'Inter', 'Facebook · італійська'),
    fb('tribuna.milan', 'Milan', 'Facebook · італійська'),
    fb('tribuna.bianconero', 'Juventus', 'Facebook · італійська'),
    fb('tribuna.paris.frn', 'PSG', 'Facebook · французька'),
    fb('tribuna.barcelona.frn', 'Barcelona', 'Facebook · французька'),
    fb('tribuna.madrid.frn', 'Real Madrid', 'Facebook · французька'),
    fb('tribuna.barcelona.es', 'Barcelona', 'Facebook · іспанська'),
    fb('tribuna.madrid.es', 'Real Madrid', 'Facebook · іспанська'),
    fb('sportukraineshorts', 'Спорт України', 'Facebook · українська')
  ];
}


function emptyData() {
  return {
    version: 1,
    resources: defaultResources(),
    materials: [],
    posts: {},
    scans: {},
    reports: {},
    settings: { onboarded: false, refreshHours: 5, lastRun: null }
  };
}

// The whole state lives in the browser (IndexedDB) and is mirrored into the extension.
const Store = (() => {
  const DB = 'ynwa', OS = 'kv';
  let db = null;
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const get = (k) => new Promise((res, rej) => { const t = db.transaction(OS).objectStore(OS).get(k); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); });
  const put = (k, v) => new Promise((res, rej) => { const t = db.transaction(OS, 'readwrite'); t.objectStore(OS).put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
  let backupTimer = null;
  const api = {
    data: null,
    async load() {
      db = await open();
      let d = await get('data');
      if (!d && Ext.available()) {
        try { const b = await Ext.call('restore'); if (b && b.backup) d = b.backup; } catch (e) {}
      }
      api.data = d || emptyData();
      const e = emptyData();
      for (const k of Object.keys(e)) if (api.data[k] === undefined) api.data[k] = e[k];
      return api.data;
    },
    async save() {
      await put('data', api.data);
      clearTimeout(backupTimer);
      backupTimer = setTimeout(() => { if (Ext.available()) Ext.call('backup', { data: api.data }).catch(() => {}); }, 1500);
    },
    async replace(d) { api.data = d; await api.save(); }
  };
  return api;
})();
