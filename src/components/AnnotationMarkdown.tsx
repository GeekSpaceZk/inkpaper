import { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import mermaid from 'mermaid';
import { Check, Copy } from 'lucide-react';
import { lowlightInstance } from './editor/extensions';

interface HastText {
  type: 'text';
  value: string;
}

interface HastElement {
  type: 'element';
  tagName: string;
  properties?: {
    className?: string[] | string;
    [key: string]: unknown;
  };
  children?: HastNode[];
}

type HastNode = HastText | HastElement | { type: string; value?: string; children?: HastNode[] };

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hastNodesToHtml(nodes: HastNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text') {
        return escapeHtml((node as HastText).value);
      }
      if (node.type === 'element') {
        const el = node as HastElement;
        const tag = el.tagName;
        const rawClass = el.properties?.className;
        const classStr = Array.isArray(rawClass)
          ? rawClass.join(' ')
          : typeof rawClass === 'string'
          ? rawClass
          : '';
        const classAttr = classStr ? ` class="${escapeHtml(classStr)}"` : '';
        const inner = el.children ? hastNodesToHtml(el.children) : '';
        return `<${tag}${classAttr}>${inner}</${tag}>`;
      }
      return '';
    })
    .join('');
}

function highlightCode(code: string, lang: string): string {
  const normalizedLang = lang.trim().toLowerCase();
  try {
    if (normalizedLang && lowlightInstance.registered(normalizedLang)) {
      const tree = lowlightInstance.highlight(normalizedLang, code);
      return hastNodesToHtml(tree.children as HastNode[]);
    }
    const auto = lowlightInstance.highlightAuto(code);
    return hastNodesToHtml(auto.children as HastNode[]);
  } catch {
    return escapeHtml(code);
  }
}

function getCurrentTheme(): 'light' | 'eye' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  if (document.documentElement.classList.contains('dark')) return 'dark';
  if (document.documentElement.classList.contains('theme-eye')) return 'eye';
  return 'light';
}

function AnnotationMermaidBlock({ code }: { code: string }) {
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const [themeMode, setThemeMode] = useState<'light' | 'eye' | 'dark'>(getCurrentTheme);
  const counterRef = useRef(0);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setThemeMode(getCurrentTheme());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const source = code.trim();
    if (!source) {
      setSvg('');
      setError('');
      return;
    }

    let cancelled = false;
    const renderId = `ink-ann-mmd-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${counterRef.current++}`;

    const run = async () => {
      try {
        const themeVariables =
          themeMode === 'dark'
            ? {
                background: '#1c1b18',
                primaryColor: '#233140',
                primaryTextColor: '#e8e3d9',
                primaryBorderColor: '#567594',
                lineColor: '#8d867a',
                secondaryColor: '#24231f',
                tertiaryColor: '#1d1c19',
                textColor: '#e8e3d9',
                fontFamily: '"Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", sans-serif',
                fontSize: '12px',
              }
            : themeMode === 'eye'
            ? {
                background: '#edf4ee',
                primaryColor: '#dceae0',
                primaryTextColor: '#1f2b21',
                primaryBorderColor: '#2c6447',
                lineColor: '#5d6f60',
                secondaryColor: '#e3ece4',
                tertiaryColor: '#f5f9f5',
                textColor: '#1f2b21',
                fontFamily: '"Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", sans-serif',
                fontSize: '12px',
              }
            : {
                background: '#faf8f4',
                primaryColor: '#ebf0f5',
                primaryTextColor: '#23201c',
                primaryBorderColor: '#2b4c6f',
                lineColor: '#6e685f',
                secondaryColor: '#f2efe9',
                tertiaryColor: '#ffffff',
                textColor: '#23201c',
                fontFamily: '"Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", sans-serif',
                fontSize: '12px',
              };

        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          themeVariables,
        });
        const result = await mermaid.render(renderId, source);
        if (!cancelled) {
          setSvg(result.svg);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Mermaid 图表语法有误');
        }
        const stray = document.getElementById(`d${renderId}`);
        if (stray) stray.remove();
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [code, themeMode]);

  if (error) {
    return (
      <div
        className="my-2 rounded-md border border-[var(--paper-danger)]/30 bg-[var(--paper-danger-soft)] px-2.5 py-2 font-mono-code text-[11px] leading-relaxed text-[var(--paper-danger)] whitespace-pre-wrap break-words"
        onClick={(e) => e.stopPropagation()}
      >
        图表渲染失败：{error}
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="my-2 rounded-md border border-[var(--paper-border)] bg-[var(--paper-sidebar)] px-2.5 py-3 text-center text-[11px] text-[var(--paper-ink-muted)]">
        正在渲染图表…
      </div>
    );
  }

  return (
    <div
      className="my-2 rounded-md border border-[var(--paper-border)] bg-[var(--paper-quote-bg)] p-2 overflow-x-auto inkpaper-mermaid"
      onClick={(e) => e.stopPropagation()}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function AnnotationCodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  const highlightedHtml = useMemo(() => highlightCode(code, lang), [code, lang]);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="my-2 rounded-md border border-[var(--paper-border)] bg-[var(--paper-code-bg)] overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-2.5 py-1 border-b border-[var(--paper-border)]/80 bg-[var(--paper-sidebar)]/80 text-[10.5px] text-[var(--paper-ink-muted)] font-ui">
        <span className="font-mono-code uppercase tracking-wide">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors"
          title="复制代码"
        >
          {copied ? <Check className="w-2.5 h-2.5 text-[var(--paper-success)]" /> : <Copy className="w-2.5 h-2.5" />}
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <pre className="m-0 px-2.5 py-2 overflow-x-auto font-mono-code text-[11.5px] leading-[1.58] text-[var(--paper-ink)] [tab-size:4]">
        <code dangerouslySetInnerHTML={{ __html: highlightedHtml }} />
      </pre>
    </div>
  );
}

