import crypto from 'node:crypto';
import JSZip from 'jszip';
import { extractText } from 'unpdf';
import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../db.ts';
import { writeAuditLog } from '../engines.ts';
import { sanitizePromptInput } from '../middleware/security.ts';
import { buildDeterministicVector } from '../seedKnowledgeCenter.ts';

const ALLOWED_RESEARCH_HOSTS = new Set([
  'api.crossref.org',
  'www.imf.org',
  'imf.org',
  'data.worldbank.org',
  'documents.worldbank.org',
  'openknowledge.worldbank.org',
  'www.oecd.org',
  'www.bis.org',
  'www.adb.org',
  'www.bi.go.id',
  'www.bps.go.id',
  'www.ojk.go.id',
  'fiskal.kemenkeu.go.id',
  'arxiv.org',
  'export.arxiv.org',
  'lpem.org',
  'www.un.org',
  'unctad.org',
  'www.wto.org',
  'www.ilo.org',
  'www.fao.org',
]);

export function assertSafeResearchUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Format URL sumber penelitian tidak valid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Impor URL hanya mengizinkan protokol HTTPS yang aman.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error('Akses ke alamat jaringan internal atau privat diblokir.');
  }
  if (!ALLOWED_RESEARCH_HOSTS.has(host)) {
    throw new Error(`Host '${host}' belum terdaftar dalam allowlist sumber riset resmi (${Array.from(ALLOWED_RESEARCH_HOSTS).slice(0, 8).join(', ')}, dll).`);
  }
  return parsed;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
}

export interface ParsedDocumentPayload {
  rawText: string;
  pages: Array<{ page: number; text: string }>;
  pageCount: number;
  tables: Array<{ caption: string; page: number; headers: string[]; rows: string[][] }>;
  parserEngine: string;
  ocrApplied: boolean;
}

