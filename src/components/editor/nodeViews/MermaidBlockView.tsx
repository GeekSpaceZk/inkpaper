import { useState, useEffect, useRef } from 'react';
import { NodeViewWrapper, NodeViewProps } from '@tiptap/react';
import mermaid from 'mermaid';
import { Trash2, Check, Edit3, Copy } from 'lucide-react';

function getCurrentTheme(): 'light' | 'eye' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  if (document.documentElement.classList.contains('dark')) return 'dark';
  if (document.documentElement.classList.contains('theme-eye')) return 'eye';
  return 'light';
}

export function MermaidBlockView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const code = (node.attrs.code as string) || '';
  const [editing, setEditing] = useState(code.trim() === '');
  const [draft, setDraft] = useState(code);
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const [themeMode, setThemeMode] = useState<'light' | 'eye' | 'dark'>(getCurrentTheme);
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const renderCounter = useRef(0);

  useEffect(() => {
    setDraft(code);
  }, [code]);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setThemeMode(getCurrentTheme());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (editing) {
      setTimeout(() => textareaRef.current?.focus(), 10);
    }
  }, [editing]);

  useEffect(() => {
    const source = draft.trim();
    if (!source) {
      setSvg('');
      setError('');
      return;
    }

    let cancelled = false;
    const currentId = `ink-mmd-${Date.now()}-${renderCounter.current++}`;

    const timer = setTimeout(async () => {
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
                fontSize: '13px',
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
                fontSize: '13px',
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
                fontSize: '13px',
              };

        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          themeVariables,
        });
        const result = await mermaid.render(currentId, source);
        if (!cancelled) {
          setSvg(result.svg);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Mermaid 图表语法有误');
        }
        // Clean up any stray error container mermaid inserts in body
        const stray = document.getElementById(`d${currentId}`);
        if (stray) stray.remove();
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, themeMode]);

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      deleteNode();
      return;
    }
    updateAttributes({ code: trimmed });
    setEditing(false);
  };

  const handleCopySvg = async () => {
    if (!svg) return;
    try {
      await navigator.clipboard.writeText(svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <NodeViewWrapper
      className="my-6"
      data-type="mermaid"
      data-code={encodeURIComponent(code)}
    >
      <div
        className={`inkpaper-node-frame group rounded-lg border transition-colors ${
          editing || selected
            ? 'border-[var(--paper-accent)] bg-[var(--paper-elevated)]'
            : 'border-[var(--paper-border)] bg-[var(--paper-quote-bg)]'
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
                Mermaid 图表 · Ctrl/⌘ + Enter 完成
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={deleteNode}
                  className="p-1 rounded text-[var(--paper-ink-muted)] hover:text-[var(--paper-danger)] hover:bg-[var(--paper-danger-soft)] transition-colors"
                  title="删除图表"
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
                  setDraft(code);
                  setEditing(false);
                }
              }}
              rows={Math.max(4, Math.min(14, draft.split('\n').length + 1))}
              placeholder="flowchart LR&#10;  A[开始] --> B[结束]"
              className="w-full resize-y bg-[var(--paper-bg)] border border-[var(--paper-border)] rounded-md px-3 py-2 font-mono-code text-[13px] leading-relaxed text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
            />
          </div>
        )}

        <div
          contentEditable={false}
          onClick={() => {
            if (!editing) setEditing(true);
          }}
          className="relative p-5 cursor-pointer inkpaper-mermaid min-h-[84px] flex items-center justify-center overflow-x-auto"
        >
          {error ? (
            <div className="w-full text-xs text-[var(--paper-danger)] bg-[var(--paper-danger-soft)] border border-[var(--paper-danger)]/25 rounded-md px-3 py-2.5 font-mono-code whitespace-pre-wrap">
              {error}
            </div>
          ) : svg ? (
            <div className="w-full flex justify-center" dangerouslySetInnerHTML={{ __html: svg }} />
          ) : (
            <span className="text-sm text-[var(--paper-ink-muted)] font-ui">点击编辑 Mermaid 图表代码</span>
          )}

          {!editing && (
            <div
              data-export-ignore="true"
              className="absolute right-2.5 top-2.5 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              {svg && (
                <button
                  type="button"
                  onClick={handleCopySvg}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-ui text-[var(--paper-ink-secondary)] bg-[var(--paper-elevated)] border border-[var(--paper-border)] hover:text-[var(--paper-ink)]"
                  title="复制 SVG"
                >
                  {copied ? <Check className="w-3 h-3 text-[var(--paper-success)]" /> : <Copy className="w-3 h-3" />}
                  {copied ? '已复制' : 'SVG'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-ui text-[var(--paper-ink-secondary)] bg-[var(--paper-elevated)] border border-[var(--paper-border)] hover:text-[var(--paper-ink)]"
              >
                <Edit3 className="w-3 h-3" />
                编辑
              </button>
            </div>
          )}
        </div>
      </div>
    </NodeViewWrapper>
  );
}
