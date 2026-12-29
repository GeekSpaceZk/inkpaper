import { marked } from 'marked';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import DOMPurify from 'dompurify';

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function unescapeHtml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Converts Markdown (with GFM, task lists, ==highlight==, KaTeX $ / $$, and ```mermaid)
 * into clean, sanitized HTML compatible with InkPaper's Tiptap schema.
 */
export function markdownToHtml(markdown: string): string {
  const tokens: { key: string; html: string }[] = [];
  const makeToken = (html: string) => {
    const key = `INKPAPERTOKEN${tokens.length}END`;
    tokens.push({ key, html });
    return key;
  };

  let src = (markdown || '').replace(/\r\n/g, '\n');

  // 1. Protect fenced code blocks & capture mermaid diagrams
  src = src.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (match, lang: string, code: string) => {
    const normalizedLang = (lang || '').trim().toLowerCase();
    if (normalizedLang === 'mermaid') {
      const encoded = encodeURIComponent(code.replace(/\n$/, ''));
      return `\n\n${makeToken(`<div data-type="mermaid" data-code="${escapeAttr(encoded)}"></div>`)}\n\n`;
    }
    return makeToken(match);
  });

  // 2. Protect inline code spans so $ inside `code` is untouched
  src = src.replace(/`[^`\n]+`/g, (match) => makeToken(match));

  // 3. Protect display math $$...$$ (supports multi-line)
  src = src.replace(/\$\$\s*\n?([\s\S]+?)\n?\s*\$\$/g, (_match, latex: string) => {
    const encoded = encodeURIComponent(latex.trim());
    return `\n\n${makeToken(`<div data-type="math-block" data-latex="${escapeAttr(encoded)}"></div>`)}\n\n`;
  });

  // 4. Protect inline math $...$ (avoid matching currency like $5 and $10 on same line)
  src = src.replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\$)/g, (_match, prefix: string, latex: string) => {
    const encoded = encodeURIComponent(latex.trim());
    return `${prefix}${makeToken(`<span data-type="math-inline" data-latex="${escapeAttr(encoded)}"></span>`)}`;
  });

  // 5. Convert ==highlight== syntax outside code
  src = src.replace(/==([^\n=]+)==/g, '<mark>$1</mark>');

  // Restore protected code blocks before marked runs, keep custom HTML tokens for after marked
  const customHtmlTokens: { key: string; html: string }[] = [];
  src = src.replace(/INKPAPERTOKEN(\d+)END/g, (_m, idxStr: string) => {
    const entry = tokens[Number(idxStr)];
    if (!entry) return '';
    if (entry.html.startsWith('`')) {
      return entry.html; // Let marked render code blocks and inline code
    }
    const key = `INKPAPERHTML${customHtmlTokens.length}END`;
    customHtmlTokens.push({ key, html: entry.html });
    return key;
  });

  // Parse Markdown with marked (GFM enabled)
  let html = marked.parse(src, {
    gfm: true,
    breaks: false,
    async: false,
  }) as string;

  // Restore custom HTML node tokens (unwrap <p> around block-level tokens)
  for (const item of customHtmlTokens) {
    const isBlock = item.html.startsWith('<div ');
    if (isBlock) {
      const wrappedRegex = new RegExp(`<p>\\s*${item.key}\\s*</p>`, 'g');
      html = html.replace(wrappedRegex, item.html);
    }
    html = html.replaceAll(item.key, item.html);
  }

  // Transform marked's GFM task lists into Tiptap's data-type="taskList" structure
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  doc.querySelectorAll('ul').forEach((ul) => {
    const items = Array.from(ul.children).filter((el) => el.tagName === 'LI');
    const isTaskList =
      items.length > 0 &&
      items.every((li) => {
        const firstCheckbox = li.querySelector(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]');
        return Boolean(firstCheckbox);
      });

    if (isTaskList) {
      ul.setAttribute('data-type', 'taskList');
      items.forEach((li) => {
        const checkbox = li.querySelector(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]') as HTMLInputElement | null;
        const checked = checkbox ? checkbox.hasAttribute('checked') : false;
        checkbox?.remove();
        li.setAttribute('data-type', 'taskItem');
        li.setAttribute('data-checked', String(checked));

        // Clean leading space left after checkbox
        if (li.firstChild && li.firstChild.nodeType === Node.TEXT_NODE) {
          li.firstChild.textContent = (li.firstChild.textContent || '').replace(/^\s+/, '');
        }
        const firstP = li.querySelector(':scope > p');
        if (firstP && firstP.firstChild && firstP.firstChild.nodeType === Node.TEXT_NODE) {
          firstP.firstChild.textContent = (firstP.firstChild.textContent || '').replace(/^\s+/, '');
        }

        const label = doc.createElement('label');
        const input = doc.createElement('input');
        input.type = 'checkbox';
        if (checked) input.setAttribute('checked', 'checked');
        label.appendChild(input);

        const contentDiv = doc.createElement('div');
        while (li.firstChild) {
          contentDiv.appendChild(li.firstChild);
        }
        // Ensure content inside taskItem is wrapped in <p> if plain text
        if (contentDiv.childNodes.length > 0 && contentDiv.firstChild?.nodeType === Node.TEXT_NODE) {
          const p = doc.createElement('p');
          while (contentDiv.firstChild && contentDiv.firstChild.nodeName !== 'UL' && contentDiv.firstChild.nodeName !== 'OL') {
            p.appendChild(contentDiv.firstChild);
          }
          contentDiv.insertBefore(p, contentDiv.firstChild);
        }
        li.appendChild(label);
        li.appendChild(contentDiv);
      });
    }
  });

  // Preserve original src on images for clean inkimg:// round-trip
  doc.querySelectorAll('img').forEach((img) => {
    const srcAttr = img.getAttribute('src') || '';
    img.setAttribute('data-original-src', srcAttr);
  });

  const sanitized = DOMPurify.sanitize(doc.body.innerHTML, {
    ADD_TAGS: ['mark', 'input', 'label'],
    ADD_ATTR: [
      'data-type',
      'data-code',
      'data-latex',
      'data-checked',
      'data-original-src',
      'data-caption',
      'data-width',
      'data-annotation-id',
      'data-annotation-color',
      'data-annotation-resolved',
      'checked',
      'type',
      'colspan',
      'rowspan',
      'style',
      'target',
      'rel',
    ],
    ALLOW_UNKNOWN_PROTOCOLS: true,
  });

  return sanitized;
}

