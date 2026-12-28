import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dialog, type BrowserWindow } from 'electron';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import type { DocumentSummary, UploadedDocument } from '../../src/shared/types';
import type { StorageService } from './storageService';

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 36_000;

export class DocumentService {
  private readonly storage: StorageService;

  constructor(storage: StorageService) {
    this.storage = storage;
  }

  public async pickAndImport(
    parentWindow: BrowserWindow | null,
    category: 'resume' | 'prep'
  ): Promise<DocumentSummary | null> {
    const options: Electron.OpenDialogOptions = {
      title: category === 'resume' ? 'Upload Resume' : 'Upload Preparation Document',
      properties: ['openFile'],
      filters: [
        { name: 'Documents', extensions: ['pdf', 'docx', 'txt', 'md', 'json'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    };

    const result =
      parentWindow && !parentWindow.isDestroyed()
        ? await dialog.showOpenDialog(parentWindow, options)
        : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    return this.importFromPath(result.filePaths[0], category);
  }

  public async importFromPath(
    filePath: string,
    category: 'resume' | 'prep'
  ): Promise<DocumentSummary> {
    const stat = fs.statSync(filePath);
    if (stat.size > MAX_FILE_BYTES) {
      throw new Error('File exceeds the 8 MB limit. Please upload a smaller document.');
    }

    const ext = path.extname(filePath).toLowerCase();
    const buffer = fs.readFileSync(filePath);
    let text = '';
    let mimeType = 'text/plain';

    if (ext === '.pdf') {
      mimeType = 'application/pdf';
      const parsed = await pdfParse(buffer);
      text = parsed.text ?? '';
    } else if (ext === '.docx') {
      mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const parsed = await mammoth.extractRawText({ buffer });
      text = parsed.value ?? '';
    } else if (ext === '.txt' || ext === '.md' || ext === '.json') {
      mimeType =
        ext === '.md' ? 'text/markdown' : ext === '.json' ? 'application/json' : 'text/plain';
      text = buffer.toString('utf8');
    } else {
      throw new Error(`Unsupported file type "${ext}". Supported: PDF, DOCX, TXT, MD, JSON.`);
    }

    const cleaned = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!cleaned) {
      throw new Error('No readable text could be extracted from this file.');
    }

    const truncated = cleaned.length > MAX_EXTRACTED_CHARS;
    const content = truncated ? cleaned.slice(0, MAX_EXTRACTED_CHARS) : cleaned;
    const wordCount = content.split(/\s+/).filter(Boolean).length;

    const doc: UploadedDocument = {
      id: crypto.randomUUID(),
      name: path.basename(filePath),
      category,
      mimeType,
      sizeBytes: stat.size,
      wordCount,
      charCount: content.length,
      addedAt: new Date().toISOString(),
      content,
      truncated,
    };

    const existing = this.storage.getDocuments();
    const updated = [doc, ...existing].slice(0, 10);
    this.storage.saveDocuments(updated);

    const { content: _c, ...summary } = doc;
    return summary;
  }

  public remove(id: string): DocumentSummary[] {
    const updated = this.storage.getDocuments().filter((d) => d.id !== id);
    return this.storage.saveDocuments(updated);
  }

  public buildContextBlock(maxTotalChars = 12_000): string {
    const docs = this.storage.getDocuments();
    if (docs.length === 0) return '';

    const resumes = docs.filter((d) => d.category === 'resume');
    const prepDocs = docs.filter((d) => d.category === 'prep');
    const ordered = [...resumes, ...prepDocs];

    let remaining = maxTotalChars;
    const sections: string[] = [];

    for (const doc of ordered) {
      if (remaining <= 200) break;
      const header = `--- ${doc.category.toUpperCase()}: ${doc.name} ---\n`;
      const budget = remaining - header.length;
      if (budget <= 100) break;
      const slice = doc.content.slice(0, budget);
      sections.push(`${header}${slice}${doc.content.length > budget ? '\n...[truncated]' : ''}`);
      remaining -= header.length + slice.length;
    }

    return sections.join('\n\n');
  }
}
