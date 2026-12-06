/* global ExcelJS */
const MONTHS_UA = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const monthNameUA = (k) => { const [y, m] = k.split('-'); return `${MONTHS_UA[+m - 1]} ${y}`; };

async function exportReportXlsx(report) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'You never walk alone';
  const head = { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15171C' } } };
  const fmtDate = (s) => (s ? new Date(s).toLocaleDateString('uk-UA') : '');
  const cols = [
    { header: '№', key: 'n', width: 5 }, { header: 'Файл', key: 'fileName', width: 22 }, { header: 'Тип контенту', key: 'type', width: 18 },
    { header: 'Ресурс', key: 'resource', width: 26 }, { header: 'Дата публікації', key: 'published', width: 16 }, { header: 'Посилання', key: 'url', width: 48 },
    { header: 'Перегляди', key: 'views', width: 12 }, { header: 'Лайки', key: 'likes', width: 10 }, { header: 'Коментарі', key: 'comments', width: 11 }, { header: 'Поширення', key: 'shares', width: 11 }
  ];
  const addSheet = (name, rows) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = cols;
    rows.forEach((r, i) => {
      const row = ws.addRow({ ...r, n: i + 1, published: fmtDate(r.published), url: r.url || 'не знайдено' });
      if (r.url) row.getCell('url').value = { text: r.url, hyperlink: r.url };
    });
    ws.getRow(1).eachCell((c) => Object.assign(c, head));
    ['views', 'likes', 'comments', 'shares'].forEach((k) => (ws.getColumn(k).numFmt = '# ##0'));
  };
  addSheet('100K+', [...report.rows].filter((r) => (r.views || 0) >= 100000).sort((a, b) => (b.views || 0) - (a.views || 0)));
  addSheet('Усі матеріали', [...report.rows].sort((a, b) => new Date(a.published || 0) - new Date(b.published || 0)));
  const ws = wb.addWorksheet('Підсумки');
  ws.columns = [{ header: 'Показник', key: 'k', width: 28 }, { header: 'Значення', key: 'v', width: 16 }];
  ws.getRow(1).eachCell((c) => Object.assign(c, head));
  const t = report.totals;
  [['Місяць', monthNameUA(report.month)], ['Матеріалів', t.count], ['Знайдено публікацій', t.found], ['Перегляди', t.views], ['Лайки', t.likes], ['Коментарі', t.comments], ['Поширення', t.shares], ['Матеріалів 100K+', t.hot]].forEach(([k, v]) => ws.addRow({ k, v }));
  ws.addRow({});
  ws.addRow({ k: 'Тип контенту', v: 'Перегляди' }).eachCell((c) => Object.assign(c, head));
  report.types.forEach((x) => ws.addRow({ k: `${x.type} (${x.count})`, v: x.views }));
  ws.getColumn('v').numFmt = '# ##0';
  const buf = await wb.xlsx.writeBuffer();
  download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Звіт ${monthNameUA(report.month)}.xlsx`);
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
