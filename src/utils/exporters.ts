const OFFICIAL_BANNER_URL = '/assets/aistudio/WhatsApp_Image_2026-12-13_at_1.59.44_AM_1398433b.jpeg';
const DEFAULT_FOOTER_NOTE = 'سليم للنقل الداخلي والطرود — هذا المستند صادر آلياً ومعتمد من الإدارة.';

async function loadOfficialBannerBytes(): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  try {
    const res = await fetch(OFFICIAL_BANNER_URL);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function getColumnLetter(colNumber: number): string {
  let n = colNumber;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

export interface ExcelExportOptions {
  totalRows?: Array<Array<string | number>>;
  title?: string;
  subtitle?: string;
  footerNote?: string;
  showSignatures?: boolean;
}

export async function exportTableToExcelRTL(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  options?: ExcelExportOptions
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'سليم للنقل الداخلي والطرود';
  workbook.created = new Date();
  workbook.views = [
    {
      x: 0,
      y: 0,
      width: 10000,
      height: 20000,
      firstSheet: 0,
      activeTab: 0,
      visibility: 'visible',
    },
  ];

  const colCount = Math.max(headers.length, 4);
  const lastColLetter = getColumnLetter(colCount);
  const worksheet = workbook.addWorksheet(sheetName.slice(0, 31) || 'تقرير', {
    views: [{rightToLeft: true, showGridLines: true}],
    pageSetup: {
      paperSize: 9,
      orientation: headers.length > 6 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {left: 0.35, right: 0.35, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25},
    },
    headerFooter: {
      oddHeader: `&C&"Arial,Bold"&11سليم للنقل الداخلي والطرود — ${options?.title || sheetName}`,
      oddFooter: `&R${options?.footerNote || DEFAULT_FOOTER_NOTE}&Lصفحة &P من &N`,
    },
  });

  const bannerBytes = await loadOfficialBannerBytes();
  const titleText = options?.title || `تقرير ${sheetName}`;
  const subtitleText =
    options?.subtitle || `تاريخ الإصدار: ${new Date().toLocaleDateString('ar-YE')} — عدد السجلات: ${rows.length}`;
  const footerText = options?.footerNote || DEFAULT_FOOTER_NOTE;

  // Row 1-3: Official Masthead with brand banner and letterhead
  worksheet.getRow(1).height = 28;
  worksheet.getRow(2).height = 24;
  worksheet.getRow(3).height = 22;
  worksheet.getRow(4).height = 10;

  if (bannerBytes && colCount >= 4) {
    const imgId = workbook.addImage({
      buffer: bannerBytes as unknown as ArrayBuffer,
      extension: 'jpeg',
    });
    worksheet.addImage(imgId, {
      tl: {col: 0.1, row: 0.1},
      ext: {width: 210, height: 68},
    });
    const textStartLetter = getColumnLetter(Math.min(3, colCount));
    worksheet.mergeCells(`${textStartLetter}1:${lastColLetter}1`);
    worksheet.mergeCells(`${textStartLetter}2:${lastColLetter}2`);
    worksheet.mergeCells(`${textStartLetter}3:${lastColLetter}3`);

    const c1 = worksheet.getCell(`${textStartLetter}1`);
    c1.value = 'سليم للنقل الداخلي والطرود — الإدارة العامة والفروع';
    c1.font = {name: 'Arial', size: 14, bold: true, color: {argb: 'FF0F2744'}};
    c1.alignment = {horizontal: 'right', vertical: 'middle'};

    const c2 = worksheet.getCell(`${textStartLetter}2`);
    c2.value = titleText;
    c2.font = {name: 'Arial', size: 12, bold: true, color: {argb: 'FF1D4ED8'}};
    c2.alignment = {horizontal: 'right', vertical: 'middle'};

    const c3 = worksheet.getCell(`${textStartLetter}3`);
    c3.value = subtitleText;
    c3.font = {name: 'Arial', size: 10, color: {argb: 'FF475569'}};
    c3.alignment = {horizontal: 'right', vertical: 'middle'};
  } else {
    worksheet.mergeCells(`A1:${lastColLetter}1`);
    worksheet.mergeCells(`A2:${lastColLetter}2`);
    worksheet.mergeCells(`A3:${lastColLetter}3`);

    const c1 = worksheet.getCell('A1');
    c1.value = 'سليم للنقل الداخلي والطرود — الإدارة العامة والفروع';
    c1.font = {name: 'Arial', size: 14, bold: true, color: {argb: 'FF0F2744'}};
    c1.alignment = {horizontal: 'center', vertical: 'middle'};

    const c2 = worksheet.getCell('A2');
    c2.value = titleText;
    c2.font = {name: 'Arial', size: 12, bold: true, color: {argb: 'FF1D4ED8'}};
    c2.alignment = {horizontal: 'center', vertical: 'middle'};

    const c3 = worksheet.getCell('A3');
    c3.value = subtitleText;
    c3.font = {name: 'Arial', size: 10, color: {argb: 'FF475569'}};
    c3.alignment = {horizontal: 'center', vertical: 'middle'};
  }

  for (let r = 1; r <= 3; r++) {
    for (let c = 1; c <= colCount; c++) {
      const cell = worksheet.getRow(r).getCell(c);
      cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF8FAFC'}};
      if (r === 3) {
        cell.border = {bottom: {style: 'medium', color: {argb: 'FF0F2744'}}};
      }
    }
  }

  const thinCellBorder = {
    top: {style: 'thin' as const, color: {argb: 'FF94A3B8'}},
    bottom: {style: 'thin' as const, color: {argb: 'FF94A3B8'}},
    left: {style: 'thin' as const, color: {argb: 'FF94A3B8'}},
    right: {style: 'thin' as const, color: {argb: 'FF94A3B8'}},
  };

  // Row 5: Table Header
  const headerRowIdx = 5;
  const headerRow = worksheet.getRow(headerRowIdx);
  headerRow.height = 26;
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = {name: 'Arial', size: 11, bold: true, color: {argb: 'FFFFFFFF'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF0F2744'}};
    cell.alignment = {horizontal: 'right', vertical: 'middle', wrapText: true};
    cell.border = {
      top: {style: 'thin', color: {argb: 'FF0F2744'}},
      bottom: {style: 'medium', color: {argb: 'FF0F2744'}},
      left: {style: 'thin', color: {argb: 'FF334155'}},
      right: {style: 'thin', color: {argb: 'FF334155'}},
    };
  });

  // Data Rows
  let currentRowIdx = headerRowIdx + 1;
  rows.forEach((rowData, idx) => {
    const row = worksheet.getRow(currentRowIdx);
    row.height = 22;
    const isEven = idx % 2 === 1;
    headers.forEach((_, colIdx) => {
      const rawVal = rowData[colIdx] ?? '';
      const cell = row.getCell(colIdx + 1);
      cell.value = rawVal;
      cell.font = {name: 'Arial', size: 10, color: {argb: 'FF0F172A'}};
      if (typeof rawVal === 'number') {
        cell.numFmt = Number.isInteger(rawVal) ? '#,##0' : '#,##0.##';
      }
      if (isEven) {
        cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF8FAFC'}};
      }
      cell.alignment = {
        horizontal: typeof rawVal === 'number' ? 'center' : 'right',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = thinCellBorder;
    });
    currentRowIdx += 1;
  });

  // Total Rows
  const totalRows = options?.totalRows || [];
  if (totalRows.length > 0) {
    totalRows.forEach((tRow) => {
      const row = worksheet.getRow(currentRowIdx);
      row.height = 24;
      headers.forEach((_, colIdx) => {
        const rawVal = tRow[colIdx] ?? '';
        const cell = row.getCell(colIdx + 1);
        cell.value = rawVal;
        cell.font = {name: 'Arial', size: 10.5, bold: true, color: {argb: 'FF0F2744'}};
        if (typeof rawVal === 'number') {
          cell.numFmt = Number.isInteger(rawVal) ? '#,##0' : '#,##0.##';
        }
        cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFE2E8F0'}};
        cell.alignment = {
          horizontal: typeof rawVal === 'number' ? 'center' : 'right',
          vertical: 'middle',
          wrapText: true,
        };
        cell.border = {
          top: {style: 'medium', color: {argb: 'FF0F2744'}},
          bottom: {style: 'medium', color: {argb: 'FF0F2744'}},
          left: {style: 'thin', color: {argb: 'FF94A3B8'}},
          right: {style: 'thin', color: {argb: 'FF94A3B8'}},
        };
      });
      currentRowIdx += 1;
    });
  }

  // Blank spacer + signature row + footer note row
  currentRowIdx += 1;
  if (options?.showSignatures !== false) {
    const sigRow = worksheet.getRow(currentRowIdx);
    sigRow.height = 24;
    worksheet.mergeCells(`A${currentRowIdx}:${lastColLetter}${currentRowIdx}`);
    const sigCell = sigRow.getCell(1);
    sigCell.value = 'المُعد: ______________________    |    المراجعة المالية: ______________________    |    الاعتماد والإدارة: ______________________';
    sigCell.font = {name: 'Arial', size: 10, bold: true, color: {argb: 'FF334155'}};
    sigCell.alignment = {horizontal: 'center', vertical: 'middle'};
    currentRowIdx += 1;
  }

  const footerRow = worksheet.getRow(currentRowIdx);
  footerRow.height = 22;
  worksheet.mergeCells(`A${currentRowIdx}:${lastColLetter}${currentRowIdx}`);
  const fCell = footerRow.getCell(1);
  fCell.value = `${footerText} — تاريخ الطباعة والتصدير: ${new Date().toLocaleString('ar-YE')}`;
  fCell.font = {name: 'Arial', size: 9, italic: true, color: {argb: 'FF475569'}};
  fCell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF1F5F9'}};
  fCell.alignment = {horizontal: 'center', vertical: 'middle'};
  for (let c = 1; c <= colCount; c++) {
    footerRow.getCell(c).border = {
      top: {style: 'thin', color: {argb: 'FFCBD5E1'}},
      bottom: {style: 'thin', color: {argb: 'FFCBD5E1'}},
    };
  }

  // Column widths auto-fit
  const allRows = [...rows, ...totalRows];
  headers.forEach((h, i) => {
    const maxLen = Math.max(
      String(h).length,
      ...allRows.map((r) => String(r[i] ?? '').length)
    );
    worksheet.getColumn(i + 1).width = Math.min(Math.max(maxLen + 5, 14), 44);
  });

  const buffer = await workbook.xlsx.writeBuffer();
  if (typeof document === 'undefined') return;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export interface WordExportOptions {
  totalRows?: Array<Array<string | number>>;
  footerNote?: string;
}

export async function exportReportToWordRTL(
  filename: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  summaryLines: string[] = [],
  options?: WordExportOptions
): Promise<void> {
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    Header,
    ImageRun,
    Packer,
    PageNumber,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');

  const bannerBytes = await loadOfficialBannerBytes();
  const borderStyle = {
    style: BorderStyle.SINGLE,
    size: 6,
    color: '94A3B8',
  };
  const headerBottomBorder = {
    style: BorderStyle.SINGLE,
    size: 12,
    color: '0F2744',
  };
  const noneBorder = {
    style: BorderStyle.NONE,
    size: 0,
    color: 'FFFFFF',
  };

  const footerNote = options?.footerNote || DEFAULT_FOOTER_NOTE;

  const docHeader = new Header({
    children: [
      new Table({
        width: {size: 100, type: WidthType.PERCENTAGE},
        visuallyRightToLeft: true,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: {size: 65, type: WidthType.PERCENTAGE},
                borders: {top: noneBorder, left: noneBorder, right: noneBorder, bottom: headerBottomBorder},
                children: [
                  new Paragraph({
                    bidirectional: true,
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: 'سليم للنقل الداخلي والطرود — الإدارة العامة والفروع',
                        bold: true,
                        color: '0F2744',
                        size: 20,
                        rightToLeft: true,
                      }),
                    ],
                  }),
                  new Paragraph({
                    bidirectional: true,
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: title,
                        bold: true,
                        color: '1D4ED8',
                        size: 18,
                        rightToLeft: true,
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: {size: 35, type: WidthType.PERCENTAGE},
                borders: {top: noneBorder, left: noneBorder, right: noneBorder, bottom: headerBottomBorder},
                children: [
                  bannerBytes
                    ? new Paragraph({
                        alignment: AlignmentType.LEFT,
                        children: [
                          new ImageRun({
                            type: 'jpg',
                            data: bannerBytes,
                            transformation: {width: 145, height: 48},
                          }),
                        ],
                      })
                    : new Paragraph({
                        bidirectional: true,
                        alignment: AlignmentType.LEFT,
                        children: [
                          new TextRun({
                            text: 'SLM ERP',
                            bold: true,
                            color: '0F2744',
                            size: 18,
                          }),
                        ],
                      }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const docFooter = new Footer({
    children: [
      new Paragraph({
        bidirectional: true,
        alignment: AlignmentType.CENTER,
        border: {top: {style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1'}},
        spacing: {before: 80},
        children: [
          new TextRun({
            text: `${footerNote}   |   صفحة `,
            color: '475569',
            size: 16,
            rightToLeft: true,
          }),
          new TextRun({
            children: [PageNumber.CURRENT],
            bold: true,
            color: '0F2744',
            size: 16,
          }),
          new TextRun({
            text: ' من ',
            color: '475569',
            size: 16,
            rightToLeft: true,
          }),
          new TextRun({
            children: [PageNumber.TOTAL_PAGES],
            bold: true,
            color: '0F2744',
            size: 16,
          }),
        ],
      }),
    ],
  });

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (header) =>
        new TableCell({
          shading: {fill: '0F2744'},
          borders: {
            top: headerBottomBorder,
            bottom: headerBottomBorder,
            left: borderStyle,
            right: borderStyle,
          },
          children: [
            new Paragraph({
              bidirectional: true,
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: header,
                  bold: true,
                  color: 'FFFFFF',
                  size: 19,
                  rightToLeft: true,
                }),
              ],
            }),
          ],
        })
    ),
  });

  const bodyRows = rows.map(
    (row, idx) =>
      new TableRow({
        children: row.map(
          (cell) =>
            new TableCell({
              shading: idx % 2 === 1 ? {fill: 'F8FAFC'} : undefined,
              borders: {top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle},
              children: [
                new Paragraph({
                  bidirectional: true,
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: String(cell ?? ''),
                      color: '0F172A',
                      size: 18,
                      rightToLeft: true,
                    }),
                  ],
                }),
              ],
            })
        ),
      })
  );

  const totalTableRows = (options?.totalRows || []).map(
    (row) =>
      new TableRow({
        children: row.map(
          (cell) =>
            new TableCell({
              shading: {fill: 'E2E8F0'},
              borders: {
                top: headerBottomBorder,
                bottom: headerBottomBorder,
                left: borderStyle,
                right: borderStyle,
              },
              children: [
                new Paragraph({
                  bidirectional: true,
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: String(cell ?? ''),
                      bold: true,
                      color: '0F2744',
                      size: 19,
                      rightToLeft: true,
                    }),
                  ],
                }),
              ],
            })
        ),
      })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {top: 1100, bottom: 900, left: 720, right: 720},
          },
        },
        headers: {default: docHeader},
        footers: {default: docFooter},
        children: [
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.CENTER,
            spacing: {after: 60},
            children: [
              new TextRun({
                text: 'بسم الله الرحمن الرحيم',
                color: '475569',
                size: 18,
                rightToLeft: true,
              }),
            ],
          }),
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.CENTER,
            spacing: {after: 80},
            children: [
              new TextRun({
                text: title,
                bold: true,
                color: '0F2744',
                size: 24,
                rightToLeft: true,
              }),
            ],
          }),
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.RIGHT,
            spacing: {after: 180},
            children: [
              new TextRun({
                text: subtitle,
                color: '475569',
                size: 18,
                rightToLeft: true,
              }),
            ],
          }),
          new Table({
            width: {size: 100, type: WidthType.PERCENTAGE},
            visuallyRightToLeft: true,
            rows: [headerRow, ...bodyRows, ...totalTableRows],
          }),
          ...summaryLines.map(
            (line) =>
              new Paragraph({
                bidirectional: true,
                alignment: AlignmentType.RIGHT,
                spacing: {before: 140},
                children: [
                  new TextRun({
                    text: line,
                    bold: true,
                    color: '0F2744',
                    size: 19,
                    rightToLeft: true,
                  }),
                ],
              })
          ),
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.CENTER,
            spacing: {before: 320},
            children: [
              new TextRun({
                text: 'المُعد: ________________    |    المراجعة المالية: ________________    |    الاعتماد والإدارة: ________________',
                color: '334155',
                size: 18,
                rightToLeft: true,
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.docx') ? filename : `${filename}.docx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

async function waitForImagesLoaded(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  if (imgs.length === 0) return;
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 1200);
        img.addEventListener(
          'load',
          () => {
            clearTimeout(timer);
            resolve();
          },
          {once: true}
        );
        img.addEventListener(
          'error',
          () => {
            clearTimeout(timer);
            resolve();
          },
          {once: true}
        );
      });
    })
  );
}

