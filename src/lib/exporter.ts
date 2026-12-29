import katex from 'katex';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { AnnotationColor, DocumentAnnotation, ThemeMode } from '../types';
import { inlineAllImagesInHtml } from './imageStore';

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderAnnotationCommentHtml(comment: string): string {
  const html = marked.parse(comment, { gfm: true, breaks: true, async: false }) as string;
  return DOMPurify.sanitize(html);
}

function formatExportTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

/**
 * Prepares the current rendered editor HTML for standalone export or rich-text copy:
 * - Inlines inkimg:// and relative /src/assets/ images as data URLs
 * - Replaces interactive NodeView wrappers with crisp static HTML / KaTeX / Mermaid SVGs
 * - Optionally preserves PDF-style highlight annotation marks with clickable superscript indices
 * - Returns annotations ordered by their first appearance in the document
 */
async function buildCleanExportBody(
  sourceContainer: HTMLElement,
  annotations: DocumentAnnotation[] = [],
  includeAnnotationRefs = false
): Promise<{ bodyHtml: string; orderedAnnotations: DocumentAnnotation[] }> {
  const clone = sourceContainer.cloneNode(true) as HTMLElement;

  // Strip interactive controls, overlays, and edit boxes
  clone.querySelectorAll('[data-export-ignore="true"], button, textarea, input[type="file"]').forEach((el) => {
    if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'checkbox') return;
    el.remove();
  });

  // Replace MathInline / MathBlock nodes with pure rendered KaTeX markup
  clone.querySelectorAll('[data-type="math-inline"]').forEach((el) => {
    const raw = el.getAttribute('data-latex') || '';
    let latex = raw;
    try {
      latex = decodeURIComponent(raw);
    } catch {
      // keep raw
    }
    const span = document.createElement('span');
    try {
      span.innerHTML = katex.renderToString(latex, { displayMode: false, throwOnError: false });
    } catch {
      span.textContent = `$${latex}$`;
    }
    el.replaceWith(span);
  });

  clone.querySelectorAll('[data-type="math-block"]').forEach((el) => {
    const raw = el.getAttribute('data-latex') || '';
    let latex = raw;
    try {
      latex = decodeURIComponent(raw);
    } catch {
      // keep raw
    }
    const div = document.createElement('div');
    div.className = 'ink-math-block';
    try {
      div.innerHTML = katex.renderToString(latex, { displayMode: true, throwOnError: false });
    } catch {
      div.textContent = latex;
    }
    el.replaceWith(div);
  });

  // Keep rendered SVG inside mermaid blocks
  clone.querySelectorAll('[data-type="mermaid"]').forEach((el) => {
    const svg = el.querySelector('svg');
    const wrapper = document.createElement('div');
    wrapper.className = 'ink-mermaid-block';
    if (svg) {
      wrapper.appendChild(svg.cloneNode(true));
    } else {
      const pre = document.createElement('pre');
      pre.textContent = el.getAttribute('data-code') || '';
      wrapper.appendChild(pre);
    }
    el.replaceWith(wrapper);
  });

  // Determine annotation order matching their appearance in the document body
  const annById = new Map<string, DocumentAnnotation>();
  annotations.forEach((ann) => annById.set(ann.id, ann));

  const orderedAnnotations: DocumentAnnotation[] = [];
  const seenInDoc = new Set<string>();
  const markNodes = Array.from(clone.querySelectorAll('mark[data-annotation-id]'));

  if (includeAnnotationRefs && annotations.length > 0) {
    markNodes.forEach((markEl) => {
      const id = markEl.getAttribute('data-annotation-id') || '';
      const ann = annById.get(id);
      if (!ann || seenInDoc.has(id)) return;
      seenInDoc.add(id);
      orderedAnnotations.push(ann);
    });

    // Append any annotations whose highlight mark wasn't matched in DOM
    annotations.forEach((ann) => {
      if (!seenInDoc.has(ann.id)) {
        seenInDoc.add(ann.id);
        orderedAnnotations.push(ann);
      }
    });

    const annotationIndexMap = new Map<string, number>();
    orderedAnnotations.forEach((ann, i) => {
      annotationIndexMap.set(ann.id, i + 1);
    });

    const anchoredIds = new Set<string>();
    markNodes.forEach((markEl) => {
      const id = markEl.getAttribute('data-annotation-id') || '';
      const num = annotationIndexMap.get(id);
      if (!num) return;

      markEl.setAttribute('data-ann-num', String(num));

      if (!anchoredIds.has(id)) {
        anchoredIds.add(id);
        markEl.setAttribute('id', `ann-ref-${num}`);
        const sup = document.createElement('sup');
        sup.className = 'ink-ann-sup';
        const link = document.createElement('a');
        link.setAttribute('href', `#ann-note-${num}`);
        link.setAttribute('data-ann-num', String(num));
        link.setAttribute('title', '查看右侧批注');
        link.textContent = `[${num}]`;
        sup.appendChild(link);
        markEl.after(sup);
      }
    });
  }

  const inlined = await inlineAllImagesInHtml(clone.innerHTML);
  const bodyHtml = DOMPurify.sanitize(inlined, {
    ADD_TAGS: [
      'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
      'text', 'tspan', 'defs', 'marker', 'foreignObject', 'style',
      'math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'mfrac', 'msqrt', 'munderover', 'annotation',
      'mark', 'sup',
    ],
    ADD_ATTR: [
      'viewBox', 'xmlns', 'd', 'fill', 'stroke', 'stroke-width',
      'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r',
      'transform', 'text-anchor', 'dominant-baseline', 'font-size', 'font-family',
      'class', 'style', 'aria-hidden', 'encoding', 'marker-end', 'marker-start',
      'points', 'id', 'href', 'refX', 'refY', 'markerWidth', 'markerHeight', 'orient',
      'data-annotation-id', 'data-annotation-color', 'data-annotation-resolved', 'data-ann-num',
    ],
    ALLOW_UNKNOWN_PROTOCOLS: true,
  });

  return { bodyHtml, orderedAnnotations };
}

