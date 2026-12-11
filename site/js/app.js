/* global api */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('uk-UA'));
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const monthName = (k) => { const [y, m] = k.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
const dt = (s) => { if (!s) return '—'; const d = new Date(s); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()].slice(0, 3)}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const TYPES = ['Монтаж', 'Кадр самостійний', 'Кадр спільний', 'AI'];
const STATUS = { found: 'Знайдено', searching: 'Шукаємо публікацію', check: 'Перевірте' };
const ICON = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  link: '<svg viewBox="0 0 24 24" style="width:16px;height:16px;color:#5B616E"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  search: '<svg viewBox="0 0 24 24" style="width:16px;height:16px"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  dl: '<svg viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M12 4v12M7 11l5 5 5-5M4 20h16"/></svg>',
  trash: '<svg viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  edit: '<svg viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'
};

const EXT_LATEST = Ext.LATEST;
const verLess = Ext.less;
const EXT_ZIP = `ynwa-extension-${Ext.LATEST}.zip`;
let S = null;
const UI = { view: 'home', f: 'all', t: 'all', r: 'all', rep: null, add: null, wiz: null, login: { IG: false, FB: false } };

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), 3200); }
const resOf = (id) => S.resources.find((r) => r.id === id) || { net: '?', name: '?' };
const matOf = (id) => S.materials.find((m) => m.id === id);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

// ---------------- render ----------------
function render() {
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('on', b.dataset.view === UI.view));
  renderSidebox();
  const v = $('#view');
  if (UI.view === 'home') v.innerHTML = homeHTML();
  if (UI.view === 'reports') v.innerHTML = reportsHTML();
  if (UI.view === 'resources') v.innerHTML = resourcesHTML();
  if (UI.view === 'settings') v.innerHTML = settingsHTML();
}

function renderSidebox() {
  const hours = S.settings.refreshHours || 5;
  const found = S.materials.filter((m) => m.stats);
  let next = null;
  found.forEach((m) => { const t = new Date(m.stats.at).getTime() + hours * 36e5; if (!next || t < next) next = t; });
  const last = S.settings.lastRun;
  $('#sidebox').innerHTML = S.status.running
    ? `<b>Оновлення триває</b>${esc(S.status.text || '')}`
    : `<b>Наступне оновлення</b>${next ? (next <= Date.now() ? 'найближчим часом' : dt(next)) : 'після першої публікації'}<br>Останнє: ${last ? dt(last) : 'ще не було'}<br>Розширення: ${Ext.version() ? esc(Ext.version()) + (verLess(Ext.version(), EXT_LATEST) ? ' (є нова ' + EXT_LATEST + ')' : ' ✓') : 'не встановлене'}`;
}

// ---------------- search panel (everything about searching, on the home page) ----------------
function searchPanelHTML() {
  const st = S.status;
  const pending = S.materials.filter((m) => m.status !== 'found');
  const pendNets = new Set(pending.map((m) => resOf(m.resourceId).net));
  const issues = [];
  if (!Ext.available()) issues.push(['Розширення для Chrome не встановлене: без нього пошук не працює.', '<button class="btn small primary" data-act="extguide">Встановити (2 хв)</button>']);
  else if (Ext.outdated()) issues.push([`Потрібне розширення ${EXT_LATEST}, а встановлено ${esc(Ext.version())}. Стара версія не вміє гортати до старших постів.`, '<button class="btn small primary" data-act="extguide">Оновити (1 хв)</button>']);
  else if (verLess(Ext.version(), EXT_LATEST)) issues.push([`Є нова версія розширення ${EXT_LATEST}.`, '<button class="btn small" data-act="extguide">Оновити</button>']);
  if (Ext.available()) for (const n of ['IG', 'FB']) if (pendNets.has(n) && !UI.login[n]) issues.push([`${n === 'IG' ? 'Instagram' : 'Facebook'}: у Chrome не виконано вхід, тому частина публікацій прихована.`, `<button class="btn small" data-act="login" data-net="${n}">Увійти</button>`]);
  for (const n of [...new Set(st.loginWall || [])]) if (UI.login[n]) issues.push([`${n === 'IG' ? 'Instagram' : 'Facebook'} просить увійти ще раз.`, `<button class="btn small" data-act="login" data-net="${n}">Увійти</button>`]);
  if (st.needVisible && !st.running) issues.push(['У фоновій вкладці сторінка не довантажує старші пости.', '<button class="btn small primary" data-act="deeper">Шукати глибше</button>']);
  if (st.error && !st.running) issues.push([`Помилка під час пошуку: ${esc(st.error)}`, '<button class="btn small" data-act="refresh">Спробувати ще</button>']);
  if (!pending.length && !st.running && !issues.length) return '';

  const lg = api.log();
  const k = lg.findIndex((e) => e.text.startsWith('Оновлення почалося'));
  const events = lg.slice(0, k < 0 ? 6 : k + 1).filter((e) => !e.text.startsWith('Оновлення почалося')).slice(0, 6);
  const head = st.running
    ? `<span class="st searching" style="display:inline-flex;gap:6px;align-items:center"><span class="spin" style="width:10px;height:10px"></span>Йде пошук</span>`
    : `<span class="muted">${S.settings.lastRun ? 'Остання перевірка: ' + dt(S.settings.lastRun) : 'Ще не запускався'}</span>`;
  return `<section class="card" style="margin-bottom:20px">
    <div class="cardhead"><div class="row" style="gap:12px"><h2>Пошук публікацій</h2>${head}</div>
      <button class="btn small" data-act="refresh" ${st.running || !Ext.available() || Ext.outdated() ? 'disabled' : ''}>${ICON.refresh}Шукати зараз</button></div>
    <div style="padding:14px 20px;display:flex;flex-direction:column;gap:10px">
      ${issues.map(([t, b]) => `<div class="status warn" style="margin:0;justify-content:space-between"><span>${t}</span>${b}</div>`).join('')}
      ${st.running ? `<div class="status" style="margin:0"><div class="spin"></div><span>${esc(st.text || 'Готуюсь…')}</span></div>` : ''}
      ${pending.map((m) => { const r = resOf(m.resourceId); return `<div class="frow" style="align-items:center">
        <div class="thumb ${m.kind === 'photo' ? 'photo' : ''}" style="background-image:url('${m.thumb || ''}')"></div>
        <div class="grow"><b>${esc(m.fileName)}</b> <span class="muted">· ${esc(r.net + ' · ' + r.name)} · ${m.kind === 'photo' ? 'фото' : 'відео'}</span>${m.ocrText ? `<div style="font-size:12px;margin-top:2px">Напис: «${esc(m.ocrText.slice(0, 120))}»</div>` : ''}
          <div style="font-size:13px;margin-top:3px;color:${m.status === 'check' ? '#8A4B00' : '#3B404B'}">${m.status === 'check' ? esc(m.note || 'Знайдено, але варто перевірити.') : st.running ? 'Шукаю…' : m.searchNote ? esc(m.searchNote.text) : 'Ще не шукали.'}</div></div>
        <button class="btn small ${m.status === 'check' ? '' : 'primary'}" data-act="edit" data-id="${m.id}">${m.status === 'check' ? 'Перевірити' : 'Обрати вручну'}</button></div>`; }).join('')}
      ${events.length ? `<details ${st.running ? 'open' : ''}><summary class="muted" style="cursor:pointer">Що робила програма під час ${st.running ? 'цього' : 'останнього'} пошуку</summary>
        <div style="margin-top:6px;font-size:12px;line-height:1.6">${events.map((e) => `<div style="color:${LOGC[e.level] || '#3B404B'}"><span class="muted">${dt(e.at)}</span> · ${esc(e.text)}</div>`).join('')}</div></details>` : ''}
      ${!pending.length && !st.running ? '<div class="ok">Усі матеріали знайдено ✓</div>' : ''}
    </div></section>`;
}

