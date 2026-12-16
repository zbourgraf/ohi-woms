import { COMPANY } from "@/lib/company";
import { formatDate } from "@/lib/format";
import { formatMoney, type Cents } from "@/lib/rules/money";
import { LOGO_JPEG } from "./logo";
import {
  PAGE_HEIGHT,
  PAGE_WIDTH,
  PdfDocument,
  textWidth,
  wrapText,
  type FontStyle,
  type JpegImage,
} from "./pdf-writer";

export type QuotePdfData = {
  quoteNumber: string;
  /** The quote's date: when it was sent, else when it was made. */
  date: string;
  validUntil: string | null;
  customerName: string;
  billingAddress: string | null;
  siteLabel: string | null;
  siteAddress: string;
  jobNumber: string;
  /** The customer's purchase order number, if they gave one. */
  customerPo?: string | null;
  scope: string | null;
  notes: string | null;
  lines: { description: string; quantity: number; rate: Cents; amount: Cents }[];
  subtotal: Cents;
  preparedBy: string | null;
  /** Change orders reuse this layout. Defaults are the quote's wording. */
  kind?: "quote" | "change_order";
  /** Extra rows in the header block, e.g. the GC's CO number. */
  extraRows?: [string, string | null][];
};

const WORDING = {
  quote: { title: "QUOTE", number: "Quote", job: "Job", date: "Valid until", taxNote: true, terms: true },
  change_order: { title: "CHANGE ORDER", number: "Change order", job: "Project", date: "Respond by", taxNote: false, terms: false },
};

const MARGIN = 48;
const RIGHT = PAGE_WIDTH - MARGIN;
const BOTTOM = PAGE_HEIGHT - 60; // leave room for the footer
const BODY = 10;
const LEADING = 13;

// Table columns: description takes what's left.
const COL_QTY = RIGHT - 190; // right edge of Qty
const COL_RATE = RIGHT - 95; // right edge of Rate
const DESC_WIDTH = COL_QTY - 50 - MARGIN;

const quantityFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

const LOGO: JpegImage = { bytes: atob(LOGO_JPEG.base64), width: LOGO_JPEG.width, height: LOGO_JPEG.height };
const LOGO_WIDTH = 230;
const LOGO_HEIGHT = (LOGO_WIDTH * LOGO_JPEG.height) / LOGO_JPEG.width;

