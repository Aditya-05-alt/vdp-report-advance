/**
 * Inventory Mix exports (All Dealers): XLSX workbook (Make / Model / Type tabs)
 * and PDF (one table per section). Callers pass already-filtered, sorted sections.
 *
 * section: { key, label, rows: [{ name, sub, units, vdp, ratio }], totals: { units, vdp, ratio } }
 * meta:    { from, to, periodLabel, dealersLabel, filters: [{ label, value }] }
 */

function fmtInt(n) {
  return Math.round(Number(n) || 0).toLocaleString('en-US');
}

function ratioValue(ratio, units) {
  return units > 0 ? Math.round(Number(ratio) || 0) : null;
}

function fmtRatio(ratio, units) {
  const v = ratioValue(ratio, units);
  return v == null ? '—' : fmtInt(v);
}

function sectionColumns(section) {
  return section.key === 'model'
    ? ['Make', 'Model', 'Units', 'VDP', 'VDP/Units']
    : [section.label, 'Units', 'VDP', 'VDP/Units'];
}

function rowCells(section, r) {
  const name = section.key === 'model' ? [r.sub || '', r.name] : [r.name];
  return [...name, r.units, r.vdp, ratioValue(r.ratio, r.units)];
}

function totalCells(section) {
  const t = section.totals;
  const name = section.key === 'model' ? ['Total', ''] : ['Total'];
  return [...name, t.units, t.vdp, ratioValue(t.ratio, t.units)];
}

function filterLines(meta) {
  const active = (meta.filters || []).filter((f) => f.value);
  return active.length
    ? active.map((f) => `${f.label}: ${f.value}`).join(' · ')
    : 'No filters (all data)';
}

function baseFilename(meta) {
  return `inventory-mix_${meta.from || 'from'}_to_${meta.to || 'to'}`;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadInventoryMixXlsx(sections, meta) {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();

  const lead = ['Dealer', 'Condition'];

  for (const section of sections) {
    const sheet = workbook.addWorksheet(section.label, {
      views: [{ state: 'frozen', ySplit: 4 }],
    });
    const cols = [...lead, ...sectionColumns(section)];
    const nameCols = cols.length - 3;

    sheet.addRow([`Inventory Mix — By ${section.label}`]).font = { bold: true, size: 13 };
    sheet.addRow([
      [meta.periodLabel, meta.dealersLabel].filter(Boolean).join(' · '),
    ]).font = { color: { argb: 'FF64748B' } };
    sheet.addRow([filterLines(meta)]).font = { color: { argb: 'FF64748B' }, italic: true };

    const header = sheet.addRow(cols);
    sheet.autoFilter = {
      from: { row: header.number, column: 1 },
      to: { row: header.number, column: cols.length },
    };
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      cell.alignment = { vertical: 'middle' };
    });

    for (const r of section.rows) {
      sheet.addRow([r.dealer || '', r.condition || '', ...rowCells(section, r)]);
    }

    const total = sheet.addRow(['', '', ...totalCells(section)]);
    total.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cell.border = { top: { style: 'thin', color: { argb: 'FF94A3B8' } } };
    });

    cols.forEach((_, i) => {
      const col = sheet.getColumn(i + 1);
      if (i === 0) {
        col.width = 34;
      } else if (i === 1) {
        col.width = 12;
      } else if (i < nameCols) {
        col.width = i === nameCols - 1 ? 38 : 24;
      } else {
        col.width = 14;
        col.alignment = { horizontal: 'right' };
        col.numFmt = '#,##0';
      }
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  triggerDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${baseFilename(meta)}.xlsx`
  );
}

export async function downloadInventoryMixPdf(sections, meta) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const margin = 40;

  sections.forEach((section, idx) => {
    if (idx > 0) doc.addPage();
    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    doc.text(`Inventory Mix — By ${section.label}`, margin, 48);
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      [meta.periodLabel, meta.dealersLabel].filter(Boolean).join(' · '),
      margin,
      66
    );
    doc.text(doc.splitTextToSize(filterLines(meta), 515), margin, 80);

    const cols = sectionColumns(section);
    const nameCols = cols.length - 3;
    const body = section.rows.map((r) => {
      const name = section.key === 'model' ? [r.sub || '', r.name] : [r.name];
      return [...name, fmtInt(r.units), fmtInt(r.vdp), fmtRatio(r.ratio, r.units)];
    });
    const t = section.totals;
    const foot = [
      [
        ...(section.key === 'model' ? ['Total', ''] : ['Total']),
        fmtInt(t.units),
        fmtInt(t.vdp),
        fmtRatio(t.ratio, t.units),
      ],
    ];

    const numStyles = {};
    for (let i = nameCols; i < cols.length; i++) numStyles[i] = { halign: 'right' };

    autoTable(doc, {
      startY: 96,
      margin: { left: margin, right: margin },
      head: [cols],
      body,
      foot,
      showFoot: 'lastPage',
      styles: { fontSize: 8.5, cellPadding: 4, overflow: 'linebreak' },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: numStyles,
      didParseCell: (data) => {
        if (data.section !== 'body' && data.column.index >= nameCols) {
          data.cell.styles.halign = 'right';
        }
      },
    });
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Page ${i} of ${pages}`,
      doc.internal.pageSize.getWidth() - margin,
      doc.internal.pageSize.getHeight() - 20,
      { align: 'right' }
    );
  }

  doc.save(`${baseFilename(meta)}.pdf`);
}
