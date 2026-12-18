import type { ObservedComponentUsage, ObservedStyleDeclaration } from '@ds-linter/core';
import { extractHtmlUsages } from './html-extractor.js';
import { extractTsxUsages } from './tsx-extractor.js';

export * from './css-extractor.js';
export * from './tsx-extractor.js';
export * from './html-extractor.js';

export type CodeLanguage = 'tsx' | 'html';

export interface ExtractionResult {
  language: CodeLanguage;
  componentUsages: ObservedComponentUsage[];
  styleDeclarations: ObservedStyleDeclaration[];
}

export interface MarkdownCodeExtractionResult {
  code: string;
  languageHint?: CodeLanguage;
}

export interface ExtractCodeOptions {
  /** Target language parser, or `'auto'` (default) to detect from code. */
  language?: CodeLanguage | 'auto';
  /** Optional file name for emitted diagnostics and source locations. */
  fileName?: string;
  /** Additional HTML tag names to treat as recognized components when parsing HTML. */
  recognizedTags?: Iterable<string>;
}

const TSX_JSX_LANGS = new Set(['tsx', 'jsx', 'typescriptreact', 'javascriptreact']);
const SCRIPT_LANGS = new Set(['ts', 'typescript', 'js', 'javascript']);
const HTML_LANGS = new Set(['html', 'htm', 'lit', 'webcomponents', 'xml', 'svg']);
const CSS_LANGS = new Set(['css', 'scss']);
const IGNORED_LANGS = new Set([
  'bash',
  'sh',
  'shell',
  'zsh',
  'powershell',
  'pwsh',
  'cmd',
  'json',
  'yaml',
  'yml',
  'toml',
  'text',
  'txt',
  'markdown',
  'md',
  'diff',
]);

interface FencedBlock {
  lang: string;
  content: string;
}

/**
 * Extracts primary UI code from an LLM response that may contain Markdown prose
 * and one or more fenced code blocks (` ```tsx ... ``` `, ` ```html ... ``` `, etc.).
 * Returns the original input unchanged if no Markdown fences are present.
 */
export function extractCodeFromMarkdown(response: string): MarkdownCodeExtractionResult {
  const fenceRegex = /^[ \t]*(`{3,}|~{3,})([^\r\n]*)\r?\n([\s\S]*?)^[ \t]*\1[ \t]*$/gm;
  const blocks: FencedBlock[] = [];

  for (const match of response.matchAll(fenceRegex)) {
    const infoString = (match[2] ?? '').trim();
    const rawLang = (infoString.split(/\s+/)[0] ?? '').toLowerCase();
    const content = (match[3] ?? '').replace(/\r?\n$/, '');
    blocks.push({ lang: rawLang, content });
  }

  // Handle truncated LLM output with a single opening fence and no closing fence
  if (blocks.length === 0) {
    const unclosedMatch = response.match(/^[ \t]*(`{3,}|~{3,})([^\r\n]*)\r?\n([\s\S]+)$/m);
    if (unclosedMatch) {
      const infoString = (unclosedMatch[2] ?? '').trim();
      const rawLang = (infoString.split(/\s+/)[0] ?? '').toLowerCase();
      const content = (unclosedMatch[3] ?? '').replace(/\r?\n$/, '');
      blocks.push({ lang: rawLang, content });
    }
  }

  if (blocks.length === 0) {
    return { code: response };
  }

  const tsxBlocks = blocks.filter((b) => TSX_JSX_LANGS.has(b.lang));
  const htmlBlocks = blocks.filter((b) => HTML_LANGS.has(b.lang));
  const scriptBlocks = blocks.filter((b) => SCRIPT_LANGS.has(b.lang));
  const cssBlocks = blocks.filter((b) => CSS_LANGS.has(b.lang));
  const unlabeledBlocks = blocks.filter((b) => b.lang === '');

  if (tsxBlocks.length > 0) {
    return {
      code: tsxBlocks.map((b) => b.content).join('\n\n'),
      languageHint: 'tsx',
    };
  }

  if (htmlBlocks.length > 0) {
    const parts: string[] = htmlBlocks.map((b) => b.content);
    for (const cssBlock of cssBlocks) {
      parts.push(`<style>\n${cssBlock.content}\n</style>`);
    }
    for (const scriptBlock of scriptBlocks) {
      if (scriptBlock.lang === 'js' || scriptBlock.lang === 'javascript') {
        parts.push(`<script>\n${scriptBlock.content}\n</script>`);
      }
    }
    return {
      code: parts.join('\n\n'),
      languageHint: 'html',
    };
  }

  if (scriptBlocks.length > 0) {
    return {
      code: scriptBlocks.map((b) => b.content).join('\n\n'),
      languageHint: 'tsx',
    };
  }

  if (unlabeledBlocks.length > 0) {
    return {
      code: unlabeledBlocks.map((b) => b.content).join('\n\n'),
    };
  }

  if (cssBlocks.length > 0) {
    return {
      code: cssBlocks.map((b) => `<style>\n${b.content}\n</style>`).join('\n\n'),
      languageHint: 'html',
    };
  }

  // Only non-UI blocks (e.g. bash/json) were present
  const nonIgnored = blocks.filter((b) => !IGNORED_LANGS.has(b.lang));
  if (nonIgnored.length > 0) {
    return { code: nonIgnored.map((b) => b.content).join('\n\n') };
  }

  return { code: '' };
}

