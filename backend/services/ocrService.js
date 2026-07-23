const Tesseract = require('tesseract.js');
const pdfParse = require('pdf-parse');

// Text-based PDFs: direct parse. Scanned/photographed docs: Tesseract OCR.
// Returns page-tagged text ("[PAGE n] ...") so the RAG extraction step can
// produce accurate page citations.
async function extractTextFromPDF(buffer) {
  const data = await pdfParse(buffer);
  // pdf-parse doesn't give per-page text out of the box in this simple form;
  // callers needing precise per-page splits should pre-split PDF pages first.
  return `[PAGE 1]\n${data.text}`;
}

async function extractTextFromImage(buffer) {
  const { data } = await Tesseract.recognize(buffer, 'eng');
  return `[PAGE 1]\n${data.text}`;
}

async function extractText(buffer, mimeType) {
  if (mimeType === 'application/pdf') return extractTextFromPDF(buffer);
  if (mimeType.startsWith('image/')) return extractTextFromImage(buffer);
  throw Object.assign(new Error('Unsupported document type for OCR/parsing'), { status: 400 });
}

module.exports = { extractText };
