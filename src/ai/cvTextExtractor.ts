import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

async function extractPdfText(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) })
    .promise;
  const pages: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter(Boolean);
    pages.push(strings.join(' '));
  }

  return pages.join('\n\n').trim();
}

async function extractDocxText(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value.trim();
}

export async function extractTextFromCvFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (name.endsWith('.pdf') || mime === 'application/pdf') {
    const text = await extractPdfText(file);
    if (!text) {
      throw new Error(
        'Could not extract text from this PDF. If it is a scanned image PDF, please upload a text-based PDF or DOCX.',
      );
    }
    return text;
  }

  if (
    name.endsWith('.docx') ||
    mime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const text = await extractDocxText(file);
    if (!text) {
      throw new Error('Could not extract text from this DOCX file.');
    }
    return text;
  }

  if (
    name.endsWith('.txt') ||
    name.endsWith('.md') ||
    mime.startsWith('text/')
  ) {
    return (await file.text()).trim();
  }

  throw new Error(
    `Unsupported CV file type "${file.name}". Please drop a PDF, DOCX, TXT, or MD file.`,
  );
}