export async function parseUploadedDocumentBuffer(input: {
  fileName?: string;
  mimeType?: string;
  base64Content?: string;
  textContent?: string;
}): Promise<ParsedDocumentPayload> {
  const fileName = (input.fileName || 'document.txt').toLowerCase();
  const mime = (input.mimeType || '').toLowerCase();
  const base64 = input.base64Content ? input.base64Content.replace(/^data:[^;]+;base64,/, '') : '';

  if (input.textContent && input.textContent.trim().length > 0 && !base64) {
    const cleanText = input.textContent.trim();
    const tables = extractInlineTablesFromText(cleanText);
    const pages = chunkTextIntoPages(cleanText);
    return {
      rawText: cleanText,
      pages,
      pageCount: pages.length,
      tables,
      parserEngine: 'UTF8-Text-Markdown-Parser',
      ocrApplied: false,
    };
  }

  if (!base64) {
    throw new Error('Dokumen tidak memiliki konten teks maupun file terunggah.');
  }

  const buffer = Buffer.from(base64, 'base64');

  // 1. DOCX Processing (JSZip -> word/document.xml paragraphs + tables)
  if (fileName.endsWith('.docx') || mime.includes('wordprocessingml')) {
    const zip = await JSZip.loadAsync(buffer);
    const docXmlFile = zip.file('word/document.xml');
    if (!docXmlFile) throw new Error('Berkas DOCX tidak memiliki word/document.xml yang valid.');
    const xml = await docXmlFile.async('string');

    // Extract tables first
    const tables: Array<{ caption: string; page: number; headers: string[]; rows: string[][] }> = [];
    const tblMatches = xml.match(/<w:tbl[\s\S]*?<\/w:tbl>/g) || [];
    tblMatches.forEach((tblXml, idx) => {
      const trs = tblXml.match(/<w:tr[\s\S]*?<\/w:tr>/g) || [];
      const parsedRows: string[][] = trs.map((tr) => {
        const tcs = tr.match(/<w:tc[\s\S]*?<\/w:tc>/g) || [];
        return tcs.map((tc) => {
          const texts = Array.from(tc.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)).map((m) => decodeXmlEntities(m[1]));
          return texts.join('').trim();
        });
      }).filter((r) => r.some((cell) => cell.length > 0));
      if (parsedRows.length >= 2) {
        tables.push({
          caption: `Extracted DOCX Table ${idx + 1}`,
          page: 1,
          headers: parsedRows[0],
          rows: parsedRows.slice(1, 25),
        });
      }
    });

    // Extract paragraphs
    const pMatches = xml.match(/<w:p[\s\S]*?<\/w:p>/g) || [];
    const paragraphs = pMatches
      .map((p) =>
        Array.from(p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
          .map((m) => decodeXmlEntities(m[1]))
          .join('')
          .trim()
      )
      .filter((p) => p.length > 0);
    const rawText = paragraphs.join('\n\n') || 'Dokumen DOCX kosong.';
    const pages = chunkTextIntoPages(rawText);
    return {
      rawText,
      pages,
      pageCount: pages.length,
      tables,
      parserEngine: 'JSZip-OOXML-DOCX-Parser',
      ocrApplied: false,
    };
  }

  // 2. XLSX Processing (JSZip -> sharedStrings + worksheets -> structured tables + narrative)
  if (fileName.endsWith('.xlsx') || mime.includes('spreadsheetml')) {
    const zip = await JSZip.loadAsync(buffer);
    const sharedStringsXml = zip.file('xl/sharedStrings.xml') ? await zip.file('xl/sharedStrings.xml')!.async('string') : '';
    const sharedStrings: string[] = [];
    for (const siMatch of sharedStringsXml.matchAll(/<si[\s\S]*?<\/si>/g)) {
      const parts = Array.from(siMatch[0].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((m) => decodeXmlEntities(m[1]));
      sharedStrings.push(parts.join(''));
    }

    const sheetPaths = Object.keys(zip.files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort();
    const tables: Array<{ caption: string; page: number; headers: string[]; rows: string[][] }> = [];
    const narrativeLines: string[] = [];

    for (let sIdx = 0; sIdx < sheetPaths.length; sIdx++) {
      const sheetXml = await zip.file(sheetPaths[sIdx])!.async('string');
      const rowMatches = sheetXml.match(/<row[\s\S]*?<\/row>/g) || [];
      const matrix: string[][] = [];
      for (const rXml of rowMatches.slice(0, 60)) {
        const rowCells: string[] = [];
        for (const cMatch of rXml.matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
          const attrs = cMatch[1];
          const body = cMatch[2];
          const isShared = /\bt="s"/.test(attrs);
          const isInline = /\bt="inlineStr"/.test(attrs);
          let val = '';
          if (isInline) {
            val = Array.from(body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((m) => decodeXmlEntities(m[1])).join('');
          } else {
            const vMatch = body.match(/<v[^>]*>([\s\S]*?)<\/v>/);
            if (vMatch) {
              val = isShared ? (sharedStrings[Number(vMatch[1])] ?? '') : decodeXmlEntities(vMatch[1]);
            }
          }
          rowCells.push(val.trim());
        }
        if (rowCells.some((c) => c.length > 0)) matrix.push(rowCells);
      }
      if (matrix.length >= 1) {
        const headers = matrix[0];
        const rows = matrix.slice(1, 30);
        tables.push({
          caption: `Worksheet ${sIdx + 1} (${sheetPaths[sIdx].split('/').pop()})`,
          page: sIdx + 1,
          headers,
          rows,
        });
        narrativeLines.push(`Sheet ${sIdx + 1}: Columns [${headers.join(', ')}], ${rows.length} data rows.`);
        rows.slice(0, 12).forEach((r) => narrativeLines.push(r.join(' | ')));
      }
    }

    const rawText = narrativeLines.join('\n') || 'Spreadsheet XLSX tanpa sel terbaca.';
    return {
      rawText,
      pages: tables.map((t, idx) => ({ page: idx + 1, text: `${t.caption}\n${t.headers.join(' | ')}` })),
      pageCount: Math.max(1, tables.length),
      tables,
      parserEngine: 'JSZip-OOXML-XLSX-Parser',
      ocrApplied: false,
    };
  }

  // 3. PDF Processing (unpdf + Gemini Multimodal OCR fallback for scanned PDFs)
  if (fileName.endsWith('.pdf') || mime.includes('pdf')) {
    let extractedPages: string[] = [];
    let totalPages = 1;
    let unpdfError = '';
    try {
      const pdfRes = await extractText(new Uint8Array(buffer), { mergePages: false });
      totalPages = Number(pdfRes.totalPages || 1);
      extractedPages = Array.isArray(pdfRes.text) ? pdfRes.text : [String(pdfRes.text || '')];
    } catch (err: any) {
      unpdfError = err?.message || 'PDF stream unreadable';
    }

    const combinedText = extractedPages.join('\n\n').trim();
    if (combinedText.length >= 80) {
      const pages = extractedPages.map((txt, idx) => ({ page: idx + 1, text: txt.trim() }));
      return {
        rawText: combinedText,
        pages,
        pageCount: totalPages,
        tables: extractInlineTablesFromText(combinedText),
        parserEngine: 'unpdf-PDFJS-Extractor',
        ocrApplied: false,
      };
    }

    // Scanned PDF -> Gemini Multimodal OCR if API key exists
    const ai = getGeminiClient();
    if (ai) {
      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType: 'application/pdf', data: base64 } },
            { text: 'Perform accurate OCR transcription of this research document in its original language. Preserve headings, numerical tables (as markdown pipe tables), and footnotes verbatim without inventing numbers.' },
          ],
        },
      });
      const ocrText = (resp.text || '').trim();
      if (ocrText.length > 0) {
        const pages = chunkTextIntoPages(ocrText);
        return {
          rawText: ocrText,
          pages,
          pageCount: Math.max(totalPages, pages.length),
          tables: extractInlineTablesFromText(ocrText),
          parserEngine: 'Gemini-4-Hydrogen-PDF-OCR',
          ocrApplied: true,
        };
      }
    }

    throw new Error(
      `PDF tidak memiliki lapisan teks terbaca${unpdfError ? ` (${unpdfError})` : ''}. Konfigurasikan GEMINI_API_KEY di sisi server untuk OCR otomatis atau unggah versi PDF berbasis teks/DOCX.`
    );
  }

  // 4. Image OCR (PNG/JPG/WEBP via Gemini Multimodal)
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp)$/.test(fileName)) {
    const ai = getGeminiClient();
    if (!ai) {
      throw new Error('OCR gambar memerlukan GEMINI_API_KEY aktif pada sisi server.');
    }
    const imgMime = mime.startsWith('image/') ? mime : fileName.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          { inlineData: { mimeType: imgMime, data: base64 } },
          { text: 'Transcribe all text, chart labels, and numerical tables from this economic research image verbatim using markdown tables where tabular data appears.' },
        ],
      },
    });
    const ocrText = (resp.text || '').trim();
    const pages = [{ page: 1, text: ocrText }];
    return {
      rawText: ocrText,
      pages,
      pageCount: 1,
      tables: extractInlineTablesFromText(ocrText),
      parserEngine: 'Gemini-4-Hydrogen-Image-OCR',
      ocrApplied: true,
    };
  }

  // 5. CSV / Plain Text / Markdown / JSON fallback
  const utfText = buffer.toString('utf8').trim();
  const tables = fileName.endsWith('.csv') ? extractCsvTable(utfText) : extractInlineTablesFromText(utfText);
  const pages = chunkTextIntoPages(utfText);
  return {
    rawText: utfText,
    pages,
    pageCount: pages.length,
    tables,
    parserEngine: 'UTF8-Buffer-Parser',
    ocrApplied: false,
  };
}