function homeHTML() {
  const k = S.currentMonth;
  const [y, m] = k.split('-');
  const last = new Date(+y, +m, 0).getDate();
  const rep = S.current;
  const t = rep.totals;
  let rows = rep.rows.map((r) => ({ ...r, m: matOf(r.id) }));
  const counts = { all: rows.length, hot: rows.filter((r) => (r.views || 0) >= 1e5).length, wait: rows.filter((r) => r.status !== 'found').length };
  if (UI.f === 'hot') rows = rows.filter((r) => (r.views || 0) >= 1e5);
  if (UI.f === 'wait') rows = rows.filter((r) => r.status !== 'found');
  if (UI.t !== 'all') rows = rows.filter((r) => r.type === UI.t);
  rows.sort((a, b) => new Date(b.m.addedAt) - new Date(a.m.addedAt));
  const shares = rep.rows.some((r) => r.shares != null);
  return `
  <div class="top">
    <div><div class="eyebrow">Поточний звітний період · 1–${last} ${MONTHS_GEN[+m - 1]}</div><h1>${monthName(k)}</h1></div>
    <div class="row">
      <button class="btn" data-act="refresh" ${S.status.running ? 'disabled' : ''}>${ICON.refresh}Оновити зараз</button>
      <button class="btn primary big" data-act="add">${ICON.plus}Додати матеріал</button>
    </div>
  </div>
  ${searchPanelHTML()}
  <div class="kpis">
    ${kpi('Матеріалів за місяць', fmt(t.count), `${t.found} знайдено · ${t.count - t.found} шукаємо`)}
    ${kpi('Перегляди', fmt(t.views), 'по всіх ресурсах')}
    ${kpi('Лайки', fmt(t.likes), '')}
    ${kpi('Коментарі', fmt(t.comments), '')}
    ${kpi('Поширення', shares ? fmt(t.shares) : '—', 'тільки Facebook')}
    ${kpi('Матеріалів 100K+', fmt(t.hot), 'підуть у звіт окремо')}
  </div>
  <section class="card">
    <div class="cardhead">
      <h2>Мої публікації за ${MONTHS_GEN[+m - 1]}</h2>
      <div class="row">
        ${[['all', 'Усі'], ['hot', '100K+'], ['wait', 'Не знайдено']].map(([id, l]) => `<button class="pill ${UI.f === id ? 'on' : ''}" data-act="f" data-v="${id}">${l} · ${counts[id]}</button>`).join('')}
        <label class="selectpill">Тип:<select data-act="t">${['all', ...TYPES].map((x) => `<option value="${x}" ${UI.t === x ? 'selected' : ''}>${x === 'all' ? 'Усі типи' : x}</option>`).join('')}</select></label>
      </div>
    </div>
    ${rows.length ? `<div class="scroll"><table style="min-width:980px">
      <thead><tr><th>Матеріал</th><th>Тип</th><th>Ресурс</th><th>Посилання</th><th>Опубліковано</th><th class="num">Перегляди</th><th class="num" title="У Facebook — усі реакції разом">Лайки/реакції</th><th class="num">Коментарі</th><th class="num">Поширення</th><th>Статус</th><th></th></tr></thead>
      <tbody>${rows.map(rowHTML).join('')}</tbody></table></div>`
      : `<div class="empty"><b>${counts.all ? 'Нічого не знайдено за цим фільтром' : 'Цього місяця ще немає матеріалів'}</b>${counts.all ? '' : 'Натисніть «Додати матеріал» наприкінці дня, щоб програма почала відстежувати ролики.'}</div>`}
    <div class="foot">Статистика кожного матеріалу оновлюється кожні ${S.settings.refreshHours || 5} год, від публікації до 1 числа наступного місяця. Тоді звіт закривається і переходить в «Історію звітів».</div>
  </section>`;
}
const shortUrl = (u) => { const m = u.match(/\/(reel|p)\/([^/?#]+)/); return m ? `${m[1]}/${m[2].slice(0, 12)}` : 'відкрити'; };
const kpi = (l, v, s) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;

function rowHTML(r) {
  const m = r.m;
  const hot = (r.views || 0) >= 1e5;
  return `<tr>
    <td><div class="cell-file"><div class="thumb ${m.kind === 'photo' ? 'photo' : ''}" style="background-image:url('${m.thumb || ''}')"></div>
      <div><b title="${esc(r.caption || m.fileName)}">${esc(r.caption || m.fileName)}</b><div class="muted">${esc(m.fileName)}${m.duration ? ' · ' + Math.floor(m.duration / 60) + ':' + String(Math.round(m.duration % 60)).padStart(2, '0') : ' · фото'}</div></div></div></td>
    <td><span class="tag">${esc(r.type)}</span></td>
    <td style="white-space:nowrap">${esc(r.resource)}</td>
    <td style="white-space:nowrap">${r.url ? `<a data-act="open" data-url="${esc(r.url)}">${esc(shortUrl(r.url))} ↗</a>` : '<span class="muted">—</span>'}</td>
    <td style="white-space:nowrap">${dt(r.published)}</td>
    <td class="num" style="font-weight:600">${hot ? '<span class="hot">100K+</span>' : ''}${fmt(r.views)}${m.stats && m.stats.at && new Date(m.stats.at).getTime() > 0 ? `<div class="muted" style="font-weight:400;font-size:11px">станом на ${dt(m.stats.at)}</div>` : m.post ? '<div class="muted" style="font-weight:400;font-size:11px">оновлюється…</div>' : ''}</td>
    <td class="num">${fmt(r.likes)}</td><td class="num">${fmt(r.comments)}</td><td class="num">${fmt(r.shares)}</td>
    <td><span class="st ${r.status}" title="${esc(m.note || '')}">${STATUS[r.status] || r.status}</span>${r.status !== 'found' ? `<div style="margin-top:4px"><a data-act="edit" data-id="${m.id}" style="font-size:12px">Обрати вручну</a></div>` : ''}${m.note ? `<div class="muted" style="max-width:200px;margin-top:4px">${esc(m.note)}</div>` : ''}</td>
    <td style="white-space:nowrap"><button class="iconbtn" title="Змінити" aria-label="Змінити" data-act="edit" data-id="${m.id}">${ICON.edit}</button></td>
  </tr>`;
}

// ---------------- reports ----------------
function reportsHTML() {
  const items = [{ rep: S.current, badge: ['Збираємо', 'open'] }, ...S.openMonths.map((r) => ({ rep: r, badge: ['Закривається', 'wait'] })), ...S.reports.map((r) => ({ rep: r, badge: ['Закрито', 'closed'] }))];
  if (!UI.rep || !items.some((i) => i.rep.month === UI.rep)) UI.rep = (items[1] || items[0]).rep.month;
  const sel = items.find((i) => i.rep.month === UI.rep);
  const r = sel.rep, t = r.totals;
  const top = r.rows.filter((x) => (x.views || 0) >= 1e5).sort((a, b) => b.views - a.views);
  return `
  <div class="top"><div><h1>Історія звітів</h1><div class="eyebrow" style="margin-top:6px">Звіт за місяць закривається 1 числа наступного: статистика фіксується і більше не змінюється.</div></div></div>
  <div class="split">
    <div class="months">${items.map((i) => `<button class="month ${i.rep.month === UI.rep ? 'on' : ''}" data-act="rep" data-v="${i.rep.month}">
      <span class="t">${monthName(i.rep.month)}<span class="badge ${i.badge[1]}">${i.badge[0]}</span></span>
      <span class="muted">${i.rep.totals.count} матеріалів · ${fmt(i.rep.totals.views)} переглядів</span></button>`).join('')}</div>
    <section class="card" style="flex:1;min-width:520px">
      <div class="cardhead"><div><h2 style="font-size:20px">${monthName(r.month)}</h2><div class="muted" style="margin-top:2px">${r.closedAt ? 'Закрито ' + dt(r.closedAt) : sel.badge[1] === 'wait' ? 'Чекає на фінальне оновлення' : 'Поточний місяць, звіт закриється 1 числа'}</div></div>
        <button class="btn dark" data-act="export" data-v="${r.month}" ${t.count ? '' : 'disabled'}>${ICON.dl}Завантажити Excel</button></div>
      <div class="repkpis">${[['Матеріалів', t.count], ['Перегляди', t.views], ['Лайки', t.likes], ['100K+', t.hot]].map(([l, v]) => `<div><div class="muted">${l}</div><div style="font-size:22px;font-weight:700;margin-top:4px">${fmt(v)}</div></div>`).join('')}</div>
      <div style="padding:16px 20px 10px"><h3>За типами контенту</h3></div>
      <div class="typecards">${r.types.map((x) => `<div class="typecard"><div style="font-weight:600;font-size:13px">${x.type}</div><div style="font-size:20px;font-weight:700;margin-top:6px">${fmt(x.views)}</div><div class="muted">${x.count} шт. · ${pct(x.views, t.views)}%</div><div class="bar"><i style="width:${pct(x.views, t.views)}%"></i></div></div>`).join('')}</div>
      <div style="padding:20px 20px 6px;display:flex;align-items:center;gap:8px"><span class="hot">100K+</span><h3>Матеріали, що набрали понад 100 тис. переглядів</h3></div>
      ${top.length ? `<div class="scroll"><table><thead><tr><th>Матеріал</th><th>Тип</th><th>Ресурс</th><th>Посилання</th><th class="num">Перегляди</th></tr></thead><tbody>
        ${top.map((x) => `<tr><td style="font-weight:600">${esc(x.caption || x.fileName)}</td><td>${esc(x.type)}</td><td style="white-space:nowrap">${esc(x.resource)}</td><td><a data-act="open" data-url="${esc(x.url)}">відкрити ↗</a></td><td class="num" style="font-weight:700">${fmt(x.views)}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty" style="padding:24px">Поки немає матеріалів понад 100 тис. переглядів</div>'}
      <div class="foot">Повний список усіх матеріалів місяця є у файлі Excel на окремому аркуші.</div>
    </section>
  </div>`;
}

// ---------------- resources ----------------
function groups(list) {
  const g = [];
  list.forEach((r) => { let x = g.find((y) => y.name === r.group); if (!x) g.push((x = { name: r.group, items: [] })); x.items.push(r); });
  return g;
}
function resourcesHTML() {
  const gs = groups(S.resources);
  return `
  <div class="top"><div><h1>Ресурси</h1><div class="eyebrow" style="margin-top:6px">${S.resources.length} сторінок · позначка «Публікую сам» підсвічує поле посилання при додаванні</div></div>
    <button class="btn primary" data-act="newres">${ICON.plus}Новий ресурс</button></div>
  ${gs.map((g) => `<section class="card" style="margin-bottom:14px"><div class="cardhead" style="padding:12px 20px"><h3>${esc(g.name)}</h3><span class="muted">${g.items.length}</span></div>
    <table><tbody>${g.items.map((r) => `<tr>
      <td style="width:50%"><div style="display:flex;align-items:center;gap:10px"><span class="net ${r.net}">${r.net}</span><div><b>${esc(r.name)}</b><div class="muted"><a data-act="open" data-url="${r.net === 'IG' ? 'https://www.instagram.com/' : 'https://www.facebook.com/'}${esc(r.handle)}">${r.net === 'IG' ? '@' : 'fb.com/'}${esc(r.handle)}</a>${r.lang ? ' · ' + esc(r.lang) : ''}</div></div></div></td>
      <td><label class="row" style="gap:6px"><input type="checkbox" data-act="resflag" data-id="${r.id}" data-k="self" ${r.self ? 'checked' : ''}>Публікую сам</label></td>
      <td><label class="row" style="gap:6px"><input type="checkbox" data-act="resflag" data-id="${r.id}" data-k="paused" ${r.paused ? 'checked' : ''}>На паузі</label></td>
      <td class="num"><button class="iconbtn" title="Видалити" aria-label="Видалити ${esc(r.name)}" data-act="delres" data-id="${r.id}">${ICON.trash}</button></td>
    </tr>`).join('')}</tbody></table></section>`).join('')}`;
}

// ---------------- settings ----------------
function settingsHTML() {
  const s = S.settings;
  const ext = Ext.version();
  return `
  <div class="top"><h1>Налаштування</h1></div>
  <section class="card" style="max-width:760px;margin-bottom:16px"><div class="cardhead"><h2>Розширення для Chrome</h2>${ext ? `<span class="ok">✓ встановлено, версія ${esc(ext)}</span>` : '<span class="st check">не встановлено</span>'}</div>
    <div style="padding:16px 20px;display:flex;flex-direction:column;gap:12px">
      <div class="note">Розширення відкриває сторінки Instagram і Facebook у фоновому вікні Chrome і передає сайту перегляди, лайки й тривалість відео. Якщо сайт закритий, воно саме відкриває його раз на дві години, щоб перевірити нові публікації, тож Chrome варто тримати відкритим.</div>
      <div class="row"><button class="btn" data-act="extguide">${ext ? 'Як оновити або перевстановити' : 'Як встановити'}</button></div>
    </div></section>
  <section class="card" style="max-width:760px;margin-bottom:16px"><div class="cardhead"><h2>Вхід у соцмережі</h2></div>
    <div style="padding:16px 20px;display:flex;flex-direction:column;gap:12px">
      <div class="note">Розширення використовує ваш звичайний вхід у Chrome. Просто увійдіть в Instagram і Facebook у Chrome, як завжди (Touch ID і «Продовжити з Facebook» теж працюють). Програма лише переглядає публічні сторінки й не бачить паролів.</div>
      ${['IG', 'FB'].map((n) => `<div class="row" style="justify-content:space-between"><div class="row"><span class="net ${n}">${n}</span><b>${n === 'IG' ? 'Instagram' : 'Facebook'}</b>${UI.login[n] ? '<span class="ok">✓ виконано вхід</span>' : '<span class="muted">не виконано вхід</span>'}</div><button class="btn small" data-act="login" data-net="${n}">${UI.login[n] ? 'Відкрити' : 'Увійти'}</button></div>`).join('')}
    </div></section>
  <section class="card" style="max-width:760px;margin-bottom:16px"><div class="cardhead"><h2>Оновлення</h2></div>
    <div style="padding:16px 20px;display:flex;flex-direction:column;gap:14px">
      <label class="field">Оновлювати статистику кожні
        <select data-act="hours">${[5, 12, 24, 72].map((h) => `<option value="${h}" ${(s.refreshHours || 5) === h ? 'selected' : ''}>${h === 72 ? '3 дні' : h + ' год'}</option>`).join('')}</select></label>
    </div></section>
  <section class="card" style="max-width:760px;margin-bottom:16px"><div class="cardhead"><h2>Резервна копія</h2></div>
    <div style="padding:16px 20px;display:flex;flex-direction:column;gap:12px">
      <div class="note">Усі дані зберігаються у вашому браузері, а копія ще й у розширенні. Раз на місяць варто зберегти файл резервної копії, наприклад у Google Drive. З нього все можна відновити на іншому комп'ютері.</div>
      <div class="row"><button class="btn" data-act="backup">${ICON.dl}Зберегти резервну копію</button><button class="btn" data-act="restore">Відновити з файлу…</button><input type="file" id="restorefile" accept="application/json,.json" hidden></div>
    </div></section>
  <section class="card" style="max-width:760px;margin-bottom:16px"><div class="cardhead"><h2>Журнал роботи</h2>
      <div class="row"><button class="btn small" data-act="diag">Перевірити роботу</button><button class="btn small" data-act="copylog">Скопіювати журнал</button></div></div>
    <div style="padding:8px 20px 14px;max-height:360px;overflow-y:auto;font-size:12px;line-height:1.55">${logHTML(60)}</div></section>
  <section class="card" style="max-width:760px"><div class="cardhead"><h2>Допомога</h2></div>
    <div style="padding:16px 20px" class="row"><button class="btn" data-act="wizard">Показати підказки першого запуску</button><span class="muted">Сайт ${esc(S.version)}</span></div></section>`;
}

const LOGC = { info: '#3B404B', warn: '#8A4B00', error: '#B42318' };
function logHTML(n) {
  const l = api.log().slice(0, n);
  return l.length ? l.map((e) => `<div style="color:${LOGC[e.level] || '#3B404B'};padding:3px 0;border-bottom:1px solid #F1F2F5"><span class="muted">${dt(e.at)}</span> · ${esc(e.text)}</div>`).join('') : '<div class="muted" style="padding:8px 0">Поки що записів немає. Вони з’являться після першого оновлення.</div>';
}
function openDiag() {
  const draw = (rows, done) => {
    $('#modal').innerHTML = `<div class="dialog narrow" role="dialog" aria-label="Перевірка роботи"><div class="dhead"><h2>Перевірка роботи</h2><button class="x" data-act="close" aria-label="Закрити">${ICON.x}</button></div>
      <div style="padding:18px 24px;display:flex;flex-direction:column;gap:8px">${rows.map((r) => `<div class="status ${r.ok ? '' : 'warn'}" style="margin:0">${r.ok ? '✓' : '✕'}&nbsp; ${esc(r.text)}</div>`).join('')}
      ${done ? '' : '<div class="status" style="margin:0"><div class="spin"></div>Перевіряю… Chrome відкриє окреме вікно зі сторінками, нічого в ньому не натискайте.</div>'}</div>
      <div class="dfoot"><span class="muted">Можна скопіювати журнал і надіслати його в чат</span><button class="btn" data-act="copylog">Скопіювати журнал</button></div></div>`;
    $('#modal').hidden = false;
  };
  draw([], false);
  api.diagnose((rows) => draw(rows, false)).then((rows) => { (Store.data.log = Store.data.log || []).push(...rows.map((r) => ({ at: new Date().toISOString(), level: r.ok ? 'info' : 'warn', text: 'Перевірка: ' + r.text }))); Store.save(); draw(rows, true); });
}

// ---------------- extension install guide ----------------
function extStepsHTML() {
  const ext = Ext.version();
  const old = Ext.available();
  const steps = [
    ...(old ? [['Видаліть стару версію', `Відкрийте <code>chrome://extensions</code> <button class="btn small" data-act="copyext">Копіювати адресу</button>, знайдіть «You never walk alone · помічник» (зараз версія ${esc(Ext.version())}) і натисніть «Вилучити». Стару папку ynwa-extension можна видалити.`]] : []),
    ['Завантажте розширення', `<a class="btn small" href="${EXT_ZIP}?v=${Date.now()}" download>${ICON.dl}Завантажити версію ${EXT_LATEST}</a> Відкрийте завантажений файл <b>${EXT_ZIP}</b>: Mac розпакує його в папку <b>ynwa-extension-${EXT_LATEST}</b>. Перенесіть її в «Документи» і не видаляйте: Chrome бере розширення звідти.`],
    ...(old ? [] : [['Відкрийте сторінку розширень', `Скопіюйте адресу <code>chrome://extensions</code> <button class="btn small" data-act="copyext">Копіювати</button> і вставте її в адресний рядок нової вкладки Chrome.`]]),
    ['Увімкніть «Режим розробника»', 'Перемикач у правому верхньому куті сторінки розширень (якщо ще не ввімкнений).'],
    ['Завантажте розпаковане розширення', `Натисніть «Завантажити розпаковане розширення» (Load unpacked) і оберіть папку <b>ynwa-extension-${EXT_LATEST}</b>. Під назвою розширення має бути «Версія ${EXT_LATEST}».`],
    ['Поверніться сюди й оновіть сторінку', ext && !verLess(ext, EXT_LATEST) ? `<span class="ok">✓ Встановлено актуальну версію ${esc(ext)}</span>` : 'Натисніть ⌘R на цій сторінці. Коли підключиться потрібна версія, тут з’явиться зелена позначка.']
  ];
  return `<div class="tips">${steps.map(([t, d], k) => `<div><i>${k + 1}</i><span><b>${t}.</b> ${d}</span></div>`).join('')}</div>`;
}
function openExtGuide() {
  $('#modal').innerHTML = `<div class="dialog narrow" role="dialog" aria-label="Встановлення розширення" style="width:min(640px,100%)">
    <div class="dhead"><div><h2>Встановлення розширення</h2><div class="muted" style="margin-top:2px">Один раз, приблизно 2 хвилини. Без Chrome Web Store і без перевірок.</div></div><button class="x" data-act="close" aria-label="Закрити">${ICON.x}</button></div>
    <div style="padding:18px 24px;overflow-y:auto">${extStepsHTML()}
      <div class="note" style="margin-top:12px">Chrome іноді нагадуватиме, що увімкнено розширення в режимі розробника. Це нормально, нагадування можна закривати. Під час збору розширення відкриває в кінці рядка вкладок одну тиху вкладку з Instagram або Facebook і саме її закриває. Вона не перемикає вас і не забирає фокус. Не закривайте її вручну, доки триває оновлення.</div></div>
    <div class="dfoot"><span></span><button class="btn primary" data-act="reload">Я встановив, оновити сторінку</button></div></div>`;
  $('#modal').hidden = false;
}

// ---------------- add material (one at a time) ----------------
function openAdd(keep) {
  const self = S.resources.find((r) => r.self && !r.paused) || S.resources[0];
  const prev = UI.add || {};
  UI.add = { res: keep && keep.res ? keep.res : prev.res || self.id, net: 'all', q: '', type: keep && keep.type != null ? keep.type : prev.type || 0, file: null, done: null };
  renderAdd();
}
function resListHTML(A) {
  const q = A.q.toLowerCase();
  const list = S.resources.filter((r) => !r.paused && (A.net === 'all' || r.net === A.net) && (!q || (r.name + ' ' + r.handle + ' ' + r.group).toLowerCase().includes(q)));
  return groups(list).map((g) => `<div class="grp">${esc(g.name)}</div>${g.items.map((r) => `<button class="res ${r.id === A.res ? 'on' : ''}" data-act="pickres" data-id="${r.id}"><span class="net ${r.net}">${r.net}</span><span style="display:flex;flex-direction:column;align-items:flex-start;min-width:0"><span class="nm">${esc(r.name)}</span><span class="muted">${r.net === 'IG' ? '@' : 'fb.com/'}${esc(r.handle)}${r.lang ? ' · ' + esc(r.lang) : ''}</span>${r.self ? '<span class="self">Публікую сам</span>' : ''}</span></button>`).join('')}`).join('') || '<div class="muted" style="padding:12px">Нічого не знайдено</div>';
}
function renderAdd() {
  const A = UI.add;
  if (A.done) return renderAddDone();
  const sel = resOf(A.res);
  const n = { all: S.resources.filter((r) => !r.paused).length, FB: S.resources.filter((r) => !r.paused && r.net === 'FB').length, IG: S.resources.filter((r) => !r.paused && r.net === 'IG').length };
  const f = A.file;
  const scrollTop = $('.reslist') ? $('.reslist').scrollTop : 0;
  $('#modal').innerHTML = `<div class="dialog" role="dialog" aria-label="Додати матеріал">
    <div class="dhead"><div><h2>Додати матеріал</h2><div class="muted" style="margin-top:2px">Один матеріал за раз: оберіть сторінку, тип контенту і файл</div></div><button class="x" data-act="close" aria-label="Закрити">${ICON.x}</button></div>
    <div class="dbody">
      <div class="rescol">
        <div class="step">1 · Ресурс</div>
        <label class="search">${ICON.search}<input data-act="q" placeholder="Пошук сторінки" value="${esc(A.q)}" aria-label="Пошук сторінки"></label>
        <div class="netpills">${[['all', 'Усі'], ['FB', 'FB'], ['IG', 'IG']].map(([id, l]) => `<button class="pill ${A.net === id ? 'on' : ''}" data-act="net" data-v="${id}">${l} · ${n[id]}</button>`).join('')}</div>
        <div class="reslist">${resListHTML(A)}</div>
        <button class="btn" style="height:40px;border-style:dashed" data-act="newres-add">${ICON.plus}Новий ресурс</button>
      </div>
      <div class="filecol">
        <div class="step">2 · Тип контенту</div>
        <div class="types" role="group" aria-label="Тип контенту">${TYPES.map((t, i) => `<button class="${A.type === i ? 'on' : ''}" aria-pressed="${A.type === i}" data-act="type" data-v="${i}">${t}</button>`).join('')}</div>
        <div class="step">3 · Матеріал для «${esc(sel.net + ' · ' + sel.name)}»</div>
        ${f ? `<div class="frow"><div class="thumb ${f.kind === 'photo' ? 'photo' : ''}" style="background-image:url('${f.thumb || ''}')"></div>
          <div class="grow"><b>${esc(f.fileName)}</b><div class="muted" style="margin-top:2px">${f.ready ? esc(f.meta) : f.error ? '<span style="color:#B42318">' + esc(f.error) + '</span>' : f.kind === 'video' ? `Знімаю кадри з відео… ${f.frames ? f.frames.length : 0}` : 'Читаю файл…'}</div>
            ${f.ready ? `<div style="margin-top:8px;font-size:13px;padding:8px 10px;border-radius:8px;background:#F4F5F7">${f.ocrState === 'done' ? (f.ocrText ? `<b>Напис:</b> «${esc(f.ocrText.slice(0, 160))}»` : '<span class="muted">Напис на матеріалі не знайдено, програма шукатиме за картинкою.</span>') : '<span class="muted">Читаю напис на матеріалі… (перший раз до хвилини)</span>'}</div>` : ''}
            <label class="link ${sel.self ? 'self' : ''}">${ICON.link}<input data-act="flink" value="${esc(f.link || '')}" placeholder="${sel.self ? 'Вставте посилання на свою публікацію' : 'Посилання на публікацію (необов’язково)'}" aria-label="Посилання на публікацію"></label></div>
          <button class="btn small" data-act="pick">Замінити</button>
          <button class="iconbtn" data-act="frm" aria-label="Прибрати файл">${ICON.x}</button></div>`
        : `<div class="drop" id="drop" style="padding:36px 18px">${ICON.up}<b>Перетягніть відео або фото сюди</b><div class="muted">або <button class="linkbtn" data-act="pick">оберіть файл</button> · MP4, MOV, JPG, PNG · один файл</div></div>`}
        <input type="file" id="fileinput" accept="video/*,image/*" hidden>
        <div class="note">${sel.self ? 'Цю сторінку ви публікуєте самі, тож вставте посилання: статистика підтягнеться одразу.' : 'Якщо посилання вже є, вставте його, і статистика підтягнеться одразу. Без посилання програма знайде публікацію сама.'} Сам файл нікуди не копіюється.</div>
      </div>
    </div>
    <div class="dfoot"><span class="muted">${f ? `${esc(TYPES[A.type])} · ${esc(sel.net + ' · ' + sel.name)}` : 'Файл ще не обрано'}</span>
      <div class="row"><button class="btn" data-act="close">Скасувати</button><button class="btn primary" data-act="save" ${f && f.ready ? '' : 'disabled'}>Додати матеріал</button></div></div>
  </div>`;
  $('#modal').hidden = false;
  if ($('.reslist')) $('.reslist').scrollTop = scrollTop;
  const drop = $('#drop');
  if (drop) {
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); setFile([...e.dataTransfer.files]); });
  }
  $('#fileinput').addEventListener('change', (e) => setFile([...e.target.files]));
}

function renderAddDone() {
  const A = UI.add;
  const m = matOf(A.done);
  if (!m) { closeModal(); return; }
  const r = resOf(m.resourceId);
  let live;
  if (m.status === 'found') {
    live = `<div class="status" style="margin:0;background:#E7F6EC;border-color:#BFE6CB;color:#156B34"><b>Публікацію знайдено ✓</b>&nbsp; ${m.stats ? `Перегляди: <b>${fmt(m.stats.views)}</b> · Лайки: <b>${fmt(m.stats.likes)}</b> · Коментарі: <b>${fmt(m.stats.comments)}</b>${m.stats.shares != null ? ` · Поширення: <b>${fmt(m.stats.shares)}</b>` : ''}` : ''}</div>
      ${m.post && m.post.url ? `<a data-act="open" data-url="${esc(m.post.url)}">Відкрити публікацію ↗</a>` : ''}`;
  } else if (m.status === 'check') {
    live = `<div class="status warn" style="margin:0">${esc(m.note || 'Потрібно перевірити посилання')}</div>`;
  } else if (S.status.running) {
    live = `<div class="status" style="margin:0"><div class="spin"></div>${esc(m.link ? 'Відкриваю публікацію і збираю статистику…' : `Шукаю публікацію на ${r.net} · ${r.name}…`)}</div>`;
  } else {
    live = `<div class="status" style="margin:0">Публікацію ще не знайдено. Якщо менеджер ще не виклав матеріал, нічого робити не треба: програма перевірятиме сторінку кожні 2 години.</div>`;
  }
  $('#modal').innerHTML = `<div class="dialog narrow" role="dialog" aria-label="Матеріал додано">
    <div style="padding:32px 28px 8px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px">
      <div style="width:64px;height:64px;border-radius:50%;background:#E7F6EC;color:#1F9D55;display:flex;align-items:center;justify-content:center"><svg viewBox="0 0 24 24" style="width:34px;height:34px;stroke-width:2.6"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
      <h2 style="font-size:22px">Матеріал додано!</h2>
      <div class="muted" style="font-size:14px">Його вже видно на головній. Статистика оновлюється просто зараз.</div>
    </div>
    <div style="padding:16px 28px;display:flex;flex-direction:column;gap:12px">
      <div class="frow" style="align-items:center"><div class="thumb ${m.kind === 'photo' ? 'photo' : ''}" style="background-image:url('${m.thumb || ''}')"></div>
        <div class="grow"><b>${esc(m.fileName)}</b><div class="muted" style="margin-top:2px">${esc(m.type)} · ${esc(r.net + ' · ' + r.name)}</div></div></div>
      ${live}
    </div>
    <div class="dfoot"><button class="btn" data-act="close">Готово</button><button class="btn primary" data-act="addmore">${ICON.plus}Додати ще один</button></div>
  </div>`;
  $('#modal').hidden = false;
}

function setFile(files) {
  const A = UI.add;
  if (!files.length) return;
  if (files.length > 1) toast('За один раз можна додати один матеріал. Беру перший файл.');
  const file = files[0];
  const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|m4v)$/i.test(file.name);
  const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(file.name);
  if (!isVideo && !isImg) { toast(`${file.name}: це не відео і не фото`); return; }
  const f = { fileName: file.name, url: URL.createObjectURL(file), size: file.size, kind: isVideo ? 'video' : 'photo', link: A.file ? A.file.link : '', ready: false };
  A.file = f;
  readMeta(f).then(() => { f.ready = true; readText(f); if (UI.add && UI.add.file === f) renderAdd(); }).catch(() => { f.error = 'Не вдалося прочитати файл'; if (UI.add && UI.add.file === f) renderAdd(); });
  renderAdd();
}
const pickEven = (arr, n) => (arr.length <= n ? arr : Array.from({ length: n }, (_, i) => arr[Math.round((i * (arr.length - 1)) / (n - 1))]));
function snapBig(el, w, h) {
  const c = document.createElement('canvas');
  const k = Math.min(1, 900 / w);
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}
// Reads the caption text on the material (in the page's language plus English).
function readText(f) {
  const langs = OCR.langsOf(resOf(UI.add.res));
  f.ocrState = 'reading';
  f.ocrPromise = (async () => {
    const shots = f.kind === 'photo' ? [f.url] : (f.ocrShots || []);
    const texts = [];
    for (const u of shots) texts.push(await OCR.read(u, langs));
    // keep the longest reading, and add words the other frames saw
    texts.sort((a, b) => b.length - a.length);
    const base = texts[0] || '';
    const extra = [...new Set(texts.slice(1).flatMap((t) => OCR.words(t)))].filter((w) => !OCR.words(base).includes(w));
    f.ocrText = [base, ...extra].join(' ').trim();
    f.ocrState = 'done';
    if (UI.add && UI.add.file === f) renderAdd();
  })();
}
function snap(el, w, h) {
  const c = document.createElement('canvas');
  const scale = Math.min(180 / w, 180 / h);
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}
function readMeta(f) {
  const mb = (f.size / 1048576).toFixed(1).replace('.', ',') + ' МБ';
  return new Promise((resolve, reject) => {
    if (f.kind === 'video') {
      const v = document.createElement('video');
      v.muted = true; v.preload = 'auto';
      v.onerror = reject;
      // Several frames of the video: the cover of a post is usually one of the first frames.
      let times = [], k = 0;
      f.frames = [];
      v.onloadedmetadata = () => {
        f.duration = v.duration; f.width = v.videoWidth; f.height = v.videoHeight;
        const D = v.duration;
        // A frame every half second (at most 80, spread evenly): the cover of a post is always one of the frames.
        const step = Math.max(0.5, D / 80);
        times = [0.05];
        for (let t = step; t < D - 0.05; t += step) times.push(+t.toFixed(2));
        // three larger frames for reading the caption text
        const near = (x) => times.reduce((b, t, i) => (Math.abs(t - x) < Math.abs(times[b] - x) ? i : b), 0);
        f.ocrIdx = [...new Set([near(1), near(D * 0.35), near(D * 0.7)])];
        f.ocrShots = [];
        v.currentTime = times[0];
      };
      v.onseeked = () => {
        const shot = snap(v, v.videoWidth, v.videoHeight);
        if (f.ocrIdx && f.ocrIdx.includes(f.frames.length)) f.ocrShots.push(snapBig(v, v.videoWidth, v.videoHeight));
        f.frames.push(shot);
        if (f.frames.length % 8 === 0 && UI.add && UI.add.file === f) renderAdd();
        k++;
        if (k < times.length) { v.currentTime = times[k]; return; }
        f.thumb = f.frames[Math.min(1, f.frames.length - 1)];
        f.frameTimes = times.slice(0, f.frames.length);
        const d = f.duration;
        f.meta = `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')} · ${f.width}×${f.height} · ${mb}`;
        resolve();
      };
      v.src = f.url;
    } else {
      const im = new Image();
      im.onerror = reject;
      im.onload = () => { f.width = im.naturalWidth; f.height = im.naturalHeight; f.thumb = snap(im, f.width, f.height); f.meta = `Фото · ${f.width}×${f.height} · ${mb}`; resolve(); };
      im.src = f.url;
    }
  });
}

function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; UI.wiz = null; UI.nr = null; if (UI.add) UI.add.done = null; }

// ---------------- edit material ----------------
function candHTML(m) {
  if (m.status === 'found') return '';
  const list = api.candidates(m.id);
  const label = (c) => (c.text != null && c.text >= 0.7 ? 'той самий напис · ' : '') + (m.kind === 'photo' ? (c.vis <= 12 ? 'дуже схоже' : c.vis <= 20 ? 'схоже' : '') : [c.frames != null && c.frames <= 12 ? 'ті самі кадри' : '', c.duration && m.duration && Math.abs(c.duration - m.duration) < 0.1 ? 'та сама тривалість' : '', c.vis <= 12 ? 'схожа обкладинка' : ''].filter(Boolean).join(' · '));
  return `<div class="field"><span class="step">Обрати публікацію вручну</span>
    ${list.length ? `<div class="muted" style="font-weight:400">Останні ${m.kind === 'photo' ? 'фото' : 'відео'} сторінки «${esc(resOf(m.resourceId).name)}», найсхожіші першими. Клацніть свою публікацію.</div>
    <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;max-height:340px;overflow-y:auto;padding:2px">${list.map((c) => `<button class="res" style="flex-direction:column;align-items:stretch;padding:6px;border:2px solid #E3E6EC" data-act="pickpost" data-id="${m.id}" data-code="${esc(c.code)}">
      ${c.image ? `<span style="display:block;height:120px;border-radius:8px;background:#EEF0F3 url('${esc(c.image)}') center/cover"></span>` : `<span style="display:flex;height:60px;border-radius:8px;background:#EEF0F3;align-items:center;justify-content:center;font-weight:600">відео</span>`}${m.kind !== 'photo' ? `<span style="font-size:12px;font-weight:600;margin-top:4px">${c.duration ? c.duration.toFixed(2) + ' с' : 'тривалість невідома'} <span class="muted" style="font-weight:400">(твоє: ${m.duration ? m.duration.toFixed(2) : '?'} с)</span></span>` : ''}
      <span class="muted" style="margin-top:4px">${dt(c.published)}</span>${label(c) ? `<span class="self" style="align-self:flex-start">${label(c)}</span>` : ''}
      ${c.caption ? `<span style="font-size:12px;text-align:left;max-height:32px;overflow:hidden">${esc(c.caption)}</span>` : ''}</button>`).join('')}</div>`
    : '<div class="note" style="font-weight:400">Програма ще не переглядала цю сторінку. Натисніть «Оновити зараз» на головній, зачекайте хвилину і відкрийте це вікно знову.</div>'}</div>`;
}
function openEdit(id) {
  const m = matOf(id);
  const r = resOf(m.resourceId);
  $('#modal').innerHTML = `<div class="dialog ${m.status === 'found' ? 'narrow' : ''}" role="dialog" aria-label="Змінити матеріал" style="${m.status === 'found' ? '' : 'width:min(760px,100%)'}">
    <div class="dhead"><h2>${esc(m.fileName)}</h2><button class="x" data-act="close" aria-label="Закрити">${ICON.x}</button></div>
    <div style="padding:20px 24px;display:flex;flex-direction:column;gap:14px;overflow-y:auto">
      <label class="field">Ресурс<select id="e-res">${S.resources.map((x) => `<option value="${x.id}" ${x.id === r.id ? 'selected' : ''}>${x.net} · ${esc(x.name)} (${esc(x.handle)})</option>`).join('')}</select></label>
      <label class="field">Тип контенту<select id="e-type">${TYPES.map((t) => `<option ${m.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field">Посилання на публікацію<input id="e-link" value="${esc(m.link || (m.post && m.post.url) || '')}" placeholder="https://…"></label>
      <div class="note">Якщо програма знайшла не ту публікацію, вставте правильне посилання. Зміна ресурсу або посилання запускає пошук заново.</div>
      ${candHTML(m)}
    </div>
    <div class="dfoot"><button class="btn" data-act="del" data-id="${m.id}" style="color:#B42318">${ICON.trash}Видалити</button>
      <div class="row"><button class="btn" data-act="close">Скасувати</button><button class="btn primary" data-act="esave" data-id="${m.id}">Зберегти</button></div></div></div>`;
  $('#modal').hidden = false;
}

// ---------------- new resource ----------------
const LANGS = [['EN', 'англійська'], ['DE', 'німецька'], ['IT', 'італійська'], ['FR', 'французька'], ['ES', 'іспанська'], ['UA', 'українська'], ['—', 'інша']];
const netName = (n) => (n === 'IG' ? 'Instagram' : 'Facebook');
function guessLang(handle) {
  const h = (handle || '').toLowerCase();
  if (/[._-]en$/.test(h)) return 'EN'; if (/[._-]de$/.test(h)) return 'DE'; if (/[._-]frn?$/.test(h)) return 'FR';
  if (/[._-]es$/.test(h)) return 'ES'; if (/[._-]it$/.test(h)) return 'IT'; if (/ua$|ukrain|україн/.test(h)) return 'UA';
  return 'EN';
}
function suggestGroup(net, lang) {
  const all = [...new Set(S.resources.map((r) => r.group))];
  const ln = (LANGS.find((l) => l[0] === lang) || [0, 'інша'])[1];
  if (net === 'IG' && lang === 'EN' && all.includes('Instagram · клуби')) return 'Instagram · клуби';
  return `${netName(net)} · ${ln}`;
}
function openNewRes(fromAdd) {
  UI.nr = { link: '', loading: false, info: null, error: null, name: '', lang: 'EN', group: null, newGroup: '', self: false, fromAdd: !!fromAdd };
  renderNewRes();
}
function renderNewRes() {
  const N = UI.nr;
  const i = N.info;
  const dup = i && S.resources.find((r) => r.net === i.net && r.handle.toLowerCase() === i.handle.toLowerCase());
  const groupsAll = [...new Set(S.resources.map((r) => r.group))];
  const sugg = i ? suggestGroup(i.net, N.lang) : null;
  const group = N.group || sugg;
  const chips = i ? [...new Set([sugg, ...groupsAll.filter((g) => g.startsWith(netName(i.net)) || g.startsWith('Флагман'))])] : [];
  $('#modal').innerHTML = `<div class="dialog narrow" role="dialog" aria-label="Новий ресурс" style="width:min(620px,100%)">
    <div class="dhead"><div><h2>Новий ресурс</h2><div class="muted" style="margin-top:2px">Сторінка Facebook або акаунт Instagram, куди виходять ваші матеріали</div></div><button class="x" data-act="${N.fromAdd ? 'nr-back' : 'close'}" aria-label="Закрити">${ICON.x}</button></div>
    <div style="padding:20px 24px;display:flex;flex-direction:column;gap:16px;overflow-y:auto">
      <div class="field"><span class="step">1 · Посилання</span>
        <div class="row" style="flex-wrap:nowrap"><label class="search" style="flex:1">${ICON.link}<input id="nr-link" data-act="nr-link" value="${esc(N.link)}" placeholder="instagram.com/… або facebook.com/… (можна share-посилання)" aria-label="Посилання на сторінку"></label>
        <button class="btn dark" data-act="nr-check" ${N.loading ? 'disabled' : ''}>${N.loading ? '<div class="spin"></div>Перевіряю…' : 'Перевірити'}</button></div>
        ${N.error ? `<div style="color:#B42318;font-size:13px">${esc(N.error)}</div>` : ''}
      </div>
      ${i ? `
      <div class="frow" style="align-items:center;padding:12px 14px">
        <span class="net ${i.net}" style="width:44px;height:44px;border-radius:12px;font-size:13px">${i.net}</span>
        <div class="grow"><b style="font-size:15px">${esc(i.name)}</b><div class="muted">${i.net === 'IG' ? '@' : 'fb.com/'}${esc(i.handle)}${i.followers ? ' · ' + esc(i.followers) + ' читачів' : ''}</div></div>
        <a data-act="open" data-url="${esc(i.url)}">Відкрити ↗</a>
      </div>
      ${dup ? `<div class="status warn" style="margin:0">Цей ресурс уже є у списку: «${esc(dup.name)}» у групі «${esc(dup.group)}»${dup.paused ? ', але він на паузі' : ''}.${dup.paused ? ' <a data-act="nr-unpause" data-id="' + dup.id + '">Увімкнути знову</a>' : ''}</div>` : `
      <label class="field"><span class="step">2 · Назва в програмі</span><input id="nr-name" data-act="nr-name" value="${esc(N.name)}"></label>
      <div class="field"><span class="step">3 · Мова сторінки</span>
        <div class="row" style="gap:6px">${LANGS.map(([c, l]) => `<button class="pill ${N.lang === c ? 'on' : ''}" data-act="nr-lang" data-v="${c}" title="${l}">${c === '—' ? 'Інша' : c}</button>`).join('')}</div></div>
      <div class="field"><span class="step">4 · Група у списку</span>
        <div class="row" style="gap:6px">${chips.map((g) => `<button class="pill ${group === g ? 'on' : ''}" data-act="nr-group" data-v="${esc(g)}">${esc(g)}${!groupsAll.includes(g) ? ' · нова' : ''}</button>`).join('')}</div>
        <label class="search" style="height:36px"><input data-act="nr-newgroup" value="${esc(N.newGroup)}" placeholder="або введіть свою назву групи" aria-label="Своя назва групи"></label></div>
      <label class="frow" style="align-items:center;cursor:pointer"><input type="checkbox" data-act="nr-self" ${N.self ? 'checked' : ''} style="width:18px;height:18px">
        <div class="grow"><b>Публікую сам</b><div class="muted">Поле посилання буде підсвічене при додаванні матеріалу</div></div></label>`}
      ` : `<div class="note">Вставте посилання і натисніть «Перевірити». Програма відкриє сторінку, сама визначить мережу, назву і підкаже мову та групу.</div>`}
    </div>
    <div class="dfoot"><button class="btn" data-act="${N.fromAdd ? 'nr-back' : 'close'}">${N.fromAdd ? '← Назад' : 'Скасувати'}</button>
      <button class="btn primary" data-act="nr-save" ${i && !dup ? '' : 'disabled'}>Додати ресурс</button></div></div>`;
  $('#modal').hidden = false;
}
async function checkNewRes() {
  const N = UI.nr;
  N.link = ($('#nr-link') || {}).value || N.link;
  N.loading = true; N.error = null; N.info = null; renderNewRes();
  const info = await api.inspectResource(N.link);
  N.loading = false;
  if (!info || info.error) { N.error = (info && info.error) || 'Не вдалося перевірити посилання'; }
  else { N.info = info; N.name = info.name; N.lang = guessLang(info.handle); N.group = null; }
  renderNewRes();
}
async function saveNewRes() {
  const N = UI.nr, i = N.info;
  const group = N.newGroup.trim() || N.group || suggestGroup(i.net, N.lang);
  const res = { net: i.net, handle: i.handle, name: N.name.trim() || i.name, group, lang: N.lang === '—' ? null : N.lang, self: N.self, paused: false };
  S = await api.saveResource(res);
  const id = (i.net === 'IG' ? 'ig:' : 'fb:') + i.handle;
  toast(`Ресурс «${res.name}» додано в групу «${group}»`);
  if (N.fromAdd) { UI.nr = null; openAdd({ res: id, type: UI.add ? UI.add.type : 0 }); }
  else { closeModal(); render(); }
}
// ---------------- first-run wizard ----------------
const WIZ = [
  { s: 'Вітаємо', t: 'Як працює програма', p: 'Наприкінці дня ви додаєте свої відео й фото, а програма сама знаходить їхні публікації, збирає статистику і готує місячний звіт.',
    tips: ['Натисніть «Додати матеріал», оберіть сторінку і тип контенту, перетягніть файл.', 'Програма знайде публікацію за тривалістю відео або схожістю фото. Якщо посилання вже є, просто вставте його.', 'Кожні 5 годин статистика оновлюється, а 1 числа звіт за минулий місяць закривається.'] },
  { s: 'Розширення', t: 'Встановіть розширення для Chrome', p: 'Розширення читає сторінки Instagram і Facebook замість вас. Встановлюється один раз, без Chrome Web Store.', tips: [] },
  { s: 'Вхід', t: 'Увійдіть в Instagram і Facebook у Chrome', p: 'Розширення користується вашим звичайним входом у Chrome. Без входу соцмережі ховають частину публікацій. Touch ID і «Продовжити з Facebook» працюють як завжди.', tips: [] },
  { s: 'Ресурси', t: 'Ваші сторінки вже додані', p: '', tips: [] },
  { s: 'Готово', t: 'Усе налаштовано', p: 'Додайте сайт у закладки. Chrome варто тримати відкритим: розширення раз на дві години саме перевіряє нові публікації, навіть коли сайт закритий.',
    tips: ['Наприкінці дня натискайте «Додати матеріал»: одна сторінка, один тип, один файл.', 'Статистика оновлюється кожні 5 годин, а 1 числа звіт за минулий місяць закривається.', 'Раз на місяць зберігайте резервну копію в «Налаштуваннях». Підказки теж можна відкрити там знову.'] }
];
function renderWizard() {
  const i = UI.wiz;
  const w = WIZ[i];
  let extra = '';
  if (i === 1) extra = extStepsHTML();
  if (i === 3) {
    const ig = S.resources.filter((r) => r.net === 'IG').length, fb = S.resources.length - ig;
    w.p = `У списку ${S.resources.length} ресурсів: ${fb} сторінок Facebook і ${ig} акаунтів Instagram, згруповані за мовами. Список можна змінити в розділі «Ресурси».`;
    extra = `<div class="tips">${groups(S.resources).map((g) => `<div><i>${g.items.length}</i><span><b>${esc(g.name)}:</b> ${g.items.map((r) => esc(r.name)).join(', ')}</span></div>`).join('')}</div>`;
  }
  if (i === 2) extra = Ext.available() ? `<div class="tips">${['IG', 'FB'].map((n) => `<div style="align-items:center;justify-content:space-between"><span class="row"><span class="net ${n}">${n}</span><b>${n === 'IG' ? 'Instagram' : 'Facebook'}</b> ${UI.login[n] ? '<span class="ok">✓ виконано вхід</span>' : ''}</span><button class="btn small" data-act="login" data-net="${n}">${UI.login[n] ? 'Відкрити' : 'Увійти'}</button></div>`).join('')}<div class="muted">Увійшли в новій вкладці? Поверніться сюди, і позначка оновиться сама.</div></div>` : '<div class="status warn" style="margin:0">Спершу встановіть розширення на попередньому кроці.</div>';
  if (w.tips.length) extra = `<div class="tips">${w.tips.map((t, k) => `<div><i>${k + 1}</i><span>${t}</span></div>`).join('')}</div>`;
  $('#modal').innerHTML = `<div class="wiz" role="dialog" aria-label="Перший запуск">
    <div class="rail"><div class="brand" style="padding:0 4px 18px"><img src="assets/icon.png" alt="" width="32" height="32"><div><b>You never walk alone</b><span>my love</span></div></div>
      ${WIZ.map((x, k) => `<div class="s ${k === i ? 'on' : k < i ? 'done' : ''}"><span class="dot">${k < i ? '✓' : k + 1}</span>${x.s}</div>`).join('')}</div>
    <div class="content"><div class="step" style="color:#2347E0">Крок ${i + 1} / ${WIZ.length}</div><h1 style="margin:0">${w.t}</h1>${w.p ? `<p>${w.p}</p>` : ''}${extra}
      <div class="row" style="margin-top:auto;justify-content:space-between"><button class="btn" data-act="wback" ${i ? '' : 'disabled'}>Назад</button>
      <button class="btn primary" data-act="wnext">${i === WIZ.length - 1 ? 'Додати перший матеріал' : (i === 2 && !(UI.login.IG && UI.login.FB)) || (i === 1 && !Ext.available()) ? 'Пропустити поки що' : 'Далі'}</button></div></div></div>`;
  $('#modal').hidden = false;
}

// ---------------- events ----------------
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act], .nav');
  if (!b) return;
  if (b.classList.contains('nav')) { UI.view = b.dataset.view; render(); return; }
  const a = b.dataset.act;
  if (a === 'add') openAdd();
  else if (a === 'refresh') { api.refresh(); S.status.running = true; S.status.text = 'Починаю оновлення…'; render(); }
  else if (a === 'f') { UI.f = b.dataset.v; render(); }
  else if (a === 'open') { if (b.dataset.url) api.open(b.dataset.url); }
  else if (a === 'edit') openEdit(b.dataset.id);
  else if (a === 'rep') { UI.rep = b.dataset.v; render(); }
  else if (a === 'export') { const p = await api.exportReport(b.dataset.v); if (p) toast('Звіт збережено'); }
  else if (a === 'login') api.login(b.dataset.net);
  else if (a === 'close') closeModal();
  else if (a === 'net') { UI.add.net = b.dataset.v; renderAdd(); }
  else if (a === 'pickres') { UI.add.res = b.dataset.id; renderAdd(); }
  else if (a === 'type') { UI.add.type = +b.dataset.v; renderAdd(); }
  else if (a === 'pick') $('#fileinput').click();
  else if (a === 'frm') { UI.add.file = null; renderAdd(); }
  else if (a === 'save') {
    const A = UI.add, f = A.file;
    if (!f || !f.ready) return;
    b.disabled = true;
    if (f.ocrPromise) { b.textContent = 'Дочитую напис…'; await f.ocrPromise; }
    const r = await api.addMaterials([{ resourceId: A.res, type: TYPES[A.type], kind: f.kind, fileName: f.fileName, hash: await Hash.fromUrl(f.thumb), hashes: f.kind === 'photo' ? await Hash.variants(f.url) : [...new Set((await Promise.all((f.frames || [f.thumb]).map((u) => Hash.variants(u)))).flat())], size: f.size, duration: f.duration, width: f.width, height: f.height, thumb: f.thumb, link: f.link, ocrText: f.ocrText || '', frameAt: f.kind === 'video' ? await Promise.all(pickEven((f.frames || []).map((u, i) => [u, f.frameTimes[i]]), 10).map(async ([u, t]) => ({ t, h: await Hash.fromUrl(u) }))) : null }]);
    S = r.state; A.done = r.ids[0]; S.status.running = true;
    UI.view = 'home'; render(); renderAdd();
  }
  else if (a === 'addmore') { const A = UI.add; openAdd({ res: A.res, type: A.type }); }
  else if (a === 'newres-add') openNewRes(true);
  else if (a === 'nr-back') { UI.nr = null; renderAdd(); }
  else if (a === 'nr-check') checkNewRes();
  else if (a === 'nr-lang') { UI.nr.lang = b.dataset.v; UI.nr.group = null; renderNewRes(); }
  else if (a === 'nr-group') { UI.nr.group = b.dataset.v; UI.nr.newGroup = ''; renderNewRes(); }
  else if (a === 'nr-unpause') { const r0 = S.resources.find((x) => x.id === b.dataset.id); S = await api.saveResource({ ...r0, paused: false }); toast('Ресурс знову активний'); if (UI.nr.fromAdd) { UI.nr = null; openAdd({ res: r0.id }); } else { closeModal(); render(); } }
  else if (a === 'esave') {
    const m = matOf(b.dataset.id);
    const patch = { type: $('#e-type').value };
    const link = $('#e-link').value.trim();
    if ($('#e-res').value !== m.resourceId) patch.resourceId = $('#e-res').value;
    if (link !== (m.link || (m.post && m.post.url) || '')) patch.link = link || null;
    S = await api.updateMaterial(m.id, patch); closeModal(); render();
  }
  else if (a === 'del') { if (confirm('Видалити цей матеріал зі звіту?')) { S = await api.deleteMaterial(b.dataset.id); closeModal(); render(); } }
  else if (a === 'newres') openNewRes(false);
  else if (a === 'nr-save') saveNewRes();
  else if (a === 'delres') { if (confirm('Видалити ресурс? Якщо з ним уже є матеріали, він просто стане «на паузі».')) { S = await api.deleteResource(b.dataset.id); render(); } }
  else if (a === 'wizard') { UI.wiz = 0; renderWizard(); }
  else if (a === 'extguide') openExtGuide();
  else if (a === 'diag') openDiag();
  else if (a === 'deeper') { api.refresh({ visible: true }); S.status.running = true; S.status.needVisible = false; render(); }
  else if (a === 'pickpost') { closeModal(); toast('Публікацію вибрано, збираю статистику…'); S = await api.pickPost(b.dataset.id, b.dataset.code); render(); }
  else if (a === 'gosettings') { UI.view = 'settings'; render(); }
  else if (a === 'copylog') { navigator.clipboard.writeText(api.log().slice(0, 80).reverse().map((e) => `${e.at} [${e.level}] ${e.text}`).join('\n') + `\nСайт ${S.version}, розширення ${Ext.version() || 'немає'}`); toast('Журнал скопійовано: вставте його в чат'); }
  else if (a === 'reload') location.reload();
  else if (a === 'copyext') { navigator.clipboard.writeText('chrome://extensions'); toast('Скопійовано: вставте в адресний рядок нової вкладки'); }
  else if (a === 'backup') { api.exportBackup(); toast('Резервну копію збережено в «Завантаження»'); }
  else if (a === 'restore') $('#restorefile').click();
  else if (a === 'wback') { UI.wiz = Math.max(0, UI.wiz - 1); renderWizard(); }
  else if (a === 'wnext') {
    if (UI.wiz < WIZ.length - 1) { UI.wiz++; renderWizard(); }
    else { S = await api.settings({ onboarded: true }); closeModal(); render(); openAdd(); }
  }
});
document.addEventListener('change', async (e) => {
  const a = e.target.dataset.act;
  if (a === 't') { UI.t = e.target.value; render(); }
  else if (a === 'nr-self') { UI.nr.self = e.target.checked; }
  else if (a === 'resflag') { const r = S.resources.find((x) => x.id === e.target.dataset.id); S = await api.saveResource({ ...r, [e.target.dataset.k]: e.target.checked }); render(); }
  else if (a === 'hours') { S = await api.settings({ refreshHours: +e.target.value }); render(); }
  else if (e.target.id === 'restorefile') {
    const file = e.target.files[0];
    if (file && confirm('Замінити всі поточні дані даними з файлу?')) { try { S = await api.importBackup(file); render(); toast('Дані відновлено'); } catch (err) { toast(err.message); } }
  }
});
document.addEventListener('input', (e) => {
  const a = e.target.dataset.act;
  if (a === 'flink') UI.add.file.link = e.target.value;
  else if (a === 'nr-link') UI.nr.link = e.target.value;
  else if (a === 'nr-name') UI.nr.name = e.target.value;
  else if (a === 'nr-newgroup') { UI.nr.newGroup = e.target.value; }
  else if (a === 'q') { UI.add.q = e.target.value; const pos = e.target.selectionStart; renderAdd(); const q = $('[data-act="q"]'); q.focus(); q.setSelectionRange(pos, pos); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#modal').hidden && UI.wiz == null) closeModal();
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.act === 'nr-link') checkNewRes();
});

