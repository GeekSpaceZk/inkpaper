import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Editor } from '@tiptap/core';
import {
  Plus,
  GripVertical,
  Image as ImageIcon,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Code2,
  Table as TableIcon,
  Minus,
  GitBranch,
  Sigma,
} from 'lucide-react';

export type BlockKind =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'blockquote'
  | 'codeBlock'
  | 'table'
  | 'image'
  | 'horizontalRule'
  | 'mermaidBlock'
  | 'mathBlock';

export interface HoveredBlockInfo {
  kind: BlockKind;
  pos: number;
  nodeSize: number;
  isEmpty: boolean;
  /** Top offset relative to the scroll content wrapper */
  top: number;
  /** Left anchor (right edge of the handle) relative to the scroll content wrapper */
  anchorLeft: number;
  /** Viewport rect for smart menu placement */
  viewportTop: number;
  viewportLeft: number;
}

interface BlockOption {
  id: BlockKind;
  label: string;
  renderIcon: (className?: string) => React.ReactNode;
  isInsertOnly?: boolean;
}

function HeadingGlyph({ level, className = '' }: { level: number; className?: string }) {
  return (
    <span
      className={`inline-flex items-baseline justify-center font-ui font-semibold leading-none select-none tracking-tight ${className}`}
    >
      <span className="text-[13px]">H</span>
      <span className="text-[9.5px] ml-[0.5px] font-bold">{level}</span>
    </span>
  );
}

