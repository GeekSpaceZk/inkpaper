import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  PanelLeft,
  Plus,
  X,
  Sun,
  Moon,
  Leaf,
  Download,
  Code2,
  Eye,
  Settings,
  FileCode2,
  Printer,
  Copy,
  FileDown,
  Save,
  Minus,
  Square,
  Highlighter,
  Sparkles,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  FolderOpen,
  Search,
} from 'lucide-react';
import {
  AnnotationColor,
  DocumentAnnotation,
  EditorPreferences,
  EditorTab,
  PendingAiQuote,
  SidebarTab,
  WorkspaceNode,
} from './types';
import {
  loadWebNodes,
  saveWebNodes,
  loadPreferences,
  savePreferences,
  loadOpenTabState,
  saveOpenTabState,
  isDesktopRuntime,
  convertDesktopEntriesToNodes,
  ensureMdExtension,
  downloadTextFile,
  getNodeBreadcrumbs,
} from './lib/workspaceBridge';
import { computeDocumentMetrics, extractOutline, formatRelativeTime } from './lib/metrics';
import { generateStandaloneHTML, copyRichTextToClipboard } from './lib/exporter';
import { saveImageLocally } from './lib/imageStore';
import { Sidebar } from './components/Sidebar';
import { SettingsModal } from './components/SettingsModal';
import { DesktopGuideModal } from './components/DesktopGuideModal';
import { AnnotationsPanel } from './components/AnnotationsPanel';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { FloatingOutline } from './components/FloatingOutline';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { MarkdownEditor, MarkdownEditorHandle } from './components/editor/MarkdownEditor';

interface ToastState {
  message: string;
  tone: 'info' | 'success' | 'error';
  id: number;
}

