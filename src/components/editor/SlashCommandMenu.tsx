import { useEffect, useState, useRef } from 'react';
import { Editor } from '@tiptap/core';
import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Code2,
  Sigma,
  GitBranch,
  Table as TableIcon,
  Minus,
  ImagePlus,
} from 'lucide-react';

export interface SlashItem {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  icon: typeof Heading1;
  action: (editor: Editor, triggerPickImage: () => void) => void;
}

export const SLASH_ITEMS: SlashItem[] = [
  {
    id: 'h1',
    title: '一级标题',
    description: '文档主标题 · #',
    keywords: ['h1', 'heading', 'title', 'biaoti'],
    icon: Heading1,
    action: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    title: '二级标题',
    description: '章节标题 · ##',
    keywords: ['h2', 'heading', 'section', 'biaoti'],
    icon: Heading2,
    action: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    title: '三级标题',
    description: '小节标题 · ###',
    keywords: ['h3', 'heading', 'sub', 'biaoti'],
    icon: Heading3,
    action: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: 'bullet',
    title: '无序列表',
    description: '要点清单 · -',
    keywords: ['ul', 'list', 'bullet', 'liebiao'],
    icon: List,
    action: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'ordered',
    title: '有序列表',
    description: '编号步骤 · 1.',
    keywords: ['ol', 'ordered', 'number', 'bianhao'],
    icon: ListOrdered,
    action: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'task',
    title: '待办清单',
    description: '可勾选任务 · []',
    keywords: ['todo', 'task', 'checkbox', 'daiban'],
    icon: CheckSquare,
    action: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'quote',
    title: '引用块',
    description: '摘录或旁注 · >',
    keywords: ['quote', 'blockquote', 'yinyong'],
    icon: Quote,
    action: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'code',
    title: '代码块',
    description: '语法高亮代码 · ```',
    keywords: ['code', 'codeblock', 'pre', 'daima'],
    icon: Code2,
    action: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: 'math',
    title: '数学公式块',
    description: 'KaTeX LaTeX 排版 · $$',
    keywords: ['math', 'katex', 'latex', 'formula', 'gongshi'],
    icon: Sigma,
    action: (editor) => editor.chain().focus().insertContent({ type: 'mathBlock', attrs: { latex: '' } }).run(),
  },
  {
    id: 'mermaid',
    title: 'Mermaid 图表',
    description: '流程图、时序图与架构图',
    keywords: ['mermaid', 'diagram', 'chart', 'flow', 'liuchengtu'],
    icon: GitBranch,
    action: (editor) =>
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'mermaidBlock',
          attrs: { code: 'flowchart LR\n  A[起草] --> B[润色] --> C[发布]' },
        })
        .run(),
  },
  {
    id: 'table',
    title: '表格',
    description: '插入 3×3 数据表格',
    keywords: ['table', 'grid', 'biaoge'],
    icon: TableIcon,
    action: (editor) => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    id: 'image',
    title: '插入图片',
    description: '从本地选择或粘贴上传',
    keywords: ['image', 'img', 'photo', 'tupian'],
    icon: ImagePlus,
    action: (_editor, triggerPickImage) => triggerPickImage(),
  },
  {
    id: 'divider',
    title: '分割线',
    description: '章节分隔细线 · ---',
    keywords: ['hr', 'divider', 'line', 'fengexian'],
    icon: Minus,
    action: (editor) => editor.chain().focus().setHorizontalRule().run(),
  },
];

interface SlashCommandMenuProps {
  open: boolean;
  query: string;
  position: { top: number; left: number };
  editor: Editor;
  onSelect: (item: SlashItem) => void;
  onClose: () => void;
}

export function SlashCommandMenu({ open, query, position, onSelect, onClose }: SlashCommandMenuProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = SLASH_ITEMS.filter((item) => {
    if (!normalizedQuery) return true;
    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.description.toLowerCase().includes(normalizedQuery) ||
      item.keywords.some((k) => k.includes(normalizedQuery))
    );
  });

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        e.stopPropagation();
        onSelect(filtered[selectedIndex]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, filtered, selectedIndex, onSelect, onClose]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-index="${selectedIndex}"]`);
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!open) return null;

  return (
    <div
      style={{ top: position.top, left: position.left }}
      className="fixed z-50 w-[264px] max-h-[320px] overflow-y-auto rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-lg p-1.5"
      ref={listRef}
    >
      <div className="px-2.5 py-1.5 text-[11px] font-ui text-[var(--paper-ink-muted)] border-b border-[var(--paper-border)]/70 mb-1">
        插入内容块
      </div>
      {filtered.length === 0 ? (
        <div className="px-3 py-4 text-xs text-center text-[var(--paper-ink-muted)] font-ui">
          未找到匹配的块类型
        </div>
      ) : (
        filtered.map((item, idx) => {
          const Icon = item.icon;
          const active = idx === selectedIndex;
          return (
            <button
              key={item.id}
              type="button"
              data-index={idx}
              onMouseEnter={() => setSelectedIndex(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(item);
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left transition-colors ${
                active
                  ? 'bg-[var(--paper-accent-soft)] text-[var(--paper-accent)]'
                  : 'text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0 opacity-80" />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium font-ui leading-tight truncate">{item.title}</div>
                <div className="text-[11px] text-[var(--paper-ink-muted)] font-ui truncate mt-0.5">
                  {item.description}
                </div>
              </div>
            </button>
          );
        })
      )}
    </div>
  );
}