function TextGlyph({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center justify-center font-ui font-medium text-[14px] leading-none select-none ${className}`}
    >
      T
    </span>
  );
}

export const BLOCK_OPTIONS: BlockOption[] = [
  {
    id: 'paragraph',
    label: '文本',
    renderIcon: (cls) => <TextGlyph className={cls} />,
  },
  {
    id: 'image',
    label: '图片',
    isInsertOnly: true,
    renderIcon: (cls) => <ImageIcon className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
  {
    id: 'h1',
    label: '标题 1',
    renderIcon: (cls) => <HeadingGlyph level={1} className={cls} />,
  },
  {
    id: 'h2',
    label: '标题 2',
    renderIcon: (cls) => <HeadingGlyph level={2} className={cls} />,
  },
  {
    id: 'h3',
    label: '标题 3',
    renderIcon: (cls) => <HeadingGlyph level={3} className={cls} />,
  },
  {
    id: 'h4',
    label: '标题 4',
    renderIcon: (cls) => <HeadingGlyph level={4} className={cls} />,
  },
  {
    id: 'h5',
    label: '标题 5',
    renderIcon: (cls) => <HeadingGlyph level={5} className={cls} />,
  },
  {
    id: 'h6',
    label: '标题 6',
    renderIcon: (cls) => <HeadingGlyph level={6} className={cls} />,
  },
  {
    id: 'bulletList',
    label: '无序列表',
    renderIcon: (cls) => <List className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
  {
    id: 'orderedList',
    label: '有序列表',
    renderIcon: (cls) => <ListOrdered className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
  {
    id: 'taskList',
    label: '待办清单',
    renderIcon: (cls) => <CheckSquare className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
  {
    id: 'blockquote',
    label: '引用块',
    renderIcon: (cls) => <Quote className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
  {
    id: 'codeBlock',
    label: '代码块',
    renderIcon: (cls) => <Code2 className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
  {
    id: 'table',
    label: '表格',
    isInsertOnly: true,
    renderIcon: (cls) => <TableIcon className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
  {
    id: 'horizontalRule',
    label: '分割线',
    isInsertOnly: true,
    renderIcon: (cls) => <Minus className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
  {
    id: 'mermaidBlock',
    label: 'Mermaid 图表',
    isInsertOnly: true,
    renderIcon: (cls) => <GitBranch className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
  {
    id: 'mathBlock',
    label: '数学公式',
    isInsertOnly: true,
    renderIcon: (cls) => <Sigma className={`w-[15px] h-[15px] ${cls || ''}`} strokeWidth={1.75} />,
  },
];

const OPTION_MAP = new Map<BlockKind, BlockOption>(BLOCK_OPTIONS.map((o) => [o.id, o]));

export function getBlockKindFromNode(nodeName: string, attrs?: Record<string, unknown>): BlockKind {
  switch (nodeName) {
    case 'heading': {
      const level = Number(attrs?.level) || 1;
      const clamped = Math.min(6, Math.max(1, level));
      return `h${clamped}` as BlockKind;
    }
    case 'bulletList':
      return 'bulletList';
    case 'orderedList':
      return 'orderedList';
    case 'taskList':
      return 'taskList';
    case 'blockquote':
      return 'blockquote';
    case 'codeBlock':
      return 'codeBlock';
    case 'table':
      return 'table';
    case 'image':
      return 'image';
    case 'horizontalRule':
      return 'horizontalRule';
    case 'mermaidBlock':
      return 'mermaidBlock';
    case 'mathBlock':
      return 'mathBlock';
    default:
      return 'paragraph';
  }
}

function applyBlockSelection(
  editor: Editor,
  target: HoveredBlockInfo,
  kind: BlockKind,
  onPickImage: () => void
) {
  const { pos, nodeSize, isEmpty } = target;
  const docSize = editor.state.doc.content.size;
  const safePos = Math.min(Math.max(0, pos), docSize);
  const safeEnd = Math.min(Math.max(safePos, pos + nodeSize), docSize);
  const innerPos = Math.min(safePos + 1, docSize);

  if (kind === 'image') {
    if (isEmpty && target.kind === 'paragraph') {
      editor.chain().focus().setTextSelection(innerPos).run();
    } else {
      editor.chain().focus().setTextSelection(safeEnd).run();
    }
    onPickImage();
    return;
  }

  if (kind === 'table') {
    const tableNode = {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [0, 1, 2].map(() => ({
            type: 'tableHeader',
            content: [{ type: 'paragraph' }],
          })),
        },
        {
          type: 'tableRow',
          content: [0, 1, 2].map(() => ({
            type: 'tableCell',
            content: [{ type: 'paragraph' }],
          })),
        },
        {
          type: 'tableRow',
          content: [0, 1, 2].map(() => ({
            type: 'tableCell',
            content: [{ type: 'paragraph' }],
          })),
        },
      ],
    };
    if (isEmpty && target.kind === 'paragraph') {
      editor.chain().focus().insertContentAt({ from: safePos, to: safeEnd }, tableNode).run();
    } else {
      editor.chain().focus().insertContentAt(safeEnd, tableNode).run();
    }
    return;
  }

  if (kind === 'horizontalRule') {
    if (isEmpty && target.kind === 'paragraph') {
      editor
        .chain()
        .focus()
        .insertContentAt({ from: safePos, to: safeEnd }, { type: 'horizontalRule' })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .insertContentAt(safeEnd, { type: 'horizontalRule' })
        .run();
    }
    return;
  }

  if (kind === 'mermaidBlock') {
    const mermaidNode = {
      type: 'mermaidBlock',
      attrs: { code: 'flowchart LR\n  A[起草] --> B[润色] --> C[发布]' },
    };
    if (isEmpty && target.kind === 'paragraph') {
      editor.chain().focus().insertContentAt({ from: safePos, to: safeEnd }, mermaidNode).run();
    } else {
      editor.chain().focus().insertContentAt(safeEnd, mermaidNode).run();
    }
    return;
  }

  if (kind === 'mathBlock') {
    const mathNode = {
      type: 'mathBlock',
      attrs: { latex: '' },
    };
    if (isEmpty && target.kind === 'paragraph') {
      editor.chain().focus().insertContentAt({ from: safePos, to: safeEnd }, mathNode).run();
    } else {
      editor.chain().focus().insertContentAt(safeEnd, mathNode).run();
    }
    return;
  }

  // Convertible block types (paragraph, headings, lists, blockquote, codeBlock)
  const isAtomicTarget =
    target.kind === 'image' ||
    target.kind === 'table' ||
    target.kind === 'horizontalRule' ||
    target.kind === 'mermaidBlock' ||
    target.kind === 'mathBlock';

  if (isAtomicTarget) {
    // Insert a new block of the requested type right after the atomic block
    if (kind === 'paragraph') {
      editor.chain().focus().insertContentAt(safeEnd, { type: 'paragraph' }).run();
    } else if (kind.startsWith('h')) {
      const level = Number(kind[1]) as 1 | 2 | 3 | 4 | 5 | 6;
      editor
        .chain()
        .focus()
        .insertContentAt(safeEnd, { type: 'heading', attrs: { level } })
        .run();
    } else if (kind === 'codeBlock') {
      editor.chain().focus().insertContentAt(safeEnd, { type: 'codeBlock' }).run();
    } else if (kind === 'blockquote') {
      editor
        .chain()
        .focus()
        .insertContentAt(safeEnd, { type: 'blockquote', content: [{ type: 'paragraph' }] })
        .run();
    } else if (kind === 'bulletList') {
      editor
        .chain()
        .focus()
        .insertContentAt(safeEnd, {
          type: 'bulletList',
          content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }],
        })
        .run();
    } else if (kind === 'orderedList') {
      editor
        .chain()
        .focus()
        .insertContentAt(safeEnd, {
          type: 'orderedList',
          content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }],
        })
        .run();
    } else if (kind === 'taskList') {
      editor
        .chain()
        .focus()
        .insertContentAt(safeEnd, {
          type: 'taskList',
          content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph' }] }],
        })
        .run();
    }
    return;
  }

  const chain = editor.chain().focus().setTextSelection(innerPos);
  switch (kind) {
    case 'paragraph':
      if (target.kind === 'bulletList') {
        chain.toggleBulletList().run();
      } else if (target.kind === 'orderedList') {
        chain.toggleOrderedList().run();
      } else if (target.kind === 'taskList') {
        chain.toggleTaskList().run();
      } else if (target.kind === 'blockquote') {
        chain.toggleBlockquote().run();
      } else {
        chain.setParagraph().run();
      }
      break;
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = Number(kind[1]) as 1 | 2 | 3 | 4 | 5 | 6;
      chain.setHeading({ level }).run();
      break;
    }
    case 'bulletList':
      chain.toggleBulletList().run();
      break;
    case 'orderedList':
      chain.toggleOrderedList().run();
      break;
    case 'taskList':
      chain.toggleTaskList().run();
      break;
    case 'blockquote':
      chain.toggleBlockquote().run();
      break;
    case 'codeBlock':
      chain.toggleCodeBlock().run();
      break;
  }
}

interface BlockHandleMenuProps {
  editor: Editor;
  block: HoveredBlockInfo | null;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onHandleMouseEnter: () => void;
  onHandleMouseLeave: () => void;
  onPickImage: () => void;
}

export function BlockHandleMenu({
  editor,
  block,
  menuOpen,
  onMenuOpenChange,
  onHandleMouseEnter,
  onHandleMouseLeave,
  onPickImage,
}: BlockHandleMenuProps) {
  const handleRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [dragIndicator, setDragIndicator] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  const startBlockDrag = (e: React.MouseEvent, sourceBlock: HoveredBlockInfo) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onMenuOpenChange(false);

    const proseEl = editor.view.dom as HTMLElement | null;
    if (!proseEl) return;

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';

    const sourcePos = sourceBlock.pos;
    const sourceEnd = sourceBlock.pos + sourceBlock.nodeSize;
    let targetInsertPos: number | null = null;
    let moved = false;
    const startY = e.clientY;

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (Math.abs(moveEvent.clientY - startY) > 4) {
        moved = true;
      }
      if (!moved) return;

      const clientY = moveEvent.clientY;
      const proseRect = proseEl.getBoundingClientRect();

      interface Candidate {
        pos: number;
        end: number;
        rect: DOMRect;
      }
      const candidates: Candidate[] = [];
      editor.state.doc.forEach((node, offset) => {
        const dom = editor.view.nodeDOM(offset);
        if (!(dom instanceof HTMLElement)) return;
        const rect = dom.getBoundingClientRect();
        if (rect.height === 0 && rect.width === 0) return;
        candidates.push({ pos: offset, end: offset + node.nodeSize, rect });
      });

      if (candidates.length === 0) return;

      let chosen: { insertPos: number; lineTop: number } | null = null;
      for (const c of candidates) {
        const midY = c.rect.top + c.rect.height / 2;
        if (clientY <= midY) {
          chosen = { insertPos: c.pos, lineTop: c.rect.top - 2 };
          break;
        }
      }
      if (!chosen) {
        const last = candidates[candidates.length - 1];
        chosen = { insertPos: last.end, lineTop: last.rect.bottom + 2 };
      }

      // Dropping directly before or after the source block is a no-op
      if (chosen.insertPos === sourcePos || chosen.insertPos === sourceEnd) {
        targetInsertPos = null;
        setDragIndicator(null);
        return;
      }

      targetInsertPos = chosen.insertPos;
      setDragIndicator({
        top: chosen.lineTop,
        left: proseRect.left,
        width: proseRect.width,
      });
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      setDragIndicator(null);
      dragCleanupRef.current = null;
    };

    const onMouseUp = () => {
      const insertPos = targetInsertPos;
      cleanup();

      if (!moved || insertPos === null) return;

      const { state, view } = editor;
      const nodeToMove = state.doc.nodeAt(sourcePos);
      if (!nodeToMove) return;

      try {
        const tr = state.tr;
        tr.delete(sourcePos, sourcePos + nodeToMove.nodeSize);
        const mappedPos = tr.mapping.map(insertPos);
        const clampedPos = Math.max(0, Math.min(mappedPos, tr.doc.content.size));
        tr.insert(clampedPos, nodeToMove);
        view.dispatch(tr.scrollIntoView());
      } catch {
        // Ignore invalid transient positions
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const computeMenuPosition = () => {
    const anchorEl = handleRef.current;
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const menuWidth = 228;
    const maxMenuHeight = Math.min(440, window.innerHeight - 24);
    const spaceBelow = window.innerHeight - rect.bottom - 12;

    let top = rect.bottom + 6;
    if (spaceBelow < 260 && rect.top > spaceBelow) {
      top = Math.max(12, rect.top - maxMenuHeight - 6);
    } else if (top + maxMenuHeight > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - maxMenuHeight - 12);
    }

    let left = rect.left;
    if (left + menuWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - menuWidth - 12);
    }
    if (left < 12) left = 12;

    setMenuPos({ top, left });
  };

  useLayoutEffect(() => {
    if (!menuOpen) return;
    computeMenuPosition();
  }, [menuOpen, block?.pos, block?.top]);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        menuRef.current?.contains(target) ||
        handleRef.current?.contains(target)
      ) {
        return;
      }
      onMenuOpenChange(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onMenuOpenChange(false);
      }
    };

    const handleResizeOrScroll = () => {
      onMenuOpenChange(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResizeOrScroll);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResizeOrScroll);
    };
  }, [menuOpen, onMenuOpenChange]);

  if (!block) return null;

  const option = OPTION_MAP.get(block.kind) || BLOCK_OPTIONS[0];
  const leftStyle = Math.max(4, block.anchorLeft);
  const clampedRightAnchor = leftStyle > 54;

  return (
    <>
      {/* Floating handle anchored on the left of the hovered block */}
      <div
        ref={handleRef}
        className="no-print absolute z-30 flex items-center select-none transition-opacity duration-150"
        style={{
          top: `${block.top}px`,
          left: clampedRightAnchor ? `${block.anchorLeft}px` : '4px',
          transform: clampedRightAnchor ? 'translate(-100%, -50%)' : 'translate(0, -50%)',
        }}
        onMouseEnter={onHandleMouseEnter}
        onMouseLeave={onHandleMouseLeave}
      >
        {block.isEmpty && block.kind === 'paragraph' ? (
          <button
            type="button"
            title="插入内容块"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              onMenuOpenChange(!menuOpen);
            }}
            className={`flex items-center justify-center w-[28px] h-[28px] rounded-[7px] border bg-[var(--paper-elevated)] text-[var(--paper-ink-secondary)] shadow-[0_1px_4px_rgba(0,0,0,0.06)] transition-all duration-150 ${
              menuOpen
                ? 'border-[var(--paper-border-strong)] bg-[var(--paper-hover)] text-[var(--paper-ink)]'
                : 'border-[var(--paper-border)] hover:border-[var(--paper-border-strong)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)]'
            }`}
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
          </button>
        ) : (
          <div
            role="button"
            tabIndex={-1}
            title={`当前：${option.label}（按住拖拽调整位置）`}
            onMouseDown={(e) => startBlockDrag(e, block)}
            className="inline-flex items-center gap-0.5 h-[28px] px-1.5 rounded-[7px] border border-[var(--paper-border)] bg-[var(--paper-elevated)] text-[var(--paper-ink-secondary)] shadow-[0_1px_4px_rgba(0,0,0,0.06)] hover:border-[var(--paper-border-strong)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-all duration-150 cursor-grab active:cursor-grabbing"
          >
            <span className="inline-flex items-center justify-center min-w-[18px] h-[18px]">
              {option.renderIcon()}
            </span>
            <GripVertical className="w-3.5 h-3.5 opacity-60" strokeWidth={1.8} />
          </div>
        )}
      </div>

      {/* Horizontal drop indicator while dragging a block */}
      {dragIndicator && (
        <div
          aria-hidden="true"
          className="no-print fixed z-50 h-[2px] rounded-full bg-[var(--paper-accent)] pointer-events-none"
          style={{
            top: `${dragIndicator.top}px`,
            left: `${dragIndicator.left}px`,
            width: `${dragIndicator.width}px`,
          }}
        >
          <span className="block -ml-1 -mt-[3px] w-2 h-2 rounded-full bg-[var(--paper-accent)]" />
        </div>
      )}

      {/* Block syntax popover menu — only opens from the + button on empty paragraphs */}
      {menuOpen && block.isEmpty && block.kind === 'paragraph' && (
        <div
          ref={menuRef}
          style={{
            top: `${menuPos.top}px`,
            left: `${menuPos.left}px`,
            maxHeight: `min(440px, calc(100vh - 24px))`,
          }}
          className="no-print fixed z-50 w-[228px] overflow-y-auto rounded-xl border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-[0_8px_28px_rgba(0,0,0,0.12)] font-ui"
          onMouseDown={(e) => {
            // Keep editor focus intact when clicking menu items
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {/* Quick 5-column icon grid */}
          <div className="p-2 grid grid-cols-5 gap-1">
            {BLOCK_OPTIONS.map((item) => {
              const isActive = block.kind === item.id;
              return (
                <button
                  key={`grid-${item.id}`}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    applyBlockSelection(editor, block, item.id, onPickImage);
                    onMenuOpenChange(false);
                  }}
                  className={`flex items-center justify-center h-[34px] rounded-md transition-colors ${
                    isActive
                      ? 'bg-[var(--paper-active)] text-[var(--paper-ink)]'
                      : 'text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)]'
                  }`}
                >
                  {item.renderIcon()}
                </button>
              );
            })}
          </div>

          <div className="h-px bg-[var(--paper-border)] mx-2" />

          {/* Basic blocks vertical list */}
          <div className="px-3 pt-2.5 pb-1 text-[11.5px] font-medium text-[var(--paper-ink-muted)]">
            基础块
          </div>
          <div className="px-1.5 pb-2 space-y-0.5">
            {BLOCK_OPTIONS.map((item) => {
              const isActive = block.kind === item.id;
              return (
                <button
                  key={`list-${item.id}`}
                  type="button"
                  onClick={() => {
                    applyBlockSelection(editor, block, item.id, onPickImage);
                    onMenuOpenChange(false);
                  }}
                  className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left transition-colors ${
                    isActive
                      ? 'bg-[var(--paper-active)] text-[var(--paper-ink)] font-medium'
                      : 'text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]'
                  }`}
                >
                  <span className="inline-flex items-center justify-center w-[20px] h-[20px] shrink-0 text-[var(--paper-ink-secondary)]">
                    {item.renderIcon()}
                  </span>
                  <span className="text-[13.5px] leading-snug truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