function chunkTextIntoPages(text: string, charsPerPage = 2800): Array<{ page: number; text: string }> {
  const pages: Array<{ page: number; text: string }> = [];
  if (!text) return [{ page: 1, text: '' }];
  for (let i = 0; i < text.length; i += charsPerPage) {
    pages.push({ page: pages.length + 1, text: text.slice(i, i + charsPerPage) });
  }
  return pages;
}

function extractCsvTable(csvText: string) {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 40);
  if (lines.length < 2) return [];
  const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const rows = lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, '')));
  return [{ caption: 'CSV Data Table', page: 1, headers: rows[0], rows: rows.slice(1) }];
}

function extractInlineTablesFromText(text: string) {
  const lines = text.split(/\r?\n/);
  const tables: Array<{ caption: string; page: number; headers: string[]; rows: string[][] }> = [];
  let buf: string[][] = [];

  const flush = () => {
    if (buf.length >= 2) {
      const cleaned = buf.filter((r) => !r.every((c) => /^[-:]+$/.test(c)));
      if (cleaned.length >= 2) {
        tables.push({
          caption: `Extracted Table ${tables.length + 1}`,
          page: 1,
          headers: cleaned[0],
          rows: cleaned.slice(1, 25),
        });
      }
    }
    buf = [];
  };

  for (const ln of lines) {
    if (ln.includes('|') && ln.split('|').length >= 3) {
      const cells = ln.split('|').map((c) => c.trim()).filter((c, i, arr) => !(i === 0 && c === '') && !(i === arr.length - 1 && c === ''));
      if (cells.length >= 2) buf.push(cells);
      else flush();
    } else {
      flush();
    }
  }
  flush();
  return tables;
}

function segmentSections(pages: Array<{ page: number; text: string }>) {
  const fullText = pages.map((p) => p.text).join('\n\n');
  const lines = fullText.split(/\r?\n/);
  const sections: Array<{ type: string; heading: string; page: number; text: string }> = [];

  const classifyHeading = (h: string): string => {
    const low = h.toLowerCase();
    if (/abstract|ringkasan|executive/.test(low)) return 'ABSTRACT';
    if (/background|latar belakang|introduction|pendahuluan/.test(low)) return 'BACKGROUND';
    if (/literature|tinjauan|pustaka|theor/.test(low)) return 'LITERATURE_REVIEW';
    if (/method|metod|data|sample|empiri/.test(low)) return 'METHODOLOGY';
    if (/result|temuan|finding|estimat|hasil/.test(low)) return 'RESULTS';
    if (/discuss|pembahasan|implicat/.test(low)) return 'DISCUSSION';
    if (/limit|keterbatasan/.test(low)) return 'LIMITATIONS';
    if (/conclus|kesimpulan|rekomendasi|recommend/.test(low)) return 'RECOMMENDATIONS';
    return 'SECTION';
  };

  let curHeading = '1. Document Overview';
  let curType = 'OVERVIEW';
  let curLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const isHeading =
      /^#{1,3}\s+.{3,90}$/.test(trimmed) ||
      /^\d+(\.\d+)?\.\s+[A-Z].{3,85}$/.test(trimmed);
    if (isHeading && curLines.length > 0) {
      sections.push({
        type: curType,
        heading: curHeading,
        page: 1,
        text: curLines.join('\n').trim().slice(0, 2200),
      });
      curHeading = trimmed.replace(/^#+\s*/, '');
      curType = classifyHeading(curHeading);
      curLines = [];
    } else {
      curLines.push(line);
    }
  }
  if (curLines.length > 0) {
    sections.push({
      type: curType,
      heading: curHeading,
      page: pages.length,
      text: curLines.join('\n').trim().slice(0, 2200),
    });
  }
  return sections.slice(0, 20);
}

