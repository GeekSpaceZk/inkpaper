export type NodeKind = 'file' | 'folder';

export type AnnotationColor = 'amber' | 'sage' | 'sky' | 'rose';

export interface DocumentAnnotation {
  id: string;
  quote: string;
  comment: string;
  color: AnnotationColor;
  resolved: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PendingAiQuote {
  text: string;
  rawQuote: string;
  annotationId?: string;
  from?: number;
  to?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  quotedContext?: string;
  quotedRawQuote?: string;
  quotedAnnotationId?: string;
  quotedFrom?: number;
  quotedTo?: number;
  images?: Array<{ name: string; dataUrl: string }>;
  isError?: boolean;
}

export interface WorkspaceNode {
  id: string;
  name: string;
  kind: NodeKind;
  parentId: string | null;
  content?: string;
  filePath?: string;
  annotations?: DocumentAnnotation[];
  updatedAt: number;
  expanded?: boolean;
}

export interface EditorTab {
  id: string;
  dirty: boolean;
  mode: 'wysiwyg' | 'source';
}

export interface OutlineItem {
  id: string;
  level: number;
  text: string;
  index: number; // Heading ordinal index in document
}

export interface DocumentMetrics {
  cjkChars: number;
  englishWords: number;
  totalWords: number; // CJK chars + English words
  characters: number;
  charactersNoSpace: number;
  paragraphs: number;
  readingMinutes: number;
}

export type ThemeMode = 'light' | 'eye' | 'dark';
export type FontFamilyMode = 'serif' | 'sans';
export type PageWidthMode = 'narrow' | 'standard' | 'wide';
export type SidebarTab = 'files' | 'outline' | 'search';

export interface ImageHostConfig {
  enabled: boolean;
  endpointUrl: string;
  method: 'POST' | 'PUT';
  fieldName: string;
  authHeader: string;
  responseUrlPath: string; // e.g., "data.url" or "url"
}

export type AiProviderType = 'openai' | 'gemini' | 'anthropic';

export interface AiApiConfig {
  enabled: boolean;
  provider: AiProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface EditorPreferences {
  theme: ThemeMode;
  fontFamily: FontFamilyMode;
  fontSize: number; // 14 - 20
  pageWidth: PageWidthMode;
  focusMode: boolean;
  typewriterMode: boolean;
  autoSave: boolean;
  sidebarOpen: boolean;
  sidebarWidth: number;
  imageHost: ImageHostConfig;
  aiConfig: AiApiConfig;
}

export interface DesktopFileEntry {
  name: string;
  filePath: string;
  relativePath: string;
  kind: NodeKind;
  content?: string;
  updatedAt: number;
}

export interface DesktopAPI {
  isDesktop: true;
  platform: string;
  openFolderDialog: () => Promise<{ rootPath: string; entries: DesktopFileEntry[] } | null>;
  openFileDialog: () => Promise<DesktopFileEntry | null>;
  openFileByPath?: (filePath: string) => Promise<DesktopFileEntry | null>;
  takePendingFiles?: () => Promise<string[]>;
  onOpenExternalFile?: (callback: (filePath: string) => void) => () => void;
  readFolder: (rootPath: string) => Promise<DesktopFileEntry[]>;
  writeFile: (filePath: string, content: string) => Promise<{ ok: boolean; updatedAt?: number; error?: string }>;
  createFile: (dirPath: string, name: string, content: string) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  createFolder: (dirPath: string, name: string) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  renamePath: (oldPath: string, newName: string) => Promise<{ ok: boolean; newPath?: string; error?: string }>;
  deletePath: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
  saveImage: (docFilePath: string | null, base64Data: string, mimeType: string, fileName?: string) => Promise<{ ok: boolean; src?: string; error?: string }>;
  readLocalImage?: (docFilePath: string, relativeSrc: string) => Promise<{ ok: boolean; src?: string; error?: string }>;
  exportHTML: (defaultName: string, htmlContent: string) => Promise<{ ok: boolean; filePath?: string; canceled?: boolean; error?: string }>;
  exportPDF: (defaultName: string, htmlContent: string) => Promise<{ ok: boolean; filePath?: string; canceled?: boolean; error?: string }>;
  windowControl: (action: 'minimize' | 'maximize' | 'close') => void;
  onMenuAction: (callback: (action: string) => void) => () => void;
  aiTest?: (aiConfig: AiApiConfig) => Promise<{ ok: boolean; latencyMs?: number; error?: string }>;
  aiChatStart?: (requestId: string, payload: unknown) => void;
  aiChatAbort?: (requestId: string) => void;
  onAiChatEvent?: (
    callback: (data: { requestId: string; type: 'delta' | 'done' | 'error'; text?: string; message?: string }) => void
  ) => () => void;
  setUnsavedState?: (dirty: boolean) => void;
  confirmClose?: () => void;
  onSaveAllAndClose?: (callback: () => void) => () => void;
  openExternal: (url: string) => void;
}

declare global {
  interface Window {
    desktopAPI?: DesktopAPI;
  }
}