const turndown = new TurndownService({
  headingStyle: 'atx',
  hr: '---',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  fence: '```',
  emDelimiter: '*',
  strongDelimiter: '**',
  blankReplacement: (_content, node) => {
    if (node instanceof HTMLElement) {
      const dataType = node.getAttribute('data-type');
      if (dataType === 'mermaid') {
        const raw = node.getAttribute('data-code') || '';
        let code = '';
        try {
          code = decodeURIComponent(unescapeHtml(raw));
        } catch {
          code = raw;
        }
        return `\n\n\`\`\`mermaid\n${code.trim()}\n\`\`\`\n\n`;
      }
      if (dataType === 'math-block') {
        const raw = node.getAttribute('data-latex') || '';
        let latex = '';
        try {
          latex = decodeURIComponent(unescapeHtml(raw));
        } catch {
          latex = raw;
        }
        return `\n\n$$\n${latex.trim()}\n$$\n\n`;
      }
      if (dataType === 'math-inline') {
        const raw = node.getAttribute('data-latex') || '';
        let latex = '';
        try {
          latex = decodeURIComponent(unescapeHtml(raw));
        } catch {
          latex = raw;
        }
        return `$${latex.trim()}$`;
      }
      if (node.tagName === 'IMG') {
        const alt = node.getAttribute('alt') || node.getAttribute('data-caption') || '';
        const originalSrc = node.getAttribute('data-original-src') || node.getAttribute('src') || '';
        return originalSrc ? `![${alt}](${originalSrc})` : '';
      }
    }
    return node.nodeName === 'DIV' || node.nodeName === 'P' ? '\n\n' : '';
  },
});

turndown.use(gfm);

// Custom rule: Mermaid diagram block
turndown.addRule('mermaidBlock', {
  filter: (node) => node instanceof HTMLElement && node.getAttribute('data-type') === 'mermaid',
  replacement: (_content, node) => {
    const el = node as HTMLElement;
    const raw = el.getAttribute('data-code') || '';
    let code = '';
    try {
      code = decodeURIComponent(unescapeHtml(raw));
    } catch {
      code = raw;
    }
    return `\n\n\`\`\`mermaid\n${code.trim()}\n\`\`\`\n\n`;
  },
});

