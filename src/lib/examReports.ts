import type { ExamResultRow, OnlineExam } from '../types/lms';

// ============================================================================
// Pure TypeScript PDF 1.4 & OOXML Excel (.xlsx) Examination Report Generators
// Zero external dependencies, formula-injection safe, works in browser & Node.
// ============================================================================

const textEncoder = new TextEncoder();

function escapeSpreadsheetFormula(value: string): string {
  const trimmed = value.replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnLetter(colIndexZeroBased: number): string {
  let n = colIndexZeroBased + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function formatReportTimestamp(iso?: string): string {
  if (!iso) return 'In Progress';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' GMT';
}

function formatResultStatusLabel(row: ExamResultRow): string {
  if (row.status === 'in_progress') return 'In Progress';
  if (row.awaitingTheoryGrading) return 'Pending Theory Marking';
  return row.passed ? 'PASS' : 'FAIL';
}

// ---------- CRC32 & Store-mode ZIP Builder (for OOXML .xlsx) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipArchive(entries: Array<{ name: string; content: string }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const dataBytes = textEncoder.encode(entry.content);
    const checksum = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Compression: store
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0x5421, true); // Mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

type SheetCell = { value: string | number; style?: number };

function buildWorksheetXml(rows: SheetCell[][], colWidths: number[]): string {
  const colsXml = colWidths
    .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const rowsXml = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = cells
        .map((cell, cIdx) => {
          const ref = `${columnLetter(cIdx)}${rowNum}`;
          const styleAttr = typeof cell.style === 'number' ? ` s="${cell.style}"` : '';
          if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
            return `<c r="${ref}"${styleAttr}><v>${cell.value}</v></c>`;
          }
          const safe = escapeXml(escapeSpreadsheetFormula(String(cell.value ?? '')));
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${safe}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${rowsXml}</sheetData>` +
    `</worksheet>`
  );
}

export function buildExamResultsXlsxBytes(
  exam: Pick<OnlineExam, 'title' | 'subject' | 'level' | 'teacherName' | 'totalMarks' | 'passPercentage'>,
  results: ExamResultRow[]
): Uint8Array {
  const resultRows: SheetCell[][] = [
    [{ value: `B.H.G Education Consult — Examination Results Report`, style: 1 }],
    [
      { value: `Examination: ${exam.title}` },
      { value: `Subject: ${exam.subject}` },
      { value: `Level: ${exam.level}` },
      { value: `Instructor: ${exam.teacherName}` },
      { value: `Pass Mark: ${exam.passPercentage}%` },
    ],
    [],
    [
      { value: 'Student Name', style: 2 },
      { value: 'Student ID', style: 2 },
      { value: 'Class / Grade', style: 2 },
      { value: 'Subject', style: 2 },
      { value: 'Marks Obtained', style: 2 },
      { value: 'Total Marks', style: 2 },
      { value: 'Percentage (%)', style: 2 },
      { value: 'Result Status', style: 2 },
      { value: 'Submission Time', style: 2 },
      { value: 'Security Violations', style: 2 },
      { value: 'Violation Summary', style: 2 },
    ],
  ];

  for (const row of results) {
    const violationSummary =
      row.violations.length === 0
        ? 'None'
        : row.violations
            .map((v) => `[${formatReportTimestamp(v.occurredAt)}] ${v.type.replace(/_/g, ' ')}: ${v.detail}`)
            .join(' | ');

    resultRows.push([
      { value: row.studentName },
      { value: row.studentCode },
      { value: row.studentGradeLevel },
      { value: row.subject },
      { value: row.totalMarksObtained },
      { value: row.totalMarksPossible },
      { value: row.percentage },
      { value: formatResultStatusLabel(row) },
      { value: formatReportTimestamp(row.submittedAt) },
      { value: row.violationCount },
      { value: violationSummary },
    ]);
  }

  const violationRows: SheetCell[][] = [
    [
      { value: 'Student Name', style: 2 },
      { value: 'Student ID', style: 2 },
      { value: 'Violation Type', style: 2 },
      { value: 'Details', style: 2 },
      { value: 'Timestamp (GMT)', style: 2 },
    ],
  ];

  for (const row of results) {
    for (const v of row.violations) {
      violationRows.push([
        { value: row.studentName },
        { value: row.studentCode },
        { value: v.type.replace(/_/g, ' ') },
        { value: v.detail },
        { value: formatReportTimestamp(v.occurredAt) },
      ]);
    }
  }
  if (violationRows.length === 1) {
    violationRows.push([{ value: 'No security violations recorded for this examination.' }]);
  }

  const sheet1Xml = buildWorksheetXml(resultRows, [24, 16, 14, 22, 15, 13, 15, 22, 24, 18, 48]);
  const sheet2Xml = buildWorksheetXml(violationRows, [24, 16, 22, 46, 24]);

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>` +
    `<sheet name="Exam Results" sheetId="1" r:id="rId1"/>` +
    `<sheet name="Security Violations" sheetId="2" r:id="rId2"/>` +
    `</sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="3">` +
    `<font><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="13"/><color rgb="FF001F3F"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF001F3F"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="3">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
    `<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `</cellXfs>` +
    `</styleSheet>`;

  return buildZipArchive([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1Xml },
    { name: 'xl/worksheets/sheet2.xml', content: sheet2Xml },
  ]);
}

// ---------- Vector PDF 1.4 Report Builder (Landscape A4: 842 x 595 pt) ----------

function pdfTextEscape(input: string): string {
  // Strip non-Latin1 characters cleanly for Helvetica WinAnsiEncoding and escape PDF string literals
  const ascii = input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, ' - ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
  return ascii;
}

function truncateText(input: string, maxChars: number): string {
  if (input.length <= maxChars) return input;
  return `${input.slice(0, Math.max(1, maxChars - 3))}...`;
}

export function buildExamResultsPdfBytes(
  exam: Pick<OnlineExam, 'title' | 'subject' | 'level' | 'teacherName' | 'totalMarks' | 'passPercentage'>,
  results: ExamResultRow[]
): Uint8Array {
  const PAGE_W = 842;
  const PAGE_H = 595;
  const MARGIN_X = 36;
  const pages: string[][] = [];

  const startNewPage = (isFirstPage: boolean): { cmds: string[]; y: number } => {
    const cmds: string[] = [];
    // Navy top header banner
    cmds.push(`0 0.122 0.247 rg`);
    cmds.push(`0 ${PAGE_H - 68} ${PAGE_W} 68 re f`);
    // Gold accent stripe
    cmds.push(`0.773 0.627 0.349 rg`);
    cmds.push(`0 ${PAGE_H - 72} ${PAGE_W} 4 re f`);

    // Header text
    cmds.push(`1 1 1 rg`);
    cmds.push(`BT /F2 15 Tf ${MARGIN_X} ${PAGE_H - 30} Td (${pdfTextEscape('BY HIS GRACE (B.H.G) EDUCATION CONSULT')}) Tj ET`);
    cmds.push(`0.898 0.835 0.718 rg`);
    cmds.push(
      `BT /F1 10 Tf ${MARGIN_X} ${PAGE_H - 50} Td (${pdfTextEscape(
        `Online Examination Results Report - ${truncateText(exam.title, 70)}`
      )}) Tj ET`
    );

    const generatedLabel = `Generated: ${formatReportTimestamp(new Date().toISOString())}`;
    cmds.push(`1 1 1 rg`);
    cmds.push(`BT /F1 8.5 Tf ${PAGE_W - 220} ${PAGE_H - 30} Td (${pdfTextEscape(generatedLabel)}) Tj ET`);

    let y = PAGE_H - 96;
    if (isFirstPage) {
      cmds.push(`0 0.122 0.247 rg`);
      cmds.push(
        `BT /F2 11 Tf ${MARGIN_X} ${y} Td (${pdfTextEscape(
          `Subject: ${exam.subject}  |  Level: ${exam.level}  |  Teacher: ${exam.teacherName}`
        )}) Tj ET`
      );
      y -= 16;
      const submittedCount = results.filter((r) => r.status !== 'in_progress').length;
      const totalViolations = results.reduce((sum, r) => sum + r.violationCount, 0);
      cmds.push(`0.25 0.3 0.38 rg`);
      cmds.push(
        `BT /F1 9.5 Tf ${MARGIN_X} ${y} Td (${pdfTextEscape(
          `Total Marks: ${exam.totalMarks}  |  Pass Mark: ${exam.passPercentage}%  |  Submissions: ${submittedCount}  |  Security Violations Logged: ${totalViolations}`
        )}) Tj ET`
      );
      y -= 22;
    }
    pages.push(cmds);
    return { cmds, y };
  };

  const columns = [
    { label: 'Student Name', x: 36, maxChars: 24 },
    { label: 'Student ID', x: 175, maxChars: 14 },
    { label: 'Subject', x: 262, maxChars: 18 },
    { label: 'Marks', x: 374, maxChars: 12 },
    { label: '%', x: 446, maxChars: 7 },
    { label: 'Status', x: 492, maxChars: 18 },
    { label: 'Submitted (GMT)', x: 604, maxChars: 20 },
    { label: 'Violations', x: 742, maxChars: 10 },
  ];

  const drawTableHeader = (cmds: string[], y: number): number => {
    cmds.push(`0 0.122 0.247 rg`);
    cmds.push(`${MARGIN_X} ${y - 6} ${PAGE_W - MARGIN_X * 2} 22 re f`);
    cmds.push(`1 1 1 rg`);
    for (const col of columns) {
      cmds.push(`BT /F2 9 Tf ${col.x + 4} ${y + 2} Td (${pdfTextEscape(col.label)}) Tj ET`);
    }
    return y - 24;
  };

  let page = startNewPage(true);
  page.y = drawTableHeader(page.cmds, page.y);

  if (results.length === 0) {
    page.cmds.push(`0.25 0.3 0.38 rg`);
    page.cmds.push(
      `BT /F1 10 Tf ${MARGIN_X + 4} ${page.y} Td (${pdfTextEscape('No student submissions recorded yet for this examination.')}) Tj ET`
    );
    page.y -= 24;
  } else {
    results.forEach((row, idx) => {
      if (page.y < 70) {
        page = startNewPage(false);
        page.y = drawTableHeader(page.cmds, page.y);
      }

      if (idx % 2 === 1) {
        page.cmds.push(`0.96 0.96 0.97 rg`);
        page.cmds.push(`${MARGIN_X} ${page.y - 5} ${PAGE_W - MARGIN_X * 2} 19 re f`);
      }

      const values = [
        row.studentName,
        row.studentCode,
        row.subject,
        `${row.totalMarksObtained} / ${row.totalMarksPossible}`,
        `${row.percentage}%`,
        formatResultStatusLabel(row),
        formatReportTimestamp(row.submittedAt).replace(' GMT', ''),
        String(row.violationCount),
      ];

      page.cmds.push(`0.08 0.12 0.18 rg`);
      values.forEach((val, cIdx) => {
        const col = columns[cIdx];
        const font = cIdx === 5 ? '/F2' : '/F1';
        page.cmds.push(
          `BT ${font} 8.5 Tf ${col.x + 4} ${page.y} Td (${pdfTextEscape(truncateText(val, col.maxChars))}) Tj ET`
        );
      });
      page.y -= 20;
    });
  }

  // Security Violations Appendix
  const allViolations = results.flatMap((r) =>
    r.violations.map((v) => ({
      student: `${r.studentName} (${r.studentCode})`,
      type: v.type.replace(/_/g, ' '),
      detail: v.detail,
      at: formatReportTimestamp(v.occurredAt),
    }))
  );

  if (allViolations.length > 0) {
    if (page.y < 110) {
      page = startNewPage(false);
    } else {
      page.y -= 16;
    }
    page.cmds.push(`0 0.122 0.247 rg`);
    page.cmds.push(
      `BT /F2 10.5 Tf ${MARGIN_X} ${page.y} Td (${pdfTextEscape(
        `Recorded Examination Security Violations (${allViolations.length})`
      )}) Tj ET`
    );
    page.y -= 16;

    for (const v of allViolations) {
      if (page.y < 52) {
        page = startNewPage(false);
      }
      const line = `[${v.at}] ${v.student} - ${v.type.toUpperCase()}: ${v.detail}`;
      page.cmds.push(`0.35 0.12 0.12 rg`);
      page.cmds.push(`BT /F1 8.2 Tf ${MARGIN_X + 4} ${page.y} Td (${pdfTextEscape(truncateText(line, 128))}) Tj ET`);
      page.y -= 14;
    }
  }

  // Add page footers
  pages.forEach((cmds, idx) => {
    cmds.push(`0.5 0.52 0.56 rg`);
    cmds.push(
      `BT /F1 8 Tf ${MARGIN_X} 22 Td (${pdfTextEscape(
        `By His Grace Education Consult LMS - Confidential Academic Record`
      )}) Tj ET`
    );
    cmds.push(
      `BT /F1 8 Tf ${PAGE_W - 95} 22 Td (${pdfTextEscape(`Page ${idx + 1} of ${pages.length}`)}) Tj ET`
    );
  });

  // Assemble PDF objects
  // Obj 1: Catalog, Obj 2: Pages, Obj 3: Helvetica, Obj 4: Helvetica-Bold
  // Then for each page i: Content obj = 5 + i*2, Page obj = 6 + i*2
  const objects: string[] = [];
  const pageObjNumbers: number[] = [];

  for (let i = 0; i < pages.length; i++) {
    pageObjNumbers.push(6 + i * 2);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNumbers.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`);
  objects.push(
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`
  );

  pages.forEach((cmds, i) => {
    const contentNum = 5 + i * 2;
    const pageNum = 6 + i * 2;
    const stream = cmds.join('\n');
    const streamLen = textEncoder.encode(stream).length;
    objects.push(
      `${contentNum} 0 obj\n<< /Length ${streamLen} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`
    );
  });

  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let byteCursor = textEncoder.encode(chunks[0]).length;

  for (const obj of objects) {
    offsets.push(byteCursor);
    chunks.push(obj);
    byteCursor += textEncoder.encode(obj).length;
  }

  const xrefOffset = byteCursor;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n`, `0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(xrefLines.join(''));
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return textEncoder.encode(chunks.join(''));
}

function triggerBrowserDownload(bytes: Uint8Array, mimeType: string, filename: string): void {
  const safeCopy = new Uint8Array(bytes.length);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

function slugifyFileName(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'bhg-exam-results'
  );
}

export function downloadExamResultsExcel(
  exam: Pick<OnlineExam, 'title' | 'subject' | 'level' | 'teacherName' | 'totalMarks' | 'passPercentage'>,
  results: ExamResultRow[]
): void {
  const bytes = buildExamResultsXlsxBytes(exam, results);
  triggerBrowserDownload(
    bytes,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    `${slugifyFileName(exam.title)}-results.xlsx`
  );
}

export function downloadExamResultsPdf(
  exam: Pick<OnlineExam, 'title' | 'subject' | 'level' | 'teacherName' | 'totalMarks' | 'passPercentage'>,
  results: ExamResultRow[]
): void {
  const bytes = buildExamResultsPdfBytes(exam, results);
  triggerBrowserDownload(bytes, 'application/pdf', `${slugifyFileName(exam.title)}-results.pdf`);
}