function heuristicKnowledgeExtraction(title: string, abstract: string, fullText: string, methodologyHint?: string) {
  const combined = `${title}\n${abstract}\n${fullText}`.toLowerCase();

  let detectedMethod = methodologyHint || 'Observational Empirical Analysis';
  if (/svar|var|vecm|econometric|regres|ols|panel|garch|arima/.test(combined)) detectedMethod = 'Econometric / Time-Series & Panel Modeling';
  else if (/experiment|rct|randomized/.test(combined)) detectedMethod = 'Experimental Research';
  else if (/mixed method/.test(combined)) detectedMethod = 'Mixed Methods';
  else if (/case study|studi kasus/.test(combined)) detectedMethod = 'Case Study Research';
  else if (/structural|cge|dsge|input-output/.test(combined)) detectedMethod = 'Structural Macroeconomic Modeling';
  else if (/qualitative|kualitatif/.test(combined)) detectedMethod = 'Qualitative Research';

  // Detect real variables linked to EIOS Economic Indicators
  const varCatalog: Array<{ pattern: RegExp; name: string; role: 'DEPENDENT' | 'INDEPENDENT' | 'CONTROL' | 'MODERATING'; unit: string; ind: string | null }> = [
    { pattern: /inflation|inflasi|ihk|cpi|ppi/, name: 'Consumer / Producer Price Inflation', role: 'DEPENDENT', unit: '% YoY', ind: 'CPI_INFLATION_YOY' },
    { pattern: /usd\/idr|rupiah|exchange rate|kurs|valas/, name: 'USD/IDR Exchange Rate', role: 'INDEPENDENT', unit: 'IDR/USD', ind: 'FX_USD_IDR' },
    { pattern: /interest rate|bi rate|policy rate|suku bunga|monet/, name: 'Central Bank Policy Interest Rate', role: 'INDEPENDENT', unit: '% p.a.', ind: 'POLICY_RATE' },
    { pattern: /gdp|pdb|pertumbuhan ekonomi|economic growth|pdrb/, name: 'Real GDP / PDRB Growth', role: 'DEPENDENT', unit: '% YoY', ind: 'GDP_GROWTH_YOY' },
    { pattern: /coal|batu bara|batubara/, name: 'Thermal Coal Price', role: 'INDEPENDENT', unit: 'USD/t', ind: 'COAL_PRICE' },
    { pattern: /brent|crude oil|minyak|energy/, name: 'Brent Crude Oil Price', role: 'CONTROL', unit: 'USD/bbl', ind: 'BRENT_OIL' },
    { pattern: /cpo|palm oil|sawit/, name: 'Crude Palm Oil (CPO) Price', role: 'INDEPENDENT', unit: 'USD/t', ind: 'CPO_PRICE' },
    { pattern: /cogs|ebitda|margin|marjin|profit|capex|investment|investasi/, name: 'Corporate EBITDA / Cost Margin', role: 'DEPENDENT', unit: '%', ind: null },
    { pattern: /wage|upah|ump|labor|tenaga kerja/, name: 'Regional Minimum Wage / Labor Cost', role: 'CONTROL', unit: '% YoY', ind: null },
    { pattern: /freight|shipping|logistik|pelabuhan/, name: 'Maritime Freight Cost Index', role: 'MODERATING', unit: 'pts', ind: null },
  ];

  const variables = varCatalog
    .filter((v) => v.pattern.test(combined))
    .slice(0, 6)
    .map((v) => ({
      name: v.name,
      role: v.role,
      definition: `Variabel ${v.name} teridentifikasi dari dokumen '${title.slice(0, 60)}'.`,
      measurement: v.unit,
      unit: v.unit,
      transformation: 'Level / YoY',
      dataSource: 'Extracted from uploaded document',
      linkedEiosIndicator: v.ind,
      sourcePage: 1,
    }));

  // Extract sentences containing empirical evidence / directional effects (ONLY report p-value if literally in text)
  const sentences = fullText
    .replace(/\r?\n/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 35 && s.length <= 360);

  const findingSentences = sentences.filter((s) =>
    /increase|decrease|meningkat|menurun|menekan|signifikan|elasticit|elastisitas|pass-through|impact|dampak|effect|pengaruh|finding|temuan|result|hasil/i.test(s)
  ).slice(0, 4);

  const findings = (findingSentences.length > 0 ? findingSentences : sentences.slice(0, 2)).map((stmt, idx) => {
    const pMatch = stmt.match(/p\s*[<=>]\s*0\.\d+/i);
    const dir = /decreas|negat|menurun|menekan|kontraksi|drop|fall/i.test(stmt)
      ? 'NEGATIVE'
      : /increas|posit|meningkat|naik|boost|rise/i.test(stmt)
      ? 'POSITIVE'
      : 'MIXED';
    return {
      code: `FND-EXT-${idx + 1}`,
      statement: stmt,
      supportingEvidence: stmt,
      relatedVariable: variables[0]?.name || 'Primary Research Variable',
      statisticalSignificance: pMatch ? pMatch[0] : null,
      effectDirection: dir as 'POSITIVE' | 'NEGATIVE' | 'MIXED' | 'NEUTRAL' | 'NON_LINEAR',
      effectMagnitude: null as string | null,
      researchContext: title.slice(0, 120),
      sourcePage: 1,
      confidenceStatus: pMatch ? 'HIGH' : 'CONTEXT_DEPENDENT',
    };
  });

  return { detectedMethod, variables, findings };
}

