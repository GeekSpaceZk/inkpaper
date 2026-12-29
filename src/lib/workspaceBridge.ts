import { EditorPreferences, WorkspaceNode, ElectronFileEntry } from '../types';
import { SAMPLE_WORKSPACE_NODES } from './sampleWorkspace';

const STORAGE_NODES_KEY = 'inkpaper_workspace_nodes_v1';
const STORAGE_PREFS_KEY = 'inkpaper_preferences_v1';
const STORAGE_TABS_KEY = 'inkpaper_tabs_v1';

export const DEFAULT_PREFERENCES: EditorPreferences = {
  theme: 'light',
  fontFamily: 'serif',
  fontSize: 16,
  pageWidth: 'standard',
  focusMode: false,
  typewriterMode: false,
  autoSave: true,
  sidebarOpen: true,
  sidebarWidth: 256,
  imageHost: {
    enabled: false,
    endpointUrl: '',
    method: 'POST',
    fieldName: 'file',
    authHeader: '',
    responseUrlPath: 'data.url',
  },
  aiConfig: {
    enabled: false,
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
  },
};

export function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.electronAPI?.isElectron);
}

export function loadWebNodes(): WorkspaceNode[] {
  try {
    const raw = localStorage.getItem(STORAGE_NODES_KEY);
    if (!raw) return SAMPLE_WORKSPACE_NODES;
    const parsed = JSON.parse(raw) as WorkspaceNode[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback to sample workspace
  }
  return SAMPLE_WORKSPACE_NODES;
}

export function saveWebNodes(nodes: WorkspaceNode[]): void {
  try {
    localStorage.setItem(STORAGE_NODES_KEY, JSON.stringify(nodes));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function loadPreferences(): EditorPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<EditorPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      imageHost: {
        ...DEFAULT_PREFERENCES.imageHost,
        ...(parsed.imageHost || {}),
      },
      aiConfig: {
        ...DEFAULT_PREFERENCES.aiConfig,
        ...(parsed.aiConfig || {}),
      },
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: EditorPreferences): void {
  try {
    localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

export function loadOpenTabState(): { openIds: string[]; activeId: string | null } | null {
  try {
    const raw = localStorage.getItem(STORAGE_TABS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.openIds)) {
      return { openIds: parsed.openIds, activeId: parsed.activeId || null };
    }
  } catch {
    // Ignore
  }
  return null;
}

export function saveOpenTabState(openIds: string[], activeId: string | null): void {
  try {
    localStorage.setItem(STORAGE_TABS_KEY, JSON.stringify({ openIds, activeId }));
  } catch {
    // Ignore
  }
}

export function convertElectronEntriesToNodes(entries: ElectronFileEntry[]): WorkspaceNode[] {
  const pathToId = new Map<string, string>();
  const normalized = entries.map((entry) => {
    const id = `fs_${entry.filePath}`;
    pathToId.set(entry.filePath, id);
    return { entry, id };
  });

  return normalized.map(({ entry, id }) => {
    const lastSep = Math.max(entry.filePath.lastIndexOf('/'), entry.filePath.lastIndexOf('\\'));
    const parentPath = lastSep > 0 ? entry.filePath.slice(0, lastSep) : '';
    const parentId = pathToId.get(parentPath) ?? null;

    return {
      id,
      name: entry.name,
      kind: entry.kind,
      parentId,
      filePath: entry.filePath,
      content: entry.content,
      updatedAt: entry.updatedAt,
      expanded: true,
    };
  });
}

export function ensureMdExtension(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '未命名文档.md';
  if (trimmed.toLowerCase().endsWith('.md') || trimmed.toLowerCase().endsWith('.markdown')) {
    return trimmed;
  }
  return `${trimmed}.md`;
}

export function getNodeBreadcrumbs(nodes: WorkspaceNode[], nodeId: string | null): string[] {
  if (!nodeId) return [];
  const map = new Map(nodes.map((n) => [n.id, n]));
  const chain: string[] = [];
  let current = map.get(nodeId);
  while (current) {
    chain.unshift(current.name);
    current = current.parentId ? map.get(current.parentId) : undefined;
  }
  return chain;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
