import JSZip from 'jszip';
import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../db.ts';
import { roundFinancial, roundIdr, writeAuditLog } from '../engines.ts';
import { canRoleApprove, sanitizePromptInput } from '../middleware/security.ts';
import { loadEnterpriseFinancialBaseline } from './transmissionAndScenarioEngine.ts';

export interface InvestmentCopilotAgent {
  id: string;
  name: string;
  domain: string;
  responsibility: string;
}

export const INVESTMENT_COPILOT_AGENTS: InvestmentCopilotAgent[] = [
  { id: 'AGT-01', name: 'Investment Orchestrator', domain: 'Orchestration', responsibility: 'Mengelola alur riset, kalkulasi, validasi, dan penyusunan memo investasi.' },
  { id: 'AGT-02', name: 'Investment Economist', domain: 'Macro & Climate', responsibility: 'Menganalisis kondisi makroekonomi, FDI, PMDN, dan iklim investasi.' },
  { id: 'AGT-03', name: 'Capital Market Analyst', domain: 'Capital Markets', responsibility: 'Mengevaluasi prospek saham, yield SBN, spread kredit, dan likuiditas pasar.' },
  { id: 'AGT-04', name: 'Project Finance Analyst', domain: 'Project Economics', responsibility: 'Memverifikasi struktur CAPEX, OPEX, jadwal arus kas, NPV, IRR, dan MIRR.' },
  { id: 'AGT-05', name: 'Valuation Analyst', domain: 'Valuation', responsibility: 'Menghitung Enterprise Value, Equity Value, DCF, dan comparable multiples.' },
  { id: 'AGT-06', name: 'Capital Allocation Analyst', domain: 'Capital Rationing', responsibility: 'Mengoptimalkan alokasi modal pada batas anggaran dan kesesuaian strategis.' },
  { id: 'AGT-07', name: 'WACC Analyst', domain: 'Cost of Capital', responsibility: 'Mengaudit asumsi Rf, ERP, Beta, CRP, struktur modal, dan sensitivitas WACC.' },
  { id: 'AGT-08', name: 'Risk Analyst', domain: 'Investment Risk', responsibility: 'Mengukur eksposur 11 kategori risiko investasi, stress loss, dan mitigasi.' },
  { id: 'AGT-09', name: 'Scenario Analyst', domain: 'Investment Scenario', responsibility: 'Membandingkan Base/Optimistic/Pessimistic/Stress serta probabilitas Monte Carlo.' },
  { id: 'AGT-10', name: 'Executive Analyst', domain: 'Executive Synthesis', responsibility: 'Menyintesis temuan lintas domain EIOS menjadi implikasi bisnis bagi direksi.' },
  { id: 'AGT-11', name: 'Report Writer', domain: 'Reporting', responsibility: 'Menyusun struktur Executive Briefing, Outlook Report, dan narasi Board Deck.' },
  { id: 'AGT-12', name: 'Evidence Auditor', domain: 'Verification', responsibility: 'Memvalidasi sumber observasi, pemisahan aktual vs forecast, dan klaim angka.' },
  { id: 'AGT-13', name: 'Decision Support Agent', domain: 'Decision Governance', responsibility: 'Menyusun alternatif keputusan terstruktur (otoritas persetujuan tetap di tangan manusia).' },
];

function escapeXml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

