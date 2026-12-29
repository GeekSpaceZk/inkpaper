import { Node, Mark, mergeAttributes, InputRule, Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import Image from '@tiptap/extension-image';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import { MathInlineView } from './nodeViews/MathInlineView';
import { MathBlockView } from './nodeViews/MathBlockView';
import { MermaidBlockView } from './nodeViews/MermaidBlockView';
import { EnhancedImageView } from './nodeViews/EnhancedImageView';
import { CodeBlockView } from './nodeViews/CodeBlockView';

export const lowlightInstance = createLowlight(common);

function safeDecode(value: string | null): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => safeDecode(el.getAttribute('data-latex')),
        renderHTML: (attrs) => ({
          'data-type': 'math-inline',
          'data-latex': encodeURIComponent(attrs.latex || ''),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="math-inline"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes({ 'data-type': 'math-inline' }, HTMLAttributes)];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathInlineView);
  },

  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|[^$\\])\$([^\s$](?:[^$\n]*?[^\s$])?)\$$/,
        handler: ({ state, range, match }) => {
          const full = match[0];
          const latex = match[1];
          const startsWithDollar = full.startsWith('$');
          const from = startsWithDollar ? range.from : range.from + 1;
          const tr = state.tr;
          tr.replaceWith(from, range.to, this.type.create({ latex }));
        },
      }),
    ];
  },
});

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => safeDecode(el.getAttribute('data-latex')),
        renderHTML: (attrs) => ({
          'data-type': 'math-block',
          'data-latex': encodeURIComponent(attrs.latex || ''),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="math-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-type': 'math-block' }, HTMLAttributes)];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        return Boolean(
          target?.closest('textarea, input, button, select, [data-node-edit-panel="true"]')
        );
      },
    });
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^\$\$\s$/,
        handler: ({ state, range }) => {
          const tr = state.tr.replaceWith(range.from, range.to, this.type.create({ latex: '' }));
          return tr as unknown as void;
        },
      }),
    ];
  },
});

