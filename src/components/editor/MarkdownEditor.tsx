import {
  useEffect,
  useRef,
  useState,
  useCallback,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import Typography from '@tiptap/extension-typography';
import {
  Bold,
  Italic,
  Strikethrough,
  Underline as UnderlineIcon,
  Code,
  Highlighter,
  Link2,
  Sigma,
  Plus,
  Trash2,
  Columns,
  Rows,
  MessageSquarePlus,
  Sparkles,
} from 'lucide-react';
import { AnnotationColor, DocumentAnnotation, EditorPreferences } from '../../types';
import { markdownToHtml, htmlToMarkdown } from '../../lib/markdownConverter';
import { saveImageLocally, fileToDataUrl, uploadToImageHost } from '../../lib/imageStore';
import {
  MathInline,
  MathBlock,
  MermaidBlock,
  EnhancedImage,
  EnhancedCodeBlock,
  AnnotationMark,
} from './extensions';
import { SlashCommandMenu, SlashItem } from './SlashCommandMenu';
import {
  BlockHandleMenu,
  HoveredBlockInfo,
  getBlockKindFromNode,
} from './BlockHandleMenu';
import { ANNOTATION_COLORS } from '../AnnotationsPanel';
import { EditorDocPathContext } from './nodeViews/EnhancedImageView';

export interface MarkdownEditorHandle {
  scrollToHeading: (index: number) => void;
  scrollToAnnotation: (id: string) => void;
  updateAnnotationMark: (id: string, color: AnnotationColor, resolved: boolean) => void;
  removeAnnotationMark: (id: string) => void;
  insertImageFile: (file: File) => Promise<void>;
  getProseElement: () => HTMLElement | null;
  getSelectedText: () => string;
  getSelectionContext: () => { text: string; from?: number; to?: number } | null;
  highlightTextAsAnnotation: (
    id: string,
    quote: string,
    color: AnnotationColor,
    preferredFrom?: number,
    preferredTo?: number
  ) => { highlighted: boolean; existingId?: string };
  appendMarkdown: (text: string) => void;
  insertMarkdownAtCursor: (text: string) => void;
  replaceDocumentMarkdown: (text: string) => void;
  replaceMarkdownSegment: (
    oldText: string,
    newText: string,
    preferredFrom?: number,
    preferredTo?: number
  ) => { applied: boolean; previousMarkdown: string };
  focus: () => void;
  getSourceMarkdown: () => string;
}

interface AnnotationClickMeta {
  quote: string;
  color: AnnotationColor;
  resolved: boolean;
}

interface MarkdownEditorProps {
  documentId: string;
  documentPath?: string | null;
  markdown: string;
  mode: 'wysiwyg' | 'source';
  preferences: EditorPreferences;
  annotations?: DocumentAnnotation[];
  activeAnnotationId?: string | null;
  onChange: (nextMarkdown: string) => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  onActiveHeadingChange?: (headingIndex: number) => void;
  onAddAnnotation?: (annotation: DocumentAnnotation, replacedIds?: string[]) => void;
  onAnnotationClick?: (id: string, fallbackMeta?: AnnotationClickMeta) => void;
  onAskAiWithSelection?: (selectedText: string, range?: { from: number; to: number }) => void;
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(function MarkdownEditor(
  {
    documentId,
    documentPath,
    markdown,
    mode,
    preferences,
    annotations = [],
    activeAnnotationId,
    onChange,
    onNotify,
    onActiveHeadingChange,
    onAddAnnotation,
    onAnnotationClick,
    onAskAiWithSelection,
  },
  ref
) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const editorWrapperRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastDocIdRef = useRef<string>('');
  const suppressUpdateRef = useRef(false);
  const latestMarkdownRef = useRef(markdown);
  const hideHandleTimerRef = useRef<number | null>(null);
  const onAnnotationClickRef = useRef(onAnnotationClick);
  onAnnotationClickRef.current = onAnnotationClick;

  const [sourceDraft, setSourceDraft] = useState(markdown);
  const [hoveredBlock, setHoveredBlock] = useState<HoveredBlockInfo | null>(null);
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);
  const [slashState, setSlashState] = useState<{
    open: boolean;
    query: string;
    rangeFrom: number;
    rangeTo: number;
    position: { top: number; left: number };
  }>({ open: false, query: '', rangeFrom: 0, rangeTo: 0, position: { top: 0, left: 0 } });
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [annotateOpen, setAnnotateOpen] = useState(false);
  const [annotateColor, setAnnotateColor] = useState<AnnotationColor>('amber');
  const [annotateComment, setAnnotateComment] = useState('');
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);
  const [inTable, setInTable] = useState(false);

  latestMarkdownRef.current = markdown;

  const getOverlappingAnnotationIds = useCallback(
    (from: number, to: number, ed: typeof editor): string[] => {
      if (!ed) return [];
      const found: string[] = [];
      const seen = new Set<string>();
      ed.state.doc.nodesBetween(from, to, (node) => {
        if (!node.isText) return;
        node.marks.forEach((mark) => {
          if (mark.type.name === 'annotationMark') {
            const markId = mark.attrs.id as string | null;
            if (markId && !seen.has(markId)) {
              seen.add(markId);
              found.push(markId);
            }
          }
        });
      });
      return found;
    },
    []
  );

  const uploadOrStoreImage = useCallback(
    async (file: File): Promise<string | null> => {
      if (!file.type.startsWith('image/')) {
        onNotify('仅支持插入图片文件', 'error');
        return null;
      }

      try {
        // 1. Custom HTTP image host (if enabled)
        if (preferences.imageHost.enabled && preferences.imageHost.endpointUrl.trim()) {
          onNotify('正在上传图片至图床...', 'info');
          const remoteUrl = await uploadToImageHost(file, preferences.imageHost);
          onNotify('图片已上传并插入', 'success');
          return remoteUrl;
        }

        // 2. Native Electron filesystem assets/ folder
        if (window.electronAPI?.isElectron) {
          const dataUrl = await fileToDataUrl(file);
          const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          const res = await window.electronAPI.saveImage(documentPath || null, base64Data, file.type, file.name);
          if (res.ok && res.src) {
            onNotify('图片已保存至本地 assets 目录', 'success');
            return res.src;
          }
          throw new Error(res.error || '本地保存失败');
        }

        // 3. Browser IndexedDB local resource pool
        const localSrc = await saveImageLocally(file, file.name);
        onNotify('图片已保存至本地资源库', 'success');
        return localSrc;
      } catch (err) {
        onNotify(err instanceof Error ? err.message : '图片插入失败', 'error');
        return null;
      }
    },
    [preferences.imageHost, documentPath, onNotify]
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        codeBlock: false,
        link: false,
        underline: false,
      }),
      Underline,
      Highlight.configure({ multicolor: false }),
      Typography,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      }),
      Placeholder.configure({
        placeholder: '开始书写，或输入 / 插入公式、图表与表格...',
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      EnhancedCodeBlock,
      EnhancedImage.configure({
        inline: false,
        allowBase64: true,
      }),
      AnnotationMark,
      MathInline,
      MathBlock,
      MermaidBlock,
    ],
    content: markdownToHtml(markdown),
    editorProps: {
      attributes: {
        class: 'inkpaper-prose',
      },
      handleClick: (view, pos, event) => {
        const cb = onAnnotationClickRef.current;
        if (!cb) return false;
        // Ignore clicks during a text drag selection
        if (!view.state.selection.empty) return false;

        // 1. Check DOM element directly under click
        const rawTarget = event.target as Node | null;
        const targetEl = rawTarget instanceof Element ? rawTarget : rawTarget?.parentElement || null;
        const markEl = targetEl?.closest?.('mark[data-annotation-id]');
        if (markEl) {
          const id = markEl.getAttribute('data-annotation-id');
          if (id) {
            const rawColor = markEl.getAttribute('data-annotation-color') || 'amber';
            const color: AnnotationColor =
              rawColor === 'sage' || rawColor === 'sky' || rawColor === 'rose' ? rawColor : 'amber';
            const resolved = markEl.getAttribute('data-annotation-resolved') === 'true';
            const quote = (markEl.textContent || '').trim();
            cb(id, { quote, color, resolved });
            return false;
          }
        }

        // 2. Fallback: inspect ProseMirror document marks at clicked pos
        try {
          const $pos = view.state.doc.resolve(pos);
          const candidateMarks = [
            ...$pos.marks(),
            ...($pos.nodeAfter?.marks || []),
            ...($pos.nodeBefore?.marks || []),
          ];
          const annMark = candidateMarks.find((m) => m.type.name === 'annotationMark' && m.attrs.id);
          if (annMark) {
            const id = String(annMark.attrs.id);
            const rawColor = String(annMark.attrs.color || 'amber');
            const color: AnnotationColor =
              rawColor === 'sage' || rawColor === 'sky' || rawColor === 'rose' ? rawColor : 'amber';
            const resolved = Boolean(annMark.attrs.resolved);
            const quote = ($pos.nodeAfter?.isText ? $pos.nodeAfter.text : '') ||
              ($pos.nodeBefore?.isText ? $pos.nodeBefore.text : '') ||
              '高亮内容';
            cb(id, { quote: quote.trim(), color, resolved });
          }
        } catch {
          // ignore invalid pos
        }
        return false;
      },
      handlePaste: (view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        const imageItem = Array.from(items).find((item) => item.type.startsWith('image/'));
        if (!imageItem) return false;
        const file = imageItem.getAsFile();
        if (!file) return false;

        event.preventDefault();
        uploadOrStoreImage(file).then((src) => {
          if (!src || !view.state) return;
          const node = view.state.schema.nodes.image.create({ src, alt: file.name.replace(/\.[^.]+$/, '') });
          const tr = view.state.tr.replaceSelectionWith(node);
          view.dispatch(tr);
        });
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
        if (imageFiles.length === 0) return false;

        event.preventDefault();
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        imageFiles.forEach((file) => {
          uploadOrStoreImage(file).then((src) => {
            if (!src) return;
            const node = view.state.schema.nodes.image.create({ src, alt: file.name.replace(/\.[^.]+$/, '') });
            const pos = coords ? coords.pos : view.state.selection.to;
            const tr = view.state.tr.insert(pos, node);
            view.dispatch(tr);
          });
        });
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (suppressUpdateRef.current) return;
      const html = ed.getHTML();
      const md = htmlToMarkdown(html);
      latestMarkdownRef.current = md;
      setSourceDraft(md);
      onChange(md);

      // Detect slash command
      const { from, empty } = ed.state.selection;
      if (empty) {
        const $from = ed.state.selection.$from;
        const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\ufffc', '\ufffc');
        const slashMatch = textBefore.match(/(?:^|\s)\/([^\s/]{0,20})$/);
        if (slashMatch && $from.parent.type.name === 'paragraph') {
          const query = slashMatch[1] || '';
          const matchLen = query.length + 1;
          const coords = ed.view.coordsAtPos(from);
          const left = Math.min(window.innerWidth - 280, Math.max(16, coords.left));
          const top = coords.bottom + 330 > window.innerHeight ? coords.top - 320 : coords.bottom + 8;
          setSlashState({
            open: true,
            query,
            rangeFrom: from - matchLen,
            rangeTo: from,
            position: { top, left },
          });
          return;
        }
      }
      setSlashState((prev) => (prev.open ? { ...prev, open: false } : prev));
    },
    onSelectionUpdate: ({ editor: ed }) => {
      setInTable(ed.isActive('table'));

      // Update active block focus highlight for Focus Mode
      const dom = ed.view.dom;
      dom.querySelectorAll(':scope > .has-focus').forEach((el) => el.classList.remove('has-focus'));
      try {
        const { $from } = ed.state.selection;
        if ($from.depth >= 1) {
          const blockPos = $from.before(1);
          const nodeDom = ed.view.nodeDOM(blockPos);
          if (nodeDom instanceof HTMLElement) {
            nodeDom.classList.add('has-focus');

            // Typewriter centering
            if (preferences.typewriterMode && scrollContainerRef.current) {
              const container = scrollContainerRef.current;
              const coords = ed.view.coordsAtPos($from.pos);
              const containerRect = container.getBoundingClientRect();
              const targetY = containerRect.top + containerRect.height * 0.44;
              const delta = coords.top - targetY;
              if (Math.abs(delta) > 24) {
                container.scrollTop += delta;
              }
            }
          }
        }
      } catch {
        // Ignore transient selection position errors
      }
    },
  });

  // Sync content when switching documents or returning from source mode
  const prevModeRef = useRef(mode);
  useEffect(() => {
    if (!editor) return;
    const docChanged = lastDocIdRef.current !== documentId;
    const returnedFromSource = prevModeRef.current === 'source' && mode === 'wysiwyg';
    prevModeRef.current = mode;

    if (docChanged || returnedFromSource) {
      lastDocIdRef.current = documentId;
      suppressUpdateRef.current = true;
      const html = markdownToHtml(markdown);
      editor.commands.setContent(html, { emitUpdate: false });
      setSourceDraft(markdown);
      setSlashState((prev) => ({ ...prev, open: false }));
      setHoveredBlock(null);
      setBlockMenuOpen(false);
      suppressUpdateRef.current = false;
      if (docChanged && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }
  }, [documentId, mode, markdown, editor]);

  // Track active heading on scroll for outline highlighting
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !onActiveHeadingChange || mode !== 'wysiwyg') return;

    const handleScroll = () => {
      const headings = Array.from(container.querySelectorAll('.inkpaper-prose h1, .inkpaper-prose h2, .inkpaper-prose h3, .inkpaper-prose h4, .inkpaper-prose h5, .inkpaper-prose h6'));
      if (headings.length === 0) return;
      const containerTop = container.getBoundingClientRect().top + 96;
      let activeIdx = 0;
      for (let i = 0; i < headings.length; i++) {
        if (headings[i].getBoundingClientRect().top <= containerTop) {
          activeIdx = i;
        } else {
          break;
        }
      }
      onActiveHeadingChange(activeIdx);
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [onActiveHeadingChange, mode]);

  // Reflect active annotation mark highlight in DOM
  useEffect(() => {
    const prose = scrollContainerRef.current?.querySelector('.inkpaper-prose');
    if (!prose) return;
    prose.querySelectorAll('mark[data-annotation-id].annotation-active').forEach((el) => {
      el.classList.remove('annotation-active');
    });
    if (activeAnnotationId) {
      prose.querySelectorAll(`mark[data-annotation-id="${activeAnnotationId}"]`).forEach((el) => {
        el.classList.add('annotation-active');
      });
    }
  }, [activeAnnotationId, markdown, mode]);

  const insertImageFile = useCallback(
    async (file: File) => {
      const src = await uploadOrStoreImage(file);
      if (!src || !editor) return;
      editor
        .chain()
        .focus()
        .setImage({ src, alt: file.name.replace(/\.[^.]+$/, '') })
        .run();
    },
    [editor, uploadOrStoreImage]
  );

  useImperativeHandle(
    ref,
    () => ({
      scrollToHeading: (index: number) => {
        if (mode === 'source') return;
        const container = scrollContainerRef.current;
        if (!container) return;
        const headings = container.querySelectorAll(
          '.inkpaper-prose h1, .inkpaper-prose h2, .inkpaper-prose h3, .inkpaper-prose h4, .inkpaper-prose h5, .inkpaper-prose h6'
        );
        const target = headings[index];
        if (target instanceof HTMLElement) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      },
      scrollToAnnotation: (id: string) => {
        if (mode === 'source') return;
        const container = scrollContainerRef.current;
        if (!container) return;
        const target = container.querySelector(`mark[data-annotation-id="${id}"]`);
        if (target instanceof HTMLElement) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target.classList.remove('annotation-pulse');
          void target.offsetWidth;
          target.classList.add('annotation-pulse');
          setTimeout(() => target.classList.remove('annotation-pulse'), 1000);
        }
      },
      updateAnnotationMark: (id: string, color: AnnotationColor, resolved: boolean) => {
        if (!editor) return;
        const { doc, schema, tr } = editor.state;
        const markType = schema.marks.annotationMark;
        if (!markType) return;
        let changed = false;
        doc.descendants((node, pos) => {
          if (!node.isText) return;
          const existing = node.marks.find((m) => m.type === markType && m.attrs.id === id);
          if (existing) {
            tr.removeMark(pos, pos + node.nodeSize, existing);
            tr.addMark(pos, pos + node.nodeSize, markType.create({ id, color, resolved }));
            changed = true;
          }
        });
        if (changed) {
          editor.view.dispatch(tr);
        }
      },
      removeAnnotationMark: (id: string) => {
        if (!editor) return;
        const { doc, schema, tr } = editor.state;
        const markType = schema.marks.annotationMark;
        if (!markType) return;
        let changed = false;
        doc.descendants((node, pos) => {
          if (!node.isText) return;
          const existing = node.marks.find((m) => m.type === markType && m.attrs.id === id);
          if (existing) {
            tr.removeMark(pos, pos + node.nodeSize, existing);
            changed = true;
          }
        });
        if (changed) {
          editor.view.dispatch(tr);
        }
      },
      insertImageFile,
      getProseElement: () => scrollContainerRef.current?.querySelector('.inkpaper-prose') as HTMLElement | null,
      getSelectedText: () => {
        if (mode === 'source') {
          const ta = scrollContainerRef.current?.querySelector('textarea');
          if (ta) return ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
          return '';
        }
        if (!editor) return '';
        const { from, to } = editor.state.selection;
        if (from === to) return '';
        return editor.state.doc.textBetween(from, to, '\n').trim();
      },
      getSelectionContext: () => {
        if (mode === 'source') {
          const ta = scrollContainerRef.current?.querySelector('textarea');
          if (ta) {
            const text = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
            return text ? { text } : null;
          }
          return null;
        }
        if (!editor) return null;
        const { from, to } = editor.state.selection;
        if (from === to) return null;
        const text = editor.state.doc.textBetween(from, to, '\n').trim();
        return text ? { text, from, to } : null;
      },
      highlightTextAsAnnotation: (
        id: string,
        quote: string,
        color: AnnotationColor,
        preferredFrom?: number,
        preferredTo?: number
      ) => {
        if (!editor || mode === 'source') return { highlighted: false };
        const needle = quote.trim();
        if (!needle) return { highlighted: false };

        const { doc, schema, tr } = editor.state;
        const markType = schema.marks.annotationMark;
        if (!markType) return { highlighted: false };

        const findOverlapping = (fromPos: number, toPos: number): string | undefined => {
          let found: string | undefined;
          doc.nodesBetween(fromPos, toPos, (node) => {
            if (found) return false;
            if (!node.isText) return;
            const m = node.marks.find((mk) => mk.type === markType && mk.attrs.id);
            if (m) found = m.attrs.id as string;
          });
          return found;
        };

        let targetFrom: number | null = null;
        let targetTo: number | null = null;

        // 1. Prefer exact range if still valid and matching quote
        if (
          typeof preferredFrom === 'number' &&
          typeof preferredTo === 'number' &&
          preferredFrom >= 1 &&
          preferredTo <= doc.content.size &&
          preferredFrom < preferredTo
        ) {
          const currentText = doc.textBetween(preferredFrom, preferredTo, '\n').trim();
          if (currentText === needle) {
            targetFrom = preferredFrom;
            targetTo = preferredTo;
          }
        }

        // 2. Fallback: search document text nodes (handles single-block & cross-block matches)
        if (targetFrom === null || targetTo === null) {
          let flatText = '';
          const charToPos: number[] = [];
          doc.descendants((node, pos) => {
            if (node.isText && node.text) {
              for (let i = 0; i < node.text.length; i++) {
                flatText += node.text[i];
                charToPos.push(pos + i);
              }
            } else if (node.isBlock && flatText.length > 0 && flatText[flatText.length - 1] !== '\n') {
              flatText += '\n';
              charToPos.push(pos);
            }
          });
          const matchIdx = flatText.indexOf(needle);
          if (matchIdx >= 0) {
            const endIdx = matchIdx + needle.length - 1;
            const startPos = charToPos[matchIdx];
            const endPos = charToPos[endIdx] + 1;
            if (typeof startPos === 'number' && typeof endPos === 'number' && startPos < endPos) {
              targetFrom = startPos;
              targetTo = endPos;
            }
          }
        }

        if (targetFrom === null || targetTo === null) {
          return { highlighted: false };
        }

        const existingId = findOverlapping(targetFrom, targetTo);
        if (existingId) {
          return { highlighted: true, existingId };
        }

        tr.addMark(targetFrom, targetTo, markType.create({ id, color, resolved: false }));
        editor.view.dispatch(tr);
        return { highlighted: true };
      },
      appendMarkdown: (text: string) => {
        const nextMd = `${(latestMarkdownRef.current || '').trimEnd()}\n\n${text.trim()}\n`;
        latestMarkdownRef.current = nextMd;
        setSourceDraft(nextMd);
        onChange(nextMd);
        if (editor && mode === 'wysiwyg') {
          suppressUpdateRef.current = true;
          editor.commands.setContent(markdownToHtml(nextMd), { emitUpdate: false });
          suppressUpdateRef.current = false;
          setTimeout(() => {
            if (scrollContainerRef.current) {
              scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
            }
          }, 50);
        }
      },
      insertMarkdownAtCursor: (text: string) => {
        const snippet = text.trim();
        if (!snippet) return;

        if (mode === 'source') {
          const ta = scrollContainerRef.current?.querySelector('textarea');
          if (ta) {
            const start = ta.selectionStart ?? ta.value.length;
            const end = ta.selectionEnd ?? start;
            const nextMd = `${ta.value.slice(0, start)}${snippet}${ta.value.slice(end)}`;
            latestMarkdownRef.current = nextMd;
            setSourceDraft(nextMd);
            onChange(nextMd);
            requestAnimationFrame(() => {
              ta.focus();
              const pos = start + snippet.length;
              ta.setSelectionRange(pos, pos);
            });
            return;
          }
          const nextMd = `${(latestMarkdownRef.current || '').trimEnd()}\n\n${snippet}\n`;
          latestMarkdownRef.current = nextMd;
          setSourceDraft(nextMd);
          onChange(nextMd);
          return;
        }

        if (editor) {
          const html = markdownToHtml(snippet);
          editor.chain().focus().insertContent(html).run();
        }
      },
      replaceDocumentMarkdown: (text: string) => {
        const nextMd = `${text.trim()}\n`;
        latestMarkdownRef.current = nextMd;
        setSourceDraft(nextMd);
        onChange(nextMd);
        if (editor && mode === 'wysiwyg') {
          suppressUpdateRef.current = true;
          editor.commands.setContent(markdownToHtml(nextMd), { emitUpdate: false });
          suppressUpdateRef.current = false;
        }
      },
      replaceMarkdownSegment: (
        oldText: string,
        newText: string,
        preferredFrom?: number,
        preferredTo?: number
      ) => {
        const prevMd = latestMarkdownRef.current || '';
        const needle = oldText.trim();
        const replacement = newText.replace(/^\n+|\n+$/g, '');

        // 1. Exact substring replacement in current Markdown source
        if (needle && prevMd.includes(needle)) {
          const nextMd = prevMd.replace(needle, replacement);
          latestMarkdownRef.current = nextMd;
          setSourceDraft(nextMd);
          onChange(nextMd);
          if (editor && mode === 'wysiwyg') {
            suppressUpdateRef.current = true;
            editor.commands.setContent(markdownToHtml(nextMd), { emitUpdate: false });
            suppressUpdateRef.current = false;
          }
          return { applied: true, previousMarkdown: prevMd };
        }

        // 2. Fallback: exact ProseMirror range in WYSIWYG mode (handles inline marks like bold)
        if (
          editor &&
          mode === 'wysiwyg' &&
          typeof preferredFrom === 'number' &&
          typeof preferredTo === 'number' &&
          preferredFrom >= 1 &&
          preferredTo <= editor.state.doc.content.size &&
          preferredFrom < preferredTo
        ) {
          const currentRangeText = editor.state.doc.textBetween(preferredFrom, preferredTo, '\n').trim();
          const plainNeedle = needle.replace(/[*_`~]/g, '').trim();
          if (
            currentRangeText === needle ||
            (plainNeedle && currentRangeText === plainNeedle)
          ) {
            const parsedHtml = markdownToHtml(replacement);
            // Unwrap single <p>...</p> for inline replacements
            const inlineHtml = parsedHtml.replace(/^<p>([\s\S]*)<\/p>\s*$/i, '$1');
            editor
              .chain()
              .focus()
              .deleteRange({ from: preferredFrom, to: preferredTo })
              .insertContentAt(preferredFrom, inlineHtml)
              .run();
            return { applied: true, previousMarkdown: prevMd };
          }
        }

        return { applied: false, previousMarkdown: prevMd };
      },
      focus: () => {
        editor?.commands.focus();
      },
      getSourceMarkdown: () => latestMarkdownRef.current,
    }),
    [editor, insertImageFile, mode, onChange]
  );

  const handleSlashSelect = useCallback(
    (item: SlashItem) => {
      if (!editor) return;
      editor.chain().focus().deleteRange({ from: slashState.rangeFrom, to: slashState.rangeTo }).run();
      setSlashState((prev) => ({ ...prev, open: false }));
      item.action(editor, () => fileInputRef.current?.click());
    },
    [editor, slashState.rangeFrom, slashState.rangeTo]
  );

  const cancelHideHandle = useCallback(() => {
    if (hideHandleTimerRef.current !== null) {
      window.clearTimeout(hideHandleTimerRef.current);
      hideHandleTimerRef.current = null;
    }
  }, []);

  const scheduleHideHandle = useCallback(() => {
    if (blockMenuOpen) return;
    cancelHideHandle();
    hideHandleTimerRef.current = window.setTimeout(() => {
      setHoveredBlock(null);
      hideHandleTimerRef.current = null;
    }, 140);
  }, [blockMenuOpen, cancelHideHandle]);

  useEffect(() => {
    return () => cancelHideHandle();
  }, [cancelHideHandle]);

  // Hide handle & close menu on scroll so positions never go stale
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || mode !== 'wysiwyg') return;
    const handleScroll = () => {
      setBlockMenuOpen(false);
      setHoveredBlock(null);
    };
    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [mode]);

  const handleEditorMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!editor || mode !== 'wysiwyg' || blockMenuOpen) return;
      if (e.buttons === 1) return; // Don't jump while selecting text

      const wrapperEl = editorWrapperRef.current;
      const proseEl = wrapperEl?.querySelector('.inkpaper-prose') as HTMLElement | null;
      if (!wrapperEl || !proseEl) return;

      const wrapperRect = wrapperEl.getBoundingClientRect();
      const proseRect = proseEl.getBoundingClientRect();

      // Keep active when hovering inside the paper column or its left gutter handle area
      if (e.clientX < proseRect.left - 88 || e.clientX > proseRect.right + 48) {
        scheduleHideHandle();
        return;
      }

      const clientY = e.clientY;
      type MatchedBlock = {
        kind: HoveredBlockInfo['kind'];
        pos: number;
        nodeSize: number;
        isEmpty: boolean;
        dom: HTMLElement;
        rect: DOMRect;
      };

      const candidates: MatchedBlock[] = [];
      editor.state.doc.forEach((node, offset) => {
        const dom = editor.view.nodeDOM(offset);
        if (!(dom instanceof HTMLElement)) return;
        const rect = dom.getBoundingClientRect();
        if (rect.height === 0 && rect.width === 0) return;

        const kind = getBlockKindFromNode(node.type.name, node.attrs as Record<string, unknown>);
        const isEmpty =
          node.type.name === 'paragraph' &&
          node.textContent.trim().length === 0 &&
          node.content.size === node.textContent.length;

        candidates.push({ kind, pos: offset, nodeSize: node.nodeSize, isEmpty, dom, rect });
      });

      let matchedNode: MatchedBlock | null = null;
      let closestNode: MatchedBlock | null = null;
      let closestDist = Infinity;

      for (const candidate of candidates) {
        if (clientY >= candidate.rect.top - 4 && clientY <= candidate.rect.bottom + 4) {
          matchedNode = candidate;
          break;
        }
        const dist = Math.min(
          Math.abs(clientY - candidate.rect.top),
          Math.abs(clientY - candidate.rect.bottom)
        );
        if (dist < closestDist) {
          closestDist = dist;
          closestNode = candidate;
        }
      }

      const target = matchedNode || (closestDist <= 28 ? closestNode : null);
      if (!target) {
        scheduleHideHandle();
        return;
      }

      cancelHideHandle();

      const { dom, rect, kind, pos, nodeSize, isEmpty } = target;
      let anchorCenterY = rect.top + rect.height / 2;

      if (kind === 'paragraph' || kind.startsWith('h')) {
        const lineHeight = parseFloat(getComputedStyle(dom).lineHeight) || 26;
        anchorCenterY = rect.top + Math.min(rect.height, lineHeight) / 2;
      } else if (kind === 'blockquote') {
        const style = getComputedStyle(dom);
        const padTop = parseFloat(style.paddingTop) || 0;
        const firstChild = dom.querySelector('p');
        if (firstChild) {
          const fcRect = firstChild.getBoundingClientRect();
          const lineHeight = parseFloat(getComputedStyle(firstChild).lineHeight) || 26;
          anchorCenterY = fcRect.top + Math.min(fcRect.height, lineHeight) / 2;
        } else {
          anchorCenterY = rect.top + padTop + 14;
        }
      } else if (kind === 'bulletList' || kind === 'orderedList' || kind === 'taskList') {
        const firstLi = dom.querySelector('li');
        if (firstLi) {
          const liRect = firstLi.getBoundingClientRect();
          const lineHeight = parseFloat(getComputedStyle(firstLi).lineHeight) || 26;
          anchorCenterY = liRect.top + Math.min(liRect.height, lineHeight) / 2;
        } else {
          anchorCenterY = rect.top + 14;
        }
      } else if (kind === 'horizontalRule') {
        anchorCenterY = rect.top + rect.height / 2;
      } else {
        // codeBlock, table, image, mermaidBlock, mathBlock
        anchorCenterY = rect.top + Math.min(20, rect.height / 2);
      }

      const top = anchorCenterY - wrapperRect.top;
      const anchorLeft = proseRect.left - wrapperRect.left - 12;

      setHoveredBlock((prev) => {
        if (
          prev &&
          prev.pos === pos &&
          prev.kind === kind &&
          prev.isEmpty === isEmpty &&
          Math.abs(prev.top - top) < 0.5 &&
          Math.abs(prev.anchorLeft - anchorLeft) < 0.5
        ) {
          return prev;
        }
        return {
          kind,
          pos,
          nodeSize,
          isEmpty,
          top,
          anchorLeft,
          viewportTop: anchorCenterY,
          viewportLeft: proseRect.left - 12,
        };
      });
    },
    [editor, mode, blockMenuOpen, cancelHideHandle, scheduleHideHandle]
  );

  const widthClass =
    preferences.pageWidth === 'narrow'
      ? 'max-w-[650px]'
      : preferences.pageWidth === 'wide'
      ? 'max-w-[960px]'
      : 'max-w-[760px]';

  const applyLink = () => {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else {
      const normalized = /^(https?:\/\/|mailto:|#)/i.test(trimmed) ? trimmed : `https://${trimmed}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
    }
    setLinkPopoverOpen(false);
    setLinkUrl('');
  };

  return (
    <div
      ref={scrollContainerRef}
      className={`print-only-canvas relative flex-1 h-full overflow-y-auto bg-[var(--paper-bg)] transition-colors duration-200 ${
        preferences.focusMode && mode === 'wysiwyg' ? 'inkpaper-focus-mode' : ''
      }`}
    >
      {/* Hidden local image picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) insertImageFile(file);
          e.target.value = '';
        }}
      />

      {mode === 'source' ? (
        <div className={`mx-auto w-full ${widthClass} px-8 md:px-14 py-10 md:py-14 min-h-full flex flex-col`}>
          <textarea
            value={sourceDraft}
            onChange={(e) => {
              const next = e.target.value;
              setSourceDraft(next);
              latestMarkdownRef.current = next;
              onChange(next);
            }}
            spellCheck={false}
            placeholder="# 开始编写 Markdown 源码..."
            style={{ fontSize: `${Math.max(13, preferences.fontSize - 1)}px` }}
            className="flex-1 w-full min-h-[75vh] resize-none bg-transparent font-mono-code leading-[1.82] text-[var(--paper-ink)] outline-none placeholder:text-[var(--paper-ink-muted)]/60"
          />
        </div>
      ) : (
        <div
          ref={editorWrapperRef}
          onMouseMove={handleEditorMouseMove}
          onMouseLeave={scheduleHideHandle}
          className={`relative mx-auto w-full ${widthClass} px-8 md:px-14 pt-12 pb-36 md:pt-16 min-h-full ${
            preferences.fontFamily === 'serif' ? 'font-editorial' : 'font-ui'
          }`}
          style={{ fontSize: `${preferences.fontSize}px` }}
          onClick={(e) => {
            // Clicking an annotated highlight mark opens that annotation card
            const rawTarget = e.target as Node | null;
            const targetEl = rawTarget instanceof Element ? rawTarget : rawTarget?.parentElement || null;
            const markEl = targetEl?.closest?.('mark[data-annotation-id]');
            if (markEl && onAnnotationClick) {
              const id = markEl.getAttribute('data-annotation-id');
              if (id) {
                const rawColor = markEl.getAttribute('data-annotation-color') || 'amber';
                const color: AnnotationColor =
                  rawColor === 'sage' || rawColor === 'sky' || rawColor === 'rose' ? rawColor : 'amber';
                const resolved = markEl.getAttribute('data-annotation-resolved') === 'true';
                const quote = (markEl.textContent || '').trim();
                onAnnotationClick(id, { quote, color, resolved });
                return;
              }
            }
            // Clicking empty paper below the document focuses the editor end
            if (e.target === e.currentTarget && editor) {
              editor.commands.focus('end');
            }
          }}
        >
          {editor && (
            <BubbleMenu
              editor={editor}
              className="no-print z-40 flex items-center gap-0.5 p-1 rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-lg max-w-[92vw]"
            >
              {annotateOpen ? (
                <div className="flex flex-col gap-2.5 p-2.5 w-[360px] max-w-[85vw] font-ui">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[var(--paper-ink)]">
                      {editingAnnotationId ? '编辑高亮批注' : '添加高亮批注'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {ANNOTATION_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setAnnotateColor(c.id)}
                          title={c.label}
                          style={{ backgroundColor: c.dot }}
                          className={`w-4 h-4 rounded-full transition-transform ${
                            annotateColor === c.id
                              ? 'ring-2 ring-offset-1 ring-[var(--paper-ink)]/45 scale-110'
                              : 'opacity-45 hover:opacity-85'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  {(() => {
                    const { from, to } = editor.state.selection;
                    const selectedPreview = editor.state.doc.textBetween(from, to, ' ').trim();
                    const colorMeta = ANNOTATION_COLORS.find((c) => c.id === annotateColor) || ANNOTATION_COLORS[0];
                    if (!selectedPreview) return null;
                    return (
                      <div
                        className={`px-2.5 py-1.5 rounded-md text-[11.5px] leading-snug text-[var(--paper-ink-secondary)] line-clamp-2 ${colorMeta.bg}`}
                      >
                        “{selectedPreview}”
                      </div>
                    );
                  })()}
                  {(() => {
                    const commitBubbleAnnotation = () => {
                      const { from, to } = editor.state.selection;
                      const quote = editor.state.doc.textBetween(from, to, ' ').trim();
                      if (quote) {
                        const overlappingIds = getOverlappingAnnotationIds(from, to, editor);
                        const primaryId =
                          editingAnnotationId && overlappingIds.includes(editingAnnotationId)
                            ? editingAnnotationId
                            : overlappingIds[0] || `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                        const replacedIds = overlappingIds.filter((oid) => oid !== primaryId);
                        const existing = annotations.find((a) => a.id === primaryId);
                        const now = Date.now();

                        editor
                          .chain()
                          .focus()
                          .setMark('annotationMark', {
                            id: primaryId,
                            color: annotateColor,
                            resolved: existing?.resolved ?? false,
                          })
                          .run();

                        onAddAnnotation?.(
                          {
                            id: primaryId,
                            quote,
                            comment: annotateComment.trim(),
                            color: annotateColor,
                            resolved: existing?.resolved ?? false,
                            createdAt: existing?.createdAt ?? now,
                            updatedAt: now,
                          },
                          replacedIds
                        );
                        onNotify(existing ? '已更新高亮批注' : '已添加高亮批注', 'success');
                      }
                      setAnnotateComment('');
                      setEditingAnnotationId(null);
                      setAnnotateOpen(false);
                    };

                    return (
                      <>
                        <textarea
                          autoFocus
                          rows={5}
                          value={annotateComment}
                          onChange={(e) => setAnnotateComment(e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                              e.preventDefault();
                              commitBubbleAnnotation();
                            } else if (e.key === 'Escape') {
                              setEditingAnnotationId(null);
                              setAnnotateOpen(false);
                            }
                          }}
                          placeholder="写下你的批注想法（留空则仅高亮）..."
                          className="w-full min-h-[116px] max-h-[260px] resize-y rounded-md border border-[var(--paper-border)] bg-[var(--paper-bg)] px-3 py-2 text-[13px] leading-relaxed text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[var(--paper-ink-muted)]">
                            Ctrl / ⌘ + Enter 保存
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setAnnotateComment('');
                                setEditingAnnotationId(null);
                                setAnnotateOpen(false);
                              }}
                              className="px-2.5 py-1.5 text-xs rounded-md text-[var(--paper-ink-muted)] hover:bg-[var(--paper-hover)] transition-colors"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={commitBubbleAnnotation}
                              className="px-3 py-1.5 text-xs font-medium rounded-md bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] hover:bg-[var(--paper-accent-hover)] transition-colors"
                            >
                              {editingAnnotationId ? '更新批注' : '保存批注'}
                            </button>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              ) : linkPopoverOpen ? (
                <div className="flex items-center gap-1.5 px-1">
                  <input
                    type="url"
                    autoFocus
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        applyLink();
                      } else if (e.key === 'Escape') {
                        setLinkPopoverOpen(false);
                      }
                    }}
                    placeholder="https://example.com"
                    className="w-48 px-2 py-1 text-xs font-ui bg-[var(--paper-bg)] border border-[var(--paper-border)] rounded text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
                  />
                  <button
                    type="button"
                    onClick={applyLink}
                    className="px-2.5 py-1 text-xs font-medium font-ui rounded bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] whitespace-nowrap"
                  >
                    确定
                  </button>
                </div>
              ) : (
                <>
                  <BubbleBtn
                    active={editor.isActive('bold')}
                    onClick={() => editor.chain().focus().toggleBold().run()}
                    title="加粗 (Ctrl+B)"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </BubbleBtn>
                  <BubbleBtn
                    active={editor.isActive('italic')}
                    onClick={() => editor.chain().focus().toggleItalic().run()}
                    title="斜体 (Ctrl+I)"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </BubbleBtn>
                  <BubbleBtn
                    active={editor.isActive('underline')}
                    onClick={() => editor.chain().focus().toggleUnderline().run()}
                    title="下划线 (Ctrl+U)"
                  >
                    <UnderlineIcon className="w-3.5 h-3.5" />
                  </BubbleBtn>
                  <BubbleBtn
                    active={editor.isActive('strike')}
                    onClick={() => editor.chain().focus().toggleStrike().run()}
                    title="删除线"
                  >
                    <Strikethrough className="w-3.5 h-3.5" />
                  </BubbleBtn>
                  <BubbleBtn
                    active={editor.isActive('highlight')}
                    onClick={() => editor.chain().focus().toggleHighlight().run()}
                    title="高亮 (==文本==)"
                  >
                    <Highlighter className="w-3.5 h-3.5" />
                  </BubbleBtn>
                  <BubbleBtn
                    active={editor.isActive('code')}
                    onClick={() => editor.chain().focus().toggleCode().run()}
                    title="行内代码"
                  >
                    <Code className="w-3.5 h-3.5" />
                  </BubbleBtn>
                  <span className="w-px h-4 bg-[var(--paper-border)] mx-0.5" />
                  <BubbleBtn
                    active={false}
                    onClick={() => {
                      const selectedText = editor.state.doc.textBetween(
                        editor.state.selection.from,
                        editor.state.selection.to,
                        ''
                      );
                      editor
                        .chain()
                        .focus()
                        .insertContent({ type: 'mathInline', attrs: { latex: selectedText.trim() || 'x^2' } })
                        .run();
                    }}
                    title="转为行内公式"
                  >
                    <Sigma className="w-3.5 h-3.5" />
                  </BubbleBtn>
                  <BubbleBtn
                    active={editor.isActive('link')}
                    onClick={() => {
                      const prevHref = editor.getAttributes('link').href || '';
                      setLinkUrl(prevHref);
                      setLinkPopoverOpen(true);
                    }}
                    title="插入链接"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </BubbleBtn>
                  <span className="w-px h-4 bg-[var(--paper-border)] mx-0.5" />
                  <button
                    type="button"
                    onClick={() => {
                      const { from, to } = editor.state.selection;
                      const overlappingIds = getOverlappingAnnotationIds(from, to, editor);
                      const existingId = overlappingIds[0] || null;
                      const existing = existingId ? annotations.find((a) => a.id === existingId) : null;
                      if (existing) {
                        setEditingAnnotationId(existing.id);
                        setAnnotateColor(existing.color);
                        setAnnotateComment(existing.comment);
                      } else {
                        setEditingAnnotationId(existingId);
                        setAnnotateComment('');
                      }
                      setAnnotateOpen(true);
                      setLinkPopoverOpen(false);
                    }}
                    title="添加或编辑高亮批注"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] font-ui font-medium text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors whitespace-nowrap"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    批注
                  </button>
                  {onAskAiWithSelection && (
                    <button
                      type="button"
                      onClick={() => {
                        const { from, to } = editor.state.selection;
                        const text = editor.state.doc.textBetween(from, to, '\n').trim();
                        if (text) onAskAiWithSelection(text, { from, to });
                      }}
                      title="发送选中文本给知页 AI"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] font-ui font-medium text-[var(--paper-accent)] hover:bg-[var(--paper-accent-soft)] transition-colors whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      问 AI
                    </button>
                  )}
                </>
              )}
            </BubbleMenu>
          )}

          {/* Contextual Table Action Strip */}
          {editor && inTable && (
            <div className="no-print sticky top-3 z-20 mb-3 flex justify-center pointer-events-none">
              <div className="pointer-events-auto inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)]/95 backdrop-blur-sm shadow-sm text-xs font-ui">
                <button
                  type="button"
                  onClick={() => editor.chain().focus().addRowAfter().run()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink-secondary)] whitespace-nowrap"
                >
                  <Rows className="w-3.5 h-3.5" />
                  加行
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().addColumnAfter().run()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink-secondary)] whitespace-nowrap"
                >
                  <Columns className="w-3.5 h-3.5" />
                  加列
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().deleteRow().run()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink-secondary)] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 rotate-45" />
                  删行
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().deleteColumn().run()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink-secondary)] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 rotate-45" />
                  删列
                </button>
                <span className="w-px h-3.5 bg-[var(--paper-border)] mx-0.5" />
                <button
                  type="button"
                  onClick={() => editor.chain().focus().deleteTable().run()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-danger-soft)] text-[var(--paper-danger)] whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  删除表格
                </button>
              </div>
            </div>
          )}

          <EditorDocPathContext.Provider value={documentPath || null}>
            <EditorContent editor={editor} />
          </EditorDocPathContext.Provider>

          {editor && (
            <BlockHandleMenu
              editor={editor}
              block={hoveredBlock}
              menuOpen={blockMenuOpen}
              onMenuOpenChange={setBlockMenuOpen}
              onHandleMouseEnter={cancelHideHandle}
              onHandleMouseLeave={scheduleHideHandle}
              onPickImage={() => fileInputRef.current?.click()}
            />
          )}

          {editor && (
            <SlashCommandMenu
              open={slashState.open}
              query={slashState.query}
              position={slashState.position}
              editor={editor}
              onSelect={handleSlashSelect}
              onClose={() => setSlashState((prev) => ({ ...prev, open: false }))}
            />
          )}
        </div>
      )}
    </div>
  );
});

function BubbleBtn({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded-md transition-colors ${
        active
          ? 'bg-[var(--paper-accent-soft)] text-[var(--paper-accent)]'
          : 'text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)]'
      }`}
    >
      {children}
    </button>
  );
}
