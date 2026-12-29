import { useState, useMemo, useRef } from 'react';
import {
  FileText,
  Folder,
  FolderOpen,
  FilePlus,
  FolderPlus,
  FolderInput,
  Search,
  ChevronRight,
  ChevronDown,
  Pencil,
  Trash2,
  Check,
  X,
  Upload,
} from 'lucide-react';
import { OutlineItem, SidebarTab, WorkspaceNode } from '../types';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const regex = new RegExp(`(${escapeRegExp(trimmed)})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark
        key={idx}
        className="bg-[var(--paper-accent)]/20 text-[var(--paper-ink)] rounded-[2px] px-0.5 font-medium"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

interface SidebarProps {
  width: number;
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  nodes: WorkspaceNode[];
  activeDocId: string | null;
  dirtyIds: Set<string>;
  outline: OutlineItem[];
  activeHeadingIndex: number;
  onSelectFile: (id: string) => void;
  onToggleFolder: (id: string) => void;
  onCreateFile: (parentId: string | null) => void;
  onCreateFolder: (parentId: string | null) => void;
  onRenameNode: (id: string, nextName: string) => void;
  onDeleteNode: (id: string) => void;
  onOpenLocalFolder: () => void;
  onImportFiles: (files: FileList) => void;
  onJumpToHeading: (index: number) => void;
}

export function Sidebar({
  width,
  activeTab,
  onTabChange,
  nodes,
  activeDocId,
  dirtyIds,
  outline,
  activeHeadingIndex,
  onSelectFile,
  onToggleFolder,
  onCreateFile,
  onCreateFolder,
  onRenameNode,
  onDeleteNode,
  onOpenLocalFolder,
  onImportFiles,
  onJumpToHeading,
}: SidebarProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [committedSearchQuery, setCommittedSearchQuery] = useState('');
  const isSearchComposingRef = useRef(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const sortedChildren = (parentId: string | null) =>
    nodes
      .filter((n) => n.parentId === parentId)
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name, 'zh-CN');
      });

  const searchResults = useMemo(() => {
    const q = committedSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: { node: WorkspaceNode; snippet: string; matchCount: number }[] = [];
    for (const node of nodes) {
      if (node.kind !== 'file') continue;
      const content = node.content || '';
      const nameHit = node.name.toLowerCase().includes(q);
      const lowerContent = content.toLowerCase();
      const firstIdx = lowerContent.indexOf(q);
      if (nameHit || firstIdx !== -1) {
        let count = 0;
        let idx = lowerContent.indexOf(q);
        while (idx !== -1 && count < 99) {
          count += 1;
          idx = lowerContent.indexOf(q, idx + q.length);
        }
        let snippet = '';
        if (firstIdx !== -1) {
          const start = Math.max(0, firstIdx - 22);
          const end = Math.min(content.length, firstIdx + q.length + 38);
          snippet = (start > 0 ? '…' : '') + content.slice(start, end).replace(/\n+/g, ' ') + (end < content.length ? '…' : '');
        } else {
          snippet = content.replace(/^#+\s*/gm, '').replace(/\n+/g, ' ').slice(0, 56);
        }
        results.push({ node, snippet, matchCount: count || 1 });
      }
    }
    return results;
  }, [nodes, committedSearchQuery]);

  const startRename = (node: WorkspaceNode) => {
    setRenamingId(node.id);
    setRenameDraft(node.name);
    setConfirmDeleteId(null);
  };

  const commitRename = () => {
    if (renamingId && renameDraft.trim()) {
      onRenameNode(renamingId, renameDraft.trim());
    }
    setRenamingId(null);
  };

  const renderTreeNodes = (parentId: string | null, depth: number) => {
    const children = sortedChildren(parentId);
    return children.map((node) => {
      const isFolder = node.kind === 'folder';
      const isActive = !isFolder && node.id === activeDocId;
      const isDirty = !isFolder && dirtyIds.has(node.id);
      const isRenaming = renamingId === node.id;
      const isConfirmingDelete = confirmDeleteId === node.id;

      return (
        <div key={node.id}>
          <div
            style={{ paddingLeft: `${10 + depth * 16}px` }}
            className={`group relative flex items-center gap-1.5 pr-2 py-1.5 mx-1.5 rounded-md cursor-pointer transition-colors text-[13px] font-ui ${
              isActive
                ? 'bg-[var(--paper-active)] text-[var(--paper-ink)] font-medium'
                : 'text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)]'
            }`}
            onClick={() => {
              if (isRenaming || isConfirmingDelete) return;
              if (isFolder) {
                onToggleFolder(node.id);
              } else {
                onSelectFile(node.id);
              }
            }}
          >
            {isFolder ? (
              <>
                <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0 text-[var(--paper-ink-muted)]">
                  {node.expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </span>
                {node.expanded ? (
                  <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[var(--paper-accent)]" />
                ) : (
                  <Folder className="w-3.5 h-3.5 shrink-0 text-[var(--paper-ink-muted)]" />
                )}
              </>
            ) : (
              <>
                <span className="w-3.5 shrink-0" />
                <FileText
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? 'text-[var(--paper-accent)]' : 'text-[var(--paper-ink-muted)]'
                  }`}
                />
              </>
            )}

            {isRenaming ? (
              <input
                autoFocus
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitRename();
                  } else if (e.key === 'Escape') {
                    setRenamingId(null);
                  }
                }}
                onBlur={commitRename}
                className="flex-1 min-w-0 bg-[var(--paper-elevated)] border border-[var(--paper-accent)] rounded px-1.5 py-0.5 text-[12px] text-[var(--paper-ink)] outline-none"
              />
            ) : isConfirmingDelete ? (
              <div className="flex-1 flex items-center justify-between gap-1 min-w-0" onClick={(e) => e.stopPropagation()}>
                <span className="text-[12px] text-[var(--paper-danger)] truncate">确认删除？</span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteNode(node.id);
                      setConfirmDeleteId(null);
                    }}
                    className="p-0.5 rounded bg-[var(--paper-danger)] text-white"
                    title="确认删除"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="p-0.5 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink-muted)]"
                    title="取消"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ) : (
              <>
                <span className="flex-1 min-w-0 truncate">{node.name.replace(/\.md$/i, '')}</span>
                {isDirty && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[var(--paper-accent)] shrink-0 group-hover:hidden"
                    title="有未保存变更"
                  />
                )}
                <div
                  className="hidden group-hover:flex items-center gap-0.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isFolder && (
                    <button
                      type="button"
                      onClick={() => onCreateFile(node.id)}
                      className="p-1 rounded hover:bg-[var(--paper-active)] text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)]"
                      title="在此新建文档"
                    >
                      <FilePlus className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => startRename(node)}
                    className="p-1 rounded hover:bg-[var(--paper-active)] text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)]"
                    title="重命名"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(node.id)}
                    className="p-1 rounded hover:bg-[var(--paper-danger-soft)] text-[var(--paper-ink-muted)] hover:text-[var(--paper-danger)]"
                    title="删除"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </>
            )}
          </div>

          {isFolder && node.expanded && renderTreeNodes(node.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <aside
      style={{ width }}
      className="no-print h-full shrink-0 flex flex-col border-r border-[var(--paper-border)] bg-[var(--paper-sidebar)] select-none"
    >
      {/* Hidden import file input */}
      <input
        ref={importInputRef}
        type="file"
        multiple
        accept=".md,.markdown,.txt"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImportFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Segmented Sidebar Switcher */}
      <div className="px-3 pt-3 pb-2 shrink-0">
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[var(--paper-hover)]/75">
          {([
            { id: 'files', label: '文件' },
            { id: 'outline', label: '大纲' },
            { id: 'search', label: '检索' },
          ] as { id: SidebarTab; label: string }[]).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`py-1.5 text-xs font-ui rounded-md transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[var(--paper-elevated)] text-[var(--paper-ink)] font-medium shadow-xs'
                  : 'text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      {activeTab === 'files' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-[var(--paper-border)]/70">
            <span className="text-[11px] font-ui text-[var(--paper-ink-muted)] tabular-nums">
              {nodes.filter((n) => n.kind === 'file').length} 篇文档
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => onCreateFile(null)}
                className="p-1.5 rounded text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors"
                title="新建文档 (Ctrl+N)"
              >
                <FilePlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onCreateFolder(null)}
                className="p-1.5 rounded text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors"
                title="新建文件夹"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="p-1.5 rounded text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors"
                title="导入 .md 文件"
              >
                <Upload className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onOpenLocalFolder}
                className="p-1.5 rounded text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors"
                title="打开本地文件夹"
              >
                <FolderInput className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-2">
            {nodes.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-xs text-[var(--paper-ink-muted)] mb-3">工作区暂无文档</p>
                <button
                  type="button"
                  onClick={() => onCreateFile(null)}
                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--paper-accent)] text-[var(--paper-accent-ink)]"
                >
                  新建第一篇
                </button>
              </div>
            ) : (
              renderTreeNodes(null, 0)
            )}
          </div>
        </div>
      )}

      {activeTab === 'outline' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="px-3.5 py-2 border-b border-[var(--paper-border)]/70 flex items-center justify-between">
            <span className="text-[11px] font-ui text-[var(--paper-ink-muted)]">章节目录</span>
            <span className="text-[11px] font-mono-code text-[var(--paper-ink-muted)] tabular-nums">
              {outline.length}
            </span>
          </div>
          <div className="flex-1 overflow-y-auto py-2 px-2">
            {outline.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-[var(--paper-ink-muted)] leading-relaxed">
                当前文档暂无标题
                <br />
                输入 <span className="font-mono-code"># 标题</span> 生成大纲
              </div>
            ) : (
              outline.map((item) => {
                const active = item.index === activeHeadingIndex;
                const indent = Math.max(0, (item.level - 1) * 12);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onJumpToHeading(item.index)}
                    style={{ paddingLeft: `${10 + indent}px` }}
                    className={`w-full text-left pr-2.5 py-1.5 rounded-md text-[13px] font-ui transition-colors truncate ${
                      active
                        ? 'bg-[var(--paper-active)] text-[var(--paper-accent)] font-medium'
                        : 'text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)]'
                    }`}
                    title={item.text}
                  >
                    {item.text}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {activeTab === 'search' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="px-3 py-2.5 border-b border-[var(--paper-border)]/70">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[var(--paper-elevated)] border border-[var(--paper-border)] focus-within:border-[var(--paper-accent)]">
              <Search className="w-3.5 h-3.5 text-[var(--paper-ink-muted)] shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onCompositionStart={() => {
                  isSearchComposingRef.current = true;
                }}
                onCompositionEnd={(e) => {
                  isSearchComposingRef.current = false;
                  const val = e.currentTarget.value;
                  setSearchQuery(val);
                  setCommittedSearchQuery(val);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (!isSearchComposingRef.current) {
                    setCommittedSearchQuery(val);
                  }
                }}
                placeholder="检索标题与正文..."
                className="flex-1 min-w-0 bg-transparent text-xs font-ui text-[var(--paper-ink)] outline-none placeholder:text-[var(--paper-ink-muted)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCommittedSearchQuery('');
                  }}
                  className="text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)]"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-2 px-2">
            {!committedSearchQuery.trim() ? (
              <div className="px-4 py-10 text-center text-xs text-[var(--paper-ink-muted)]">
                输入关键词跨文档检索
              </div>
            ) : searchResults.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-[var(--paper-ink-muted)]">
                未找到包含 “{committedSearchQuery}” 的内容
              </div>
            ) : (
              searchResults.map(({ node, snippet, matchCount }) => (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => onSelectFile(node.id)}
                  className="w-full text-left px-2.5 py-2.5 rounded-md hover:bg-[var(--paper-hover)] transition-colors mb-1"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[13px] font-medium font-ui text-[var(--paper-ink)] truncate">
                      {renderHighlightedText(node.name.replace(/\.md$/i, ''), committedSearchQuery)}
                    </span>
                    <span className="text-[11px] font-mono-code text-[var(--paper-ink-muted)] tabular-nums shrink-0">
                      {matchCount} 处
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[var(--paper-ink-muted)] line-clamp-2 leading-relaxed font-ui">
                    {renderHighlightedText(snippet, committedSearchQuery)}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