function renderArabicFooterStripDataUrl(pageNum: number, totalPages: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 56;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.lineTo(canvas.width, 4);
  ctx.stroke();

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'right';
  ctx.fillText(
    `سليم للنقل الداخلي والطرود — مستند رسمي معتمد (${new Date().toLocaleDateString('ar-YE')})`,
    canvas.width - 12,
    32
  );

  ctx.textAlign = 'left';
  ctx.fillText(`صفحة ${pageNum} من ${totalPages}`, 12, 32);

  return canvas.toDataURL('image/png');
}

export async function exportElementToPdfRTL(
  element: HTMLElement,
  filename: string,
  paperMode: 'A4' | '80mm' = 'A4'
): Promise<void> {
  await waitForImagesLoaded(element);
  const [{toPng}, {jsPDF}] = await Promise.all([
    import('html-to-image'),
    import('jspdf'),
  ]);

  let dataUrl: string;
  try {
    dataUrl = await toPng(element, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
    });
  } catch {
    dataUrl = await toPng(element, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      skipFonts: true,
    });
  }

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('تعذر تحميل صورة المستند لتصدير PDF'));
    img.src = dataUrl;
  });

  const safeFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;

  if (paperMode === '80mm') {
    const pageWidthMm = 80;
    const marginMm = 3;
    const renderWidthMm = pageWidthMm - marginMm * 2;
    const renderHeightMm = (img.height * renderWidthMm) / Math.max(img.width, 1);
    const pageHeightMm = Math.max(renderHeightMm + marginMm * 2, 60);

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [pageWidthMm, pageHeightMm],
    });
    pdf.addImage(dataUrl, 'PNG', marginMm, marginMm, renderWidthMm, renderHeightMm);
    pdf.save(safeFilename);
    return;
  }

  const pageWidthMm = 210;
  const pageHeightMm = 297;
  const marginMm = 10;
  const footerHeightMm = 8;
  const contentWidthMm = pageWidthMm - marginMm * 2;
  const contentHeightMm = pageHeightMm - marginMm * 2 - footerHeightMm;
  const imgHeightMm = (img.height * contentWidthMm) / Math.max(img.width, 1);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  if (imgHeightMm <= contentHeightMm) {
    pdf.addImage(dataUrl, 'PNG', marginMm, marginMm, contentWidthMm, imgHeightMm);
    const footerImg = renderArabicFooterStripDataUrl(1, 1);
    if (footerImg) {
      pdf.addImage(footerImg, 'PNG', marginMm, pageHeightMm - marginMm - 6, contentWidthMm, 6.5);
    }
  } else {
    const pxPerMm = img.width / contentWidthMm;
    const pageSlicePx = Math.floor(contentHeightMm * pxPerMm);
    const totalPages = Math.max(1, Math.ceil(img.height / pageSlicePx));
    let offsetPx = 0;
    let pageIdx = 0;

    while (offsetPx < img.height) {
      const sliceHeightPx = Math.min(pageSlicePx, img.height - offsetPx);
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = img.width;
      sliceCanvas.height = sliceHeightPx;
      const ctx = sliceCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(
          img,
          0,
          offsetPx,
          img.width,
          sliceHeightPx,
          0,
          0,
          img.width,
          sliceHeightPx
        );
        const sliceDataUrl = sliceCanvas.toDataURL('image/png');
        const sliceHeightMm = sliceHeightPx / pxPerMm;
        if (pageIdx > 0) pdf.addPage();
        pdf.addImage(sliceDataUrl, 'PNG', marginMm, marginMm, contentWidthMm, sliceHeightMm);
        const footerImg = renderArabicFooterStripDataUrl(pageIdx + 1, totalPages);
        if (footerImg) {
          pdf.addImage(footerImg, 'PNG', marginMm, pageHeightMm - marginMm - 6, contentWidthMm, 6.5);
        }
      }
      offsetPx += sliceHeightPx;
      pageIdx += 1;
    }
  }

  pdf.save(safeFilename);
}

export function exportTableToCsvRTL(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  totalRows: Array<Array<string | number>> = []
): void {
  const escapeCell = (val: string | number) => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const all = [headers, ...rows, ...totalRows];
  const csvBody = all.map((r) => r.map(escapeCell).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csvBody}`], {type: 'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], {type: 'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
