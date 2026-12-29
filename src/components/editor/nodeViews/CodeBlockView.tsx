import { useState } from 'react';
import { NodeViewWrapper, NodeViewContent, NodeViewProps } from '@tiptap/react';
import { Copy, Check } from 'lucide-react';

const LANGUAGES = [
  { value: '', label: '纯文本' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'python', label: 'Python' },
  { value: 'bash', label: 'Shell / Bash' },
  { value: 'json', label: 'JSON' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'sql', label: 'SQL' },
  { value: 'rust', label: 'Rust' },
  { value: 'go', label: 'Go' },
  { value: 'java', label: 'Java' },
  { value: 'c', label: 'C / C++' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'yaml', label: 'YAML' },
];

export function CodeBlockView({ node, updateAttributes }: NodeViewProps) {
  const language = (node.attrs.language as string) || '';
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.textContent || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <NodeViewWrapper className="my-5">
      <div className="inkpaper-node-frame rounded-lg border border-[var(--paper-border)] bg-[var(--paper-code-bg)] overflow-hidden">
        <div
          contentEditable={false}
          data-export-ignore="true"
          className="flex items-center justify-between px-3.5 py-1.5 border-b border-[var(--paper-border)]/70 bg-[var(--paper-sidebar)]/60 select-none"
        >
          <select
            value={language}
            onChange={(e) => updateAttributes({ language: e.target.value })}
            aria-label="选择代码语言"
            className="bg-transparent text-[11px] font-mono-code text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] outline-none cursor-pointer pr-2"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.value} value={lang.value} className="bg-[var(--paper-elevated)] text-[var(--paper-ink)]">
                {lang.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-ui text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
          >
            {copied ? <Check className="w-3 h-3 text-[var(--paper-success)]" /> : <Copy className="w-3 h-3" />}
            {copied ? '已复制' : '复制'}
          </button>
        </div>

        <pre className="ink-code-pre overflow-x-auto">
          <NodeViewContent as={'code' as 'div'} className={language ? `language-${language}` : ''} spellCheck={false} />
        </pre>
      </div>
    </NodeViewWrapper>
  );
}
