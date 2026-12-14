const { PDFDocument, StandardFonts, degrees, rgb } = require('pdf-lib');

function sanitizeStampText(value) {
  return String(value || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

async function watermarkPdfBuffer(pdfBuffer, { downloaderName, departmentCode }) {
  const safeName = sanitizeStampText(downloaderName) || 'DeptNotes User';
  const safeDept = sanitizeStampText(departmentCode) || 'DEPT';
  const dateLabel = new Date().toISOString().slice(0, 10);
  const stampText = `DeptNotes • ${safeName} (${safeDept}) • ${dateLabel}`;

  const doc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  for (const page of pages) {
    const { width, height } = page.getSize();
    const diagSize = Math.max(12, Math.min(24, Math.floor(width / 26)));

    page.drawText(stampText, {
      x: Math.max(24, width * 0.14),
      y: Math.max(40, height * 0.45),
      size: diagSize,
      font,
      color: rgb(0.38, 0.4, 0.55),
      opacity: 0.22,
      rotate: degrees(30),
    });

    page.drawText(stampText, {
      x: 24,
      y: 14,
      size: 8.5,
      font,
      color: rgb(0.35, 0.38, 0.5),
      opacity: 0.65,
    });
  }

  const outBytes = await doc.save();
  return Buffer.from(outBytes);
}

module.exports = { watermarkPdfBuffer };