export default function App() {
  const isDesktop = isDesktopRuntime();
  const isMacDesktop = isDesktop && window.desktopAPI?.platform === 'darwin';

  const [nodes, setNodes] = useState<WorkspaceNode[]>(() => loadWebNodes());
  const [preferences, setPreferences] = useState<EditorPreferences>(() => loadPreferences());
  const [tabs, setTabs] = useState<EditorTab[]>(() => {
    const initialNodes = loadWebNodes();
    const saved = loadOpenTabState();
    const validIds = (saved?.openIds || []).filter((id) =>
      initialNodes.some((n) => n.id === id && n.kind === 'file')
    );
    if (validIds.length > 0) {
      return validIds.map((id) => ({ id, dirty: false, mode: 'wysiwyg' as const }));
    }
    const firstFile = initialNodes.find((n) => n.kind === 'file');
    return firstFile ? [{ id: firstFile.id, dirty: false, mode: 'wysiwyg' }] : [];
  });
  const [activeDocId, setActiveDocId] = useState<string | null>(() => {
    const initialNodes = loadWebNodes();
    const saved = loadOpenTabState();
    if (saved?.activeId && initialNodes.some((n) => n.id === saved.activeId && n.kind === 'file')) {
      return saved.activeId;
    }
    return initialNodes.find((n) => n.kind === 'file')?.id || null;
  });

  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('files');
  const [activeHeadingIndex, setActiveHeadingIndex] = useState(0);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [statsPopoverOpen, setStatsPopoverOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [printPreview, setPrintPreview] = useState<{ open: boolean; title: string; html: string }>({
    open: false,
    title: '',
    html: '',
  });
  const [rightPanel, setRightPanel] = useState<'none' | 'annotations' | 'ai'>('none');
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  const [pendingAiQuote, setPendingAiQuote] = useState<PendingAiQuote | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [nativeRootPath, setNativeRootPath] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number>(Date.now());

  const editorRef = useRef<MarkdownEditorHandle>(null);
  const imageToolbarInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const statsPopoverRef = useRef<HTMLDivElement>(null);
  const tabBarScrollRef = useRef<HTMLDivElement>(null);
  const tabListMenuRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const tabContextMenuRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const isFindComposingRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const savedContentRef = useRef<Map<string, string>>(new Map());

  const [tabListMenuOpen, setTabListMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [tabContextMenu, setTabContextMenu] = useState<{
    tabId: string;
    x: number;
    y: number;
  } | null>(null);
  const [tabOverflow, setTabOverflow] = useState({ left: false, right: false, any: false });
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findMatchIndex, setFindMatchIndex] = useState(0);
  const [findMatchCount, setFindMatchCount] = useState(0);
  const [unsavedClosePrompt, setUnsavedClosePrompt] = useState<{
    tabIds: string[];
    dirtyIds: string[];
    label: string;
    fallbackActiveId?: string | null;
  } | null>(null);

  const activeNode = useMemo(
    () => nodes.find((n) => n.id === activeDocId && n.kind === 'file') || null,
    [nodes, activeDocId]
  );

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeDocId) || null,
    [tabs, activeDocId]
  );

  const dirtyIds = useMemo(() => new Set(tabs.filter((t) => t.dirty).map((t) => t.id)), [tabs]);

  const metrics = useMemo(
    () => computeDocumentMetrics(activeNode?.content || ''),
    [activeNode?.content]
  );

  const outline = useMemo(
    () => extractOutline(activeNode?.content || ''),
    [activeNode?.content]
  );

  const activeAnnotations = useMemo(
    () => activeNode?.annotations || [],
    [activeNode?.annotations]
  );

  const openAnnotationCount = useMemo(
    () => activeAnnotations.filter((a) => !a.resolved).length,
    [activeAnnotations]
  );

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ message, tone, id });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 2600);
  }, []);

  // Apply theme class to documentElement (light | eye | dark)
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-eye');
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else if (preferences.theme === 'eye') {
      root.classList.add('theme-eye');
    }
    savePreferences(preferences);
  }, [preferences]);

  // Persist open tab state
  useEffect(() => {
    if (!nativeRootPath) {
      saveOpenTabState(
        tabs.map((t) => t.id),
        activeDocId
      );
    }
  }, [tabs, activeDocId, nativeRootPath]);

  // Persist web workspace nodes
  useEffect(() => {
    if (!nativeRootPath) {
      saveWebNodes(nodes);
    }
  }, [nodes, nativeRootPath]);

  // Close menus on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
      if (statsPopoverRef.current && !statsPopoverRef.current.contains(e.target as Node)) {
        setStatsPopoverOpen(false);
      }
      if (tabListMenuRef.current && !tabListMenuRef.current.contains(e.target as Node)) {
        setTabListMenuOpen(false);
      }
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
      if (tabContextMenuRef.current && !tabContextMenuRef.current.contains(e.target as Node)) {
        setTabContextMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTabContextMenu(null);
    };
    window.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const updateTabOverflow = useCallback(() => {
    const el = tabBarScrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setTabOverflow((prev) =>
      prev.left === left && prev.right === right && prev.any === (left || right)
        ? prev
        : { left, right, any: left || right }
    );
  }, []);

  // Track tab bar overflow on resize & tab count changes
  useEffect(() => {
    updateTabOverflow();
    const el = tabBarScrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(updateTabOverflow);
    observer.observe(el);
    return () => observer.disconnect();
  }, [tabs.length, preferences.sidebarOpen, rightPanel, updateTabOverflow]);

  // Translate vertical wheel scroll to horizontal scroll on overflowing tab strip (non-passive)
  useEffect(() => {
    const el = tabBarScrollRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Keep active tab scrolled into view when switching or opening tabs
  useEffect(() => {
    if (!activeDocId) return;
    const el = tabBarScrollRef.current;
    if (!el) return;
    const activeTabEl = el.querySelector(`[data-tab-id="${CSS.escape(activeDocId)}"]`);
    if (activeTabEl instanceof HTMLElement) {
      activeTabEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
    const timer = window.setTimeout(updateTabOverflow, 200);
    return () => window.clearTimeout(timer);
  }, [activeDocId, tabs.length, updateTabOverflow]);

  const saveDocument = useCallback(
    async (docId: string, silent = false) => {
      const target = nodes.find((n) => n.id === docId && n.kind === 'file');
      if (!target) return;
      const content = target.content || '';

      if (window.desktopAPI?.isDesktop && target.filePath) {
        const res = await window.desktopAPI.writeFile(target.filePath, content);
        if (!res.ok) {
          notify(res.error || '保存文件失败', 'error');
          return;
        }
      }

      const now = Date.now();
      savedContentRef.current.set(docId, content);
      setNodes((prev) => prev.map((n) => (n.id === docId ? { ...n, updatedAt: now } : n)));
      setTabs((prev) => prev.map((t) => (t.id === docId ? { ...t, dirty: false } : t)));
      setLastSavedAt(now);
      if (!silent) {
        notify(`已保存「${target.name.replace(/\.md$/i, '')}」`, 'success');
      }
    },
    [nodes, notify]
  );

  const hasUnsavedTabs = useMemo(
    () => !preferences.autoSave && tabs.some((t) => t.dirty),
    [preferences.autoSave, tabs]
  );

  useEffect(() => {
    window.desktopAPI?.setUnsavedState?.(hasUnsavedTabs);
  }, [hasUnsavedTabs]);

  useEffect(() => {
    if (!hasUnsavedTabs) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedTabs]);

  useEffect(() => {
    if (!window.desktopAPI?.onSaveAllAndClose) return;
    return window.desktopAPI.onSaveAllAndClose(async () => {
      const dirtyTabs = tabs.filter((t) => t.dirty);
      for (const tab of dirtyTabs) {
        await saveDocument(tab.id, true);
      }
      if (!nativeRootPath) {
        saveWebNodes(nodes);
      }
      window.desktopAPI?.confirmClose?.();
    });
  }, [tabs, nodes, nativeRootPath, saveDocument]);

  const handleContentChange = useCallback(
    (nextMarkdown: string) => {
      if (!activeDocId) return;
      if (!savedContentRef.current.has(activeDocId)) {
        const existing = nodes.find((n) => n.id === activeDocId);
        if (existing) {
          savedContentRef.current.set(activeDocId, existing.content ?? '');
        }
      }
      setNodes((prev) =>
        prev.map((n) => (n.id === activeDocId ? { ...n, content: nextMarkdown, updatedAt: Date.now() } : n))
      );
      setTabs((prev) => prev.map((t) => (t.id === activeDocId ? { ...t, dirty: true } : t)));

      if (preferences.autoSave) {
        if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
        const docIdSnapshot = activeDocId;
        autoSaveTimerRef.current = window.setTimeout(async () => {
          setNodes((currentNodes) => {
            const target = currentNodes.find((n) => n.id === docIdSnapshot);
            if (target) {
              savedContentRef.current.set(docIdSnapshot, target.content || '');
              if (window.desktopAPI?.isDesktop && target.filePath) {
                window.desktopAPI.writeFile(target.filePath, target.content || '');
              }
            }
            return currentNodes;
          });
          setTabs((prev) => prev.map((t) => (t.id === docIdSnapshot ? { ...t, dirty: false } : t)));
          setLastSavedAt(Date.now());
        }, 900);
      }
    },
    [activeDocId, nodes, preferences.autoSave]
  );

  const openFile = useCallback((id: string) => {
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev;
      return [...prev, { id, dirty: false, mode: 'wysiwyg' }];
    });
    setActiveDocId(id);
    setActiveHeadingIndex(0);
  }, []);

  const performCloseTabs = useCallback(
    (idsToClose: string[], explicitFallbackId?: string | null) => {
      const closeSet = new Set(idsToClose);
      for (const id of idsToClose) {
        savedContentRef.current.delete(id);
      }
      setTabs((prev) => {
        const firstIdx = prev.findIndex((t) => closeSet.has(t.id));
        if (firstIdx === -1) return prev;
        const nextTabs = prev.filter((t) => !closeSet.has(t.id));
        if (explicitFallbackId !== undefined) {
          setActiveDocId(explicitFallbackId);
        } else if (activeDocId && closeSet.has(activeDocId)) {
          const fallback = nextTabs[Math.min(firstIdx, nextTabs.length - 1)] || null;
          setActiveDocId(fallback?.id || null);
        }
        return nextTabs;
      });
    },
    [activeDocId]
  );

  const requestCloseTabs = useCallback(
    (idsToClose: string[], explicitFallbackId?: string | null) => {
      if (idsToClose.length === 0) return;
      if (!preferences.autoSave) {
        const closeSet = new Set(idsToClose);
        const dirtyToClose = tabs.filter((t) => closeSet.has(t.id) && t.dirty).map((t) => t.id);
        if (dirtyToClose.length > 0) {
          const label =
            dirtyToClose.length === 1
              ? `「${(nodes.find((n) => n.id === dirtyToClose[0])?.name || '未命名文档').replace(/\.(md|markdown|txt)$/i, '')}」`
              : ` ${dirtyToClose.length} 篇文档`;
          setUnsavedClosePrompt({
            tabIds: idsToClose,
            dirtyIds: dirtyToClose,
            label,
            fallbackActiveId: explicitFallbackId,
          });
          return;
        }
      }
      performCloseTabs(idsToClose, explicitFallbackId);
    },
    [nodes, performCloseTabs, preferences.autoSave, tabs]
  );

  const closeTab = useCallback(
    (id: string) => {
      requestCloseTabs([id]);
    },
    [requestCloseTabs]
  );

  const toggleEditorMode = useCallback(() => {
    if (!activeDocId) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeDocId ? { ...t, mode: t.mode === 'wysiwyg' ? 'source' : 'wysiwyg' } : t
      )
    );
  }, [activeDocId]);

  const createNewFile = useCallback(
    async (parentId: string | null) => {
      const existingNames = new Set(nodes.filter((n) => n.parentId === parentId).map((n) => n.name));
      let idx = 1;
      let candidate = '未命名文档.md';
      while (existingNames.has(candidate)) {
        idx += 1;
        candidate = `未命名文档 ${idx}.md`;
      }
      const initialContent = `# ${candidate.replace(/\.md$/i, '')}\n\n`;

      if (window.desktopAPI?.isDesktop && nativeRootPath) {
        const parentNode = parentId ? nodes.find((n) => n.id === parentId) : null;
        const targetDir = parentNode?.filePath || nativeRootPath;
        const res = await window.desktopAPI.createFile(targetDir, candidate, initialContent);
        if (!res.ok || !res.filePath) {
          notify(res.error || '新建文件失败', 'error');
          return;
        }
        const newNode: WorkspaceNode = {
          id: `fs_${res.filePath}`,
          name: candidate,
          kind: 'file',
          parentId,
          filePath: res.filePath,
          content: initialContent,
          updatedAt: Date.now(),
        };
        setNodes((prev) => [
          ...prev.map((n) => (n.id === parentId ? { ...n, expanded: true } : n)),
          newNode,
        ]);
        openFile(newNode.id);
        return;
      }

      const newNode: WorkspaceNode = {
        id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: candidate,
        kind: 'file',
        parentId,
        content: initialContent,
        updatedAt: Date.now(),
      };
      setNodes((prev) => [
        ...prev.map((n) => (n.id === parentId ? { ...n, expanded: true } : n)),
        newNode,
      ]);
      openFile(newNode.id);
      notify(`已创建「${candidate.replace(/\.md$/i, '')}」`, 'success');
    },
    [nodes, nativeRootPath, openFile, notify]
  );

  const createNewFolder = useCallback(
    async (parentId: string | null) => {
      const existingNames = new Set(nodes.filter((n) => n.parentId === parentId).map((n) => n.name));
      let idx = 1;
      let candidate = '新建文件夹';
      while (existingNames.has(candidate)) {
        idx += 1;
        candidate = `新建文件夹 ${idx}`;
      }

      if (window.desktopAPI?.isDesktop && nativeRootPath) {
        const parentNode = parentId ? nodes.find((n) => n.id === parentId) : null;
        const targetDir = parentNode?.filePath || nativeRootPath;
        const res = await window.desktopAPI.createFolder(targetDir, candidate);
        if (!res.ok || !res.filePath) {
          notify(res.error || '新建文件夹失败', 'error');
          return;
        }
        const folderNode: WorkspaceNode = {
          id: `fs_${res.filePath}`,
          name: candidate,
          kind: 'folder',
          parentId,
          filePath: res.filePath,
          updatedAt: Date.now(),
          expanded: true,
        };
        setNodes((prev) => [...prev, folderNode]);
        return;
      }

      const folderNode: WorkspaceNode = {
        id: `folder_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: candidate,
        kind: 'folder',
        parentId,
        updatedAt: Date.now(),
        expanded: true,
      };
      setNodes((prev) => [...prev, folderNode]);
    },
    [nodes, nativeRootPath, notify]
  );

  const renameNode = useCallback(
    async (id: string, rawName: string) => {
      const target = nodes.find((n) => n.id === id);
      if (!target) return;
      const nextName = target.kind === 'file' ? ensureMdExtension(rawName) : rawName.trim();
      if (!nextName || nextName === target.name) return;

      if (window.desktopAPI?.isDesktop && target.filePath) {
        const res = await window.desktopAPI.renamePath(target.filePath, nextName);
        if (!res.ok || !res.newPath) {
          notify(res.error || '重命名失败', 'error');
          return;
        }
        const newId = `fs_${res.newPath}`;
        setNodes((prev) =>
          prev.map((n) =>
            n.id === id
              ? { ...n, id: newId, name: nextName, filePath: res.newPath }
              : n.parentId === id
              ? { ...n, parentId: newId }
              : n
          )
        );
        setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, id: newId } : t)));
        if (activeDocId === id) setActiveDocId(newId);
        return;
      }

      setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, name: nextName, updatedAt: Date.now() } : n)));
    },
    [nodes, activeDocId, notify]
  );

  const deleteNode = useCallback(
    async (id: string) => {
      const target = nodes.find((n) => n.id === id);
      if (!target) return;

      // Collect node and descendants
      const idsToDelete = new Set<string>([id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const n of nodes) {
          if (n.parentId && idsToDelete.has(n.parentId) && !idsToDelete.has(n.id)) {
            idsToDelete.add(n.id);
            changed = true;
          }
        }
      }

      if (window.desktopAPI?.isDesktop && target.filePath) {
        const res = await window.desktopAPI.deletePath(target.filePath);
        if (!res.ok) {
          notify(res.error || '删除失败', 'error');
          return;
        }
      }

      setNodes((prev) => prev.filter((n) => !idsToDelete.has(n.id)));
      setTabs((prev) => {
        const remaining = prev.filter((t) => !idsToDelete.has(t.id));
        if (activeDocId && idsToDelete.has(activeDocId)) {
          setActiveDocId(remaining[0]?.id || null);
        }
        return remaining;
      });
      notify(`已删除「${target.name.replace(/\.md$/i, '')}」`, 'info');
    },
    [nodes, activeDocId, notify]
  );

  const handleOpenLocalFolder = useCallback(async () => {
    if (window.desktopAPI?.isDesktop) {
      const res = await window.desktopAPI.openFolderDialog();
      if (!res) return;
      const rootName = res.rootPath.split(/[\\/]/).filter(Boolean).pop() || res.rootPath;
      const rootNodeId = `fs_${res.rootPath}`;
      const mapped = convertDesktopEntriesToNodes(res.entries);
      const hasRoot = mapped.some((n) => n.id === rootNodeId);
      const withRoot: WorkspaceNode[] = hasRoot
        ? mapped
        : [
            {
              id: rootNodeId,
              name: rootName,
              kind: 'folder',
              parentId: null,
              filePath: res.rootPath,
              updatedAt: Date.now(),
              expanded: true,
            },
            ...mapped.map((n) => (n.parentId === null ? { ...n, parentId: rootNodeId } : n)),
          ];
      setNativeRootPath(res.rootPath);
      setNodes(withRoot);
      setSidebarTab('files');
      setPreferences((p) => ({ ...p, sidebarOpen: true }));
      const firstFile = withRoot.find((n) => n.kind === 'file');
      setTabs(firstFile ? [{ id: firstFile.id, dirty: false, mode: 'wysiwyg' }] : []);
      setActiveDocId(firstFile?.id || null);
      notify(`已打开本地文件夹「${rootName}」(${withRoot.filter((n) => n.kind === 'file').length} 篇文档)`, 'success');
      return;
    }

    // Browser File System Access API fallback
    if ('showDirectoryPicker' in window) {
      try {
        const dirHandle = await (window as unknown as {
          showDirectoryPicker: () => Promise<FileSystemDirectoryHandle>;
        }).showDirectoryPicker();

        const rootFolderId = `imp_dir_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const imported: WorkspaceNode[] = [
          {
            id: rootFolderId,
            name: dirHandle.name,
            kind: 'folder',
            parentId: null,
            updatedAt: Date.now(),
            expanded: true,
          },
        ];
        const fileEntries: Array<{ node: WorkspaceNode; relDir: string; rawContent: string }> = [];
        const imageFiles = new Map<string, File>();

        const walk = async (handle: FileSystemDirectoryHandle, parentId: string, relPrefix: string) => {
          const iter = (handle as unknown as {
            values: () => AsyncIterable<FileSystemHandle>;
          }).values();
          for await (const entry of iter) {
            if (entry.name.startsWith('.')) continue;
            if (entry.kind === 'directory') {
              if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
              const folderId = `imp_dir_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              imported.push({
                id: folderId,
                name: entry.name,
                kind: 'folder',
                parentId,
                updatedAt: Date.now(),
                expanded: true,
              });
              const nextPrefix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
              await walk(entry as FileSystemDirectoryHandle, folderId, nextPrefix);
            } else if (/\.(md|markdown|txt)$/i.test(entry.name)) {
              const file = await (entry as FileSystemFileHandle).getFile();
              const content = await file.text();
              const node: WorkspaceNode = {
                id: `imp_file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                name: entry.name,
                kind: 'file',
                parentId,
                content,
                updatedAt: file.lastModified || Date.now(),
              };
              imported.push(node);
              fileEntries.push({ node, relDir: relPrefix, rawContent: content });
            } else if (/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(entry.name)) {
              const file = await (entry as FileSystemFileHandle).getFile();
              const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
              imageFiles.set(relPath, file);
            }
          }
        };

        await walk(dirHandle, rootFolderId, '');

        // Resolve relative local images referenced in imported markdown files
        if (imageFiles.size > 0 && fileEntries.length > 0) {
          const storedImageCache = new Map<string, string>();
          const resolveRelKey = (baseDir: string, rawRef: string): string => {
            let clean = rawRef.trim().split('#')[0].split('?')[0];
            try {
              clean = decodeURIComponent(clean);
            } catch {
              // keep raw
            }
            const parts = baseDir ? baseDir.split('/').filter(Boolean) : [];
            for (const seg of clean.split(/[\\/]/)) {
              if (!seg || seg === '.') continue;
              if (seg === '..') parts.pop();
              else parts.push(seg);
            }
            return parts.join('/');
          };

          const getStoredImageSrc = async (relKey: string): Promise<string | null> => {
            if (storedImageCache.has(relKey)) return storedImageCache.get(relKey)!;
            const file = imageFiles.get(relKey);
            if (!file) return null;
            const localSrc = await saveImageLocally(file, file.name);
            storedImageCache.set(relKey, localSrc);
            return localSrc;
          };

          for (const item of fileEntries) {
            const imgPattern = /!\[([^\]]*)\]\(([^)]+)\)/g;
            const matches = Array.from(item.rawContent.matchAll(imgPattern));
            let updated = item.rawContent;
            for (const m of matches) {
              const altText = m[1];
              const rawTarget = m[2].trim().replace(/^<|>$/g, '');
              if (/^(https?:|data:|blob:|file:|inkimg:|\/\/|\/src\/assets\/)/i.test(rawTarget)) continue;
              const relKey = resolveRelKey(item.relDir, rawTarget);
              const stored = await getStoredImageSrc(relKey);
              if (stored) {
                updated = updated.replace(m[0], `![${altText}](${stored})`);
              }
            }
            item.node.content = updated;
          }
        }

        if (fileEntries.length > 0) {
          setNodes((prev) => [...prev, ...imported]);
          setSidebarTab('files');
          setPreferences((p) => ({ ...p, sidebarOpen: true }));
          openFile(fileEntries[0].node.id);
          notify(`已打开文件夹「${dirHandle.name}」(${fileEntries.length} 篇文档)`, 'success');
        } else {
          notify('所选文件夹内未找到 Markdown 文档', 'info');
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          notify('打开文件夹取消或当前浏览器不支持', 'info');
        }
      }
    } else {
      notify('当前浏览器不支持目录读取，可使用“导入 .md 文件”', 'info');
    }
  }, [openFile, notify]);

  const handleImportFiles = useCallback(
    async (files: FileList) => {
      const added: WorkspaceNode[] = [];
      for (const file of Array.from(files)) {
        const content = await file.text();
        added.push({
          id: `imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: ensureMdExtension(file.name),
          kind: 'file',
          parentId: null,
          content,
          updatedAt: file.lastModified || Date.now(),
        });
      }
      if (added.length > 0) {
        setNodes((prev) => [...prev, ...added]);
        openFile(added[0].id);
        notify(`已导入 ${added.length} 篇文档`, 'success');
      }
    },
    [openFile, notify]
  );

  // Export handlers
  const handleExportHTML = useCallback(async () => {
    setExportMenuOpen(false);
    if (!activeNode) return;
    const proseEl = editorRef.current?.getProseElement();
    if (!proseEl) {
      notify('请先切换至所见即所得视图再导出 HTML', 'info');
      return;
    }
    try {
      const html = await generateStandaloneHTML(activeNode.name, proseEl, preferences.theme, activeAnnotations);
      const outName = activeNode.name.replace(/\.md$/i, '') + '.html';
      if (window.desktopAPI?.isDesktop) {
        const res = await window.desktopAPI.exportHTML(outName, html);
        if (res.ok) notify('HTML 导出成功', 'success');
        else if (!res.canceled) notify(res.error || '导出失败', 'error');
      } else {
        downloadTextFile(outName, html, 'text/html;charset=utf-8');
        notify('已导出独立 HTML 文件（含高亮批注与附注）', 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : '导出 HTML 失败', 'error');
    }
  }, [activeNode, preferences.theme, activeAnnotations, notify]);

  const handleExportPDF = useCallback(async () => {
    setExportMenuOpen(false);
    if (!activeNode) return;
    const proseEl = editorRef.current?.getProseElement();
    if (!proseEl) {
      notify('请先切换至所见即所得视图再打印 / 导出 PDF', 'info');
      return;
    }
    try {
      const html = await generateStandaloneHTML(activeNode.name, proseEl, 'light', activeAnnotations);
      if (window.desktopAPI?.isDesktop) {
        const outName = activeNode.name.replace(/\.md$/i, '') + '.pdf';
        const res = await window.desktopAPI.exportPDF(outName, html);
        if (res.ok) notify('PDF 导出成功', 'success');
        else if (!res.canceled) notify(res.error || 'PDF 导出失败', 'error');
        return;
      }
      setPrintPreview({
        open: true,
        title: activeNode.name,
        html,
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : '生成打印预览失败', 'error');
    }
  }, [activeNode, activeAnnotations, notify]);

  const handleCopyRichText = useCallback(async () => {
    setExportMenuOpen(false);
    const proseEl = editorRef.current?.getProseElement();
    if (!proseEl) {
      notify('请先切换至排版视图再复制富文本', 'info');
      return;
    }
    try {
      await copyRichTextToClipboard(proseEl);
      notify('已复制富文本，可直接粘贴至公众号或 Notion', 'success');
    } catch {
      notify('复制富文本失败，请检查剪贴板权限', 'error');
    }
  }, [notify]);

  const handleDownloadMarkdown = useCallback(() => {
    setExportMenuOpen(false);
    if (!activeNode) return;
    downloadTextFile(activeNode.name, activeNode.content || '', 'text/markdown;charset=utf-8');
    notify(`已下载「${activeNode.name}」`, 'success');
  }, [activeNode, notify]);

  const handleCopyPath = useCallback(async () => {
    setMoreMenuOpen(false);
    if (!activeNode) return;
    const targetPath = activeNode.filePath || getNodeBreadcrumbs(nodes, activeNode.id).join('/');
    try {
      await navigator.clipboard.writeText(targetPath);
      notify(`已复制路径：${targetPath}`, 'success');
    } catch {
      notify('复制路径失败，请检查剪贴板权限', 'error');
    }
  }, [activeNode, nodes, notify]);

  const handleSaveAs = useCallback(async () => {
    setMoreMenuOpen(false);
    if (!activeNode) return;
    const content = activeNode.content || '';
    const defaultName = ensureMdExtension(activeNode.name);

    if ('showSaveFilePicker' in window) {
      try {
        const handle = await (
          window as unknown as {
            showSaveFilePicker: (opts: {
              suggestedName: string;
              types: Array<{ description: string; accept: Record<string, string[]> }>;
            }) => Promise<FileSystemFileHandle>;
          }
        ).showSaveFilePicker({
          suggestedName: defaultName,
          types: [{ description: 'Markdown 文件', accept: { 'text/markdown': ['.md', '.markdown'] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        notify(`已另存为「${handle.name}」`, 'success');
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }

    const inputName = window.prompt('另存为文件名', defaultName);
    if (!inputName || !inputName.trim()) return;
    const finalName = ensureMdExtension(inputName);
    downloadTextFile(finalName, content, 'text/markdown;charset=utf-8');
    notify(`已另存为「${finalName}」`, 'success');
  }, [activeNode, notify]);

  const clearFindHighlights = useCallback(() => {
    const cssAny = (window as unknown as { CSS?: { highlights?: { delete: (k: string) => void } } }).CSS;
    cssAny?.highlights?.delete('inkpaper-find-match');
    cssAny?.highlights?.delete('inkpaper-find-active');
  }, []);

  const runFindInPage = useCallback(
    (query: string, targetIndex = 0, shouldJumpFocus = false) => {
      const needle = query;
      if (!needle) {
        setFindMatchCount(0);
        setFindMatchIndex(0);
        clearFindHighlights();
        return;
      }

      if (activeTab?.mode === 'source') {
        clearFindHighlights();
        const ta = document.querySelector('textarea[placeholder*="Markdown"]') as HTMLTextAreaElement | null;
        if (!ta) return;
        const lowerText = ta.value.toLowerCase();
        const lowerNeedle = needle.toLowerCase();
        const positions: number[] = [];
        let fromIdx = 0;
        while (true) {
          const found = lowerText.indexOf(lowerNeedle, fromIdx);
          if (found === -1) break;
          positions.push(found);
          fromIdx = found + lowerNeedle.length;
        }
        setFindMatchCount(positions.length);
        if (positions.length === 0) {
          setFindMatchIndex(0);
          return;
        }
        const safeIdx = ((targetIndex % positions.length) + positions.length) % positions.length;
        setFindMatchIndex(safeIdx);
        if (shouldJumpFocus) {
          const start = positions[safeIdx];
          ta.focus();
          ta.setSelectionRange(start, start + needle.length);
          findInputRef.current?.focus();
        }
        return;
      }

      const prose = editorRef.current?.getProseElement();
      if (!prose) return;
      const lowerNeedle = needle.toLowerCase();
      const ranges: Range[] = [];
      const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT);
      let textNode = walker.nextNode() as Text | null;
      while (textNode) {
        const val = textNode.nodeValue || '';
        const lowerVal = val.toLowerCase();
        let idx = 0;
        while (true) {
          const found = lowerVal.indexOf(lowerNeedle, idx);
          if (found === -1) break;
          const r = document.createRange();
          r.setStart(textNode, found);
          r.setEnd(textNode, found + needle.length);
          ranges.push(r);
          idx = found + lowerNeedle.length;
        }
        textNode = walker.nextNode() as Text | null;
      }

      setFindMatchCount(ranges.length);
      if (ranges.length === 0) {
        setFindMatchIndex(0);
        clearFindHighlights();
        return;
      }

      const safeIdx = ((targetIndex % ranges.length) + ranges.length) % ranges.length;
      setFindMatchIndex(safeIdx);
      const activeRange = ranges[safeIdx];

      // Use CSS Custom Highlight API so highlighting never steals focus from the find input
      const HighlightCtor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
      const cssHighlights = (
        window as unknown as {
          CSS?: { highlights?: { set: (k: string, v: unknown) => void; delete: (k: string) => void } };
        }
      ).CSS?.highlights;

      if (HighlightCtor && cssHighlights) {
        const otherRanges = ranges.filter((_, i) => i !== safeIdx);
        if (otherRanges.length > 0) {
          cssHighlights.set('inkpaper-find-match', new HighlightCtor(...otherRanges));
        } else {
          cssHighlights.delete('inkpaper-find-match');
        }
        cssHighlights.set('inkpaper-find-active', new HighlightCtor(activeRange));
      } else if (shouldJumpFocus) {
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(activeRange);
        }
      }

      const rect = activeRange.getBoundingClientRect();
      const container = prose.closest('.print-only-canvas') as HTMLElement | null;
      if (container && (rect.top < 72 || rect.bottom > window.innerHeight - 60)) {
        const cRect = container.getBoundingClientRect();
        container.scrollTop += rect.top - cRect.top - container.clientHeight * 0.35;
      }
    },
    [activeTab?.mode, clearFindHighlights]
  );

  useEffect(() => {
    if (!findBarOpen) {
      clearFindHighlights();
    }
  }, [findBarOpen, activeDocId, activeTab?.mode, clearFindHighlights]);

  const openFindBar = useCallback(() => {
    setMoreMenuOpen(false);
    setFindBarOpen(true);
    setTimeout(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    }, 30);
  }, []);

  // Annotation handlers
  const handleAddAnnotation = useCallback(
    (annotation: DocumentAnnotation, replacedIds: string[] = []) => {
      if (!activeDocId) return;
      const replacedSet = new Set(replacedIds);
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id !== activeDocId) return n;
          const existingList = (n.annotations || []).filter((a) => !replacedSet.has(a.id));
          const existsIdx = existingList.findIndex((a) => a.id === annotation.id);
          const nextAnnotations =
            existsIdx >= 0
              ? existingList.map((a, idx) => (idx === existsIdx ? annotation : a))
              : [...existingList, annotation];
          return { ...n, annotations: nextAnnotations, updatedAt: Date.now() };
        })
      );
      setActiveAnnotationId(annotation.id);
      setRightPanel('annotations');
    },
    [activeDocId]
  );

  const handleAnnotationClick = useCallback(
    (id: string, fallbackMeta?: { quote: string; color: AnnotationColor; resolved: boolean }) => {
      if (activeDocId && fallbackMeta) {
        setNodes((prev) =>
          prev.map((n) => {
            if (n.id !== activeDocId) return n;
            const list = n.annotations || [];
            if (list.some((a) => a.id === id)) return n;
            const now = Date.now();
            return {
              ...n,
              annotations: [
                ...list,
                {
                  id,
                  quote: fallbackMeta.quote || '高亮内容',
                  comment: '',
                  color: fallbackMeta.color,
                  resolved: fallbackMeta.resolved,
                  createdAt: now,
                  updatedAt: now,
                },
              ],
              updatedAt: now,
            };
          })
        );
      }
      setActiveAnnotationId(id);
      setRightPanel('annotations');
    },
    [activeDocId]
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, patch: Partial<Pick<DocumentAnnotation, 'comment' | 'color' | 'resolved'>>) => {
      if (!activeDocId) return;
      let nextColor: AnnotationColor = 'amber';
      let nextResolved = false;
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id !== activeDocId) return n;
          const nextAnnotations = (n.annotations || []).map((a) => {
            if (a.id !== id) return a;
            const updated = { ...a, ...patch, updatedAt: Date.now() };
            nextColor = updated.color;
            nextResolved = updated.resolved;
            return updated;
          });
          return { ...n, annotations: nextAnnotations, updatedAt: Date.now() };
        })
      );
      if (patch.color !== undefined || patch.resolved !== undefined) {
        editorRef.current?.updateAnnotationMark(id, nextColor, nextResolved);
      }
    },
    [activeDocId]
  );

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      if (!activeDocId) return;
      setNodes((prev) =>
        prev.map((n) =>
          n.id === activeDocId
            ? { ...n, annotations: (n.annotations || []).filter((a) => a.id !== id), updatedAt: Date.now() }
            : n
        )
      );
      editorRef.current?.removeAnnotationMark(id);
      setActiveAnnotationId((prev) => (prev === id ? null : prev));
      notify('已删除批注并移除高亮', 'info');
    },
    [activeDocId, notify]
  );

  const handleAskAiWithAnnotation = useCallback((annotation: DocumentAnnotation) => {
    const context = annotation.comment
      ? `${annotation.quote}\n（批注：${annotation.comment}）`
      : annotation.quote;
    setPendingAiQuote({
      text: context,
      rawQuote: annotation.quote,
      annotationId: annotation.id,
    });
    setRightPanel('ai');
  }, []);

  const handleAskAiWithSelection = useCallback(
    (selectedText: string, range?: { from: number; to: number }) => {
      setPendingAiQuote({
        text: selectedText,
        rawQuote: selectedText,
        from: range?.from,
        to: range?.to,
      });
      setRightPanel('ai');
    },
    []
  );

  const handleAddAiReplyToAnnotation = useCallback(
    (payload: {
      quote: string;
      content: string;
      annotationId?: string;
      from?: number;
      to?: number;
    }): { annotationId: string } => {
      const cleanQuote = payload.quote.trim();
      const cleanContent = payload.content.trim();
      const now = Date.now();
      const currentList = activeNode?.annotations || [];

      const mergeIntoExisting = (existingId: string) => {
        setNodes((prev) =>
          prev.map((n) => {
            if (n.id !== activeDocId) return n;
            const list = n.annotations || [];
            const exists = list.some((a) => a.id === existingId);
            if (!exists) {
              return {
                ...n,
                annotations: [
                  ...list,
                  {
                    id: existingId,
                    quote: cleanQuote || '高亮内容',
                    comment: cleanContent,
                    color: 'amber',
                    resolved: false,
                    createdAt: now,
                    updatedAt: now,
                  },
                ],
                updatedAt: now,
              };
            }
            return {
              ...n,
              annotations: list.map((a) =>
                a.id === existingId
                  ? {
                      ...a,
                      comment: a.comment ? `${a.comment}\n\n---\n\n${cleanContent}` : cleanContent,
                      updatedAt: now,
                    }
                  : a
              ),
              updatedAt: now,
            };
          })
        );
        setActiveAnnotationId(existingId);
      };

      // 1. If originated from an existing annotation, append to it
      if (payload.annotationId && currentList.some((a) => a.id === payload.annotationId)) {
        mergeIntoExisting(payload.annotationId);
        notify('已将 AI 回答追加到对应批注', 'success');
        return { annotationId: payload.annotationId };
      }

      // 2. If an annotation already exists with the same exact quote, append to it
      const sameQuoteAnn = currentList.find((a) => a.quote.trim() === cleanQuote);
      if (sameQuoteAnn) {
        mergeIntoExisting(sameQuoteAnn.id);
        notify('已将 AI 回答追加到该段已有批注', 'success');
        return { annotationId: sameQuoteAnn.id };
      }

      // 3. Otherwise try to highlight the quote in the editor (reusing overlapping mark if present)
      const newId = `ann_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const hlResult = editorRef.current?.highlightTextAsAnnotation(
        newId,
        cleanQuote,
        'amber',
        payload.from,
        payload.to
      );

      if (hlResult?.existingId) {
        mergeIntoExisting(hlResult.existingId);
        notify('已将 AI 回答追加到该段已有批注', 'success');
        return { annotationId: hlResult.existingId };
      }

      const newAnnotation: DocumentAnnotation = {
        id: newId,
        quote: cleanQuote,
        comment: cleanContent,
        color: 'amber',
        resolved: false,
        createdAt: now,
        updatedAt: now,
      };

      setNodes((prev) =>
        prev.map((n) =>
          n.id === activeDocId
            ? { ...n, annotations: [...(n.annotations || []), newAnnotation], updatedAt: now }
            : n
        )
      );
      setActiveAnnotationId(newId);
      notify(
        hlResult?.highlighted ? '已高亮原文并添加到批注' : '已添加到批注列表',
        'success'
      );
      return { annotationId: newId };
    },
    [activeDocId, activeNode?.annotations, notify]
  );

  const handleOpenAnnotation = useCallback((id: string) => {
    setActiveAnnotationId(id);
    setRightPanel('annotations');
    editorRef.current?.scrollToAnnotation(id);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === 's') {
        e.preventDefault();
        if (activeDocId) saveDocument(activeDocId);
      } else if (key === 'n' && !e.shiftKey) {
        e.preventDefault();
        createNewFile(null);
      } else if (key === 'b') {
        // Let ProseMirror handle bold if editor is focused; sidebar toggle via Ctrl+Shift+B or Ctrl+\\
        if (e.shiftKey) {
          e.preventDefault();
          setPreferences((p) => ({ ...p, sidebarOpen: !p.sidebarOpen }));
        }
      } else if (key === '\\') {
        e.preventDefault();
        setPreferences((p) => ({ ...p, sidebarOpen: !p.sidebarOpen }));
      } else if (key === '/') {
        e.preventDefault();
        toggleEditorMode();
      } else if (key === 'w') {
        e.preventDefault();
        if (activeDocId) closeTab(activeDocId);
      } else if (key === 'p') {
        e.preventDefault();
        handleExportPDF();
      } else if (key === 'f') {
        e.preventDefault();
        if (e.shiftKey) {
          setPreferences((p) => ({ ...p, sidebarOpen: true }));
          setSidebarTab('search');
        } else if (activeDocId) {
          openFindBar();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDocId, saveDocument, createNewFile, toggleEditorMode, closeTab, handleExportPDF, openFindBar]);

  useEffect(() => {
    if (!window.desktopAPI?.onMenuAction) return;
    return window.desktopAPI.onMenuAction((action) => {
      switch (action) {
        case 'new-file':
          createNewFile(null);
          break;
        case 'open-folder':
          handleOpenLocalFolder();
          break;
        case 'save':
          if (activeDocId) saveDocument(activeDocId);
          break;
        case 'export-html':
          handleExportHTML();
          break;
        case 'export-pdf':
          handleExportPDF();
          break;
        case 'toggle-source':
          toggleEditorMode();
          break;
        case 'toggle-sidebar':
          setPreferences((p) => ({ ...p, sidebarOpen: !p.sidebarOpen }));
          break;
        case 'toggle-theme':
          setPreferences((p) => ({
            ...p,
            theme: p.theme === 'light' ? 'eye' : p.theme === 'eye' ? 'dark' : 'light',
          }));
          break;
        case 'toggle-focus':
          setPreferences((p) => ({ ...p, focusMode: !p.focusMode }));
          break;
        case 'settings':
          setSettingsOpen(true);
          break;
      }
    });
  }, [activeDocId, createNewFile, handleOpenLocalFolder, saveDocument, handleExportHTML, handleExportPDF, toggleEditorMode]);

  // Open markdown files passed via OS "Open with" (CLI startup args & single-instance forwarding)
  const openExternalFilePath = useCallback(
    async (filePath: string) => {
      if (!window.desktopAPI?.openFileByPath) return;
      const entry = await window.desktopAPI.openFileByPath(filePath);
      if (!entry) {
        notify(`无法打开文件：${filePath}`, 'error');
        return;
      }
      const nodeId = `fs_${entry.filePath}`;
      setNodes((prev) => {
        const idx = prev.findIndex((n) => n.id === nodeId || n.filePath === entry.filePath);
        if (idx >= 0) {
          return prev.map((n, i) =>
            i === idx ? { ...n, content: entry.content ?? n.content, updatedAt: entry.updatedAt } : n
          );
        }
        return [
          ...prev,
          {
            id: nodeId,
            name: entry.name,
            kind: 'file',
            parentId: null,
            filePath: entry.filePath,
            content: entry.content ?? '',
            updatedAt: entry.updatedAt,
          },
        ];
      });
      setTabs((prev) => {
        if (prev.some((t) => t.id === nodeId)) {
          return prev.map((t) => (t.id === nodeId ? { ...t, dirty: false } : t));
        }
        return [...prev, { id: nodeId, dirty: false, mode: 'wysiwyg' }];
      });
      setActiveDocId(nodeId);
      setActiveHeadingIndex(0);
      notify(`已打开「${entry.name.replace(/\.(md|markdown|txt)$/i, '')}」`, 'success');
    },
    [notify]
  );

  useEffect(() => {
    if (!window.desktopAPI?.isDesktop) return;
    let cancelled = false;
    void window.desktopAPI.takePendingFiles?.().then(async (files) => {
      if (cancelled || !files?.length) return;
      for (const filePath of files) {
        if (cancelled) break;
        await openExternalFilePath(filePath);
      }
    });
    const unlisten = window.desktopAPI.onOpenExternalFile?.((filePath) => {
      void openExternalFilePath(filePath);
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [openExternalFilePath]);

  // Sidebar drag resize
  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = preferences.sidebarWidth;
    const onMove = (moveEvent: MouseEvent) => {
      const next = Math.min(420, Math.max(210, startWidth + (moveEvent.clientX - startX)));
      setPreferences((p) => ({ ...p, sidebarWidth: next }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--paper-bg)] text-[var(--paper-ink)]">
      {/* Hidden image uploader for toolbar button */}
      <input
        ref={imageToolbarInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) editorRef.current?.insertImageFile(file);
          e.target.value = '';
        }}
      />

      {/* Top Window Chrome & Multi-Tab Bar */}
      <header
        data-tauri-drag-region
        className="no-print app-drag h-[44px] shrink-0 flex items-center justify-between bg-[var(--paper-sidebar)] select-none"
      >
        {/* Left: Brand Wordmark & Sidebar Toggle */}
        <div
          data-tauri-drag-region
          className={`flex items-center gap-2.5 h-full shrink-0 pr-3 border-r border-[var(--paper-border)]/80 border-b border-b-[var(--paper-border)] ${
            isMacDesktop ? 'pl-[76px]' : 'pl-3.5'
          }`}
        >
          <span
            data-tauri-drag-region
            className="font-editorial text-[16px] font-bold tracking-tight text-[var(--paper-ink)] whitespace-nowrap shrink-0"
          >
            知页
          </span>
          <button
            type="button"
            onClick={() => setPreferences((p) => ({ ...p, sidebarOpen: !p.sidebarOpen }))}
            className={`app-no-drag inline-flex items-center justify-center p-1.5 rounded-md transition-colors ${
              preferences.sidebarOpen
                ? 'text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]'
                : 'text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]'
            }`}
            title={preferences.sidebarOpen ? '收起侧栏 (Ctrl+\\)' : '展开侧栏 (Ctrl+\\)'}
            aria-label={preferences.sidebarOpen ? '收起侧栏' : '展开侧栏'}
          >
            <PanelLeft className="w-[17px] h-[17px]" strokeWidth={1.75} />
          </button>
        </div>

        {/* Center: Multi-Document Tab Bar (empty space stays draggable) */}
        <div
          data-tauri-drag-region
          className="relative flex-1 min-w-0 h-full flex items-end shadow-[inset_0_-1px_0_0_var(--paper-border)]"
        >
          {/* Scrollable tab strip */}
          <div data-tauri-drag-region className="relative flex-1 min-w-0 h-full">
            <div
              ref={tabBarScrollRef}
              data-tauri-drag-region
              onScroll={updateTabOverflow}
              className="h-full flex items-end overflow-x-auto overflow-y-hidden no-scrollbar px-1.5 gap-0.5"
            >
              {tabs.map((tab) => {
                const node = nodes.find((n) => n.id === tab.id);
                if (!node) return null;
                const active = tab.id === activeDocId;
                const title = node.name.replace(/\.md$/i, '');
                return (
                  <div
                    key={tab.id}
                    data-tab-id={tab.id}
                    title={title}
                    onClick={() => {
                      setActiveDocId(tab.id);
                      setActiveHeadingIndex(0);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const menuWidth = 168;
                      const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8);
                      const y = Math.min(e.clientY, window.innerHeight - 130);
                      setTabContextMenu({ tabId: tab.id, x: Math.max(8, x), y: Math.max(8, y) });
                    }}
                    onAuxClick={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        closeTab(tab.id);
                      }
                    }}
                    className={`app-no-drag group flex items-center gap-1.5 h-[35px] flex-1 basis-[150px] max-w-[180px] min-w-[84px] px-2.5 rounded-t-md cursor-pointer transition-colors text-[12.5px] font-ui ${
                      active
                        ? 'bg-[var(--paper-bg)] text-[var(--paper-ink)] font-medium border-t border-x border-[var(--paper-border)]'
                        : 'text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]/70'
                    }`}
                  >
                    <span className="flex-1 min-w-0 truncate">{title}</span>
                    {tab.dirty ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeTab(tab.id);
                        }}
                        className="w-4 h-4 flex items-center justify-center rounded hover:bg-[var(--paper-hover)] shrink-0"
                        title="未保存 · 点击关闭"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--paper-accent)] group-hover:hidden" />
                        <X className="w-3 h-3 hidden group-hover:block text-[var(--paper-ink-muted)]" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeTab(tab.id);
                        }}
                        className="w-4 h-4 flex items-center justify-center rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] transition-colors shrink-0"
                        title="关闭标签页"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Keep + right beside the last tab when there is room (like browser tabs) */}
              {!tabOverflow.any && (
                <button
                  type="button"
                  onClick={() => createNewFile(null)}
                  className="app-no-drag mb-[5px] ml-1 p-1.5 rounded-md text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors shrink-0"
                  title="新建文档 (Ctrl+N)"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Subtle edge fade gradients when tabs overflow horizontally */}
            {tabOverflow.left && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-0 bottom-[1px] w-6 bg-gradient-to-r from-[var(--paper-sidebar)] to-transparent"
              />
            )}
            {tabOverflow.right && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 bottom-[1px] w-6 bg-gradient-to-l from-[var(--paper-sidebar)] to-transparent"
              />
            )}
          </div>

          {/* Pinned right controls: New tab (+) when overflowing, and overflow tab list dropdown */}
          <div className="app-no-drag flex items-center gap-0.5 px-1 mb-[5px] shrink-0">
            {tabOverflow.any && (
              <button
                type="button"
                onClick={() => createNewFile(null)}
                className="p-1.5 rounded-md text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors shrink-0"
                title="新建文档 (Ctrl+N)"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}

            {(tabOverflow.any || tabs.length > 3) && (
              <div className="relative" ref={tabListMenuRef}>
                <button
                  type="button"
                  onClick={() => setTabListMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md text-[11px] font-ui transition-colors shrink-0 ${
                    tabListMenuOpen
                      ? 'bg-[var(--paper-active)] text-[var(--paper-ink)]'
                      : 'text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]'
                  }`}
                  title={`查看全部打开的标签页（${tabs.length}）`}
                >
                  <span className="font-mono-code tabular-nums">{tabs.length}</span>
                  <ChevronDown className="w-3 h-3" />
                </button>

                {tabListMenuOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-60 max-h-[340px] flex flex-col rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-lg z-50 font-ui overflow-hidden">
                    <div className="px-3 py-2 text-[11px] font-medium text-[var(--paper-ink-muted)] border-b border-[var(--paper-border)] flex items-center justify-between">
                      <span>已打开文档 ({tabs.length})</span>
                      {tabs.length > 1 && activeDocId && (
                        <button
                          type="button"
                          onClick={() => {
                            setTabs((prev) => prev.filter((t) => t.id === activeDocId));
                            setTabListMenuOpen(false);
                          }}
                          className="text-[11px] text-[var(--paper-ink-muted)] hover:text-[var(--paper-danger)] transition-colors"
                        >
                          关闭其他
                        </button>
                      )}
                    </div>
                    <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
                      {tabs.map((tab) => {
                        const node = nodes.find((n) => n.id === tab.id);
                        if (!node) return null;
                        const active = tab.id === activeDocId;
                        const title = node.name.replace(/\.md$/i, '');
                        return (
                          <div
                            key={`menu-${tab.id}`}
                            onClick={() => {
                              setActiveDocId(tab.id);
                              setActiveHeadingIndex(0);
                              setTabListMenuOpen(false);
                            }}
                            className={`group flex items-center gap-2 px-2.5 py-1.5 rounded-md cursor-pointer text-[12.5px] transition-colors ${
                              active
                                ? 'bg-[var(--paper-accent-soft)] text-[var(--paper-accent)] font-medium'
                                : 'text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                tab.dirty
                                  ? 'bg-[var(--paper-accent)]'
                                  : active
                                  ? 'bg-[var(--paper-accent)]/60'
                                  : 'bg-transparent'
                              }`}
                            />
                            <span className="flex-1 min-w-0 truncate">{title}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                closeTab(tab.id);
                              }}
                              className="w-4 h-4 flex items-center justify-center rounded opacity-0 group-hover:opacity-100 hover:bg-[var(--paper-active)] text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] transition-opacity shrink-0"
                              title="关闭标签页"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Single-line Utility Actions */}
        <div className="app-no-drag flex items-center gap-1 pr-2.5 pl-2 h-full shrink-0 border-l border-[var(--paper-border)]/80 border-b border-b-[var(--paper-border)]">
          {activeNode && (
            <>
              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((v) => !v)}
                  className="p-1.5 rounded-md text-[var(--paper-ink-secondary)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors shrink-0"
                  title="导出"
                  aria-label="导出"
                >
                  <Download className="w-4 h-4" />
                </button>
                {exportMenuOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-48 rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-lg p-1 z-50 font-ui">
                    <ExportItem icon={FileCode2} label="导出 HTML" sub="含右侧批注与公式" onClick={handleExportHTML} />
                    <ExportItem icon={Printer} label="打印 / 导出 PDF" sub="实时预览与右侧批注" onClick={handleExportPDF} />
                    <ExportItem icon={Copy} label="复制富文本" sub="兼容公众号/Word" onClick={handleCopyRichText} />
                    <div className="my-1 border-t border-[var(--paper-border)]" />
                    <ExportItem icon={FileDown} label="下载 Markdown" sub=".md 纯文本" onClick={handleDownloadMarkdown} />
                    <ExportItem
                      icon={Save}
                      label="立即保存"
                      sub="Ctrl/⌘ + S"
                      onClick={() => {
                        setExportMenuOpen(false);
                        if (activeDocId) saveDocument(activeDocId);
                      }}
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setRightPanel((p) => (p === 'annotations' ? 'none' : 'annotations'))}
                className={`p-1.5 rounded-md transition-colors shrink-0 ${
                  rightPanel === 'annotations'
                    ? 'bg-[var(--paper-accent-soft)] text-[var(--paper-accent)]'
                    : 'text-[var(--paper-ink-secondary)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]'
                }`}
                title="高亮批注面板"
                aria-label="高亮批注面板"
              >
                <Highlighter className="w-4 h-4" />
              </button>

              <div className="relative" ref={moreMenuRef}>
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  className={`p-1.5 rounded-md transition-colors shrink-0 ${
                    moreMenuOpen
                      ? 'bg-[var(--paper-active)] text-[var(--paper-ink)]'
                      : 'text-[var(--paper-ink-secondary)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]'
                  }`}
                  title="更多操作"
                  aria-label="更多操作"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                {moreMenuOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-52 rounded-xl border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-[0_8px_28px_rgba(0,0,0,0.12)] p-1.5 z-50 font-ui">
                    <MenuActionItem
                      icon={FolderOpen}
                      label="打开文件夹"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        handleOpenLocalFolder();
                      }}
                    />
                    <MenuActionItem
                      icon={Copy}
                      label="复制路径"
                      onClick={handleCopyPath}
                    />
                    <div className="my-1.5 border-t border-[var(--paper-border)] mx-1" />
                    <MenuActionItem
                      icon={Save}
                      label="另存为"
                      onClick={handleSaveAs}
                    />
                    <div className="my-1.5 border-t border-[var(--paper-border)] mx-1" />
                    <MenuActionItem
                      icon={Search}
                      label="查找页面内容"
                      onClick={openFindBar}
                    />
                    <div className="my-1.5 border-t border-[var(--paper-border)] mx-1" />
                    <MenuActionItem
                      icon={activeTab?.mode === 'source' ? Eye : Code2}
                      label={activeTab?.mode === 'source' ? '切换为即时渲染' : '切换为源码模式'}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        toggleEditorMode();
                      }}
                    />
                    <MenuActionItem
                      icon={Settings}
                      label="偏好设置"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setSettingsOpen(true);
                      }}
                    />
                  </div>
                )}
              </div>

              <span
                className="p-1.5 rounded-md text-[var(--paper-ink-muted)] cursor-default select-none shrink-0"
                title={
                  preferences.theme === 'light'
                    ? '当前主题：和纸浅色（请在更多操作中切换）'
                    : preferences.theme === 'eye'
                    ? '当前主题：护眼淡绿（请在更多操作中切换）'
                    : '当前主题：夜墨深色（请在更多操作中切换）'
                }
                aria-label={
                  preferences.theme === 'light'
                    ? '当前主题：和纸浅色'
                    : preferences.theme === 'eye'
                    ? '当前主题：护眼淡绿'
                    : '当前主题：夜墨深色'
                }
              >
                {preferences.theme === 'dark' ? (
                  <Moon className="w-4 h-4" />
                ) : preferences.theme === 'eye' ? (
                  <Leaf className="w-4 h-4 text-[var(--paper-accent)]" />
                ) : (
                  <Sun className="w-4 h-4" />
                )}
              </span>

              <button
                type="button"
                onClick={() => setRightPanel((p) => (p === 'ai' ? 'none' : 'ai'))}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-ui font-medium transition-colors whitespace-nowrap shrink-0 ${
                  rightPanel === 'ai'
                    ? 'bg-[var(--paper-accent)] text-[var(--paper-accent-ink)]'
                    : 'bg-[var(--paper-accent-soft)] text-[var(--paper-accent)] hover:brightness-95 dark:hover:brightness-110'
                }`}
                title="询问知页 AI 助手"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">询问 AI</span>
              </button>
            </>
          )}

          {!activeNode && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-1.5 rounded-md text-[var(--paper-ink-secondary)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
              title="偏好设置"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}

          {isDesktop && !isMacDesktop && (
            <div className="flex items-center ml-1 pl-1 border-l border-[var(--paper-border)]">
              <button
                type="button"
                onClick={() => window.desktopAPI?.windowControl('minimize')}
                className="p-1.5 rounded text-[var(--paper-ink-muted)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)]"
                aria-label="最小化"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => window.desktopAPI?.windowControl('maximize')}
                className="p-1.5 rounded text-[var(--paper-ink-muted)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)]"
                aria-label="最大化"
              >
                <Square className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => window.desktopAPI?.windowControl('close')}
                className="p-1.5 rounded text-[var(--paper-ink-muted)] hover:bg-[var(--paper-danger)] hover:text-white"
                aria-label="关闭窗口"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {preferences.sidebarOpen && (
          <>
            <Sidebar
              width={preferences.sidebarWidth}
              activeTab={sidebarTab}
              onTabChange={setSidebarTab}
              nodes={nodes}
              activeDocId={activeDocId}
              dirtyIds={dirtyIds}
              outline={outline}
              activeHeadingIndex={activeHeadingIndex}
              onSelectFile={openFile}
              onToggleFolder={(id) =>
                setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, expanded: !n.expanded } : n)))
              }
              onCreateFile={createNewFile}
              onCreateFolder={createNewFolder}
              onRenameNode={renameNode}
              onDeleteNode={deleteNode}
              onOpenLocalFolder={handleOpenLocalFolder}
              onImportFiles={handleImportFiles}
              onJumpToHeading={(idx) => {
                setActiveHeadingIndex(idx);
                if (activeTab?.mode === 'source') {
                  toggleEditorMode();
                  setTimeout(() => editorRef.current?.scrollToHeading(idx), 100);
                } else {
                  editorRef.current?.scrollToHeading(idx);
                }
              }}
            />
            <div
              onMouseDown={handleResizeStart}
              className="no-print w-1 -ml-0.5 cursor-col-resize hover:bg-[var(--paper-accent)]/35 transition-colors shrink-0 z-10"
              title="拖拽调整侧栏宽度"
            />
          </>
        )}

        {/* Paper Canvas */}
        <main className="relative flex-1 min-w-0 h-full flex flex-col bg-[var(--paper-bg)]">
          {activeNode && activeTab ? (
            <>
              <MarkdownEditor
                ref={editorRef}
                documentId={activeNode.id}
                documentPath={activeNode.filePath}
                markdown={activeNode.content || ''}
                mode={activeTab.mode}
                preferences={preferences}
                annotations={activeAnnotations}
                activeAnnotationId={activeAnnotationId}
                onChange={handleContentChange}
                onNotify={notify}
                onActiveHeadingChange={setActiveHeadingIndex}
                onAddAnnotation={handleAddAnnotation}
                onAnnotationClick={handleAnnotationClick}
                onAskAiWithSelection={handleAskAiWithSelection}
              />
              {activeTab.mode !== 'source' && !preferences.sidebarOpen && (
                <FloatingOutline
                  outline={outline}
                  activeIndex={activeHeadingIndex}
                  onJump={(idx) => {
                    setActiveHeadingIndex(idx);
                    editorRef.current?.scrollToHeading(idx);
                  }}
                />
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
              <p className="font-editorial text-2xl font-semibold text-[var(--paper-ink)] mb-2">
                铺开一张空白和纸
              </p>
              <p className="text-sm text-[var(--paper-ink-muted)] font-ui mb-6 max-w-sm leading-relaxed">
                从左侧选择一篇文档开始阅读与编辑，或新建空白手稿落笔。
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => createNewFile(null)}
                  className="px-4 py-2 rounded-md text-xs font-medium bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] hover:bg-[var(--paper-accent-hover)] transition-colors whitespace-nowrap"
                >
                  新建文档
                </button>
                <button
                  type="button"
                  onClick={handleOpenLocalFolder}
                  className="px-4 py-2 rounded-md text-xs font-medium border border-[var(--paper-border-strong)] text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] transition-colors whitespace-nowrap"
                >
                  打开本地文件夹
                </button>
              </div>
            </div>
          )}
        </main>

        {/* Right Side Panel: Annotations OR AI Assistant */}
        {activeNode && (
          <>
            <AnnotationsPanel
              open={rightPanel === 'annotations'}
              annotations={activeAnnotations}
              activeAnnotationId={activeAnnotationId}
              onSelect={(id) => {
                setActiveAnnotationId(id);
                editorRef.current?.scrollToAnnotation(id);
              }}
              onUpdate={handleUpdateAnnotation}
              onDelete={handleDeleteAnnotation}
              onAskAi={handleAskAiWithAnnotation}
              onClose={() => setRightPanel('none')}
            />
            <AiAssistantDrawer
              open={rightPanel === 'ai'}
              documentTitle={activeNode.name}
              documentContent={activeNode.content || ''}
              annotations={activeAnnotations}
              aiConfig={preferences.aiConfig}
              pendingQuote={pendingAiQuote}
              onClearPendingQuote={() => setPendingAiQuote(null)}
              onGetSelection={() => editorRef.current?.getSelectionContext() || null}
              onInsertMarkdown={(text) => editorRef.current?.insertMarkdownAtCursor(text)}
              onReplaceDocument={(text) => editorRef.current?.replaceDocumentMarkdown(text)}
              onReplaceSegment={(oldText, newText, from, to) =>
                editorRef.current?.replaceMarkdownSegment(oldText, newText, from, to) || {
                  applied: false,
                  previousMarkdown: activeNode.content || '',
                }
              }
              onAddReplyToAnnotation={handleAddAiReplyToAnnotation}
              onOpenAnnotation={handleOpenAnnotation}
              onNotify={notify}
              onClose={() => setRightPanel('none')}
            />
          </>
        )}
      </div>

      {/* Minimal Bottom Status Bar — Real Unboxed Metadata Only */}
      <footer className="no-print h-[30px] shrink-0 px-3.5 flex items-center justify-between gap-4 border-t border-[var(--paper-border)] bg-[var(--paper-sidebar)] text-[11.5px] font-ui text-[var(--paper-ink-muted)] select-none">
        <div className="flex items-center gap-3 min-w-0 truncate">
          {activeNode && (
            <span className="whitespace-nowrap shrink-0">
              {activeTab?.dirty ? '未保存' : `已保存 · ${formatRelativeTime(lastSavedAt)}`}
            </span>
          )}

          <button
            type="button"
            onClick={() =>
              setPreferences((p) => ({ ...p, theme: p.theme === 'eye' ? 'light' : 'eye' }))
            }
            className={`inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
              preferences.theme === 'eye'
                ? 'text-[var(--paper-accent)] font-medium'
                : 'hover:text-[var(--paper-ink)]'
            }`}
            title={preferences.theme === 'eye' ? '当前为护眼淡绿（点击切回和纸浅色）' : '切换为护眼淡绿主题'}
          >
            <Leaf className="w-3 h-3" />
            护眼
          </button>
        </div>

        {activeNode && (
          <div className="relative flex items-center gap-2.5 shrink-0 tabular-nums font-mono-code text-[11px]" ref={statsPopoverRef}>
            <button
              type="button"
              onClick={() => setStatsPopoverOpen((v) => !v)}
              className="flex items-center gap-2 hover:text-[var(--paper-ink)] transition-colors whitespace-nowrap"
              title="查看详细字数统计"
            >
              <span>{metrics.totalWords} 词</span>
              <span aria-hidden="true">·</span>
              <span className="hidden sm:inline">{metrics.charactersNoSpace} 字符</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden md:inline">{metrics.paragraphs} 段</span>
              <span aria-hidden="true" className="hidden md:inline">·</span>
              <span>约 {metrics.readingMinutes} 分钟</span>
            </button>

            {statsPopoverOpen && (
              <div className="absolute right-0 bottom-full mb-2 w-56 rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-lg p-3.5 text-xs font-ui text-[var(--paper-ink)] z-50 space-y-2">
                <div className="font-semibold pb-1.5 border-b border-[var(--paper-border)]">文档统计</div>
                <StatRow label="总字词数" value={metrics.totalWords} />
                <StatRow label="中文字数" value={metrics.cjkChars} />
                <StatRow label="英文词数" value={metrics.englishWords} />
                <StatRow label="字符（含空格）" value={metrics.characters} />
                <StatRow label="字符（不含空格）" value={metrics.charactersNoSpace} />
                <StatRow label="段落数" value={metrics.paragraphs} />
                <StatRow label="预估阅读时长" value={`${metrics.readingMinutes} 分钟`} />
              </div>
            )}
          </div>
        )}
      </footer>

      {/* Modals */}
      <SettingsModal
        open={settingsOpen}
        preferences={preferences}
        onChange={setPreferences}
        onClose={() => setSettingsOpen(false)}
      />

      <DesktopGuideModal
        open={guideOpen}
        isDesktop={isDesktop}
        onClose={() => setGuideOpen(false)}
      />

      <PrintPreviewModal
        open={printPreview.open}
        title={printPreview.title}
        html={printPreview.html}
        onDownloadHtml={() => {
          const outName = (printPreview.title || 'document').replace(/\.md$/i, '') + '.html';
          downloadTextFile(outName, printPreview.html, 'text/html;charset=utf-8');
          notify('已下载打印版 HTML，在浏览器打开按 Ctrl/⌘+P 即可另存为 PDF', 'success');
        }}
        onClose={() => setPrintPreview((prev) => ({ ...prev, open: false }))}
        onNotify={(msg, tone) => notify(msg, tone || 'info')}
      />

      {/* Tab Right-Click Context Menu */}
      {tabContextMenu && (() => {
        const targetIdx = tabs.findIndex((t) => t.id === tabContextMenu.tabId);
        const hasRightTabs = targetIdx !== -1 && targetIdx < tabs.length - 1;
        return (
          <div
            ref={tabContextMenuRef}
            style={{ top: `${tabContextMenu.y}px`, left: `${tabContextMenu.x}px` }}
            className="no-print fixed z-50 w-[168px] rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-[0_8px_24px_rgba(0,0,0,0.12)] p-1 font-ui text-[12.5px]"
          >
            <button
              type="button"
              onClick={() => {
                const id = tabContextMenu.tabId;
                setTabContextMenu(null);
                closeTab(id);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-md text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
            >
              关闭当前标签页
            </button>
            <button
              type="button"
              disabled={!hasRightTabs}
              onClick={() => {
                if (targetIdx === -1) return;
                const toClose = tabs.slice(targetIdx + 1).map((t) => t.id);
                const fallbackId =
                  activeDocId && toClose.includes(activeDocId) ? tabContextMenu.tabId : undefined;
                setTabContextMenu(null);
                requestCloseTabs(toClose, fallbackId);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-md text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              关闭右侧标签页
            </button>
            <div className="my-1 border-t border-[var(--paper-border)] mx-1" />
            <button
              type="button"
              onClick={() => {
                const toClose = tabs.map((t) => t.id);
                setTabContextMenu(null);
                requestCloseTabs(toClose, null);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-md text-[var(--paper-danger)] hover:bg-[var(--paper-danger-soft)] transition-colors"
            >
              关闭所有标签页
            </button>
          </div>
        );
      })()}

      {/* Unsaved Changes Confirmation Modal (when closing dirty tab with auto-save off) */}
      {unsavedClosePrompt && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4"
          onClick={() => setUnsavedClosePrompt(null)}
        >
          <div
            className="w-full max-w-[400px] rounded-xl border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-2xl overflow-hidden font-ui"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-4">
              <h3 className="text-[15px] font-semibold text-[var(--paper-ink)] mb-2">
                是否保存更改？
              </h3>
              <p className="text-[13px] text-[var(--paper-ink-secondary)] leading-relaxed">
                当前未开启「自动保存」，{unsavedClosePrompt.label}有未保存的修改。关闭标签页前是否保存？
              </p>
            </div>
            <div className="px-5 py-3 border-t border-[var(--paper-border)] bg-[var(--paper-sidebar)]/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnsavedClosePrompt(null)}
                className="px-3 py-1.5 rounded-md text-xs text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const prompt = unsavedClosePrompt;
                  setUnsavedClosePrompt(null);
                  setNodes((prev) =>
                    prev.map((n) => {
                      if (prompt.dirtyIds.includes(n.id) && savedContentRef.current.has(n.id)) {
                        return { ...n, content: savedContentRef.current.get(n.id) };
                      }
                      return n;
                    })
                  );
                  performCloseTabs(prompt.tabIds, prompt.fallbackActiveId);
                }}
                className="px-3 py-1.5 rounded-md text-xs text-[var(--paper-danger)] border border-[var(--paper-danger)]/30 hover:bg-[var(--paper-danger-soft)] transition-colors"
              >
                不保存
              </button>
              <button
                type="button"
                onClick={async () => {
                  const prompt = unsavedClosePrompt;
                  setUnsavedClosePrompt(null);
                  for (const id of prompt.dirtyIds) {
                    await saveDocument(id, true);
                  }
                  performCloseTabs(prompt.tabIds, prompt.fallbackActiveId);
                }}
                className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] hover:bg-[var(--paper-accent-hover)] transition-colors"
              >
                保存并关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Find-in-Page Bar */}
      {findBarOpen && (
        <div className="no-print fixed top-[52px] right-4 z-50 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-lg font-ui">
          <Search className="w-3.5 h-3.5 text-[var(--paper-ink-muted)] shrink-0" />
          <input
            ref={findInputRef}
            type="text"
            value={findQuery}
            onCompositionStart={() => {
              isFindComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isFindComposingRef.current = false;
              const val = e.currentTarget.value;
              setFindQuery(val);
              runFindInPage(val, 0, false);
            }}
            onChange={(e) => {
              const val = e.target.value;
              setFindQuery(val);
              if (!isFindComposingRef.current) {
                runFindInPage(val, 0, false);
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || isFindComposingRef.current) return;
              if (e.key === 'Enter') {
                e.preventDefault();
                runFindInPage(findQuery, e.shiftKey ? findMatchIndex - 1 : findMatchIndex + 1, true);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setFindBarOpen(false);
              }
            }}
            placeholder="查找页面内容..."
            className="w-44 bg-transparent text-[12.5px] text-[var(--paper-ink)] placeholder:text-[var(--paper-ink-muted)]/70 outline-none"
          />
          {findQuery && (
            <span className="text-[11px] font-mono-code tabular-nums text-[var(--paper-ink-muted)] px-1 whitespace-nowrap">
              {findMatchCount > 0 ? `${findMatchIndex + 1}/${findMatchCount}` : '0/0'}
            </span>
          )}
          <button
            type="button"
            disabled={findMatchCount === 0}
            onClick={() => runFindInPage(findQuery, findMatchIndex - 1, true)}
            className="p-1 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink-secondary)] disabled:opacity-35"
            title="上一个 (Shift+Enter)"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={findMatchCount === 0}
            onClick={() => runFindInPage(findQuery, findMatchIndex + 1, true)}
            className="p-1 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink-secondary)] disabled:opacity-35"
            title="下一个 (Enter)"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFindBarOpen(false)}
            className="p-1 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)]"
            title="关闭 (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Lightweight Toast Notification */}
      {toast && (
        <div
          className={`no-print fixed right-5 bottom-11 z-50 px-3.5 py-2 rounded-lg border text-xs font-ui shadow-md transition-opacity ${
            toast.tone === 'error'
              ? 'bg-[var(--paper-danger-soft)] border-[var(--paper-danger)]/35 text-[var(--paper-danger)]'
              : toast.tone === 'success'
              ? 'bg-[var(--paper-elevated)] border-[var(--paper-border-strong)] text-[var(--paper-ink)]'
              : 'bg-[var(--paper-elevated)] border-[var(--paper-border)] text-[var(--paper-ink-secondary)]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

function MenuActionItem({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Download;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[13px] text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
    >
      <Icon className="w-4 h-4 shrink-0 text-[var(--paper-ink-secondary)]" strokeWidth={1.75} />
      <span className="truncate">{label}</span>
    </button>
  );
}

function ExportItem({
  icon: Icon,
  label,
  sub,
  onClick,
}: {
  icon: typeof FileCode2;
  label: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left hover:bg-[var(--paper-hover)] transition-colors"
    >
      <Icon className="w-3.5 h-3.5 text-[var(--paper-ink-muted)] shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-[var(--paper-ink)] leading-tight">{label}</div>
        <div className="text-[10.5px] text-[var(--paper-ink-muted)] mt-0.5">{sub}</div>
      </div>
    </button>
  );
}

function StatRow({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex items-center justify-between text-[12px]">
      <span className="text-[var(--paper-ink-muted)]">{label}</span>
      <span className="font-mono-code tabular-nums text-[var(--paper-ink)]">{value}</span>
    </div>
  );
}