// Custom rule: Display Math block
turndown.addRule('mathBlock', {
  filter: (node) => node instanceof HTMLElement && node.getAttribute('data-type') === 'math-block',
  replacement: (_content, node) => {
    const el = node as HTMLElement;
    const raw = el.getAttribute('data-latex') || '';
    let latex = '';
    try {
      latex = decodeURIComponent(unescapeHtml(raw));
    } catch {
      latex = raw;
    }
    return `\n\n$$\n${latex.trim()}\n$$\n\n`;
  },
});

// Custom rule: Inline Math node
turndown.addRule('mathInline', {
  filter: (node) => node instanceof HTMLElement && node.getAttribute('data-type') === 'math-inline',
  replacement: (_content, node) => {
    const el = node as HTMLElement;
    const raw = el.getAttribute('data-latex') || '';
    let latex = '';
    try {
      latex = decodeURIComponent(unescapeHtml(raw));
    } catch {
      latex = raw;
    }
    return `$${latex.trim()}$`;
  },
});

// Custom rule: Annotation highlight mark (preserve inline HTML tag for round-trip)
turndown.addRule('annotationMark', {
  filter: (node) =>
    node.nodeName === 'MARK' &&
    node instanceof HTMLElement &&
    Boolean(node.getAttribute('data-annotation-id')),
  replacement: (content, node) => {
    const el = node as HTMLElement;
    const id = escapeAttr(el.getAttribute('data-annotation-id') || '');
    const color = escapeAttr(el.getAttribute('data-annotation-color') || 'amber');
    const resolved = el.getAttribute('data-annotation-resolved') === 'true' ? 'true' : 'false';
    return `<mark data-annotation-id="${id}" data-annotation-color="${color}" data-annotation-resolved="${resolved}">${content}</mark>`;
  },
});

// Custom rule: Highlight mark (plain ==text==)
turndown.addRule('mark', {
  filter: (node) =>
    node.nodeName === 'MARK' &&
    !(node instanceof HTMLElement && node.getAttribute('data-annotation-id')),
  replacement: (content) => `==${content}==`,
});

// Custom rule: Tiptap Task List Item
turndown.addRule('tiptapTaskItem', {
  filter: (node) => node instanceof HTMLElement && node.getAttribute('data-type') === 'taskItem',
  replacement: (content, node) => {
    const el = node as HTMLElement;
    const checked = el.getAttribute('data-checked') === 'true';
    const cleaned = content.replace(/^\n+|\n+$/g, '').replace(/\n/g, '\n  ');
    return `- [${checked ? 'x' : ' '}] ${cleaned}\n`;
  },
});

// Custom rule: Task List container
turndown.addRule('tiptapTaskList', {
  filter: (node) => node instanceof HTMLElement && node.getAttribute('data-type') === 'taskList',
  replacement: (content) => `\n${content}\n`,
});

// Custom rule: Image preserving original inkimg:// or relative path
turndown.addRule('enhancedImage', {
  filter: 'img',
  replacement: (_content, node) => {
    const el = node as HTMLElement;
    const alt = el.getAttribute('alt') || el.getAttribute('data-caption') || '';
    const originalSrc = el.getAttribute('data-original-src') || el.getAttribute('src') || '';
    if (!originalSrc) return '';
    return `![${alt}](${originalSrc})`;
  },
});

// Ensure Tiptap table cells containing <p> don't insert extra newlines in Markdown tables
turndown.addRule('tableCellParagraph', {
  filter: (node) =>
    node.nodeName === 'P' &&
    Boolean(node.parentElement && (node.parentElement.nodeName === 'TD' || node.parentElement.nodeName === 'TH')),
  replacement: (content) => content,
});

// Clean code block rule to preserve language
turndown.addRule('fencedCodeWithLang', {
  filter: (node) => node.nodeName === 'PRE' && node.firstChild?.nodeName === 'CODE',
  replacement: (_content, node) => {
    const codeEl = node.firstChild as HTMLElement;
    const className = codeEl.getAttribute('class') || '';
    const langMatch = className.match(/language-([a-zA-Z0-9_-]+)/);
    const lang = langMatch ? langMatch[1] : '';
    const text = (codeEl.textContent || '').replace(/\n$/, '');
    return `\n\n\`\`\`${lang}\n${text}\n\`\`\`\n\n`;
  },
});

export function htmlToMarkdown(html: string): string {
  const md = turndown.turndown(html || '');
  return md
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+$/gm, '')
    .trim() + (md.trim() ? '\n' : '');
}
