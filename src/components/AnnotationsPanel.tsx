import { useEffect, useRef, useState } from 'react';
import {
  X,
  Check,
  RotateCcw,
  Trash2,
  Sparkles,
  Highlighter,
  CornerDownLeft,
  Eye,
  ArrowLeft,
  Pencil,
} from 'lucide-react';
import { AnnotationColor, DocumentAnnotation } from '../types';
import { formatRelativeTime } from '../lib/metrics';
import { AnnotationMarkdown } from './AnnotationMarkdown';

export const ANNOTATION_COLORS: { id: AnnotationColor; label: string; dot: string; bg: string }[] = [
  { id: 'amber', label: '暖黄', dot: '#d6a93a', bg: 'bg-[#f6e7b4]/55 dark:bg-[#d6a93a]/20' },
  { id: 'sage', label: '青竹', dot: '#6b9e67', bg: 'bg-[#dcead9]/65 dark:bg-[#6b9e67]/20' },
  { id: 'sky', label: '霁蓝', dot: '#5483b0', bg: 'bg-[#dbe8f4]/65 dark:bg-[#5483b0]/20' },
  { id: 'rose', label: '暮粉', dot: '#c26e78', bg: 'bg-[#f4dde0]/65 dark:bg-[#c26e78]/20' },
];

interface AnnotationsPanelProps {
  open: boolean;
  annotations: DocumentAnnotation[];
  activeAnnotationId: string | null;
  onSelect: (id: string) => void;
  onUpdate: (id: string, patch: Partial<Pick<DocumentAnnotation, 'comment' | 'color' | 'resolved'>>) => void;
  onDelete: (id: string) => void;
  onAskAi: (annotation: DocumentAnnotation) => void;
  onClose: () => void;
}