function getAnnotationPalette(theme: ThemeMode): Record<AnnotationColor, { bg: string; border: string; dot: string }> {
  if (theme === 'dark') {
    return {
      amber: { bg: 'rgba(214, 169, 58, 0.24)', border: 'rgba(230, 190, 88, 0.72)', dot: '#e6be58' },
      sage: { bg: 'rgba(107, 158, 103, 0.24)', border: 'rgba(132, 186, 128, 0.72)', dot: '#84ba80' },
      sky: { bg: 'rgba(84, 131, 176, 0.26)', border: 'rgba(127, 166, 204, 0.78)', dot: '#7fa6cc' },
      rose: { bg: 'rgba(194, 110, 120, 0.24)', border: 'rgba(219, 138, 148, 0.72)', dot: '#db8a94' },
    };
  }
  if (theme === 'eye') {
    return {
      amber: { bg: '#f2e5ae', border: '#c49b34', dot: '#c49b34' },
      sage: { bg: '#c8e1ca', border: '#4f8a57', dot: '#4f8a57' },
      sky: { bg: '#cfe3ec', border: '#487e99', dot: '#487e99' },
      rose: { bg: '#edd4d7', border: '#b5646e', dot: '#b5646e' },
    };
  }
  return {
    amber: { bg: '#f6e7b4', border: '#d6a93a', dot: '#d6a93a' },
    sage: { bg: '#dcead9', border: '#6b9e67', dot: '#6b9e67' },
    sky: { bg: '#dbe8f4', border: '#5483b0', dot: '#5483b0' },
    rose: { bg: '#f4dde0', border: '#c26e78', dot: '#c26e78' },
  };
}

