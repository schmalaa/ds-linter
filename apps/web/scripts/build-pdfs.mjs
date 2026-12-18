#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = fileURLToPath(new URL('.', import.meta.url));
const DOWNLOADS_DIR = resolve(SCRIPT_DIR, '..', 'downloads');

const DOCUMENTS = [
  {
    slug: 'ds-linter-executive-brief',
    kicker: 'Executive Brief',
  },
  {
    slug: 'ds-linter-design-guide',
    kicker: 'Design & Token Fidelity Guide',
  },
  {
    slug: 'ds-linter-developer-guide',
    kicker: 'Developer Quickstart & SDK',
  },
];

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error('Could not find Chrome or Edge executable. Set CHROME_PATH to override.');
}

function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderInline(raw) {
  let html = escapeHtml(raw);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>',
  );
  return html;
}

function markdownToHtml(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      i += 1;
      out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    if (trimmed === '---') {
      out.push('<hr />');
      i += 1;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      out.push(`<h1>${renderInline(trimmed.slice(2))}</h1>`);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      out.push(`<h2>${renderInline(trimmed.slice(3))}</h2>`);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      out.push(`<h3>${renderInline(trimmed.slice(4))}</h3>`);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('|') && (lines[i + 1] ?? '').trim().startsWith('|')) {
      const headerCells = trimmed
        .split('|')
        .slice(1, -1)
        .map((cell) => `<th>${renderInline(cell.trim())}</th>`)
        .join('');
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
        const rowCells = (lines[i] ?? '')
          .trim()
          .split('|')
          .slice(1, -1)
          .map((cell) => `<td>${renderInline(cell.trim())}</td>`)
          .join('');
        rows.push(`<tr>${rowCells}</tr>`);
        i += 1;
      }
      out.push(
        `<table><thead><tr>${headerCells}</tr></thead><tbody>${rows.join('')}</tbody></table>`,
      );
      continue;
    }

    if (trimmed.startsWith('- ')) {
      const items = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('- ')) {
        items.push(`<li>${renderInline((lines[i] ?? '').trim().slice(2))}</li>`);
        i += 1;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !(lines[i] ?? '').trim().startsWith('#') &&
      !(lines[i] ?? '').trim().startsWith('- ') &&
      !(lines[i] ?? '').trim().startsWith('```') &&
      !(lines[i] ?? '').trim().startsWith('|') &&
      (lines[i] ?? '').trim() !== '---'
    ) {
      paraLines.push((lines[i] ?? '').trim());
      i += 1;
    }
    out.push(`<p>${renderInline(paraLines.join(' '))}</p>`);
  }

  return out.join('\n');
}

function wrapPrintDocument(bodyHtml, kicker) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>ds-linter | ${escapeHtml(kicker)}</title>
    <style>
      @page {
        size: letter;
        margin: 0.55in 0.65in;
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        font-family: "Inter", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
        color: #0f172a;
        font-size: 10.2pt;
        line-height: 1.55;
        background: #ffffff;
      }
      .doc-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 10px;
        margin-bottom: 18px;
        border-bottom: 2px solid #0f172a;
      }
      .doc-brand {
        font-family: "JetBrains Mono", "Cascadia Code", Consolas, monospace;
        font-weight: 700;
        font-size: 11pt;
        color: #0f172a;
        letter-spacing: -0.02em;
      }
      .doc-kicker {
        font-family: "JetBrains Mono", "Cascadia Code", Consolas, monospace;
        font-size: 8.2pt;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #0369a1;
        font-weight: 600;
      }
      h1 {
        margin: 0 0 8px;
        font-size: 18pt;
        line-height: 1.2;
        letter-spacing: -0.02em;
        color: #0f172a;
      }
      h2 {
        margin: 18px 0 6px;
        font-size: 12pt;
        line-height: 1.3;
        color: #0f172a;
        border-bottom: 1px solid #e2e8f0;
        padding-bottom: 3px;
        break-after: avoid;
      }
      h3 {
        margin: 14px 0 4px;
        font-size: 10.5pt;
        color: #0f172a;
        break-after: avoid;
      }
      p {
        margin: 0 0 8px;
        color: #334155;
      }
      p strong {
        color: #0f172a;
      }
      p:has(> strong:only-child) {
        break-after: avoid;
      }
      ul {
        margin: 4px 0 10px;
        padding-left: 18px;
        color: #334155;
      }
      li {
        margin-bottom: 4px;
      }
      li strong {
        color: #0f172a;
      }
      hr {
        border: 0;
        border-top: 1px solid #e2e8f0;
        margin: 14px 0;
      }
      code {
        font-family: "JetBrains Mono", "Cascadia Code", Consolas, monospace;
        font-size: 8.6pt;
        background: #f1f5f9;
        color: #0f172a;
        padding: 1px 4px;
        border-radius: 4px;
      }
      pre {
        margin: 8px 0 12px;
        padding: 10px 12px;
        background: #f8fafc;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        overflow-x: auto;
        break-inside: avoid;
      }
      pre code {
        background: transparent;
        padding: 0;
        font-size: 8.3pt;
        line-height: 1.45;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin: 10px 0 12px;
        font-size: 9pt;
        break-inside: avoid;
      }
      th,
      td {
        text-align: left;
        padding: 7px 10px;
        border: 1px solid #cbd5e1;
        vertical-align: top;
      }
      th {
        background: #f1f5f9;
        color: #0f172a;
        font-weight: 600;
      }
      td {
        color: #334155;
      }
      a {
        color: #0369a1;
        text-decoration: none;
      }
      .doc-footer {
        margin-top: 20px;
        padding-top: 8px;
        border-top: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        font-size: 8pt;
        color: #64748b;
      }
    </style>
  </head>
  <body>
    <header class="doc-header">
      <span class="doc-brand">ds-linter</span>
      <span class="doc-kicker">${escapeHtml(kicker)}</span>
    </header>
    <main>${bodyHtml}</main>
    <footer class="doc-footer">
      <span>ds-linter · Deterministic Agent-Readiness for Design Systems</span>
      <span>ds-linter-web.vercel.app</span>
    </footer>
  </body>
</html>`;
}

async function main() {
  const browserPath = findBrowserExecutable();
  const tempDir = await mkdtemp(join(tmpdir(), 'ds-linter-pdfs-'));

  try {
    for (const doc of DOCUMENTS) {
      const mdPath = join(DOWNLOADS_DIR, `${doc.slug}.md`);
      const pdfPath = join(DOWNLOADS_DIR, `${doc.slug}.pdf`);
      const htmlPath = join(tempDir, `${doc.slug}.html`);

      const markdown = await readFile(mdPath, 'utf8');
      const html = wrapPrintDocument(markdownToHtml(markdown), doc.kicker);
      await writeFile(htmlPath, html, 'utf8');

      execFileSync(
        browserPath,
        [
          '--headless=new',
          '--disable-gpu',
          '--no-sandbox',
          '--no-pdf-header-footer',
          `--print-to-pdf=${pdfPath}`,
          pathToFileURL(htmlPath).href,
        ],
        { stdio: 'pipe' },
      );

      console.log(`Generated ${pdfPath}`);
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

await main();