export interface IngestDocumentInput {
  title: string;
  authors?: string[];
  institutionName?: string;
  institutionId?: string;
  publicationYear?: number;
  publicationType?: string;
  researchTrack?: 'ACADEMIC' | 'INSTITUTIONAL' | 'INTERNAL' | 'MARKET';
  doi?: string | null;
  issnIsbn?: string | null;
  sourceUrl?: string | null;
  researchDomain?: string;
  researchTopic?: string;
  countryIso3?: string;
  economicSector?: string;
  industryCode?: string;
  methodology?: string;
  dataPeriod?: string;
  language?: string;
  abstract?: string;
  keywords?: string[];
  collectionId?: string | null;
  accessClassification?: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
  copyrightLicense?: string;
  fileName?: string;
  mimeType?: string;
  base64Content?: string;
  textContent?: string;
  runAiExtraction?: boolean;
  actorRole: string;
  entityId?: string;
}

export async function ingestAndProcessDocument(input: IngestDocumentInput) {
  const started = Date.now();
  const { cleaned: cleanTitle } = sanitizePromptInput(input.title, 300);
  if (!cleanTitle || cleanTitle.length < 3) {
    throw new Error('Judul dokumen penelitian minimal 3 karakter.');
  }

  if (input.sourceUrl && !input.sourceUrl.startsWith('internal://')) {
    assertSafeResearchUrl(input.sourceUrl);
  }

  const parsed = await parseUploadedDocumentBuffer({
    fileName: input.fileName,
    mimeType: input.mimeType,
    base64Content: input.base64Content,
    textContent: input.textContent || input.abstract || cleanTitle,
  });

  const duplicateHash = crypto
    .createHash('sha256')
    .update(`${cleanTitle.toLowerCase().trim()}|${parsed.rawText.slice(0, 4000).toLowerCase()}`)
    .digest('hex')
    .slice(0, 24);

  // Duplicate check
  const existingDup = db
    .prepare(`SELECT id, doc_code, title FROM research_documents WHERE soft_deleted = 0 AND (duplicate_hash = ? OR (? IS NOT NULL AND doi = ?)) LIMIT 1`)
    .get(duplicateHash, input.doi || null, input.doi || null) as { id: string; doc_code: string; title: string } | undefined;

  if (existingDup) {
    return {
      duplicateDetected: true,
      existingDocument: existingDup,
      message: `Dokumen identik terdeteksi pada Library (${existingDup.doc_code}: ${existingDup.title}).`,
    };
  }

  const sections = segmentSections(parsed.pages);
  const heuristic = heuristicKnowledgeExtraction(
    cleanTitle,
    input.abstract || parsed.rawText.slice(0, 600),
    parsed.rawText,
    input.methodology
  );

  let abstractText = input.abstract?.trim() || parsed.rawText.slice(0, 750);
  let structuredSummary = {
    researchContext: sections[0]?.text.slice(0, 320) || abstractText.slice(0, 320),
    mainResearchQuestion: `Analisis ${input.researchTopic || cleanTitle}`,
    methodology: heuristic.detectedMethod,
    variables: heuristic.variables.map((v) => `${v.name} (${v.role})`),
    data: input.dataPeriod || 'Dokumentasi empiris terunggah',
    keyFindings: heuristic.findings.map((f) => f.statement),
    limitations: 'Verifikasi tambahan oleh peneliti diperlukan untuk konteks sampel mikro.',
    implications: 'Dapat disinkronkan ke Economic Ontology & EIOS Sensitivity/Scenario Lab.',
  };
  let academicStructure: Record<string, any> = {
    researchBackground: structuredSummary.researchContext,
    researchProblem: input.researchTopic || cleanTitle,
    researchQuestions: [structuredSummary.mainResearchQuestion],
    researchObjectives: [`Mengekstrak bukti empiris dan variabel dari ${cleanTitle}`],
    theoreticalFoundation: 'Ekonomi terapan berbasis bukti',
    hypothesis: 'Dihasilkan dari bagian metodologi dokumen',
    methodologySummary: heuristic.detectedMethod,
    sampleAndData: input.dataPeriod || 'Terlampir pada teks sumber',
    analyticalMethods: heuristic.detectedMethod,
    limitations: structuredSummary.limitations,
    futureDirections: 'Uji validasi silang dengan dataset makro EIOS.',
  };
  let extractedVariables = heuristic.variables;
  let extractedFindings = heuristic.findings;
  let aiEnhanced = false;

  // Optional AI-Enhanced Document Intelligence via @google/genai (strictly grounded, never inventing p-values)
  const ai = input.runAiExtraction ? getGeminiClient() : null;
  if (ai) {
    try {
      const snippet = parsed.rawText.slice(0, 14000);
      const aiRes = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analisis dokumen penelitian ekonomi berikut secara objektif. JANGAN mengarang angka, p-value, atau DOI yang tidak tertulis di dokumen.\n\nJudul: ${cleanTitle}\nTeks:\n${snippet}`,
        config: {
          systemInstruction:
            'You are an institutional economic document intelligence extractor. Extract ONLY facts grounded in the text. Set statisticalSignificance to null unless an explicit p-value or t-stat is literally present.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              conciseAbstract: { type: Type.STRING },
              methodologyFamily: { type: Type.STRING },
              researchContext: { type: Type.STRING },
              mainResearchQuestion: { type: Type.STRING },
              dataCoverage: { type: Type.STRING },
              limitations: { type: Type.STRING },
              implications: { type: Type.STRING },
              variables: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    role: { type: Type.STRING },
                    unit: { type: Type.STRING },
                    definition: { type: Type.STRING },
                  },
                  required: ['name', 'role', 'unit', 'definition'],
                },
              },
              findings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    statement: { type: Type.STRING },
                    relatedVariable: { type: Type.STRING },
                    statisticalSignificance: { type: Type.STRING },
                    effectDirection: { type: Type.STRING },
                  },
                  required: ['statement', 'relatedVariable', 'effectDirection'],
                },
              },
            },
            required: ['conciseAbstract', 'methodologyFamily', 'researchContext', 'mainResearchQuestion', 'limitations', 'variables', 'findings'],
          },
        },
      });
      const aiParsed = JSON.parse((aiRes.text || '{}').trim());
      if (aiParsed.conciseAbstract) abstractText = aiParsed.conciseAbstract;
      structuredSummary = {
        researchContext: aiParsed.researchContext || structuredSummary.researchContext,
        mainResearchQuestion: aiParsed.mainResearchQuestion || structuredSummary.mainResearchQuestion,
        methodology: aiParsed.methodologyFamily || heuristic.detectedMethod,
        variables: Array.isArray(aiParsed.variables) ? aiParsed.variables.map((v: any) => `${v.name} (${v.role})`) : structuredSummary.variables,
        data: aiParsed.dataCoverage || structuredSummary.data,
        keyFindings: Array.isArray(aiParsed.findings) ? aiParsed.findings.map((f: any) => f.statement) : structuredSummary.keyFindings,
        limitations: aiParsed.limitations || structuredSummary.limitations,
        implications: aiParsed.implications || structuredSummary.implications,
      };
      academicStructure = {
        ...academicStructure,
        researchBackground: structuredSummary.researchContext,
        researchQuestions: [structuredSummary.mainResearchQuestion],
        methodologySummary: structuredSummary.methodology,
        sampleAndData: structuredSummary.data,
        limitations: structuredSummary.limitations,
      };
      if (Array.isArray(aiParsed.variables) && aiParsed.variables.length > 0) {
        extractedVariables = aiParsed.variables.slice(0, 8).map((v: any) => ({
          name: String(v.name),
          role: (['DEPENDENT', 'INDEPENDENT', 'CONTROL', 'MEDIATING', 'MODERATING', 'INSTRUMENTAL'].includes(String(v.role).toUpperCase())
            ? String(v.role).toUpperCase()
            : 'INDEPENDENT') as any,
          definition: String(v.definition || ''),
          measurement: String(v.unit || '-'),
          unit: String(v.unit || '-'),
          transformation: 'Level',
          dataSource: 'Extracted from document',
          linkedEiosIndicator: null,
          sourcePage: 1,
        }));
      }
      if (Array.isArray(aiParsed.findings) && aiParsed.findings.length > 0) {
        extractedFindings = aiParsed.findings.slice(0, 6).map((f: any, idx: number) => ({
          code: `FND-AI-${idx + 1}`,
          statement: String(f.statement),
          supportingEvidence: String(f.statement),
          relatedVariable: String(f.relatedVariable || 'General'),
          statisticalSignificance: f.statisticalSignificance && f.statisticalSignificance !== 'N/A' ? String(f.statisticalSignificance) : null,
          effectDirection: (['POSITIVE', 'NEGATIVE', 'MIXED', 'NEUTRAL', 'NON_LINEAR'].includes(String(f.effectDirection).toUpperCase())
            ? String(f.effectDirection).toUpperCase()
            : 'MIXED') as any,
          effectMagnitude: null,
          researchContext: cleanTitle.slice(0, 120),
          sourcePage: 1,
          confidenceStatus: f.statisticalSignificance ? 'HIGH' : 'MODERATE',
        }));
      }
      aiEnhanced = true;
    } catch {
      // Non-fatal fallback to deterministic heuristic extraction
    }
  }

  const now = new Date().toISOString();
  const docId = `DOC-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
  const docCode = `RES-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
  const year = Number(input.publicationYear || new Date().getFullYear());
  const authors = Array.isArray(input.authors) && input.authors.length > 0 ? input.authors : ['Unspecified Author'];
  const pubType = [
    'ECONOMIC_PAPER', 'ECONOMIC_REPORT', 'ECONOMIC_STUDY', 'WORKING_PAPER', 'POLICY_PAPER',
    'MARKET_RESEARCH', 'ACADEMIC_JOURNAL', 'THESIS', 'DISSERTATION', 'CONFERENCE_PAPER',
    'INSTITUTIONAL_BRIEF', 'INTERNAL_RESEARCH',
  ].includes(String(input.publicationType || ''))
    ? String(input.publicationType)
    : 'ECONOMIC_PAPER';

  const track = input.researchTrack || (['ACADEMIC_JOURNAL', 'THESIS', 'DISSERTATION', 'CONFERENCE_PAPER'].includes(pubType) ? 'ACADEMIC' : 'INSTITUTIONAL');
  const accessCls = input.accessClassification || 'INTERNAL';
  const verifStatus = input.doi || input.sourceUrl ? 'VERIFIED' : 'PENDING';

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO research_documents (
        id, doc_code, title, authors_json, institution_id, institution_name,
        publication_year, publication_type, research_track, doi, issn_isbn, source_url,
        research_domain, research_topic, country_iso3, economic_sector, industry_code,
        methodology, data_period, language, abstract, keywords_json, collection_id,
        file_name, file_mime, file_size_bytes, page_count, duplicate_hash,
        access_classification, copyright_license, verification_status, doc_version,
        full_text, structured_summary_json, academic_structure_json, citation_count,
        uploaded_by_role, entity_id, retention_until, soft_deleted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 0, ?, ?, '2031-12-31', 0, ?, ?)
    `).run(
      docId, docCode, cleanTitle, JSON.stringify(authors),
      input.institutionId || null, input.institutionName || 'Uploaded Source',
      year, pubType, track, input.doi || null, input.issnIsbn || null, input.sourceUrl || null,
      input.researchDomain || 'Macroeconomics & Finance',
      input.researchTopic || cleanTitle.slice(0, 90),
      (input.countryIso3 || 'IDN').toUpperCase(),
      input.economicSector || 'Cross-Sector',
      (input.industryCode || 'ALL').toUpperCase(),
      structuredSummary.methodology,
      input.dataPeriod || `${year}`,
      input.language || 'en',
      abstractText,
      JSON.stringify(input.keywords || []),
      input.collectionId || null,
      input.fileName || `${docCode}.txt`,
      input.mimeType || 'text/plain',
      input.base64Content ? Buffer.from(input.base64Content.replace(/^data:[^;]+;base64,/, ''), 'base64').length : Buffer.byteLength(parsed.rawText, 'utf8'),
      parsed.pageCount,
      duplicateHash,
      accessCls,
      input.copyrightLicense || 'Institutional / Educational Fair Use',
      verifStatus,
      parsed.rawText,
      JSON.stringify(structuredSummary),
      JSON.stringify(academicStructure),
      input.actorRole,
      input.entityId || 'ALL',
      now, now
    );

    db.prepare(`INSERT INTO document_versions (id, document_id, version_no, change_summary, duplicate_hash, metadata_snapshot_json, created_by_role, created_at) VALUES (?, ?, 1, 'Initial ingestion & Document Intelligence extraction', ?, ?, ?, ?)`)
      .run(`DVER-${Date.now()}`, docId, duplicateHash, JSON.stringify({ title: cleanTitle, year, methodology: structuredSummary.methodology }), input.actorRole, now);

    const insSec = db.prepare(`INSERT INTO document_sections (id, document_id, section_order, section_type, heading, page_start, page_end, content_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    sections.forEach((s, idx) => {
      insSec.run(`DSEC-${docId}-${idx + 1}`, docId, idx + 1, s.type, s.heading, s.page, s.page, s.text, now);
    });

    const insTbl = db.prepare(`INSERT INTO document_tables (id, document_id, table_index, caption, page_number, headers_json, rows_json, source_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    parsed.tables.forEach((t, idx) => {
      insTbl.run(`DTBL-${docId}-${idx + 1}`, docId, idx + 1, t.caption, t.page, JSON.stringify(t.headers), JSON.stringify(t.rows), `${docCode} p.${t.page}`, now);
    });

    const insVar = db.prepare(`INSERT INTO research_variables (id, document_id, variable_name, variable_role, definition, measurement, unit, transformation, data_source, linked_eios_indicator, source_page, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    extractedVariables.forEach((v, idx) => {
      insVar.run(`RVAR-${docId}-${idx + 1}`, docId, v.name, v.role, v.definition, v.measurement, v.unit, v.transformation, v.dataSource, v.linkedEiosIndicator, v.sourcePage, now);
    });

    const insFind = db.prepare(`INSERT INTO research_findings (id, document_id, finding_code, finding_statement, supporting_evidence, related_variable, statistical_significance, effect_direction, effect_magnitude, research_context, source_page, confidence_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insEvClm = db.prepare(`INSERT INTO research_evidence_claims (id, document_id, claim_text, evidence_type, extracted_text, page_or_section, research_context, confidence_assessment, verification_status, linked_ontology_entity_id, created_by_role, created_at) VALUES (?, ?, ?, 'DIRECT', ?, ?, ?, 0.86, 'VERIFIED', NULL, ?, ?)`);
    extractedFindings.forEach((f, idx) => {
      insFind.run(`RFND-${docId}-${idx + 1}`, docId, f.code, f.statement, f.supportingEvidence, f.relatedVariable, f.statisticalSignificance, f.effectDirection, f.effectMagnitude, f.researchContext, f.sourcePage, f.confidenceStatus, now);
      insEvClm.run(`REVC-${docId}-${idx + 1}`, docId, f.statement, f.supportingEvidence, `Page ${f.sourcePage}`, f.researchContext, input.actorRole, now);
    });

    db.prepare(`INSERT INTO research_methodologies (id, document_id, methodology_family, design_type, sample_description, sample_size, estimation_strategy, limitations, source_page, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`)
      .run(`RMTH-${docId}`, docId, structuredSummary.methodology, track, structuredSummary.data, input.dataPeriod || 'Document corpus', structuredSummary.methodology, structuredSummary.limitations, now);

    db.prepare(`INSERT INTO document_extractions (id, document_id, pipeline_stage, parser_engine, ocr_applied, ai_enhanced, status, summary_notes, duration_ms, created_by_role, created_at) VALUES (?, ?, 'COMPLETED', ?, ?, ?, 'COMPLETED', ?, ?, ?, ?)`)
      .run(
        `DEXT-${docId}`,
        docId,
        parsed.parserEngine,
        parsed.ocrApplied ? 1 : 0,
        aiEnhanced ? 1 : 0,
        `Extracted ${sections.length} sections, ${parsed.tables.length} tables, ${extractedVariables.length} variables, ${extractedFindings.length} findings.`,
        Math.max(1, Date.now() - started),
        input.actorRole,
        now
      );

    const { vector, topTerms } = buildDeterministicVector(`${cleanTitle} ${abstractText} ${(input.keywords || []).join(' ')} ${parsed.rawText}`);
    db.prepare(`INSERT INTO document_embeddings (document_id, embedding_model, dimensions, vector_json, lexical_terms_json, updated_at) VALUES (?, 'eios-hybrid-semantic-128d', 128, ?, ?, ?)`)
      .run(docId, JSON.stringify(vector), JSON.stringify(topTerms), now);

    const citValidation = input.doi ? 'VERIFIED' : authors[0] !== 'Unspecified Author' ? 'MISSING_DOI' : 'INCOMPLETE_METADATA';
    db.prepare(`INSERT INTO research_citations_library (id, document_id, citation_key, authors_json, publication_year, title, journal_or_publisher, volume_issue_pages, doi, url, validation_status, duplicate_fingerprint, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?)`)
      .run(
        `CITL-${docId}`,
        docId,
        `${docCode.replace(/[^A-Z0-9]/g, '')}`,
        JSON.stringify(authors),
        year,
        cleanTitle,
        input.institutionName || 'Uploaded Research Source',
        input.doi || null,
        input.sourceUrl || null,
        citValidation,
        crypto.createHash('sha256').update(`${cleanTitle.toLowerCase()}|${year}`).digest('hex').slice(0, 20),
        now
      );

    // Optional keyword tags
    for (const kw of (input.keywords || []).slice(0, 10)) {
      const tagName = String(kw).trim().toLowerCase();
      if (!tagName) continue;
      const existingTag = db.prepare(`SELECT id FROM research_tags WHERE tag_name = ?`).get(tagName) as { id: string } | undefined;
      const tagId = existingTag?.id || `RTAG-${crypto.createHash('sha1').update(tagName).digest('hex').slice(0, 10)}`;
      if (!existingTag) {
        db.prepare(`INSERT OR IGNORE INTO research_tags (id, tag_name, created_at) VALUES (?, ?, ?)`).run(tagId, tagName, now);
      }
      db.prepare(`INSERT OR IGNORE INTO research_document_tags (document_id, tag_id) VALUES (?, ?)`).run(docId, tagId);
    }

    writeAuditLog({
      actorRole: input.actorRole,
      action: 'INGEST_RESEARCH_DOCUMENT',
      objectType: 'ResearchDocument',
      objectId: docId,
      newValue: { docCode, title: cleanTitle, parserEngine: parsed.parserEngine, accessClassification: accessCls },
      reason: `Document Intelligence extraction completed (${parsed.parserEngine})`,
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    duplicateDetected: false,
    documentId: docId,
    docCode,
    parserEngine: parsed.parserEngine,
    ocrApplied: parsed.ocrApplied,
    aiEnhanced,
    counts: {
      sections: sections.length,
      tables: parsed.tables.length,
      variables: extractedVariables.length,
      findings: extractedFindings.length,
    },
  };
}

export async function lookupDoiMetadata(rawDoi: string) {
  const cleanDoi = rawDoi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
  if (!/^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i.test(cleanDoi)) {
    throw new Error('Format DOI tidak valid (contoh yang valid: 10.2139/ssrn.4810294).');
  }
  const url = assertSafeResearchUrl(`https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}`);
  const resp = await fetch(url.toString(), {
    headers: { 'User-Agent': 'EIOS-KnowledgeCenter/1.0 (mailto:research@eios.local)' },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    throw new Error(`Crossref API mengembalikan status ${resp.status} untuk DOI ${cleanDoi}.`);
  }
  const json = await resp.json() as any;
  const msg = json?.message || {};
  const authors = Array.isArray(msg.author)
    ? msg.author.map((a: any) => [a.given, a.family].filter(Boolean).join(' ').trim()).filter(Boolean)
    : [];
  const issuedParts = msg.issued?.['date-parts']?.[0] || msg.published?.['date-parts']?.[0] || [];
  const year = Number(issuedParts[0] || new Date().getFullYear());
  const title = Array.isArray(msg.title) ? msg.title[0] : String(msg.title || cleanDoi);
  const publisher = Array.isArray(msg['container-title']) && msg['container-title'][0]
    ? msg['container-title'][0]
    : msg.publisher || 'Crossref Registry';
  const abstract = typeof msg.abstract === 'string' ? msg.abstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';

  return {
    doi: cleanDoi,
    title,
    authors: authors.length > 0 ? authors : [publisher],
    publicationYear: year,
    institutionName: publisher,
    issnIsbn: Array.isArray(msg.ISSN) ? msg.ISSN[0] : null,
    sourceUrl: msg.URL || `https://www.doi.org/${cleanDoi}`,
    abstract,
    verifiedFromCrossref: true,
  };
}
