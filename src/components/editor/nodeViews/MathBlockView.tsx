import { useState, useEffect, useRef, useMemo } from 'react';
import { NodeViewWrapper, NodeViewProps } from '@tiptap/react';
import katex from 'katex';
import { Trash2, Check, Edit3 } from 'lucide-react';

export function MathBlockView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const latex = (node.attrs.latex as string) || '';
  const [editing, setEditing] = useState(latex === '');
  const [draft, setDraft] = useState(latex);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraft(latex);
  }, [latex]);

  useEffect(() => {
    if (editing) {
      setTimeout(() => textareaRef.current?.focus(), 10);
    }
  }, [editing]);

  const rendered = useMemo(() => {
    if (!draft.trim()) return { html: '', error: '' };
    try {
      const html = katex.renderToString(draft, {
        displayMode: true,
        throwOnError: true,
        strict: false,
      });
      return { html, error: '' };
    } catch (err) {
      return { html: '', error: err instanceof Error ? err.message : 'LaTeX 语法有误' };
    }
  }, [draft]);

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      deleteNode();
      return;
    }
    updateAttributes({ latex: trimmed });
    setEditing(false);
  };

  return (
    <NodeViewWrapper
      className="my-5"
      data-type="math-block"
      data-latex={encodeURIComponent(latex)}
    >
      <div
        className={`inkpaper-node-frame group relative rounded-lg border transition-colors ${
          editing || selected
            ? 'border-[var(--paper-accent)] bg-[var(--paper-elevated)]'
            : 'border-transparent hover:border-[var(--paper-border)] hover:bg-[var(--paper-quote-bg)]'
        }`}
      >
        {editing && (
          <div
            contentEditable={false}
            draggable={false}
            data-node-edit-panel="true"
            data-export-ignore="true"
            onMouseDown={(e) => e.stopPropagation()}
            onDragStart={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className="border-b border-[var(--paper-border)] p-3 bg-[var(--paper-sidebar)] rounded-t-lg"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-[var(--paper-ink-muted)] font-ui">
                LaTeX 数学公式 · Ctrl/⌘ + Enter 完成
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={deleteNode}
                  className="p-1 rounded text-[var(--paper-ink-muted)] hover:text-[var(--paper-danger)] hover:bg-[var(--paper-danger-soft)] transition-colors"
                  title="删除公式块"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={commit}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] hover:bg-[var(--paper-accent-hover)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="w-3 h-3" />
                  完成
                </button>
              </div>
            </div>
            <textarea
              ref={textareaRef}
              value={draft}
              draggable={false}
              onChange={(e) => setDraft(e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              onDragStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  commit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setDraft(latex);
                  setEditing(false);
                }
              }}
              rows={Math.max(2, Math.min(8, draft.split('\n').length + 1))}
              placeholder="\int_{-\infty}^{\infty} e^{-x^2} \, dx = \sqrt{\pi}"
              className="w-full resize-y bg-[var(--paper-bg)] border border-[var(--paper-border)] rounded-md px-3 py-2 font-mono-code text-[13px] leading-relaxed text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
            />
          </div>
        )}

        <div
          contentEditable={false}
          onClick={() => {
            if (!editing) setEditing(true);
          }}
          className="relative py-4 px-5 text-center cursor-pointer overflow-x-auto min-h-[56px] flex items-center justify-center"
        >
          {rendered.error ? (
            <div className="text-xs text-[var(--paper-danger)] bg-[var(--paper-danger-soft)] border border-[var(--paper-danger)]/25 rounded px-3 py-2 text-left font-mono-code">
              {rendered.error}
            </div>
          ) : rendered.html ? (
            <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
          ) : (
            <span className="text-sm text-[var(--paper-ink-muted)] font-ui">点击输入 LaTeX 公式</span>
          )}

          {!editing && (
            <span
              data-export-ignore="true"
              className="absolute right-2.5 top-2.5 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-ui text-[var(--paper-ink-secondary)] bg-[var(--paper-elevated)] border border-[var(--paper-border)]"
            >
              <Edit3 className="w-3 h-3" />
              编辑
            </span>
          )}
        </div>
      </div>
    </NodeViewWrapper>
  );
}