function buildSingleAnnotationCardInnerHtml(
  ann: DocumentAnnotation,
  num: number,
  palette: Record<AnnotationColor, { bg: string; border: string; dot: string }>
): string {
  const color = palette[ann.color] || palette.amber;
  const statusText = ann.resolved ? ' · 已解决' : '';
  const commentHtml = ann.comment
    ? `<div class="ink-ann-comment">${renderAnnotationCommentHtml(ann.comment)}</div>`
    : `<p class="ink-ann-comment ink-ann-empty">（仅高亮标记）</p>`;

  return `<div class="ink-ann-meta">
    <a href="#ann-ref-${num}" class="ink-ann-badge" title="定位到正文">
      <span class="ink-ann-dot" style="background:${color.dot};"></span>
      批注 ${num}${statusText}
    </a>
    <span class="ink-ann-time">${formatExportTime(ann.updatedAt)}</span>
  </div>
  <div class="ink-ann-quote" style="background:${color.bg};border-color:${color.border};">“${escapeHtmlText(
    ann.quote
  )}”</div>
  ${commentHtml}`;
}

function buildAnnotationsAsideHtml(
  annotations: DocumentAnnotation[],
  palette: Record<AnnotationColor, { bg: string; border: string; dot: string }>
): string {
  if (!annotations || annotations.length === 0) return '';

  const itemsHtml = annotations
    .map((ann, idx) => {
      const num = idx + 1;
      return `<li id="ann-note-${num}" data-ann-num="${num}" data-ann-target="ann-ref-${num}" class="ink-ann-item${
        ann.resolved ? ' is-resolved' : ''
      }">
        ${buildSingleAnnotationCardInnerHtml(ann, num, palette)}
      </li>`;
    })
    .join('\n');

  return `<aside class="ink-annotations-aside" aria-label="右侧批注栏">
    <div class="ink-annotations-header">批注与附注（${annotations.length}）</div>
    <ol class="ink-annotations-list">
      ${itemsHtml}
    </ol>
  </aside>`;
}

/**
 * Injects print-only CSS-floated margin note cards directly before the top-level
 * article block containing each highlight mark. In paginated PDF engines this
 * guarantees every note prints on the exact same page right beside its highlight
 * regardless of viewport width or page breaks.
 */
function injectPrintMarginNotes(
  sanitizedBodyHtml: string,
  orderedAnnotations: DocumentAnnotation[],
  printPalette: Record<AnnotationColor, { bg: string; border: string; dot: string }>
): string {
  if (orderedAnnotations.length === 0) return sanitizedBodyHtml;

  const wrapper = document.createElement('div');
  wrapper.innerHTML = sanitizedBodyHtml;

  const numToAnn = new Map<number, DocumentAnnotation>();
  orderedAnnotations.forEach((ann, idx) => {
    numToAnn.set(idx + 1, ann);
  });

  const placedNums = new Set<number>();

  // Walk top-level children of the article so margin-right math is always relative to the article edge
  const children = Array.from(wrapper.children);
  children.forEach((child) => {
    const refs = Array.from(child.querySelectorAll('mark[id^="ann-ref-"]'));
    if (refs.length === 0 && child.matches('mark[id^="ann-ref-"]')) {
      refs.push(child);
    }
    if (refs.length === 0) return;

    const fragment = document.createDocumentFragment();
    refs.forEach((refEl) => {
      const id = refEl.getAttribute('id') || '';
      const num = parseInt(id.replace('ann-ref-', ''), 10);
      if (!num || placedNums.has(num)) return;
      const ann = numToAnn.get(num);
      if (!ann) return;
      placedNums.add(num);

      const noteEl = document.createElement('div');
      noteEl.className = `ink-print-note ink-ann-item${ann.resolved ? ' is-resolved' : ''}`;
      noteEl.setAttribute('aria-hidden', 'true');
      noteEl.innerHTML = buildSingleAnnotationCardInnerHtml(ann, num, printPalette);
      fragment.appendChild(noteEl);
    });

    if (fragment.childNodes.length > 0) {
      wrapper.insertBefore(fragment, child);
    }
  });

  // Append any annotations whose inline highlight mark was not present in the DOM
  orderedAnnotations.forEach((ann, idx) => {
    const num = idx + 1;
    if (placedNums.has(num)) return;
    const noteEl = document.createElement('div');
    noteEl.className = `ink-print-note ink-ann-item${ann.resolved ? ' is-resolved' : ''}`;
    noteEl.setAttribute('aria-hidden', 'true');
    noteEl.innerHTML = buildSingleAnnotationCardInnerHtml(ann, num, printPalette);
    wrapper.appendChild(noteEl);
  });

  // Float the right-column heading at the very top of page 1
  const headerEl = document.createElement('div');
  headerEl.className = 'ink-print-margin-header';
  headerEl.setAttribute('aria-hidden', 'true');
  headerEl.textContent = `批注与附注（${orderedAnnotations.length}）`;
  wrapper.insertBefore(headerEl, wrapper.firstChild);

  return wrapper.innerHTML;
}