/**
 * Heuristically detects whether a code snippet should be parsed as React/TSX
 * or HTML/Web Components.
 */
export function detectCodeLanguage(code: string): CodeLanguage {
  const trimmed = code.trim();
  if (trimmed.length === 0) {
    return 'tsx';
  }

  // Explicit full HTML document markers take precedence even if `<script type="module">` is present
  if (/<!doctype\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed)) {
    return 'html';
  }

  // Strip `<script>` and `<style>` bodies so inline JS inside HTML does not trigger TSX detection
  const withoutScriptAndStyle = trimmed
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');

  const hasTsxSignals =
    /(?:^|\n)\s*import\s+(?:type\s+)?[\s\S]*?\s+from\s+['"]/.test(withoutScriptAndStyle) ||
    /(?:^|\n)\s*export\s+(?:default\s+|const\s+|let\s+|function\s+|class\s+|interface\s+|type\s+)/.test(
      withoutScriptAndStyle,
    ) ||
    /\b(?:className|htmlFor)=/.test(withoutScriptAndStyle) ||
    /\bstyle=\{\{/.test(withoutScriptAndStyle) ||
    /<[A-Z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)*[\s/>]/.test(withoutScriptAndStyle) ||
    /<>[\s\S]*<\/>/.test(withoutScriptAndStyle) ||
    /(?:^|\n)\s*(?:const|let|var|function)\s+\w+/.test(withoutScriptAndStyle);

  if (hasTsxSignals) {
    return 'tsx';
  }

  const hasHtmlSignals =
    /<[a-z][a-z0-9]*-[a-z0-9-]+[\s/>]/.test(trimmed) ||
    /<(?:div|span|section|main|header|footer|nav|article|form|button|input|label|select|ul|ol|li|p|h[1-6]|style|script|template)[\s/>]/i.test(
      trimmed,
    );

  if (hasHtmlSignals) {
    return 'html';
  }

  return 'tsx';
}

/**
 * Extracts normalized component usages and style declarations from raw TSX/JSX or HTML code.
 */
export function extractCodeUsages(code: string, options?: ExtractCodeOptions): ExtractionResult {
  const language: CodeLanguage =
    options?.language === 'tsx' || options?.language === 'html'
      ? options.language
      : detectCodeLanguage(code);

  if (language === 'html') {
    const result = extractHtmlUsages(code, {
      fileName: options?.fileName,
      recognizedTags: options?.recognizedTags,
    });
    return {
      language,
      componentUsages: result.componentUsages,
      styleDeclarations: result.styleDeclarations,
    };
  }

  const result = extractTsxUsages(code, {
    fileName: options?.fileName,
  });
  return {
    language,
    componentUsages: result.componentUsages,
    styleDeclarations: result.styleDeclarations,
  };
}