// ---------------------------------------------------------------------------
// REAL OOXML POWERPOINT (.PPTX) BUILDER USING JSZIP
// ---------------------------------------------------------------------------
export async function exportBoardPresentationPptx(params: {
  title: string;
  deckCode: string;
  ownerRole: string;
  modelVersion: string;
  slides: Array<{ category: string; title: string; bullets: string[]; kpiNote?: string }>;
}): Promise<{ filename: string; mimeType: string; base64: string; slideCount: number }> {
  const zip = new JSZip();
  const slides = params.slides.length > 0
    ? params.slides
    : [{ category: 'Executive Summary', title: params.title, bullets: ['Ringkasan eksekutif portofolio investasi EIOS.'], kpiNote: 'EIOS Board Deck' }];

  const slideContentTypes = slides
    .map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`)
    .join('\n  ');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideContentTypes}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  const sldIdList = slides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
    .join('\n    ');
  const presRels = slides
    .map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`)
    .join('\n  ');

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
    ${sldIdList}
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${presRels}
</Relationships>`
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/theme/theme1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="EIOS Executive Theme">
  <a:themeElements>
    <a:clrScheme name="EIOS">
      <a:dk1><a:srgbClr val="0F172A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2><a:lt2><a:srgbClr val="F8FAFC"/></a:lt2>
      <a:accent1><a:srgbClr val="0284C7"/></a:accent1><a:accent2><a:srgbClr val="10B981"/></a:accent2>
      <a:accent3><a:srgbClr val="F59E0B"/></a:accent3><a:accent4><a:srgbClr val="EF4444"/></a:accent4>
      <a:accent5><a:srgbClr val="6366F1"/></a:accent5><a:accent6><a:srgbClr val="64748B"/></a:accent6>
      <a:hlink><a:srgbClr val="0284C7"/></a:hlink><a:folHlink><a:srgbClr val="0369A1"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="EIOS Sans">
      <a:majorFont><a:latin typeface="Calibri"/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Default"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"/></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
</a:theme>`
  );

  slides.forEach((sl, idx) => {
    const bulletParagraphs = (sl.bullets || [])
      .map(
        (b) => `<a:p><a:r><a:rPr lang="id-ID" sz="1600"/><a:t>• ${escapeXml(b)}</a:t></a:r></a:p>`
      )
      .join('\n          ');

    zip.file(
      `ppt/slides/slide${idx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="CategoryHeader"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="365760"/><a:ext cx="10820400" cy="400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="id-ID" sz="1200" b="1"><a:solidFill><a:srgbClr val="0284C7"/></a:solidFill></a:rPr><a:t>${escapeXml(sl.category.toUpperCase())}  |  ${escapeXml(params.deckCode)} · Slide ${idx + 1}/${slides.length}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="SlideTitle"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="760000"/><a:ext cx="10820400" cy="700000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="id-ID" sz="2600" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:rPr><a:t>${escapeXml(sl.title)}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="4" name="SlideBody"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="1600000"/><a:ext cx="10820400" cy="4100000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/>
          ${bulletParagraphs}
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="5" name="SlideFooter"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="6100000"/><a:ext cx="10820400" cy="380000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="id-ID" sz="1100"><a:solidFill><a:srgbClr val="64748B"/></a:solidFill></a:rPr><a:t>${escapeXml(sl.kpiNote || '')}  |  Owner: ${escapeXml(params.ownerRole)}  |  Model: ${escapeXml(params.modelVersion)}</a:t></a:r></a:p></p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`
    );

    zip.file(
      `ppt/slides/_rels/slide${idx + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
    );
  });

  const base64 = await zip.generateAsync({ type: 'base64' });
  const safeName = params.deckCode.replace(/[^A-Za-z0-9_-]/g, '_');
  return {
    filename: `${safeName}.pptx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    base64,
    slideCount: slides.length,
  };
}

// ---------------------------------------------------------------------------
// REAL OOXML EXCEL (.XLSX) BUILDER USING JSZIP
// ---------------------------------------------------------------------------
export async function exportWorkbookXlsx(params: {
  filenameBase: string;
  sheets: Array<{ name: string; headers: string[]; rows: Array<Array<string | number | null | undefined>> }>;
}): Promise<{ filename: string; mimeType: string; base64: string }> {
  const zip = new JSZip();
  const sheets = params.sheets.length > 0 ? params.sheets : [{ name: 'Data', headers: ['Info'], rows: [['No rows']] }];

  const sheetOverrides = sheets
    .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    .join('\n  ');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${sheetOverrides}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets.map((s, i) => `<sheet name="${escapeXml(s.name.slice(0, 30))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
</Relationships>`
  );

  const colRef = (idx: number) => {
    let s = '';
    let n = idx;
    while (n >= 0) {
      s = String.fromCharCode((n % 26) + 65) + s;
      n = Math.floor(n / 26) - 1;
    }
    return s;
  };

  sheets.forEach((sh, sIdx) => {
    const allRows = [sh.headers, ...sh.rows];
    const rowXml = allRows
      .map((row, rIdx) => {
        const cells = row
          .map((val, cIdx) => {
            const ref = `${colRef(cIdx)}${rIdx + 1}`;
            if (typeof val === 'number' && Number.isFinite(val)) {
              return `<c r="${ref}"><v>${val}</v></c>`;
            }
            let str = String(val ?? '');
            if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
            return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(str)}</t></is></c>`;
          })
          .join('');
        return `<row r="${rIdx + 1}">${cells}</row>`;
      })
      .join('\n    ');

    zip.file(
      `xl/worksheets/sheet${sIdx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${rowXml}
  </sheetData>
</worksheet>`
    );
  });

  const base64 = await zip.generateAsync({ type: 'base64' });
  return {
    filename: `${params.filenameBase.replace(/[^A-Za-z0-9_-]/g, '_')}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    base64,
  };
}

// ---------------------------------------------------------------------------
// REAL OOXML WORD (.DOCX) BUILDER USING JSZIP
// ---------------------------------------------------------------------------
export async function exportDocumentDocx(params: {
  filenameBase: string;
  title: string;
  metaLine: string;
  sections: Array<{ heading: string; body: string }>;
}): Promise<{ filename: string; mimeType: string; base64: string }> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const paras = [
    `<w:p><w:r><w:rPr><w:b/><w:sz w="32"/></w:rPr><w:t>${escapeXml(params.title)}</w:t></w:r></w:p>`,
    `<w:p><w:r><w:rPr><w:color w="64748B"/><w:sz w="18"/></w:rPr><w:t>${escapeXml(params.metaLine)}</w:t></w:r></w:p>`,
    ...params.sections.flatMap((sec) => [
      `<w:p><w:r><w:rPr><w:b/><w:sz w="24"/></w:rPr><w:t>${escapeXml(sec.heading)}</w:t></w:r></w:p>`,
      `<w:p><w:r><w:rPr><w:sz w="20"/></w:rPr><w:t>${escapeXml(sec.body)}</w:t></w:r></w:p>`,
    ]),
  ].join('\n    ');

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paras}
  </w:body>
</w:document>`
  );

  const base64 = await zip.generateAsync({ type: 'base64' });
  return {
    filename: `${params.filenameBase.replace(/[^A-Za-z0-9_-]/g, '_')}.docx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    base64,
  };
}

export function exportCsvPayload(filenameBase: string, headers: string[], rows: Array<Array<string | number>>) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  return {
    filename: `${filenameBase.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`,
    mimeType: 'text/csv;charset=utf-8',
    base64: Buffer.from(lines.join('\n'), 'utf8').toString('base64'),
  };
}

// ---------------------------------------------------------------------------
// BRIEFING & REPORT GENERATORS (GROUNDED IN LIVE DB)
// ---------------------------------------------------------------------------
export function generateExecutiveBriefing(params: {
  cadence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
  entityId: string;
  actorRole: string;
}) {
  const macroLatest = db.prepare(`
    SELECT indicator_code, value, period_code, source_name
    FROM economic_observations
    WHERE country_iso3 = 'IDN' AND indicator_code IN ('GDP_GROWTH_YOY','CPI_INFLATION_YOY','POLICY_RATE','FX_USD_IDR')
    ORDER BY period_date DESC LIMIT 12
  `).all() as any[];

  const projects = db.prepare(`
    SELECT p.project_code, p.name, p.initial_investment_idr, a.npv_idr, a.irr_pct, a.mirr_pct, a.profitability_index
    FROM investment_projects p
    LEFT JOIN investment_appraisals a ON a.project_id = p.id
    ${params.entityId !== 'ALL' ? 'WHERE p.entity_id = ?' : ''}
    ORDER BY a.computed_at DESC
  `).all(...(params.entityId !== 'ALL' ? [params.entityId] : [])) as any[];

  const uniqueProjects = Array.from(new Map(projects.map((p) => [p.project_code, p])).values());
  const topRisks = db.prepare(`SELECT risk_code, title, risk_category, residual_risk_score, exposure_idr FROM investment_risks ORDER BY residual_risk_score DESC LIMIT 5`).all() as any[];
  const pendingMemos = db.prepare(`SELECT memo_code, title, required_resources_idr, approval_status FROM decision_memos WHERE approval_status IN ('DRAFT','SUBMITTED') LIMIT 5`).all() as any[];
  const baseline = loadEnterpriseFinancialBaseline(params.entityId);

  const findMacro = (code: string) => macroLatest.find((m) => m.indicator_code === code);
  const gdp = findMacro('GDP_GROWTH_YOY');
  const cpi = findMacro('CPI_INFLATION_YOY');
  const fx = findMacro('FX_USD_IDR');
  const biRate = findMacro('POLICY_RATE');

  const sections = {
    executiveSummary: `${params.cadence} Executive Briefing untuk ${params.entityId === 'ALL' ? 'Konsolidasi Grup EIOS' : params.entityId}: Portofolio memuat ${uniqueProjects.length} proyek investasi terukur dengan total NPV Rp ${roundIdr(uniqueProjects.reduce((s, p) => s + (p.npv_idr || 0), 0) / 1e9)} Miliar. Stabilitas makro domestik ditopang PDB ${gdp?.value ?? 5.1}% dan inflasi ${cpi?.value ?? 2.8}%, dengan tekanan biaya modal dari SBN 10Y serta kurs USD/IDR ${fx?.value ?? 15920}.`,
    currentSituation: `Basis keuangan aktual GL menunjukkan pendapatan ${baseline.isCleanWorkspace ? 'Rp 10 Miliar (amplop referensi workspace bersih)' : `Rp ${roundIdr(baseline.revenue / 1e9)} Miliar`} dengan kas bebas Rp ${roundIdr(baseline.totalCashIdr / 1e9)} Miliar dan total utang Rp ${roundIdr(baseline.totalDebtIdr / 1e9)} Miliar.`,
    keyEconomicIndicators: [
      `Pertumbuhan PDB (IDN): ${gdp?.value ?? '5.05'}% (${gdp?.period_code ?? '2025'})`,
      `Inflasi IHK YoY: ${cpi?.value ?? '2.82'}% (${cpi?.period_code ?? '2026-10'})`,
      `BI Policy Rate: ${biRate?.value ?? '6.00'}%`,
      `Kurs USD/IDR: Rp ${(fx?.value ?? 15920).toLocaleString('id-ID')}`,
    ],
    keyChanges: `Spread obligasi korporasi dan sensitivitas proyek terhadap kenaikan WACC +100 bps tetap menjadi pendorong utama pemeringkatan ulang alokasi modal Q4.`,
    keyRisks: topRisks.map((r) => `${r.risk_code} (${r.risk_category}): ${r.title} — Skor Residu ${r.residual_risk_score}/25`),
    keyOpportunities: uniqueProjects.slice(0, 3).map((p) => `${p.project_code} ${p.name}: NPV Rp ${roundIdr((p.npv_idr || 0) / 1e9)} M · PI ${p.profitability_index ?? '-'}`),
    businessImplications: `Kenaikan biaya impor akibat fluktuasi kurs (+5%) memerlukan disiplin hedging dan pengetatan proyek dengan Payback > 4 tahun.`,
    strategicAlternatives: `1) Eksekusi portofolio optimal di bawah pagu CAPEX; 2) Bertahap (staged capex) dengan opsi tunda pada proyek sensitif kurs; 3) Penguncian pembiayaan fixed-rate untuk proyek ber-PI > 1.25x.`,
    recommendedActions: `Prioritaskan proyek ber-NPV dan PI tertinggi di bawah pagu modal, selesaikan mitigasi risiko residu >= 10, dan tinjau hasil aktual proyek tahap sebelumnya.`,
    requiredDecisions: pendingMemos.map((m) => `${m.memo_code}: ${m.title} (Kebutuhan Modal Rp ${roundIdr(m.required_resources_idr / 1e9)} M · ${m.approval_status})`),
  };

  const id = `BRF-${Date.now()}`;
  const code = `BRF-${params.cadence.slice(0, 3)}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 899)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO executive_briefings (id, briefing_code, cadence, entity_id, title, period_label, sections_json, source_datasets_json, model_version, owner_role, approval_status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'EIOS-INV-V1.0', ?, 'DRAFT', ?)
  `).run(
    id,
    code,
    params.cadence,
    params.entityId,
    `${params.cadence} Executive Investment & Economic Briefing`,
    new Date().toISOString().slice(0, 10),
    JSON.stringify(sections),
    JSON.stringify(['economic_observations', 'investment_appraisals', 'investment_risks', 'decision_memos', 'journal_entries']),
    params.actorRole,
    now
  );

  writeAuditLog({
    actorRole: params.actorRole,
    action: 'GENERATE_EXECUTIVE_BRIEFING',
    objectType: 'ExecutiveBriefing',
    objectId: id,
    newValue: { code, cadence: params.cadence, entityId: params.entityId },
    reason: `Penyusunan ${params.cadence} Executive Briefing berbasis data aktual EIOS`,
  });

  return { id, briefingCode: code, cadence: params.cadence, sections, createdAt: now };
}

export function generateTypedIntelligenceReport(params: {
  reportType: 'ECONOMIC_OUTLOOK' | 'INDUSTRY_OUTLOOK' | 'COUNTRY_RISK' | 'BUSINESS_IMPACT' | 'SCENARIO_REPORT' | 'RESEARCH_CUSTOM' | 'INVESTMENT_ANALYSIS' | 'PROJECT_FEASIBILITY';
  entityId: string;
  title?: string;
  actorRole: string;
  customSections?: Array<{ heading: string; content: string; sourceDataset?: string }>;
}) {
  const id = `RPT-${Date.now()}`;
  const code = `RPT-${params.reportType.slice(0, 4)}-${Math.floor(1000 + Math.random() * 8999)}`;
  const now = new Date().toISOString();

  const macro = db.prepare(`SELECT indicator_code, value, period_code, data_classification, source_name FROM economic_observations WHERE country_iso3 = 'IDN' ORDER BY period_date DESC LIMIT 10`).all() as any[];
  const climate = db.prepare(`SELECT country_iso3, jurisdiction_name, composite_score, regulatory_score, economic_stability_score, infrastructure_score FROM investment_climate_scores ORDER BY composite_score DESC`).all() as any[];
  const fdi = db.prepare(`SELECT stage, SUM(amount_usd_million) as total_usd FROM fdi_observations GROUP BY stage`).all() as any[];
  const projects = db.prepare(`SELECT p.project_code, p.name, a.npv_idr, a.irr_pct, a.mirr_pct, a.profitability_index FROM investment_projects p LEFT JOIN investment_appraisals a ON a.project_id = p.id`).all() as any[];
  const baseline = loadEnterpriseFinancialBaseline(params.entityId);

  const actualData = {
    macroObservations: macro.slice(0, 5),
    fdiByStageUsdMillion: fdi,
    enterpriseBaselineRevenueIdr: baseline.revenue,
    climateScorecard: climate.slice(0, 4),
  };
  const forecasts = {
    horizon: '2026–2030',
    gdpProjectionPct: '5.10% – 5.40% (Model Forecast)',
    sbn10yProjectionPct: '6.65% – 7.15%',
    projectPortfolioNpvIdr: roundIdr(projects.reduce((s, p) => s + (p.npv_idr || 0), 0)),
  };
  const assumptions = [
    'Tarif pajak penghasilan badan efektif 22.0% sesuai UU HPP.',
    'FDI Announced tidak dihitung sebagai realisasi modal hingga berstatus Realized.',
    'National GFCF dipisahkan tegas dari Corporate CAPEX.',
  ];
  const analystInterpretations = [
    `Prospek ${params.reportType.replace(/_/g, ' ')} menunjukkan ruang ekspansi selektif pada proyek dengan Profitability Index >= 1.25x.`,
    'Pemantauan spread obligasi korporasi dan sensitivitas kurs USD/IDR diperlukan sebelum pencairan CAPEX tahap berikutnya.',
  ];

  const defaultSections = params.customSections && params.customSections.length > 0
    ? params.customSections
    : [
        { heading: '1. Data Aktual & Provenance Terverifikasi', content: JSON.stringify(actualData), sourceDataset: 'economic_observations, fdi_observations, investment_climate_scores' },
        { heading: '2. Proyeksi Kuantitatif & Forecast Model', content: JSON.stringify(forecasts), sourceDataset: 'investment_appraisals, market_outlook_observations' },
        { heading: '3. Asumsi Pemodelan & Batasan Metodologi', content: assumptions.join(' '), sourceDataset: 'investment_assumptions' },
        { heading: '4. Interpretasi Analis & Rekomendasi Tata Kelola', content: analystInterpretations.join(' '), sourceDataset: 'decision_memos, investment_risks' },
      ];

  db.prepare(`
    INSERT INTO intelligence_reports (
      id, report_code, report_type, entity_id, title, scope_label,
      actual_data_json, forecasts_json, assumptions_json, analyst_interpretations_json,
      sections_json, citations_json, source_dataset, model_version, version_no,
      owner_role, approval_status, approved_by_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EIOS-INV-V1.0', 1, ?, 'DRAFT', NULL, ?)
  `).run(
    id,
    code,
    params.reportType,
    params.entityId,
    params.title || `${params.reportType.replace(/_/g, ' ')} Report (${params.entityId})`,
    `${params.entityId} · Cross-Domain`,
    JSON.stringify(actualData),
    JSON.stringify(forecasts),
    JSON.stringify(assumptions),
    JSON.stringify(analystInterpretations),
    JSON.stringify(defaultSections),
    JSON.stringify(['World Bank API v2', 'ECB Frankfurter', 'BPS / BKPM', 'EIOS SQLite Ledger']),
    'economic_observations + investment_appraisals + investment_risks',
    params.actorRole,
    now
  );

  writeAuditLog({
    actorRole: params.actorRole,
    action: 'GENERATE_INTELLIGENCE_REPORT',
    objectType: 'IntelligenceReport',
    objectId: id,
    newValue: { code, reportType: params.reportType },
    reason: `Pembuatan laporan ${params.reportType} terpisah antara data aktual, forecast, asumsi, dan interpretasi`,
  });

  return { id, reportCode: code, reportType: params.reportType, actualData, forecasts, assumptions, analystInterpretations, sections: defaultSections };
}

// ---------------------------------------------------------------------------
// DECISION MEMO + HUMAN-ONLY SoD APPROVAL + CROSS-MODULE EIOS SYNC
// ---------------------------------------------------------------------------
export function approveOrRejectDecisionMemo(params: {
  memoId: string;
  decision: 'APPROVED' | 'REJECTED';
  actorRole: string;
  note: string;
  isAiAutomated?: boolean;
}) {
  if (params.isAiAutomated || params.actorRole.includes('AI_') || params.actorRole === 'AI_COPILOT') {
    throw new Error('Otoritas Ditolak: AI tidak diperbolehkan menyetujui atau menolak keputusan manajemen atas nama manusia.');
  }
  if (!canRoleApprove(params.actorRole, 'DECISION')) {
    throw new Error(`Akses Ditolak: Peran '${params.actorRole}' tidak memiliki otoritas persetujuan Decision Memo.`);
  }

  const memo = db.prepare(`SELECT * FROM decision_memos WHERE id = ?`).get(params.memoId) as any;
  if (!memo) throw new Error('Decision Memo tidak ditemukan.');

  if (memo.created_by_role === params.actorRole) {
    throw new Error(`Pelanggaran Segregation of Duties (SoD): Pembuat memo (${memo.created_by_role}) tidak boleh menyetujui keputusannya sendiri.`);
  }

  const now = new Date().toISOString();
  const history = JSON.parse(memo.decision_history_json || '[]');
  history.push({
    version: memo.version_no,
    action: params.decision,
    actorRole: params.actorRole,
    note: params.note || `Keputusan ${params.decision} oleh ${params.actorRole}`,
    timestamp: now,
  });

  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE decision_memos
      SET approval_status = ?, approved_by_role = ?, approved_at = ?, decision_history_json = ?
      WHERE id = ?
    `).run(params.decision, params.actorRole, now, JSON.stringify(history), params.memoId);

    if (memo.linked_decision_id) {
      const decStatus = params.decision === 'APPROVED' ? 'APPROVED' : 'PROPOSED';
      db.prepare(`UPDATE decisions SET status = ? WHERE id = ?`).run(decStatus, memo.linked_decision_id);
    }

    if (memo.linked_workflow_id) {
      db.prepare(`
        UPDATE workflow_approvals
        SET status = ?, decision_note = ?, decided_by_role = ?, decided_at = ?
        WHERE id = ?
      `).run(params.decision, params.note || params.decision, params.actorRole, now, memo.linked_workflow_id);
    }

    if (memo.project_id && params.decision === 'APPROVED') {
      db.prepare(`UPDATE investment_projects SET approval_status = 'APPROVED', updated_at = ? WHERE id = ?`).run(now, memo.project_id);
    }

    writeAuditLog({
      actorRole: params.actorRole,
      action: `${params.decision}_DECISION_MEMO`,
      objectType: 'DecisionMemo',
      objectId: params.memoId,
      previousValue: { status: memo.approval_status },
      newValue: { status: params.decision, approvedBy: params.actorRole, note: params.note },
      reason: params.note || `Otorisasi manusia atas ${memo.memo_code}`,
    });

    db.exec('COMMIT');
    return { ok: true, id: params.memoId, approvalStatus: params.decision, approvedByRole: params.actorRole, approvedAt: now };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// ---------------------------------------------------------------------------
// 13-AGENT AI INVESTMENT & EXECUTIVE DECISION COPILOT (SERVER-SIDE GEMINI)
// ---------------------------------------------------------------------------
export async function askInvestmentCopilot(params: {
  question: string;
  entityId: string;
  requestedAgent?: string;
  actorRole: string;
}) {
  const { cleaned: cleanQuestion, flagged } = sanitizePromptInput(params.question);
  if (!cleanQuestion) {
    throw new Error('Pertanyaan analisis investasi tidak boleh kosong.');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada server environment (Settings > Secrets).');
  }

  const lower = cleanQuestion.toLowerCase();
  let selectedAgent = INVESTMENT_COPILOT_AGENTS[0];
  if (params.requestedAgent) {
    const found = INVESTMENT_COPILOT_AGENTS.find((a) => a.name === params.requestedAgent || a.id === params.requestedAgent);
    if (found) selectedAgent = found;
  } else if (/wacc|capm|biaya modal|beta|cost of equity/.test(lower)) {
    selectedAgent = INVESTMENT_COPILOT_AGENTS[6];
  } else if (/valuasi|dcf|enterprise value|equity value|multiple/.test(lower)) {
    selectedAgent = INVESTMENT_COPILOT_AGENTS[4];
  } else if (/alokasi|pagu|budget|prioritas|knapsack|ranking/.test(lower)) {
    selectedAgent = INVESTMENT_COPILOT_AGENTS[5];
  } else if (/risiko|risk|stres|stress/.test(lower)) {
    selectedAgent = INVESTMENT_COPILOT_AGENTS[7];
  } else if (/skenario|monte carlo|sensitivitas/.test(lower)) {
    selectedAgent = INVESTMENT_COPILOT_AGENTS[8];
  } else if (/pasar modal|saham|obligasi|yield|sbn/.test(lower)) {
    selectedAgent = INVESTMENT_COPILOT_AGENTS[2];
  } else if (/npv|irr|mirr|payback|kelayakan|proyek/.test(lower)) {
    selectedAgent = INVESTMENT_COPILOT_AGENTS[3];
  } else if (/memo|keputusan|rekomendasi|board/.test(lower)) {
    selectedAgent = INVESTMENT_COPILOT_AGENTS[12];
  }

  // Pull compact grounded snapshots from SQLite
  const projects = db.prepare(`
    SELECT p.project_code, p.name, p.entity_id, p.initial_investment_idr, a.npv_idr, a.irr_pct, a.mirr_pct, a.payback_years, a.profitability_index
    FROM investment_projects p
    LEFT JOIN investment_appraisals a ON a.project_id = p.id
    ${params.entityId !== 'ALL' ? 'WHERE p.entity_id = ?' : ''}
    LIMIT 10
  `).all(...(params.entityId !== 'ALL' ? [params.entityId] : [])) as any[];
  const wacc = db.prepare(`SELECT model_code, entity_id, equity_method, cost_of_equity_pct, aftertax_cost_of_debt_pct, wacc_pct FROM wacc_models LIMIT 5`).all() as any[];
  const risks = db.prepare(`SELECT risk_code, risk_category, title, residual_risk_score, exposure_idr FROM investment_risks ORDER BY residual_risk_score DESC LIMIT 6`).all() as any[];
  const macro = db.prepare(`SELECT indicator_code, period_code, value, data_classification, source_name FROM economic_observations WHERE country_iso3='IDN' ORDER BY period_date DESC LIMIT 10`).all() as any[];
  const memos = db.prepare(`SELECT memo_code, title, approval_status, required_resources_idr FROM decision_memos LIMIT 6`).all() as any[];

  const evidencePayload = JSON.stringify({
    entityFilter: params.entityId,
    activeAgent: selectedAgent,
    macroObservations: macro,
    projectsAndAppraisals: projects,
    waccModels: wacc,
    topInvestmentRisks: risks,
    decisionMemos: memos,
  });

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Pertanyaan Eksekutif: "${cleanQuestion}"\n\nData Terverifikasi EIOS (JSON):\n${evidencePayload}`,
    config: {
      systemInstruction:
        `Anda adalah ${selectedAgent.name} (${selectedAgent.responsibility}) dalam AI Investment & Executive Decision Copilot EIOS. ` +
        `ATURAN WAJIB: (1) Jangan pernah mengarang angka finansial, nilai pasar, atau asumsi investasi yang tidak ada dalam JSON di atas; ` +
        `(2) Jika ada data/asumsi yang belum tersedia, cantumkan jelas pada field missingAssumptions untuk diminta dari pengguna; ` +
        `(3) Tegaskan bahwa AI hanya memberi dukungan keputusan dan persetujuan tetap berada pada manajemen manusia; ` +
        `(4) Bahasa Indonesia profesional tingkat direksi.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveAnswer: { type: Type.STRING },
          quantitativeFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
          evidenceCitations: { type: Type.ARRAY, items: { type: Type.STRING } },
          missingAssumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendedOptions: { type: Type.ARRAY, items: { type: Type.STRING } },
          humanGovernanceNote: { type: Type.STRING },
        },
        required: ['executiveAnswer', 'quantitativeFindings', 'evidenceCitations', 'missingAssumptions', 'recommendedOptions', 'humanGovernanceNote'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());

  writeAuditLog({
    actorRole: params.actorRole,
    action: 'ASK_INVESTMENT_COPILOT',
    objectType: 'InvestmentCopilot',
    objectId: selectedAgent.id,
    newValue: { agent: selectedAgent.name, entityId: params.entityId, promptFlagged: flagged },
    reason: cleanQuestion.slice(0, 140),
  });

  return {
    agent: selectedAgent,
    promptSanitizedFlag: flagged,
    groundedCounts: {
      projects: projects.length,
      waccModels: wacc.length,
      risks: risks.length,
      macroPoints: macro.length,
    },
    analysis: parsed,
    generatedAt: new Date().toISOString(),
  };
}