api.on('data', (s) => { S = s; render(); if (UI.add && UI.add.done && !$('#modal').hidden && !UI.nr) renderAddDone(); });
api.on('status', (st) => { S.status = st; if (UI.view === 'home') render(); else renderSidebox(); if (UI.add && UI.add.done && !$('#modal').hidden && !UI.nr) renderAddDone(); });
async function refreshLogin() {
  const l = await api.loginStatus();
  if (l.IG !== UI.login.IG || l.FB !== UI.login.FB) { UI.login = l; if (UI.wiz != null) renderWizard(); else if (UI.view === 'settings') render(); }
}
window.addEventListener('focus', refreshLogin);

// The site updates itself: a tab left open for days still gets every fix.
const BUILD = (document.querySelector('meta[name=build]') || {}).content || 'dev';
async function checkSiteUpdate() {
  if (BUILD === 'dev' || BUILD.startsWith('__')) return;
  try {
    const v = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json());
    if (!v.build || v.build === BUILD) return;
    const busy = () => (S && S.status && S.status.running) || !$('#modal').hidden;
    if (!busy()) { location.reload(); return; }
    toast('Вийшла нова версія сайту: оновлю сторінку, щойно закінчиться поточна дія.');
    const t = setInterval(() => { if (!busy()) { clearInterval(t); location.reload(); } }, 5000);
  } catch (e) {}
}
window.addEventListener('focus', checkSiteUpdate);
setInterval(checkSiteUpdate, 10 * 60000);
api.on('log', () => { if ((UI.view === 'settings' && $('#modal').hidden) || UI.view === 'home') render(); });

(async () => {
  const auto = new URLSearchParams(location.search).has('auto');
  await api.init();
  S = await api.state();
  if (Ext.available()) { Ext.call('register', { url: location.href }).catch(() => {}); UI.login = await api.loginStatus(); }
  const engine = api.engine();
  if (auto) {
    // Opened in the background by the extension: do what is due, then close.
    document.title = 'Оновлення… · You never walk alone';
    render();
    await engine.run();
    try { await Ext.call('closeMe'); } catch (e) {}
    return;
  }
  render();
  if (!S.settings.onboarded) { UI.wiz = 0; renderWizard(); }
  setTimeout(() => engine.run(), 5000);
  setInterval(() => engine.run(), 30 * 60000);
})();
