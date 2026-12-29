import { useEffect, useRef } from 'react';
import { Printer, FileDown, X } from 'lucide-react';

interface PrintPreviewModalProps {
  open: boolean;
  title: string;
  html: string;
  onDownloadHtml: () => void;
  onClose: () => void;
  onNotify: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function PrintPreviewModal({
  open,
  title,
  html,
  onDownloadHtml,
  onClose,
  onNotify,
}: PrintPreviewModalProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const cleanTitle = title.replace(/\.md$/i, '');

  const handlePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) {
      onNotify('预览尚未加载完成，请稍后再试', 'info');
      return;
    }
    try {
      // Ensure right-side margin annotations are aligned right before print
      win.dispatchEvent(new Event('resize'));
      win.focus();
      win.print();
    } catch {
      onNotify('当前预览窗口禁止直接调用打印，请点击「下载打印版 HTML」后在浏览器打开按 Ctrl/⌘+P 保存 PDF', 'error');
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4 sm:p-6 font-ui"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="打印与导出 PDF 预览"
    >
      <div className="w-full max-w-[1160px] h-[90vh] flex flex-col rounded-xl border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-5 py-3 flex items-center justify-between gap-4 border-b border-[var(--paper-border)]">
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-[var(--paper-ink)] truncate">
              打印 / 导出 PDF：{cleanTitle}
            </h2>
            <p className="text-[11.5px] text-[var(--paper-ink-muted)] mt-0.5 truncate">
              打印时选择「另存为 PDF」并勾选「背景图形」，即可保留高亮底色与右侧批注栏
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--paper-border-strong)] text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              下载打印版 HTML
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] hover:bg-[var(--paper-accent-hover)] transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              打印 / 保存 PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
              aria-label="关闭预览"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Standalone Document Preview */}
        <div className="flex-1 min-h-0 bg-[var(--paper-sidebar)] p-3 sm:p-5 overflow-hidden">
          <iframe
            ref={iframeRef}
            title="PDF 打印预览"
            srcDoc={html}
            className="w-full h-full rounded-lg border border-[var(--paper-border)] bg-white shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