export const MermaidBlock = Node.create({
  name: 'mermaidBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      code: {
        default: 'flowchart LR\n  A[开始] --> B[处理] --> C[完成]',
        parseHTML: (el) => safeDecode(el.getAttribute('data-code')),
        renderHTML: (attrs) => ({
          'data-type': 'mermaid',
          'data-code': encodeURIComponent(attrs.code || ''),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="mermaid"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-type': 'mermaid' }, HTMLAttributes)];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MermaidBlockView, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        return Boolean(
          target?.closest('textarea, input, button, select, [data-node-edit-panel="true"]')
        );
      },
    });
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^```mermaid\s$/,
        handler: ({ state, range }) => {
          state.tr.replaceWith(
            range.from,
            range.to,
            this.type.create({ code: 'flowchart LR\n  A[输入] --> B[渲染]' })
          );
        },
      }),
    ];
  },
});

export const EnhancedImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: '100%',
        parseHTML: (el) => el.getAttribute('data-width') || '100%',
        renderHTML: (attrs) => ({
          'data-width': attrs.width || '100%',
        }),
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(EnhancedImageView);
  },
});

const TWO_SPACE_LANGS = new Set(['javascript', 'typescript', 'json', 'yaml', 'html', 'css', 'markdown']);
const COLON_INDENT_LANGS = new Set(['python', 'yaml']);
const VOID_HTML_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function getIndentUnit(language: string | null | undefined): string {
  const norm = (language || '').toLowerCase().trim();
  return TWO_SPACE_LANGS.has(norm) ? '  ' : '    ';
}

function shouldIncreaseIndent(beforeCursor: string, language: string | null | undefined): boolean {
  const trimmed = beforeCursor.trimEnd();
  if (!trimmed) return false;
  const norm = (language || '').toLowerCase().trim();

  // Common block openers across C-like / Java / JS / TS / Go / Rust / JSON / CSS / Shell
  if (/[{[(]$/.test(trimmed)) return true;

  // Python / YAML block headers ending with colon
  if (COLON_INDENT_LANGS.has(norm) && /:$/.test(trimmed)) return true;

  // Fallback for untyped snippets: def/class/if/for/while/else/elif ending in ':'
  if (!norm && /^(def|class|if|elif|else|for|while|with|try|except|finally)\b.*:$/.test(trimmed.trimStart())) {
    return true;
  }

  // HTML / XML opening tags (excluding closing, self-closing, comments, doctype, void tags)
  if (norm === 'html') {
    const tagMatch = trimmed.match(/<([a-zA-Z][\w-]*)[^<>]*>$/);
    if (tagMatch && !trimmed.endsWith('/>') && !VOID_HTML_TAGS.has(tagMatch[1].toLowerCase())) {
      return true;
    }
  }

  // Bash block keywords
  if (norm === 'bash' && /\b(then|do|else|elif)$/.test(trimmed)) return true;

  return false;
}

function handleClosingBracketDedent(
  editor: Editor,
  typeName: string,
  closingChar: string
): boolean {
  const { state, view } = editor;
  const { selection } = state;
  if (!selection.empty) return false;
  const { $from } = selection;
  if ($from.parent.type.name !== typeName) return false;

  const parentStart = $from.start();
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n');
  const lineStartOffset = textBefore.lastIndexOf('\n') + 1;
  const currentLineBefore = textBefore.slice(lineStartOffset);

  // Only auto-dedent when the cursor is on a whitespace-only indented line
  if (!/^[ \t]+$/.test(currentLineBefore)) return false;

  const indentUnit = getIndentUnit($from.parent.attrs.language as string | undefined);
  let removeLen = 0;
  if (currentLineBefore.endsWith('\t')) {
    removeLen = 1;
  } else {
    removeLen = Math.min(indentUnit.length, currentLineBefore.length);
  }
  if (removeLen <= 0) return false;

  const fromPos = parentStart + $from.parentOffset - removeLen;
  const toPos = parentStart + $from.parentOffset;
  const tr = state.tr.insertText(closingChar, fromPos, toPos);
  view.dispatch(tr);
  return true;
}

export const EnhancedCodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },

  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Enter: () => {
        const { state, view } = this.editor;
        const { selection } = state;
        const { $from, $to } = selection;
        if ($from.parent.type !== this.type || $to.parent !== $from.parent) return false;

        const indentUnit = getIndentUnit($from.parent.attrs.language as string | undefined);
        const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n');
        const textAfter = $from.parent.textBetween(
          $to.parentOffset,
          $from.parent.content.size,
          '\n',
          '\n'
        );

        const lineStartOffset = textBefore.lastIndexOf('\n') + 1;
        const currentLineBefore = textBefore.slice(lineStartOffset);
        const currentIndent = (currentLineBefore.match(/^[ \t]*/) || [''])[0];
        const nextLineStart = textAfter.indexOf('\n');
        const currentLineAfter = nextLineStart === -1 ? textAfter : textAfter.slice(0, nextLineStart);

        // Split matching bracket pair: `{ | }` -> indented middle line + aligned closing line
        const prevChar = currentLineBefore.trimEnd().slice(-1);
        const nextChar = currentLineAfter.trimStart()[0];
        const isMatchingPair =
          (prevChar === '{' && nextChar === '}') ||
          (prevChar === '(' && nextChar === ')') ||
          (prevChar === '[' && nextChar === ']');

        if (isMatchingPair) {
          const insertText = `\n${currentIndent}${indentUnit}\n${currentIndent}`;
          const tr = state.tr.replaceSelectionWith(state.schema.text(insertText));
          const cursorPos = selection.from + 1 + currentIndent.length + indentUnit.length;
          tr.setSelection(TextSelection.near(tr.doc.resolve(cursorPos)));
          view.dispatch(tr.scrollIntoView());
          return true;
        }

        const extraIndent = shouldIncreaseIndent(
          currentLineBefore,
          $from.parent.attrs.language as string | undefined
        )
          ? indentUnit
          : '';
        const insertText = `\n${currentIndent}${extraIndent}`;
        view.dispatch(state.tr.insertText(insertText, selection.from, selection.to).scrollIntoView());
        return true;
      },

      Tab: () => {
        const { state, view } = this.editor;
        const { selection } = state;
        const { $from, $to } = selection;
        if ($from.parent.type !== this.type || $to.parent !== $from.parent) return false;

        const indentUnit = getIndentUnit($from.parent.attrs.language as string | undefined);
        const parentStart = $from.start();
        const fullText = $from.parent.textContent;
        const relFrom = $from.parentOffset;
        const relTo = $to.parentOffset;

        if (relFrom === relTo || !fullText.slice(relFrom, relTo).includes('\n')) {
          view.dispatch(state.tr.insertText(indentUnit, selection.from, selection.to));
          return true;
        }

        // Multi-line indent
        const lineStart = fullText.lastIndexOf('\n', Math.max(0, relFrom - 1)) + 1;
        const endSearch = relTo > lineStart && fullText[relTo - 1] === '\n' ? relTo - 1 : relTo;
        const nextNl = fullText.indexOf('\n', endSearch);
        const lineEnd = nextNl === -1 ? fullText.length : nextNl;
        const block = fullText.slice(lineStart, lineEnd);
        const indented = block
          .split('\n')
          .map((line) => indentUnit + line)
          .join('\n');

        const tr = state.tr.insertText(indented, parentStart + lineStart, parentStart + lineEnd);
        const addedCount = block.split('\n').length * indentUnit.length;
        const newFrom = parentStart + relFrom + indentUnit.length;
        const newTo = parentStart + relTo + addedCount;
        tr.setSelection(TextSelection.create(tr.doc, newFrom, newTo));
        view.dispatch(tr);
        return true;
      },

      'Shift-Tab': () => {
        const { state, view } = this.editor;
        const { selection } = state;
        const { $from, $to } = selection;
        if ($from.parent.type !== this.type || $to.parent !== $from.parent) return false;

        const indentUnit = getIndentUnit($from.parent.attrs.language as string | undefined);
        const parentStart = $from.start();
        const fullText = $from.parent.textContent;
        const relFrom = $from.parentOffset;
        const relTo = $to.parentOffset;

        const lineStart = fullText.lastIndexOf('\n', Math.max(0, relFrom - 1)) + 1;
        const endSearch = relTo > lineStart && fullText[relTo - 1] === '\n' ? relTo - 1 : relTo;
        const nextNl = fullText.indexOf('\n', endSearch);
        const lineEnd = nextNl === -1 ? fullText.length : nextNl;
        const lines = fullText.slice(lineStart, lineEnd).split('\n');

        let firstRemoved = 0;
        let totalRemoved = 0;
        const outdented = lines
          .map((line, idx) => {
            let remove = 0;
            if (line.startsWith('\t')) {
              remove = 1;
            } else {
              const leadingSpaces = (line.match(/^ +/) || [''])[0].length;
              remove = Math.min(indentUnit.length, leadingSpaces);
            }
            if (idx === 0) firstRemoved = remove;
            totalRemoved += remove;
            return line.slice(remove);
          })
          .join('\n');

        if (totalRemoved === 0) return true;

        const tr = state.tr.insertText(outdented, parentStart + lineStart, parentStart + lineEnd);
        const newFrom = Math.max(parentStart + lineStart, parentStart + relFrom - firstRemoved);
        const newTo = Math.max(newFrom, parentStart + relTo - totalRemoved);
        tr.setSelection(TextSelection.create(tr.doc, newFrom, newTo));
        view.dispatch(tr);
        return true;
      },

      '}': () => handleClosingBracketDedent(this.editor, this.name, '}'),
      ']': () => handleClosingBracketDedent(this.editor, this.name, ']'),
      ')': () => handleClosingBracketDedent(this.editor, this.name, ')'),
    };
  },
}).configure({
  lowlight: lowlightInstance,
  HTMLAttributes: {
    class: 'ink-code-block',
  },
});

export const AnnotationMark = Mark.create({
  name: 'annotationMark',
  priority: 1000,
  inclusive: false,
  excludes: 'annotationMark',

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-annotation-id'),
        renderHTML: (attrs) => (attrs.id ? { 'data-annotation-id': attrs.id } : {}),
      },
      color: {
        default: 'amber',
        parseHTML: (el) => el.getAttribute('data-annotation-color') || 'amber',
        renderHTML: (attrs) => ({ 'data-annotation-color': attrs.color || 'amber' }),
      },
      resolved: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-annotation-resolved') === 'true',
        renderHTML: (attrs) => ({ 'data-annotation-resolved': attrs.resolved ? 'true' : 'false' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'mark[data-annotation-id]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['mark', mergeAttributes(HTMLAttributes), 0];
  },
});
