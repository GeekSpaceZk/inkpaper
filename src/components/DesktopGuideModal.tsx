import { useState } from 'react';
import { X, Copy, Check, Monitor } from 'lucide-react';

interface DesktopGuideModalProps {
  open: boolean;
  isDesktop: boolean;
  onClose: () => void;
}

const SNIPPET_INSTALL = `npm install`;
const SNIPPET_RUN = `npm run tauri dev`;
const SNIPPET_PACKAGE = `npm run tauri build`;

export function DesktopGuideModal({ open, isDesktop, onClose }: DesktopGuideModalProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const copyCmd = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] rounded-xl border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--paper-border)]">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-[var(--paper-accent)]" />
            <h2 className="text-base font-semibold font-ui text-[var(--paper-ink)]">桌面端运行指南</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5 text-[13px] font-ui text-[var(--paper-ink-secondary)] leading-relaxed">
          <p>
            当前运行环境：
            <span className="font-medium text-[var(--paper-ink)] ml-1">
              {isDesktop ? '原生桌面窗口' : '浏览器交互预览'}
            </span>
            {!isDesktop && '。本工程已内置完整的 Tauri 桌面端配置与原生文件桥接，下载后即可在本地以原生桌面应用运行。'}
          </p>

          <div className="space-y-3">
            <CommandBlock
              label="1. 安装前端依赖"
              cmd={SNIPPET_INSTALL}
              copied={copiedId === 'install'}
              onCopy={() => copyCmd('install', SNIPPET_INSTALL)}
            />
            <CommandBlock
              label="2. 启动桌面端开发窗口"
              cmd={SNIPPET_RUN}
              copied={copiedId === 'run'}
              onCopy={() => copyCmd('run', SNIPPET_RUN)}
            />
            <CommandBlock
              label="3. 打包为桌面端安装包"
              cmd={SNIPPET_PACKAGE}
              copied={copiedId === 'pkg'}
              onCopy={() => copyCmd('pkg', SNIPPET_PACKAGE)}
            />
          </div>

          <div className="rounded-lg border border-[var(--paper-border)] bg-[var(--paper-sidebar)]/60 p-3.5 text-xs space-y-1.5">
            <div className="font-medium text-[var(--paper-ink)]">桌面端安全与原生能力</div>
            <div className="text-[var(--paper-ink-muted)]">
              支持直接打开本地文件夹、自动读写 <span className="font-mono-code">.md</span> 文件、将粘贴截图保存至同级 <span className="font-mono-code">assets/</span> 目录、系统文件关联右键打开及 PDF 打印导出。
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-[var(--paper-border)] bg-[var(--paper-sidebar)]/60 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md text-xs font-medium bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] hover:bg-[var(--paper-accent-hover)] transition-colors"
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  );
}

function CommandBlock({
  label,
  cmd,
  copied,
  onCopy,
}: {
  label: string;
  cmd: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div>
      <div className="text-xs text-[var(--paper-ink-muted)] mb-1.5">{label}</div>
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-[var(--paper-border)] bg-[var(--paper-code-bg)]">
        <code className="font-mono-code text-xs text-[var(--paper-ink)] overflow-x-auto whitespace-nowrap">{cmd}</code>
        <button
          type="button"
          onClick={onCopy}
          className="p-1 rounded text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] shrink-0"
          title="复制命令"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[var(--paper-success)]" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}