export function AnnotationsPanel({
  open,
  annotations,
  activeAnnotationId,
  onSelect,
  onUpdate,
  onDelete,
  onAskAi,
  onClose,
}: AnnotationsPanelProps) {
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [viewingId, setViewingId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const prevActiveIdRef = useRef<string | null>(activeAnnotationId);

  const viewedItem = viewingId ? annotations.find((a) => a.id === viewingId) ?? null : null;

  // Clear viewingId if the viewed annotation was deleted or no longer exists in this document
  useEffect(() => {
    if (viewingId && !annotations.some((a) => a.id === viewingId)) {
      setViewingId(null);
      if (editingId === viewingId) setEditingId(null);
    }
  }, [annotations, viewingId, editingId]);

  // Reset detail/edit state when the panel closes so reopening never shows a stale annotation
  useEffect(() => {
    if (!open) {
      setViewingId(null);
      setEditingId(null);
    }
  }, [open]);

  // If user clicks a different highlight mark in the editor while viewing a detail, switch detail to it
  useEffect(() => {
    const prev = prevActiveIdRef.current;
    prevActiveIdRef.current = activeAnnotationId;
    if (!open || !viewingId || !activeAnnotationId || activeAnnotationId === prev) return;
    if (activeAnnotationId !== viewingId && annotations.some((a) => a.id === activeAnnotationId)) {
      setViewingId(activeAnnotationId);
      setEditingId(null);
    }
  }, [open, activeAnnotationId, viewingId, annotations]);

  // Ensure clicking a highlight mark always reveals its card even if filter hides it
  useEffect(() => {
    if (!open || !activeAnnotationId || viewingId) return;
    const target = annotations.find((a) => a.id === activeAnnotationId);
    if (!target) return;

    if (filter === 'open' && target.resolved) {
      setFilter('all');
    } else if (filter === 'resolved' && !target.resolved) {
      setFilter('all');
    }

    const raf = window.requestAnimationFrame(() => {
      const cardEl = listRef.current?.querySelector(
        `[data-annotation-card-id="${CSS.escape ? CSS.escape(activeAnnotationId) : activeAnnotationId}"]`
      );
      if (cardEl instanceof HTMLElement) {
        cardEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, activeAnnotationId, annotations, filter, viewingId]);

  if (!open) return null;

  const openCount = annotations.filter((a) => !a.resolved).length;
  const resolvedCount = annotations.filter((a) => a.resolved).length;

  const filtered = annotations.filter((a) => {
    if (filter === 'open') return !a.resolved;
    if (filter === 'resolved') return a.resolved;
    return true;
  });

  const startEdit = (item: DocumentAnnotation) => {
    setEditingId(item.id);
    setDraft(item.comment);
  };

  const commitEdit = (id: string) => {
    onUpdate(id, { comment: draft.trim() });
    setEditingId(null);
  };

  const handleOpenDetail = (item: DocumentAnnotation) => {
    onSelect(item.id);
    setEditingId(null);
    setViewingId(item.id);
  };

  const handleBackToList = () => {
    setViewingId(null);
    setEditingId(null);
  };

  if (viewedItem) {
    const colorMeta = ANNOTATION_COLORS.find((c) => c.id === viewedItem.color) || ANNOTATION_COLORS[0];
    const isEditing = editingId === viewedItem.id;

    return (
      <aside className="no-print w-[340px] max-w-[90vw] shrink-0 h-full flex flex-col border-l border-[var(--paper-border)] bg-[var(--paper-elevated)] font-ui select-none">
        {/* Detail Header */}
        <div className="h-[52px] shrink-0 px-3 flex items-center justify-between border-b border-[var(--paper-border)]">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[13px] font-medium text-[var(--paper-ink-secondary)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            返回列表
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
            title="关闭批注栏"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Detail Body */}
        <div
          data-annotation-detail-id={viewedItem.id}
          className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4 select-text"
        >
          {/* Color picker & status */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {ANNOTATION_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onUpdate(viewedItem.id, { color: c.id })}
                  title={`切换为${c.label}高亮`}
                  style={{ backgroundColor: c.dot }}
                  className={`w-3.5 h-3.5 rounded-full transition-transform ${
                    viewedItem.color === c.id
                      ? 'ring-2 ring-offset-1 ring-[var(--paper-ink)]/40 scale-110'
                      : 'opacity-45 hover:opacity-85'
                  }`}
                />
              ))}
            </div>
            <span className="text-[11.5px] text-[var(--paper-ink-muted)] tabular-nums">
              {viewedItem.resolved ? '已解决 · ' : ''}
              {formatRelativeTime(viewedItem.updatedAt)}
            </span>
          </div>

          {/* Full Highlighted Quote */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[var(--paper-ink-muted)] tracking-wide">
              原文摘录
            </div>
            <div
              className={`text-[12.5px] leading-relaxed text-[var(--paper-ink-secondary)] px-3 py-2.5 rounded-md whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${colorMeta.bg}`}
            >
              “{viewedItem.quote}”
            </div>
          </div>

          {/* Full Comment Body */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--paper-ink-muted)] tracking-wide">
                批注内容
              </span>
              {!isEditing && (
                <button
                  type="button"
                  onClick={() => startEdit(viewedItem)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
                >
                  <Pencil className="w-3 h-3" />
                  编辑
                </button>
              )}
            </div>

            {isEditing ? (
              <div className="space-y-2">
                <textarea
                  autoFocus
                  rows={8}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      commitEdit(viewedItem.id);
                    } else if (e.key === 'Escape') {
                      setEditingId(null);
                    }
                  }}
                  placeholder="输入批注想法（支持 Markdown、代码块、Mermaid 图表）..."
                  className="w-full min-h-[200px] max-h-[55vh] resize-y rounded-md border border-[var(--paper-accent)] bg-[var(--paper-bg)] px-3 py-2 text-[13px] leading-relaxed text-[var(--paper-ink)] outline-none font-mono-code"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="px-2.5 py-1 text-[12px] rounded text-[var(--paper-ink-muted)] hover:bg-[var(--paper-hover)]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => commitEdit(viewedItem.id)}
                    className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium rounded bg-[var(--paper-accent)] text-[var(--paper-accent-ink)]"
                  >
                    <CornerDownLeft className="w-3 h-3" />
                    保存
                  </button>
                </div>
              </div>
            ) : (
              <div
                onClick={() => startEdit(viewedItem)}
                className={`rounded-md border border-[var(--paper-border)]/70 bg-[var(--paper-bg)]/55 px-3 py-2.5 hover:border-[var(--paper-border-strong)] transition-colors cursor-text ${
                  viewedItem.comment ? 'text-[var(--paper-ink)]' : 'text-[var(--paper-ink-muted)] italic text-[13px]'
                }`}
                title="点击编辑批注内容（支持 Markdown / 代码块 / Mermaid 图表）"
              >
                {viewedItem.comment ? (
                  <AnnotationMarkdown content={viewedItem.comment} />
                ) : (
                  '仅高亮标记，点击添加批注文字...'
                )}
              </div>
            )}
          </div>
        </div>

        {/* Detail Footer */}
        <div className="shrink-0 px-4 py-2.5 border-t border-[var(--paper-border)] flex items-center justify-between text-[12px] text-[var(--paper-ink-muted)]">
          <button
            type="button"
            onClick={() => onAskAi(viewedItem)}
            className="inline-flex items-center gap-1 text-[var(--paper-accent)] hover:opacity-80 transition-opacity font-medium whitespace-nowrap"
            title="将原文与批注发送给知页 AI"
          >
            <Sparkles className="w-3.5 h-3.5" />
            问 AI
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onUpdate(viewedItem.id, { resolved: !viewedItem.resolved })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors whitespace-nowrap"
              title={viewedItem.resolved ? '重新打开' : '标记为已解决'}
            >
              {viewedItem.resolved ? <RotateCcw className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
              {viewedItem.resolved ? '重开' : '解决'}
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(viewedItem.id);
                setViewingId(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-danger-soft)] hover:text-[var(--paper-danger)] transition-colors whitespace-nowrap"
              title="删除批注并移除高亮"
            >
              <Trash2 className="w-3.5 h-3.5" />
              删除
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside className="no-print w-[340px] max-w-[90vw] shrink-0 h-full flex flex-col border-l border-[var(--paper-border)] bg-[var(--paper-elevated)] font-ui select-none">
      {/* Header */}
      <div className="h-[52px] shrink-0 px-4 flex items-center justify-between border-b border-[var(--paper-border)]">
        <div className="flex items-center gap-2 min-w-0">
          <Highlighter className="w-4 h-4 text-[var(--paper-accent)] shrink-0" />
          <span className="text-[14px] font-semibold text-[var(--paper-ink)] whitespace-nowrap">高亮批注</span>
          <span className="text-xs font-mono-code text-[var(--paper-ink-muted)] tabular-nums">
            {openCount} 待处理
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-md text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
          title="关闭批注栏"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Filter Segmented Bar */}
      <div className="px-4 py-2.5 border-b border-[var(--paper-border)]/70">
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[var(--paper-sidebar)]">
          {([
            { id: 'all', label: `全部 ${annotations.length}` },
            { id: 'open', label: `未解决 ${openCount}` },
            { id: 'resolved', label: `已解决 ${resolvedCount}` },
          ] as { id: 'all' | 'open' | 'resolved'; label: string }[]).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`py-1 text-[11.5px] rounded-md transition-colors whitespace-nowrap tabular-nums ${
                filter === tab.id
                  ? 'bg-[var(--paper-elevated)] text-[var(--paper-ink)] font-medium shadow-xs'
                  : 'text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div ref={listRef} className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 select-text">
        {filtered.length === 0 ? (
          <div className="px-4 py-14 text-center space-y-2">
            <Highlighter className="w-6 h-6 mx-auto text-[var(--paper-ink-muted)] opacity-45" />
            <p className="text-[13px] font-medium text-[var(--paper-ink-secondary)]">
              {annotations.length === 0 ? '暂无高亮批注' : '当前筛选下没有批注'}
            </p>
            <p className="text-xs text-[var(--paper-ink-muted)] leading-relaxed">
              选中正文任意文字，在浮动工具栏点击「批注」即可像 PDF 一样高亮并添加笔记。
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const colorMeta = ANNOTATION_COLORS.find((c) => c.id === item.color) || ANNOTATION_COLORS[0];
            const isActive = item.id === activeAnnotationId;
            const isEditing = item.id === editingId;

            return (
              <div
                key={item.id}
                data-annotation-card-id={item.id}
                onClick={() => onSelect(item.id)}
                className={`min-w-0 overflow-hidden rounded-lg border p-3 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[var(--paper-accent)] bg-[var(--paper-bg)]'
                    : 'border-[var(--paper-border)] bg-[var(--paper-bg)]/55 hover:border-[var(--paper-border-strong)] hover:bg-[var(--paper-bg)]'
                } ${item.resolved ? 'opacity-72' : ''}`}
              >
                {/* Color picker & timestamp */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {ANNOTATION_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onUpdate(item.id, { color: c.id })}
                        title={`切换为${c.label}高亮`}
                        style={{ backgroundColor: c.dot }}
                        className={`w-3 h-3 rounded-full transition-transform ${
                          item.color === c.id ? 'ring-2 ring-offset-1 ring-[var(--paper-ink)]/40 scale-110' : 'opacity-45 hover:opacity-85'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] text-[var(--paper-ink-muted)] tabular-nums">
                    {item.resolved ? '已解决 · ' : ''}
                    {formatRelativeTime(item.updatedAt)}
                  </span>
                </div>

                {/* Highlighted Quote Preview */}
                <div
                  className={`text-[12px] leading-relaxed text-[var(--paper-ink-secondary)] px-2.5 py-1.5 rounded-md mb-2 line-clamp-3 break-words [overflow-wrap:anywhere] ${colorMeta.bg}`}
                >
                  “{item.quote}”
                </div>

                {/* Comment Body / Inline Editor */}
                {isEditing ? (
                  <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                    <textarea
                      autoFocus
                      rows={3}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          e.preventDefault();
                          commitEdit(item.id);
                        } else if (e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      placeholder="输入批注想法（支持 Markdown / 代码 / Mermaid）..."
                      className="w-full min-h-[84px] max-h-[240px] resize-y rounded-md border border-[var(--paper-accent)] bg-[var(--paper-elevated)] px-2.5 py-1.5 text-[12.5px] leading-relaxed text-[var(--paper-ink)] outline-none"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2 py-1 text-[11px] rounded text-[var(--paper-ink-muted)] hover:bg-[var(--paper-hover)]"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => commitEdit(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[var(--paper-accent)] text-[var(--paper-accent-ink)]"
                      >
                        <CornerDownLeft className="w-3 h-3" />
                        保存
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    data-annotation-comment-scroll={item.id}
                    className="max-h-[108px] pr-1.5 ann-comment-scroll"
                  >
                    <div
                      onClick={(e) => {
                        const target = e.target as HTMLElement;
                        if (target.closest('a, button, input, pre, .inkpaper-mermaid')) return;
                        e.stopPropagation();
                        startEdit(item);
                      }}
                      className={`rounded px-1 -mx-1 py-0.5 hover:bg-[var(--paper-hover)]/60 transition-colors cursor-text ${
                        item.comment ? 'text-[var(--paper-ink)]' : 'text-[var(--paper-ink-muted)] italic text-[12.5px]'
                      }`}
                      title="点击编辑批注内容（支持 Markdown）"
                    >
                      {item.comment ? (
                        <AnnotationMarkdown content={item.comment} compact />
                      ) : (
                        '仅高亮标记，点击添加批注文字...'
                      )}
                    </div>
                  </div>
                )}

                {/* Action strip */}
                <div
                  className="mt-2.5 pt-2 border-t border-[var(--paper-border)]/70 flex items-center justify-between gap-2 text-[11px] text-[var(--paper-ink-muted)]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onAskAi(item)}
                    className="inline-flex items-center gap-1 text-[var(--paper-accent)] hover:opacity-80 transition-opacity font-medium whitespace-nowrap"
                    title="将原文与批注发送给知页 AI"
                  >
                    <Sparkles className="w-3 h-3" />
                    问 AI
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(item)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors whitespace-nowrap"
                      title="在批注区域展开查看完整内容"
                    >
                      <Eye className="w-3 h-3" />
                      查看
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className="p-1 rounded hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors"
                      title="编辑批注"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdate(item.id, { resolved: !item.resolved })}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors whitespace-nowrap"
                      title={item.resolved ? '重新打开' : '标记为已解决'}
                    >
                      {item.resolved ? <RotateCcw className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                      {item.resolved ? '重开' : '解决'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      className="p-1 rounded hover:bg-[var(--paper-danger-soft)] hover:text-[var(--paper-danger)] transition-colors"
                      title="删除批注并移除高亮"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