/** The quote (or change order) as a PDF file. */
export function renderQuotePdf(q: QuotePdfData): Uint8Array {
  const w = WORDING[q.kind ?? "quote"];
  const pdf = new PdfDocument();
  let y = MARGIN;

  /** Moves to a new page when the next `height` points won't fit. Returns true if it did. */
  const ensure = (height: number): boolean => {
    if (y + height <= BOTTOM) return false;
    pdf.addPage();
    y = MARGIN;
    return true;
  };

  const paragraph = (text: string, width = RIGHT - MARGIN, style: FontStyle = {}) => {
    for (const line of wrapText(text, width, BODY)) {
      ensure(LEADING);
      pdf.text(MARGIN, y, line, { size: BODY, ...style });
      y += LEADING;
    }
  };

  const heading = (text: string) => {
    ensure(LEADING * 3);
    pdf.text(MARGIN, y, text.toUpperCase(), { size: 8, bold: true, gray: 0.4 });
    y += 12;
  };

  // Header: logo and company on the left, quote details on the right -----------------
  pdf.image(LOGO, MARGIN, y, LOGO_WIDTH, LOGO_HEIGHT);
  pdf.textRight(RIGHT, y + (LOGO_HEIGHT - 20) / 2, w.title, { size: 20, bold: true });
  y += LOGO_HEIGHT + 12;

  // [bold label, value]: an empty label prints the value alone.
  const companyLines = (
    [
      ...COMPANY.addressLines.map((l) => ["", l]),
      ["Office Phone:", COMPANY.phone],
      ["Estimating Team:", COMPANY.email],
      ["", COMPANY.website],
      ["License", COMPANY.license],
    ] as [string, string | null][]
  ).filter((l): l is [string, string] => Boolean(l[1]));
  const quoteLines: [string, string][] = [
    [w.number, q.quoteNumber],
    ["Date", formatDate(q.date)],
    [w.date, formatDate(q.validUntil)],
    [w.job, q.jobNumber],
    ["Customer PO", q.customerPo ?? null],
    ...(q.extraRows ?? []),
  ].filter(([, v]) => v) as [string, string][];

  const headerTop = y;
  for (const [label, value] of companyLines) {
    const valueX = label ? MARGIN + textWidth(`${label} `, 9, true) : MARGIN;
    if (label) pdf.text(MARGIN, y, label, { size: 9, bold: true, gray: 0.2 });
    pdf.text(valueX, y, value, { size: 9, gray: 0.3 });
    y += 12;
  }
  let ry = headerTop;
  for (const [label, value] of quoteLines) {
    pdf.textRight(RIGHT - 90, ry, label, { size: 9, gray: 0.4 });
    pdf.textRight(RIGHT, ry, value, { size: 9, bold: true });
    ry += 12;
  }
  y = Math.max(y, ry) + 16;
  pdf.line(MARGIN, y, RIGHT, y, 1, 0.2);
  y += 16;

  // Customer and job site, side by side ------------------------------------------------
  const half = (RIGHT - MARGIN) / 2 - 12;
  const blockTop = y;
  pdf.text(MARGIN, y, "PREPARED FOR", { size: 8, bold: true, gray: 0.4 });
  y += 12;
  for (const line of wrapText(q.customerName, half, 11, true)) {
    pdf.text(MARGIN, y, line, { size: 11, bold: true });
    y += 14;
  }
  if (q.billingAddress) {
    for (const line of wrapText(q.billingAddress, half, BODY)) {
      pdf.text(MARGIN, y, line, { size: BODY });
      y += LEADING;
    }
  }

  const siteX = MARGIN + half + 24;
  let sy = blockTop;
  pdf.text(siteX, sy, "JOB SITE", { size: 8, bold: true, gray: 0.4 });
  sy += 12;
  for (const line of [q.siteLabel, q.siteAddress].filter((l): l is string => Boolean(l))) {
    for (const wrapped of wrapText(line, half, BODY)) {
      pdf.text(siteX, sy, wrapped, { size: BODY });
      sy += LEADING;
    }
  }
  y = Math.max(y, sy) + 18;

  // Scope ------------------------------------------------------------------------------
  if (q.scope?.trim()) {
    heading("Scope of work");
    paragraph(q.scope);
    y += 12;
  }

  // Line items -------------------------------------------------------------------------
  const tableHeader = () => {
    pdf.box(MARGIN, y, RIGHT - MARGIN, 18);
    const ty = y + 5;
    pdf.text(MARGIN + 6, ty, "Description", { size: 9, bold: true });
    pdf.textRight(COL_QTY, ty, "Qty", { size: 9, bold: true });
    pdf.textRight(COL_RATE, ty, "Rate", { size: 9, bold: true });
    pdf.textRight(RIGHT - 6, ty, "Amount", { size: 9, bold: true });
    y += 24;
  };

  ensure(18 + LEADING * 3);
  tableHeader();
  for (const line of q.lines) {
    const wrapped = wrapText(line.description, DESC_WIDTH, BODY);
    if (ensure(wrapped.length * LEADING + 6)) tableHeader();
    pdf.textRight(COL_QTY, y, quantityFmt.format(line.quantity), { size: BODY });
    pdf.textRight(COL_RATE, y, formatMoney(line.rate), { size: BODY });
    pdf.textRight(RIGHT - 6, y, formatMoney(line.amount), { size: BODY });
    for (const part of wrapped) {
      pdf.text(MARGIN + 6, y, part, { size: BODY });
      y += LEADING;
    }
    y += 4;
    pdf.line(MARGIN, y - 2, RIGHT, y - 2, 0.5, 0.85);
    y += 2;
  }

  // Totals -----------------------------------------------------------------------------
  ensure(LEADING * 4);
  y += 6;
  const totalText = formatMoney(q.subtotal);
  pdf.textRight(RIGHT - 6 - Math.max(90, textWidth(totalText, 12, true) + 16), y, "Total", { size: 12, bold: true });
  pdf.textRight(RIGHT - 6, y, totalText, { size: 12, bold: true });
  y += 18;
  if (w.taxNote) {
    pdf.textRight(RIGHT - 6, y, "Sales tax, if applicable, is added at invoicing.", { size: 8, gray: 0.4 });
  }
  y += 24;

  // Notes, terms, acceptance -------------------------------------------------------------
  if (q.notes?.trim()) {
    heading("Notes");
    paragraph(q.notes);
    y += 12;
  }

  if (w.terms && COMPANY.quoteTerms.length > 0) {
    heading("Terms");
    for (const term of COMPANY.quoteTerms) paragraph(`•  ${term}`, RIGHT - MARGIN, { gray: 0.25 });
    y += 12;
  }

  ensure(70);
  y += 24;
  const sigWidth = (RIGHT - MARGIN) / 2 - 20;
  pdf.line(MARGIN, y, MARGIN + sigWidth, y, 0.75, 0.3);
  pdf.line(MARGIN + sigWidth + 40, y, RIGHT, y, 0.75, 0.3);
  y += 4;
  pdf.text(MARGIN, y, "Accepted by (signature and printed name)", { size: 8, gray: 0.4 });
  pdf.text(MARGIN + sigWidth + 40, y, "Date", { size: 8, gray: 0.4 });

  // Footer on every page ----------------------------------------------------------------
  const pages = pdf.pageCount;
  for (let page = 0; page < pages; page++) {
    const footer = [q.quoteNumber, q.preparedBy && `Prepared by ${q.preparedBy}`].filter(Boolean).join("  ·  ");
    pdf.text(MARGIN, PAGE_HEIGHT - 36, footer, { size: 8, gray: 0.5 }, page);
    pdf.textRight(RIGHT, PAGE_HEIGHT - 36, `Page ${page + 1} of ${pages}`, { size: 8, gray: 0.5 }, page);
  }

  return pdf.toBytes({ title: `${COMPANY.name} ${w.number.toLowerCase()} ${q.quoteNumber}`, author: COMPANY.name });
}