function renderMarkdownFragment(md: string): string {
  // Tokenize display & inline math so marked doesn't mangle underscores or asterisks
  const mathTokens: string[] = [];
  const withDisplayMath = md.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) => {
    const idx = mathTokens.length;
    try {
      const rendered = katex.renderToString(tex.trim(), { displayMode: true, throwOnError: false });
      mathTokens.push(`<div class="my-2 overflow-x-auto">${rendered}</div>`);
    } catch {
      mathTokens.push(`<pre>${escapeHtml(tex)}</pre>`);
    }
    return `%%INK_MATH_TOKEN_${idx}%%`;
  });

  const withInlineMath = withDisplayMath.replace(/(?<!\$)\$(?!\$|\s)([^\n$]+?)(?<!\s|\$)\$(?!\$)/g, (_, tex: string) => {
    const idx = mathTokens.length;
    try {
      const rendered = katex.renderToString(tex.trim(), { displayMode: false, throwOnError: false });
      mathTokens.push(rendered);
    } catch {
      mathTokens.push(escapeHtml(`$${tex}$`));
    }
    return `%%INK_MATH_TOKEN_${idx}%%`;
  });

  const rawHtml = marked.parse(withInlineMath, { gfm: true, breaks: true, async: false }) as string;
  const restored = rawHtml.replace(/%%INK_MATH_TOKEN_(\d+)%%/g, (_, idxStr: string) => {
    return mathTokens[Number(idxStr)] || '';
  });

  const clean = DOMPurify.sanitize(restored, {
    ADD_TAGS: ['math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'msubsup', 'mfrac', 'msqrt', 'mroot', 'mover', 'munder', 'munderover', 'mtable', 'mtr', 'mtd', 'mtext', 'mspace', 'annotation', 'svg', 'path', 'line', 'input'],
    ADD_ATTR: ['target', 'rel', 'type', 'checked', 'disabled', 'xmlns', 'encoding', 'viewBox', 'width', 'height', 'd', 'preserveAspectRatio', 'style', 'aria-hidden', 'x1', 'y1', 'x2', 'y2'],
  });

  // Ensure external links open safely in a new tab
  return clean.replace(/<a\s+([^>]*href=)/gi, '<a target="_blank" rel="noopener noreferrer" $1');
}

type Segment =
  | { kind: 'markdown'; content: string }
  | { kind: 'code'; lang: string; content: string }
  | { kind: 'mermaid'; content: string };

function splitMarkdownSegments(source: string): Segment[] {
  const segments: Segment[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+#.-]*)[ \t]*\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(source)) !== null) {
    if (match.index > lastIndex) {
      const before = source.slice(lastIndex, match.index);
      if (before.trim()) {
        segments.push({ kind: 'markdown', content: before });
      }
    }
    const lang = (match[1] || '').trim().toLowerCase();
    const codeBody = match[2].replace(/\r?\n$/, '');
    if (lang === 'mermaid') {
      segments.push({ kind: 'mermaid', content: codeBody });
    } else {
      segments.push({ kind: 'code', lang, content: codeBody });
    }
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < source.length) {
    const rest = source.slice(lastIndex);
    if (rest.trim()) {
      segments.push({ kind: 'markdown', content: rest });
    }
  }

  return segments;
}

interface AnnotationMarkdownProps {
  content: string;
  compact?: boolean;
}

export function AnnotationMarkdown({ content, compact = false }: AnnotationMarkdownProps) {
  const segments = useMemo(() => splitMarkdownSegments(content || ''), [content]);

  const handleLinkClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('a, input, button')) {
      e.stopPropagation();
    }
  };

  return (
    <div
      className={`inkpaper-ann-md min-w-0 break-words [overflow-wrap:anywhere] ${
        compact ? 'text-[12.5px] leading-[1.62]' : 'text-[13.5px] leading-[1.7]'
      }`}
      onClick={handleLinkClick}
    >
      {segments.map((seg, idx) => {
        if (seg.kind === 'mermaid') {
          return <AnnotationMermaidBlock key={`mmd-${idx}`} code={seg.content} />;
        }
        if (seg.kind === 'code') {
          return <AnnotationCodeBlock key={`code-${idx}`} code={seg.content} lang={seg.lang} />;
        }
        return (
          <div
            key={`md-${idx}`}
            dangerouslySetInnerHTML={{ __html: renderMarkdownFragment(seg.content) }}
          />
        );
      })}
    </div>
  );
}
