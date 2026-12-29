import { useState, useEffect, useRef, useMemo } from 'react';
import { NodeViewWrapper, NodeViewProps } from '@tiptap/react';
import katex from 'katex';

export function MathInlineView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const latex = (node.attrs.latex as string) || '';
  const [editing, setEditing] = useState(latex === '');
  const [draft, setDraft] = useState(latex);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(latex);
  }, [latex]);

  useEffect(() => {
    if (editing) {
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [editing]);

  const rendered = useMemo(() => {
    if (!draft.trim()) return { html: '', error: '' };
    try {
      const html = katex.renderToString(draft, {
        displayMode: false,
        throwOnError: true,
        strict: false,
      });
      return { html, error: '' };
    } catch (err) {
      return { html: '', error: err instanceof Error ? err.message : '公式语法有误' };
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
    <NodeViewWrapper as="span" className="relative inline-block align-baseline mx-0.5">
      <span
        data-type="math-inline"
        data-latex={encodeURIComponent(latex)}
        onClick={() => setEditing(true)}
        className={`inline-flex items-center px-1 py-0.5 rounded cursor-pointer transition-colors ${
          selected || editing
            ? 'bg-[var(--paper-accent-soft)] ring-1 ring-[var(--paper-accent)]'
            : 'hover:bg-[var(--paper-hover)]'
        }`}
        title="点击编辑行内公式"
      >
        {rendered.html ? (
          <span dangerouslySetInnerHTML={{ __html: rendered.html }} />
        ) : (
          <span className="font-mono-code text-[0.84em] text-[var(--paper-ink-muted)]">
            {draft ? `$${draft}$` : '$公式$'}
          </span>
        )}
      </span>

      {editing && (
        <span
          contentEditable={false}
          data-export-ignore="true"
          className="absolute left-0 top-full mt-1.5 z-40 flex flex-col gap-1.5 p-2 rounded-lg bg-[var(--paper-elevated)] border border-[var(--paper-border-strong)] shadow-lg min-w-[260px]"
        >
          <span className="flex items-center gap-1.5">
            <span className="font-mono-code text-xs text-[var(--paper-ink-muted)]">$</span>
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setDraft(latex);
                  setEditing(false);
                }
              }}
              onBlur={commit}
              placeholder="例如: E = mc^2"
              className="flex-1 bg-[var(--paper-bg)] border border-[var(--paper-border)] rounded px-2 py-1 text-xs font-mono-code text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
            />
            <span className="font-mono-code text-xs text-[var(--paper-ink-muted)]">$</span>
          </span>
          {rendered.error && (
            <span className="text-[11px] text-[var(--paper-danger)] leading-snug">{rendered.error}</span>
          )}
        </span>
      )}
    </NodeViewWrapper>
  );
}
