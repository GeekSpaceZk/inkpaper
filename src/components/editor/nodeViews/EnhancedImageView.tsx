import { useState, useEffect, createContext, useContext } from 'react';
import { NodeViewWrapper, NodeViewProps } from '@tiptap/react';
import { Trash2, ImageOff } from 'lucide-react';
import { resolveImageSrc } from '../../../lib/imageStore';

export const EditorDocPathContext = createContext<string | null>(null);

function isRelativeLocalImageSrc(src: string): boolean {
  if (!src) return false;
  if (/^(https?:|data:|blob:|file:|inkimg:|\/\/)/i.test(src)) return false;
  if (src.startsWith('/src/assets/')) return false;
  return true;
}

function normalizeDisplaySrc(src: string): string {
  if (typeof window !== 'undefined' && window.location.protocol === 'file:' && src.startsWith('/src/assets/')) {
    return `.${src}`;
  }
  return src;
}

export function EnhancedImageView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const documentPath = useContext(EditorDocPathContext);
  const originalSrc = (node.attrs.src as string) || '';
  const alt = (node.attrs.alt as string) || '';
  const widthPct = (node.attrs.width as string) || '100%';

  const needsAsyncResolve =
    originalSrc.startsWith('inkimg://') ||
    Boolean(documentPath && window.electronAPI?.readLocalImage && isRelativeLocalImageSrc(originalSrc));

  const [displaySrc, setDisplaySrc] = useState(
    needsAsyncResolve ? '' : normalizeDisplaySrc(originalSrc)
  );
  const [failed, setFailed] = useState(false);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(alt);

  useEffect(() => {
    setCaptionDraft(alt);
  }, [alt]);

  useEffect(() => {
    let active = true;
    setFailed(false);
    if (originalSrc.startsWith('inkimg://')) {
      resolveImageSrc(originalSrc).then((resolved) => {
        if (!active) return;
        if (resolved) {
          setDisplaySrc(resolved);
        } else {
          setFailed(true);
        }
      });
    } else if (documentPath && window.electronAPI?.readLocalImage && isRelativeLocalImageSrc(originalSrc)) {
      window.electronAPI.readLocalImage(documentPath, originalSrc).then((res) => {
        if (!active) return;
        if (res?.ok && res.src) {
          setDisplaySrc(res.src);
        } else {
          setFailed(true);
        }
      });
    } else {
      setDisplaySrc(normalizeDisplaySrc(originalSrc));
    }
    return () => {
      active = false;
    };
  }, [originalSrc, documentPath]);

  const widthOptions = ['50%', '75%', '100%'];

  return (
    <NodeViewWrapper className="my-6 flex flex-col items-center">
      <figure
        className={`inkpaper-node-frame group relative w-full transition-all flex flex-col items-center ${
          selected ? 'ring-2 ring-[var(--paper-accent)]/35 rounded-lg p-1' : ''
        }`}
      >
        <div className="relative flex justify-center w-full" style={{ maxWidth: widthPct }}>
          {failed || !displaySrc ? (
            <div className="w-full py-10 px-6 rounded-lg border border-[var(--paper-border)] bg-[var(--paper-quote-bg)] flex flex-col items-center gap-2 text-[var(--paper-ink-muted)]">
              <ImageOff className="w-6 h-6 opacity-60" />
              <span className="text-xs font-ui">{alt || '图片加载失败或尚未找到本地资源'}</span>
            </div>
          ) : (
            <img
              src={displaySrc}
              data-original-src={originalSrc}
              alt={alt}
              referrerPolicy="no-referrer"
              onError={() => setFailed(true)}
              className="w-full h-auto rounded-lg border border-[var(--paper-border)]/70 block object-cover"
            />
          )}

          {/* Hover control strip */}
          <div
            contentEditable={false}
            data-export-ignore="true"
            className="absolute right-2.5 top-2.5 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 p-1 rounded-md bg-[var(--paper-elevated)]/95 backdrop-blur-sm border border-[var(--paper-border)] shadow-sm"
          >
            {widthOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => updateAttributes({ width: opt })}
                className={`px-2 py-0.5 text-[11px] font-mono-code rounded transition-colors ${
                  widthPct === opt
                    ? 'bg-[var(--paper-accent)] text-[var(--paper-accent-ink)]'
                    : 'text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)]'
                }`}
              >
                {opt}
              </button>
            ))}
            <button
              type="button"
              onClick={deleteNode}
              className="p-1 rounded text-[var(--paper-ink-muted)] hover:text-[var(--paper-danger)] hover:bg-[var(--paper-danger-soft)] transition-colors"
              title="删除图片"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Optional editorial caption */}
        {editingCaption ? (
          <input
            type="text"
            autoFocus
            value={captionDraft}
            onChange={(e) => setCaptionDraft(e.target.value)}
            onBlur={() => {
              updateAttributes({ alt: captionDraft.trim() });
              setEditingCaption(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                updateAttributes({ alt: captionDraft.trim() });
                setEditingCaption(false);
              }
            }}
            placeholder="输入图片说明..."
            className="mt-2.5 text-center text-xs font-ui bg-transparent border-b border-[var(--paper-accent)] text-[var(--paper-ink-secondary)] outline-none px-2 py-0.5 min-w-[180px]"
          />
        ) : (
          <figcaption
            contentEditable={false}
            onClick={() => setEditingCaption(true)}
            className={`mt-2.5 text-xs font-ui cursor-text transition-opacity ${
              alt ? 'text-[var(--paper-ink-muted)]' : 'text-[var(--paper-ink-muted)] opacity-0 group-hover:opacity-70'
            }`}
          >
            {alt || '点击添加图注'}
          </figcaption>
        )}
      </figure>
    </NodeViewWrapper>
  );
}
