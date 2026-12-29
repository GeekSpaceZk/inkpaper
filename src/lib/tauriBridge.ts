import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import type { AiApiConfig, DesktopAPI, DesktopFileEntry } from '../types';

function detectPlatform(): string {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('mac')) return 'darwin';
  if (ua.includes('win')) return 'win32';
  return 'linux';
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function installTauriDesktopBridge(): void {
  if (!isTauriRuntime()) return;

  const api: DesktopAPI = {
    isDesktop: true,
    platform: detectPlatform(),

    openFolderDialog: async () => {
      const selected = await openDialog({
        directory: true,
        multiple: false,
        title: '选择 Markdown 工作区文件夹',
      });
      if (!selected || Array.isArray(selected)) return null;
      const entries = await invoke<DesktopFileEntry[]>('open_folder', { rootPath: selected });
      return { rootPath: selected, entries };
    },

    openFileDialog: async () => {
      const selected = await openDialog({
        directory: false,
        multiple: false,
        filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }],
      });
      if (!selected || Array.isArray(selected)) return null;
      return await invoke<DesktopFileEntry>('open_file', { filePath: selected });
    },

    openFileByPath: async (filePath: string) => {
      try {
        return await invoke<DesktopFileEntry>('open_file', { filePath });
      } catch {
        return null;
      }
    },

    takePendingFiles: async () => {
      return await invoke<string[]>('take_pending_files');
    },

    onOpenExternalFile: (callback: (filePath: string) => void) => {
      let unlisten: (() => void) | null = null;
      let disposed = false;
      void listen<string>('open-external-file', (event) => callback(event.payload)).then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
      return () => {
        disposed = true;
        unlisten?.();
      };
    },

    readFolder: async (rootPath: string) => {
      return await invoke<DesktopFileEntry[]>('read_folder', { rootPath });
    },

    writeFile: async (filePath: string, content: string) => {
      return await invoke<{ ok: boolean; updatedAt?: number; error?: string }>('write_file', {
        filePath,
        content,
      });
    },

    createFile: async (dirPath: string, name: string, content: string) => {
      return await invoke<{ ok: boolean; filePath?: string; error?: string }>('create_file', {
        dirPath,
        name,
        content,
      });
    },

    createFolder: async (dirPath: string, name: string) => {
      return await invoke<{ ok: boolean; filePath?: string; error?: string }>('create_folder', {
        dirPath,
        name,
      });
    },

    renamePath: async (oldPath: string, newName: string) => {
      return await invoke<{ ok: boolean; newPath?: string; error?: string }>('rename_path', {
        oldPath,
        newName,
      });
    },

    deletePath: async (targetPath: string) => {
      return await invoke<{ ok: boolean; error?: string }>('delete_path', { targetPath });
    },

    saveImage: async (
      docFilePath: string | null,
      base64Data: string,
      mimeType: string,
      fileName?: string
    ) => {
      return await invoke<{ ok: boolean; src?: string; error?: string }>('save_image', {
        docFilePath,
        base64Data,
        mimeType,
        fileName: fileName || null,
      });
    },

    readLocalImage: async (docFilePath: string, relativeSrc: string) => {
      return await invoke<{ ok: boolean; src?: string; error?: string }>('read_local_image', {
        docFilePath,
        relativeSrc,
      });
    },

    exportHTML: async (defaultName: string, htmlContent: string) => {
      const targetPath = await saveDialog({
        defaultPath: defaultName || 'document.html',
        filters: [{ name: 'HTML 网页', extensions: ['html'] }],
      });
      if (!targetPath) return { ok: false, canceled: true };
      return await invoke<{ ok: boolean; filePath?: string; error?: string }>('write_export_file', {
        filePath: targetPath,
        content: htmlContent,
      });
    },

    exportPDF: async (_defaultName: string, htmlContent: string) => {
      // System WebView does not expose Chromium's silent printToPDF API;
      // open a clean print preview window/iframe so the user can save as PDF via system print dialog.
      try {
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        iframe.setAttribute('aria-hidden', 'true');
        document.body.appendChild(iframe);

        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        if (!doc || !iframe.contentWindow) {
          iframe.remove();
          return { ok: false, error: '无法初始化打印视图' };
        }
        doc.open();
        doc.write(htmlContent);
        doc.close();

        await new Promise((resolve) => setTimeout(resolve, 250));
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        setTimeout(() => iframe.remove(), 1500);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : '打印导出失败' };
      }
    },

    windowControl: (action: 'minimize' | 'maximize' | 'close') => {
      void invoke('window_control', { action });
    },

    onMenuAction: (callback: (action: string) => void) => {
      let unlisten: (() => void) | null = null;
      let disposed = false;
      void listen<string>('menu-action', (event) => callback(event.payload)).then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
      return () => {
        disposed = true;
        unlisten?.();
      };
    },

    aiTest: async (aiConfig: AiApiConfig) => {
      return await invoke<{ ok: boolean; latencyMs?: number; error?: string }>('ai_test', {
        aiConfig,
      });
    },

    aiChatStart: (requestId: string, payload: unknown) => {
      void invoke('ai_chat_start', { requestId, payload });
    },

    aiChatAbort: (requestId: string) => {
      void invoke('ai_chat_abort', { requestId });
    },

    onAiChatEvent: (callback) => {
      let unlisten: (() => void) | null = null;
      let disposed = false;
      void listen<{
        requestId: string;
        type: 'delta' | 'done' | 'error';
        text?: string;
        message?: string;
      }>('ai-chat-event', (event) => callback(event.payload)).then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
      return () => {
        disposed = true;
        unlisten?.();
      };
    },

    setUnsavedState: (dirty: boolean) => {
      void invoke('set_unsaved_state', { dirty });
    },

    confirmClose: () => {
      void invoke('confirm_close');
    },

    onSaveAllAndClose: (callback: () => void) => {
      let unlisten: (() => void) | null = null;
      let disposed = false;
      void listen('app-save-all-and-close', () => callback()).then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
      return () => {
        disposed = true;
        unlisten?.();
      };
    },

    openExternal: (url: string) => {
      if (/^(https?:|mailto:)/i.test(url)) {
        void openUrl(url);
      }
    },
  };

  window.desktopAPI = api;
}