export async function generateStandaloneHTML(
  title: string,
  editorElement: HTMLElement,
  theme: ThemeMode,
  annotations: DocumentAnnotation[] = []
): Promise<string> {
  const { bodyHtml, orderedAnnotations } = await buildCleanExportBody(editorElement, annotations, true);
  const safeTitle = escapeHtmlText(title.replace(/\.md$/i, ''));
  const hasAnnotations = orderedAnnotations.length > 0;

  const isDark = theme === 'dark';
  const isEye = theme === 'eye';

  const bg = isDark ? '#161614' : isEye ? '#EDF4EE' : '#FAF8F4';
  const surface = isDark ? '#1D1C19' : isEye ? '#E3ECE4' : '#F2EFE9';
  const cardBg = isDark ? '#1C1B18' : isEye ? '#F5F9F5' : '#FFFFFF';
  const border = isDark ? '#2F2D28' : isEye ? '#CEDBCE' : '#E4DFD5';
  const ink = isDark ? '#E8E3D9' : isEye ? '#1F2B21' : '#23201C';
  const inkMuted = isDark ? '#9C9588' : isEye ? '#5A6B5C' : '#6E685F';
  const accent = isDark ? '#7FA6CC' : isEye ? '#2C6447' : '#2B4C6F';
  const codeBg = isDark ? '#1F1E1B' : isEye ? '#E4EDE5' : '#F3F0EA';
  const markBg = isDark ? '#4D411C' : isEye ? '#F1E6B6' : '#F3E6B8';
  const annPalette = getAnnotationPalette(theme);
  const printPalette = getAnnotationPalette('light');
  const articleBodyHtml = hasAnnotations
    ? injectPrintMarginNotes(bodyHtml, orderedAnnotations, printPalette)
    : bodyHtml;
  const annotationsAsideHtml = buildAnnotationsAsideHtml(orderedAnnotations, annPalette);

  const alignmentScript = hasAnnotations
    ? `<script>
    (function () {
      var layout = document.querySelector('.ink-doc-layout.has-annotations');
      var list = document.querySelector('.ink-annotations-list');
      var header = document.querySelector('.ink-annotations-header');
      if (!layout || !list) return;

      var items = Array.prototype.slice.call(list.querySelectorAll('.ink-ann-item'));

      function clearActive() {
        document.querySelectorAll('.ink-ann-item.is-active').forEach(function (el) {
          el.classList.remove('is-active');
        });
        document.querySelectorAll('mark[data-annotation-id].is-active').forEach(function (el) {
          el.classList.remove('is-active');
        });
      }

      function activateNum(num, scrollTo) {
        if (!num) return;
        clearActive();
        var card = list.querySelector('.ink-ann-item[data-ann-num="' + num + '"]');
        var marks = document.querySelectorAll('mark[data-ann-num="' + num + '"]');
        if (card) card.classList.add('is-active');
        marks.forEach(function (m) { m.classList.add('is-active'); });
        if (scrollTo === 'note' && card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } else if (scrollTo === 'mark' && marks.length) {
          marks[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }

      function positionMarginNotes() {
        var isWide = window.innerWidth >= 960;
        if (!isWide) {
          list.classList.remove('is-positioned');
          list.style.minHeight = '';
          items.forEach(function (card) {
            card.style.top = '';
          });
          return;
        }

        list.classList.add('is-positioned');
        var listRect = list.getBoundingClientRect();
        var headerBottom = header ? header.getBoundingClientRect().bottom - listRect.top : 0;
        var prevBottom = Math.max(0, headerBottom);

        items.forEach(function (card) {
          var targetId = card.getAttribute('data-ann-target');
          var targetEl = targetId ? document.getElementById(targetId) : null;
          var desiredTop = prevBottom;
          if (targetEl) {
            var targetTop = targetEl.getBoundingClientRect().top - listRect.top - 10;
            desiredTop = Math.max(0, targetTop);
          }
          var top = Math.max(desiredTop, prevBottom);
          card.style.top = Math.round(top) + 'px';
          prevBottom = top + card.offsetHeight + 14;
        });

        list.style.minHeight = Math.ceil(prevBottom) + 'px';
      }

      items.forEach(function (card) {
        card.addEventListener('click', function () {
          var num = card.getAttribute('data-ann-num');
          activateNum(num, 'mark');
        });
      });

      document.querySelectorAll('mark[data-ann-num], .ink-ann-sup a[data-ann-num]').forEach(function (el) {
        el.addEventListener('click', function (e) {
          var num = el.getAttribute('data-ann-num');
          if (!num) return;
          if (el.tagName === 'MARK') {
            activateNum(num, 'note');
          } else {
            e.preventDefault();
            activateNum(num, 'note');
          }
        });
      });

      window.addEventListener('DOMContentLoaded', positionMarginNotes);
      window.addEventListener('load', function () {
        positionMarginNotes();
        setTimeout(positionMarginNotes, 180);
      });
      window.addEventListener('resize', positionMarginNotes);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(positionMarginNotes);
      }
      positionMarginNotes();
    })();
  </script>`
    : '';

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <style>
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      padding: 48px 28px 88px;
      background: ${bg};
      color: ${ink};
      font-family: "Source Serif 4", "Noto Serif SC", "Songti SC", Georgia, serif;
      font-size: 16px;
      line-height: 1.78;
      -webkit-font-smoothing: antialiased;
    }
    .ink-doc-layout {
      max-width: 760px;
      margin: 0 auto;
    }
    .ink-doc-layout.has-annotations {
      max-width: 1120px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 292px;
      gap: 44px;
      align-items: start;
    }
    .ink-article {
      min-width: 0;
    }
    h1, h2, h3, h4, h5, h6 {
      font-weight: 700;
      line-height: 1.32;
      color: ${ink};
    }
    h1 { font-size: 2.05em; margin-top: 0; padding-bottom: 0.35em; border-bottom: 1px solid ${border}; }
    h2 { font-size: 1.52em; margin-top: 1.8em; }
    h3 { font-size: 1.24em; margin-top: 1.45em; }
    p { margin: 0.9em 0; }
    a { color: ${accent}; text-decoration: underline; text-underline-offset: 3px; }
    blockquote {
      margin: 1.4em 0;
      padding: 1em 1.35em;
      background: ${surface};
      border: 1px solid ${border};
      border-radius: 8px;
      color: ${inkMuted};
    }
    blockquote > p:first-child { margin-top: 0; }
    blockquote > p:last-child { margin-bottom: 0; }
    code {
      font-family: "JetBrains Mono", Menlo, Monaco, Consolas, monospace;
      font-size: 0.86em;
      background: ${codeBg};
      border: 1px solid ${border};
      border-radius: 4px;
      padding: 0.14em 0.38em;
      color: ${accent};
    }
    pre {
      margin: 1.3em 0;
      padding: 1.1em 1.25em;
      background: ${codeBg};
      border: 1px solid ${border};
      border-radius: 8px;
      overflow-x: auto;
      line-height: 1.62;
    }
    pre code { background: none; border: none; padding: 0; color: ${ink}; }
    mark { background: ${markBg}; color: ${ink}; padding: 0.08em 0.25em; border-radius: 3px; }
    mark[data-annotation-id] {
      color: ${ink};
      padding: 0.06em 0.14em;
      border-radius: 3px;
      border-bottom: 1.5px solid transparent;
      cursor: pointer;
      transition: box-shadow 150ms ease, filter 150ms ease;
    }
    mark[data-annotation-id].is-active {
      box-shadow: 0 0 0 2px ${accent}55;
    }
    mark[data-annotation-id][data-annotation-color="amber"] {
      background: ${annPalette.amber.bg};
      border-bottom-color: ${annPalette.amber.border};
    }
    mark[data-annotation-id][data-annotation-color="sage"] {
      background: ${annPalette.sage.bg};
      border-bottom-color: ${annPalette.sage.border};
    }
    mark[data-annotation-id][data-annotation-color="sky"] {
      background: ${annPalette.sky.bg};
      border-bottom-color: ${annPalette.sky.border};
    }
    mark[data-annotation-id][data-annotation-color="rose"] {
      background: ${annPalette.rose.bg};
      border-bottom-color: ${annPalette.rose.border};
    }
    mark[data-annotation-id][data-annotation-resolved="true"] {
      opacity: 0.65;
      border-bottom-style: dashed;
    }
    .ink-ann-sup {
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      font-size: 0.68em;
      margin-left: 2px;
      vertical-align: super;
      line-height: 1;
    }
    .ink-ann-sup a {
      text-decoration: none;
      color: ${accent};
      font-weight: 600;
    }
    .ink-ann-sup a:hover {
      text-decoration: underline;
    }
    /* Right-side margin annotation rail */
    .ink-annotations-aside {
      min-width: 0;
      padding-left: 18px;
      border-left: 1px solid ${border};
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif;
    }
    .ink-annotations-header {
      font-size: 12.5px;
      font-weight: 600;
      letter-spacing: 0.01em;
      color: ${inkMuted};
      padding-bottom: 10px;
      margin-bottom: 12px;
      border-bottom: 1px solid ${border};
    }
    .ink-annotations-list {
      position: relative;
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .ink-annotations-list.is-positioned {
      display: block;
    }
    .ink-annotations-list.is-positioned .ink-ann-item {
      position: absolute;
      left: 0;
      right: 0;
      margin: 0;
    }
    .ink-ann-item {
      border: 1px solid ${border};
      background: ${cardBg};
      border-radius: 9px;
      padding: 11px 13px;
      cursor: pointer;
      break-inside: avoid;
      transition: border-color 150ms ease, box-shadow 150ms ease;
    }
    .ink-ann-item:hover {
      border-color: ${accent}66;
    }
    .ink-ann-item.is-active {
      border-color: ${accent};
      box-shadow: 0 0 0 2px ${accent}24;
    }
    .ink-ann-item.is-resolved { opacity: 0.72; }
    .ink-ann-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 7px;
      font-size: 11.5px;
      color: ${inkMuted};
    }
    .ink-ann-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 600;
      color: ${ink};
      text-decoration: none;
      white-space: nowrap;
    }
    .ink-ann-badge:hover {
      color: ${accent};
      text-decoration: none;
    }
    .ink-ann-dot {
      width: 7px;
      height: 7px;
      border-radius: 9999px;
      display: inline-block;
      flex-shrink: 0;
    }
    .ink-ann-time {
      font-size: 10.5px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .ink-ann-quote {
      font-size: 12px;
      line-height: 1.5;
      padding: 5px 8px;
      border-radius: 5px;
      border: 1px solid transparent;
      color: ${ink};
      margin-bottom: 6px;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    .ink-ann-comment {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.58;
      color: ${ink};
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    .ink-ann-comment > *:first-child { margin-top: 0; }
    .ink-ann-comment > *:last-child { margin-bottom: 0; }
    .ink-ann-comment p { margin: 0.45em 0; }
    .ink-ann-comment h1,
    .ink-ann-comment h2,
    .ink-ann-comment h3,
    .ink-ann-comment h4,
    .ink-ann-comment h5,
    .ink-ann-comment h6 {
      font-size: 1em;
      font-weight: 600;
      margin: 0.65em 0 0.3em;
      line-height: 1.38;
      border: none;
      padding: 0;
    }
    .ink-ann-comment ul,
    .ink-ann-comment ol {
      padding-left: 1.25em;
      margin: 0.4em 0;
    }
    .ink-ann-comment li { margin: 0.2em 0; }
    .ink-ann-comment li > p { margin: 0.15em 0; }
    .ink-ann-comment blockquote {
      margin: 0.5em 0;
      padding: 0.35em 0.65em;
      background: ${surface};
      border: 1px solid ${border};
      border-radius: 5px;
      color: ${inkMuted};
      font-size: 0.95em;
    }
    .ink-ann-comment code {
      font-family: "JetBrains Mono", Menlo, Monaco, Consolas, monospace;
      font-size: 0.85em;
      background: ${codeBg};
      border: 1px solid ${border};
      border-radius: 3px;
      padding: 0.08em 0.28em;
      color: ${accent};
    }
    .ink-ann-comment pre {
      margin: 0.5em 0;
      padding: 0.55em 0.7em;
      background: ${codeBg};
      border: 1px solid ${border};
      border-radius: 5px;
      overflow-x: auto;
      line-height: 1.5;
      font-size: 0.84em;
    }
    .ink-ann-comment pre code {
      background: none;
      border: none;
      padding: 0;
      color: ${ink};
      white-space: pre-wrap;
      word-break: break-word;
    }
    .ink-ann-comment table {
      width: 100%;
      border-collapse: collapse;
      margin: 0.5em 0;
      font-size: 0.88em;
    }
    .ink-ann-comment th,
    .ink-ann-comment td {
      border: 1px solid ${border};
      padding: 0.3em 0.45em;
    }
    .ink-ann-comment th { background: ${surface}; }
    .ink-ann-comment hr {
      border: none;
      border-top: 1px solid ${border};
      margin: 0.6em 0;
    }
    .ink-ann-comment strong { font-weight: 600; }
    .ink-ann-empty {
      color: ${inkMuted};
      font-style: italic;
    }
    hr { border: none; border-top: 1px solid ${border}; margin: 2.2em 0; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 1.4em 0;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      font-size: 0.92em;
    }
    th, td { border: 1px solid ${border}; padding: 0.65em 0.9em; text-align: left; }
    th { background: ${surface}; font-weight: 600; }
    img { max-width: 100%; height: auto; border-radius: 8px; display: block; margin: 1.3em auto; }
    ul[data-type="taskList"] { list-style: none; padding-left: 0; }
    ul[data-type="taskList"] li { display: flex; gap: 0.6em; align-items: flex-start; margin: 0.45em 0; }
    ul[data-type="taskList"] li > div > p { margin: 0; }
    .ink-print-note,
    .ink-print-margin-header {
      display: none;
    }
    .ink-math-block, .ink-mermaid-block {
      margin: 1.4em 0;
      padding: 1.1em;
      text-align: center;
      overflow-x: auto;
    }
    .ink-mermaid-block svg { max-width: 100%; height: auto; }
    @media (max-width: 959px) {
      .ink-doc-layout.has-annotations {
        max-width: 760px;
        grid-template-columns: 1fr;
        gap: 32px;
      }
      .ink-annotations-aside {
        padding-left: 0;
        padding-top: 20px;
        border-left: none;
        border-top: 1px solid ${border};
      }
    }
    @media print {
      * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body {
        background: #ffffff !important;
        color: #1f1c18 !important;
        padding: 0 !important;
        font-size: 10.5pt !important;
        line-height: 1.65 !important;
      }
      .ink-doc-layout {
        display: block !important;
        max-width: none !important;
        margin: 0 !important;
      }
      .ink-doc-layout.has-annotations {
        display: block !important;
        max-width: none !important;
        margin: 0 !important;
      }
      .ink-doc-layout.has-annotations .ink-article {
        margin-right: 210px !important;
        padding-right: 16px !important;
        border-right: 1px solid #e0dbd0 !important;
        min-height: 1px;
      }
      .ink-doc-layout.has-annotations .ink-annotations-aside {
        display: none !important;
      }
      .ink-print-margin-header {
        display: block !important;
        float: right !important;
        clear: right !important;
        width: 192px !important;
        margin: 0 -222px 12px 0 !important;
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif !important;
        font-size: 8.5pt !important;
        font-weight: 600 !important;
        color: #5a544b !important;
        padding-bottom: 6px !important;
        border-bottom: 1px solid #e0dbd0 !important;
      }
      .ink-print-note {
        display: block !important;
        float: right !important;
        clear: right !important;
        width: 192px !important;
        margin: 0 -222px 10px 0 !important;
        background: #ffffff !important;
        border: 1px solid #dfd9cd !important;
        border-radius: 7px !important;
        padding: 7px 9px !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif !important;
        box-shadow: none !important;
      }
      .ink-print-note .ink-ann-meta { font-size: 7.5pt !important; margin-bottom: 4px !important; }
      .ink-print-note .ink-ann-badge { color: #1f1c18 !important; }
      .ink-print-note .ink-ann-time { font-size: 7pt !important; color: #6e685f !important; }
      .ink-print-note .ink-ann-quote { font-size: 7.5pt !important; line-height: 1.45 !important; padding: 4px 6px !important; margin-bottom: 4px !important; color: #1f1c18 !important; }
      .ink-print-note .ink-ann-comment { font-size: 8pt !important; line-height: 1.48 !important; color: #1f1c18 !important; }
      .ink-print-note .ink-ann-comment pre { padding: 4px 6px !important; font-size: 7pt !important; background: #f4f2ec !important; border-color: #dfd9cd !important; }
      .ink-print-note .ink-ann-comment code { background: #f4f2ec !important; border-color: #dfd9cd !important; color: #2b4c6f !important; }
      .ink-print-note .ink-ann-comment pre code { background: none !important; border: none !important; color: #1f1c18 !important; }
      .ink-print-note .ink-ann-comment blockquote { background: #f6f4ef !important; border-color: #dfd9cd !important; color: #5a544b !important; }
      .ink-print-note .ink-ann-empty { color: #6e685f !important; }
      mark[data-annotation-id][data-annotation-color="amber"] {
        background: ${printPalette.amber.bg} !important;
        border-bottom-color: ${printPalette.amber.border} !important;
      }
      mark[data-annotation-id][data-annotation-color="sage"] {
        background: ${printPalette.sage.bg} !important;
        border-bottom-color: ${printPalette.sage.border} !important;
      }
      mark[data-annotation-id][data-annotation-color="sky"] {
        background: ${printPalette.sky.bg} !important;
        border-bottom-color: ${printPalette.sky.border} !important;
      }
      mark[data-annotation-id][data-annotation-color="rose"] {
        background: ${printPalette.rose.bg} !important;
        border-bottom-color: ${printPalette.rose.border} !important;
      }
      pre, blockquote, table, .ink-mermaid-block, .ink-math-block, img {
        break-inside: avoid !important;
      }
      h1, h2, h3 {
        break-after: avoid !important;
      }
      @page {
        size: A4;
        margin: 14mm 12mm 16mm 12mm;
      }
    }
  </style>
</head>
<body>
  <div class="ink-doc-layout${hasAnnotations ? ' has-annotations' : ''}">
    <article class="ink-article">${articleBodyHtml}</article>
    ${annotationsAsideHtml}
  </div>
  ${alignmentScript}
</body>
</html>`;
}

export async function copyRichTextToClipboard(editorElement: HTMLElement): Promise<void> {
  const { bodyHtml: htmlContent } = await buildCleanExportBody(editorElement);
  const plainText = editorElement.innerText || '';

  const styledHtml = `<div style="font-family: 'Source Serif 4', 'PingFang SC', Georgia, serif; font-size: 16px; line-height: 1.75; color: #23201c;">${htmlContent}</div>`;

  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const htmlBlob = new Blob([styledHtml], { type: 'text/html' });
    const textBlob = new Blob([plainText], { type: 'text/plain' });
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': htmlBlob,
        'text/plain': textBlob,
      }),
    ]);
    return;
  }

  await navigator.clipboard.writeText(plainText);
}
