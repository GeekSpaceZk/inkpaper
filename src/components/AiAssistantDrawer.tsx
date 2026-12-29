import { useState, useRef, useEffect } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  X,
  MessageSquarePlus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Zap,
  Sparkles,
  ArrowUp,
  Square,
  ChevronDown,
  Copy,
  Check,
  FileInput,
  Highlighter,
  Replace,
  ImagePlus,
} from 'lucide-react';
import { AiApiConfig, ChatMessage, DocumentAnnotation, PendingAiQuote } from '../types';

interface AiAssistantDrawerProps {
  open: boolean;
  documentTitle: string;
  documentContent: string;
  annotations: DocumentAnnotation[];
  aiConfig?: AiApiConfig;
  pendingQuote: PendingAiQuote | null;
  onClearPendingQuote: () => void;
  onGetSelection: () => { text: string; from?: number; to?: number } | null;
  onInsertMarkdown: (text: string) => void;
  onReplaceDocument: (text: string) => void;
  onReplaceSegment: (
    oldText: string,
    newText: string,
    from?: number,
    to?: number
  ) => { applied: boolean; previousMarkdown: string };
  onAddReplyToAnnotation: (payload: {
    quote: string;
    content: string;
    annotationId?: string;
    from?: number;
    to?: number;
  }) => { annotationId: string };
  onOpenAnnotation: (id: string) => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  '帮我续写并插入一段内容',
  '分析引用片段并生成批注',
  '解释文档里不懂的概念',
];

const AI_DRAWER_MIN_WIDTH = 368;
const AI_DRAWER_MAX_WIDTH = 820;
const AI_DRAWER_WIDTH_KEY = 'inkpaper_ai_drawer_width';

function clampDrawerWidth(width: number): number {
  const viewportMax =
    typeof window !== 'undefined'
      ? Math.max(AI_DRAWER_MIN_WIDTH, Math.min(AI_DRAWER_MAX_WIDTH, window.innerWidth - 280))
      : AI_DRAWER_MAX_WIDTH;
  return Math.round(Math.max(AI_DRAWER_MIN_WIDTH, Math.min(viewportMax, width)));
}

function loadInitialDrawerWidth(): number {
  try {
    const raw = window.localStorage.getItem(AI_DRAWER_WIDTH_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= AI_DRAWER_MIN_WIDTH) {
      return clampDrawerWidth(parsed);
    }
  } catch {
    // ignore storage errors
  }
  return AI_DRAWER_MIN_WIDTH;
}

function renderSafeMarkdown(md: string): string {
  const html = marked.parse(md || '', { gfm: true, breaks: true, async: false }) as string;
  return DOMPurify.sanitize(html);
}

interface ParsedAiEdits {
  displayText: string;
  replaceOps: Array<{ oldText: string; newText: string }>;
  replaceAll: string | null;
}

function parseAiEdits(raw: string): ParsedAiEdits {
  const replaceOps: Array<{ oldText: string; newText: string }> = [];
  let replaceAll: string | null = null;

  let displayText = raw.replace(
    /<<<REPLACE>>>\s*\n?([\s\S]*?)\n?<<<WITH>>>\s*\n?([\s\S]*?)\n?<<<END>>>/g,
    (_m, oldPart: string, newPart: string) => {
      replaceOps.push({ oldText: oldPart.trim(), newText: newPart.trim() });
      return '';
    }
  );

  displayText = displayText.replace(
    /<<<REPLACE_ALL>>>\s*\n?([\s\S]*?)\n?<<<END>>>/g,
    (_m, bodyPart: string) => {
      replaceAll = bodyPart.trim();
      return '';
    }
  );

  return {
    displayText: displayText.replace(/\n{3,}/g, '\n\n').trim(),
    replaceOps,
    replaceAll,
  };
}

export function AiAssistantDrawer({
  open,
  documentTitle,
  documentContent,
  annotations,
  aiConfig,
  pendingQuote,
  onClearPendingQuote,
  onGetSelection,
  onInsertMarkdown,
  onReplaceDocument,
  onReplaceSegment,
  onAddReplyToAnnotation,
  onOpenAnnotation,
  onNotify,
  onClose,
}: AiAssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState<number>(() => loadInitialDrawerWidth());
  const [isResizing, setIsResizing] = useState(false);
  const [speed, setSpeed] = useState<'fast' | 'deep'>('fast');
  const [permission, setPermission] = useState<'readonly' | 'editable'>('editable');
  const [selectedAnnotationIds, setSelectedAnnotationIds] = useState<string[]>([]);
  const [attachedImages, setAttachedImages] = useState<Array<{ name: string; dataUrl: string }>>([]);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [annotationsPickerOpen, setAnnotationsPickerOpen] = useState(false);
  const [permMenuOpen, setPermMenuOpen] = useState(false);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [attachedQuote, setAttachedQuote] = useState<PendingAiQuote | null>(null);
  const [addedAnnotationMap, setAddedAnnotationMap] = useState<Record<string, string>>({});
  const [appliedEditsMap, setAppliedEditsMap] = useState<
    Record<string, { previousMarkdown: string; count: number; undone?: boolean }>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const ipcAbortRef = useRef<(() => void) | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const permMenuRef = useRef<HTMLDivElement>(null);
  const speedMenuRef = useRef<HTMLDivElement>(null);
  const resizeStateRef = useRef<{ startX: number; startWidth: number } | null>(null);

  // Sync external quote sent from an annotation or editor selection
  useEffect(() => {
    if (pendingQuote && pendingQuote.text.trim()) {
      setAttachedQuote(pendingQuote);
      setTimeout(() => textareaRef.current?.focus(), 60);
    }
  }, [pendingQuote]);

  // Keep selectedAnnotationIds in sync if annotations are removed
  useEffect(() => {
    const validIds = new Set(annotations.map((a) => a.id));
    setSelectedAnnotationIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [annotations]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setAttachMenuOpen(false);
        setAnnotationsPickerOpen(false);
      }
      if (permMenuRef.current && !permMenuRef.current.contains(e.target as Node)) setPermMenuOpen(false);
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) setSpeedMenuOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    const onWindowResize = () => {
      setDrawerWidth((prev) => clampDrawerWidth(prev));
    };
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (e: MouseEvent) => {
      const start = resizeStateRef.current;
      if (!start) return;
      const next = clampDrawerWidth(start.startWidth + (start.startX - e.clientX));
      setDrawerWidth(next);
    };

    const onMouseUp = () => {
      setIsResizing(false);
      resizeStateRef.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isResizing]);

  useEffect(() => {
    if (isResizing) return;
    try {
      window.localStorage.setItem(AI_DRAWER_WIDTH_KEY, String(drawerWidth));
    } catch {
      // ignore storage errors
    }
  }, [drawerWidth, isResizing]);

  if (!open) return null;

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    resizeStateRef.current = { startX: e.clientX, startWidth: drawerWidth };
    setIsResizing(true);
  };

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    ipcAbortRef.current?.();
    ipcAbortRef.current = null;
    setStreaming(false);
  };

  const handleNewChat = () => {
    stopStreaming();
    setMessages([]);
    setInput('');
    setAttachedQuote(null);
    setAttachedImages([]);
    setSelectedAnnotationIds([]);
    setAddedAnnotationMap({});
    setAppliedEditsMap({});
    onClearPendingQuote();
  };

  const handleAttachImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      onNotify('请选择图片文件', 'error');
      return;
    }
    const readAsDataUrl = (file: File) =>
      new Promise<{ name: string; dataUrl: string }>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, dataUrl: String(reader.result || '') });
        reader.onerror = () => reject(new Error('读取图片失败'));
        reader.readAsDataURL(file);
      });
    try {
      const loaded = await Promise.all(files.slice(0, 4).map(readAsDataUrl));
      setAttachedImages((prev) => [...prev, ...loaded].slice(0, 4));
      if (files.length > 4) {
        onNotify('单次最多附带 4 张图片', 'info');
      }
    } catch {
      onNotify('读取图片失败，请重试', 'error');
    }
  };

  const toggleAnnotationSelection = (id: string) => {
    setSelectedAnnotationIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const applyParsedEditsToDoc = (
    msgId: string,
    rawContent: string,
    fallbackQuote?: string,
    from?: number,
    to?: number,
    isAuto = false
  ) => {
    const parsed = parseAiEdits(rawContent);
    if (parsed.replaceAll !== null) {
      const prevMd = documentContent;
      onReplaceDocument(parsed.replaceAll);
      setAppliedEditsMap((prev) => ({
        ...prev,
        [msgId]: { previousMarkdown: prevMd, count: 1, undone: false },
      }));
      onNotify(isAuto ? '已自动改写正文' : '已应用到正文', 'success');
      return true;
    }
    if (parsed.replaceOps.length > 0) {
      let appliedCount = 0;
      let firstPrev = documentContent;
      parsed.replaceOps.forEach((op, idx) => {
        const res = onReplaceSegment(
          op.oldText,
          op.newText,
          idx === 0 ? from : undefined,
          idx === 0 ? to : undefined
        );
        if (idx === 0) firstPrev = res.previousMarkdown;
        if (res.applied) appliedCount += 1;
      });
      if (appliedCount > 0) {
        setAppliedEditsMap((prev) => ({
          ...prev,
          [msgId]: { previousMarkdown: firstPrev, count: appliedCount, undone: false },
        }));
        onNotify(
          isAuto ? `已自动应用 ${appliedCount} 处修改` : `已应用 ${appliedCount} 处修改`,
          'success'
        );
        return true;
      }
      if (isAuto && fallbackQuote) {
        const fallbackRes = onReplaceSegment(
          fallbackQuote,
          parsed.replaceOps[0].newText,
          from,
          to
        );
        if (fallbackRes.applied) {
          setAppliedEditsMap((prev) => ({
            ...prev,
            [msgId]: { previousMarkdown: fallbackRes.previousMarkdown, count: 1, undone: false },
          }));
          onNotify('已自动应用修改到引用片段', 'success');
          return true;
        }
      }
      if (!isAuto) {
        onNotify('未在正文中找到完全匹配的原文片段', 'info');
      }
      return false;
    }
    if (!isAuto) {
      onReplaceDocument(rawContent);
      onNotify('已将 AI 回复应用为当前文档内容', 'success');
      return true;
    }
    return false;
  };

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if ((!trimmed && attachedImages.length === 0) || streaming) return;

    const currentImages = [...attachedImages];
    const currentSelectedAnnotations = annotations.filter((a) =>
      selectedAnnotationIds.includes(a.id)
    );

    const contextQuote = attachedQuote?.text.trim() || '';
    const rawQuote = attachedQuote?.rawQuote.trim() || contextQuote;
    const quotedAnnotationId = attachedQuote?.annotationId;
    const quotedFrom = attachedQuote?.from;
    const quotedTo = attachedQuote?.to;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed || '请分析我上传的图片',
      createdAt: Date.now(),
      quotedContext: contextQuote || undefined,
      quotedRawQuote: rawQuote || undefined,
      quotedAnnotationId,
      quotedFrom,
      quotedTo,
      images: currentImages.length > 0 ? currentImages : undefined,
    };

    const assistantId = `a_${Date.now() + 1}`;
    const placeholderMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      quotedRawQuote: rawQuote || undefined,
      quotedAnnotationId,
      quotedFrom,
      quotedTo,
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholderMsg]);
    setInput('');
    setAttachedQuote(null);
    setAttachedImages([]);
    onClearPendingQuote();
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const requestPayload = {
      messages: nextHistory.map((m) => ({
        role: m.role,
        content: m.quotedContext
          ? `> 引用内容：${m.quotedContext}\n\n${m.content}`
          : m.content,
      })),
      documentTitle: documentTitle.replace(/\.md$/i, ''),
      documentContent,
      selectedText: contextQuote || undefined,
      annotations:
        currentSelectedAnnotations.length > 0
          ? currentSelectedAnnotations.map((a) => ({
              quote: a.quote,
              comment: a.comment,
              resolved: a.resolved,
            }))
          : undefined,
      images: currentImages.length > 0 ? currentImages : undefined,
      speed,
      permission,
      aiConfig: aiConfig?.enabled ? aiConfig : undefined,
    };

    try {
      if (
        window.electronAPI?.aiChatStart &&
        window.electronAPI?.aiChatAbort &&
        window.electronAPI?.onAiChatEvent
      ) {
        const api = window.electronAPI;
        const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        let accumulated = '';
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const unsubscribe = api.onAiChatEvent!((evt) => {
            if (evt.requestId !== reqId) return;
            if (evt.type === 'delta' && evt.text) {
              accumulated += evt.text;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, content: accumulated } : m))
              );
            } else if (evt.type === 'error') {
              if (!settled) {
                settled = true;
                unsubscribe();
                ipcAbortRef.current = null;
                reject(new Error(evt.message || '模型返回异常'));
              }
            } else if (evt.type === 'done') {
              if (!settled) {
                settled = true;
                unsubscribe();
                ipcAbortRef.current = null;
                resolve();
              }
            }
          });
          ipcAbortRef.current = () => {
            if (!settled) {
              settled = true;
              unsubscribe();
              api.aiChatAbort!(reqId);
              resolve();
            }
          };
          api.aiChatStart!(reqId, requestPayload);
        });

        if (!accumulated) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: '未收到有效回复，请稍后重试。', isError: true }
                : m
            )
          );
        } else if (permission === 'editable') {
          applyParsedEditsToDoc(assistantId, accumulated, rawQuote, quotedFrom, quotedTo, true);
        }
        return;
      }

      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(requestPayload),
      });

      if (!response.ok) {
        let errText = `请求失败 (${response.status})`;
        try {
          const errJson = await response.json();
          if (errJson?.error) errText = errJson.error;
        } catch {
          // keep default
        }
        throw new Error(errText);
      }

      if (!response.body) {
        throw new Error('未收到模型流式响应');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          const line = evt
            .split('\n')
            .find((l) => l.startsWith('data:'));
          if (!line) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const payload = JSON.parse(jsonStr) as { type: string; text?: string; message?: string };
            if (payload.type === 'delta' && payload.text) {
              accumulated += payload.text;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, content: accumulated } : m))
              );
            } else if (payload.type === 'error') {
              throw new Error(payload.message || '模型返回异常');
            }
          } catch (innerErr) {
            if (innerErr instanceof SyntaxError) continue;
            throw innerErr;
          }
        }
      }

      if (!accumulated) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: '未收到有效回复，请稍后重试。', isError: true }
              : m
          )
        );
      } else if (permission === 'editable') {
        applyParsedEditsToDoc(assistantId, accumulated, rawQuote, quotedFrom, quotedTo, true);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: m.content ? `${m.content}\n\n（已停止生成）` : '已停止生成。' }
              : m
          )
        );
      } else {
        const errMessage = err instanceof Error ? err.message : '连接 AI 服务失败';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: errMessage, isError: true } : m
          )
        );
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const handleCopy = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      onNotify('复制失败，请检查剪贴板权限', 'error');
    }
  };

  return (
    <aside
      style={{ width: `${drawerWidth}px`, minWidth: `${AI_DRAWER_MIN_WIDTH}px` }}
      className="no-print relative shrink-0 h-full max-w-[92vw] flex flex-col border-l border-[var(--paper-border)] bg-[var(--paper-elevated)] font-ui"
    >
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleAttachImages(e.target.files);
          e.target.value = '';
        }}
      />
      {/* Left-edge drag resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="拖拽调整 AI 对话栏宽度"
        onMouseDown={handleResizeStart}
        onDoubleClick={() => setDrawerWidth(AI_DRAWER_MIN_WIDTH)}
        title="拖拽调整宽度（最小默认宽度，双击还原）"
        className={`absolute left-0 top-0 bottom-0 w-1.5 -ml-[3px] z-20 cursor-col-resize transition-colors ${
          isResizing ? 'bg-[var(--paper-accent)]/45' : 'hover:bg-[var(--paper-accent)]/35'
        }`}
      />

      {/* Top Header */}
      <div className="h-[52px] shrink-0 px-4 flex items-center justify-between border-b border-[var(--paper-border)]/70 select-none">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <span className="text-[14.5px] font-semibold tracking-tight text-[var(--paper-ink)] whitespace-nowrap">
            知页 AI
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleNewChat}
            className="p-1.5 rounded-md text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
            title="新建对话"
          >
            <MessageSquarePlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] transition-colors"
            title="关闭 AI 助手"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Chat Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 flex flex-col">
        {messages.length === 0 ? (
          <div className="mt-auto mb-3 space-y-5">
            <div>
              <h2 className="text-[22px] font-semibold tracking-tight text-[var(--paper-ink)] leading-snug">
                你好，我是知页 AI
              </h2>
              <p className="text-[13.5px] text-[var(--paper-ink-muted)] mt-1">
                随时为你解读、校对与润色当前文档
              </p>
            </div>

            <div className="flex flex-col items-start gap-2.5">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendPrompt(prompt)}
                  className="px-4 py-2 rounded-full bg-[var(--paper-accent-soft)] hover:brightness-96 dark:hover:brightness-110 text-[var(--paper-accent)] text-[13px] font-medium transition-all text-left cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4 pb-2">
            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex flex-col items-end gap-1">
                    {msg.images && msg.images.length > 0 && (
                      <div className="flex flex-wrap justify-end gap-1.5 max-w-[88%]">
                        {msg.images.map((img, idx) => (
                          <img
                            key={`${msg.id}-img-${idx}`}
                            src={img.dataUrl}
                            alt={img.name}
                            className="w-20 h-20 object-cover rounded-lg border border-[var(--paper-border)]"
                          />
                        ))}
                      </div>
                    )}
                    {msg.quotedContext && (
                      <div className="max-w-[88%] px-2.5 py-1.5 rounded-lg bg-[var(--paper-sidebar)] border border-[var(--paper-border)] text-[11.5px] text-[var(--paper-ink-muted)] line-clamp-2">
                        “{msg.quotedContext}”
                      </div>
                    )}
                    <div className="max-w-[88%] px-3.5 py-2 rounded-2xl rounded-tr-sm bg-[var(--paper-accent-soft)] text-[var(--paper-ink)] text-[13.5px] leading-relaxed whitespace-pre-wrap">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              const parsedEdits = !msg.isError && msg.content ? parseAiEdits(msg.content) : null;
              const hasStructuredEdits = Boolean(
                parsedEdits && (parsedEdits.replaceAll !== null || parsedEdits.replaceOps.length > 0)
              );
              const appliedMeta = appliedEditsMap[msg.id];
              const cleanDisplay = parsedEdits ? parsedEdits.displayText : msg.content;

              return (
                <div key={msg.id} className="space-y-2">
                  <div
                    className={`text-[13.5px] leading-[1.72] ${
                      msg.isError
                        ? 'rounded-lg border border-[var(--paper-danger)]/30 bg-[var(--paper-danger-soft)] px-3 py-2 text-[var(--paper-danger)]'
                        : 'text-[var(--paper-ink)]'
                    }`}
                  >
                    {msg.content ? (
                      <>
                        {cleanDisplay && (
                          <div
                            className="inkpaper-ai-md"
                            dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(cleanDisplay) }}
                          />
                        )}
                        {hasStructuredEdits && parsedEdits && (
                          <div className="mt-2 space-y-1.5">
                            {parsedEdits.replaceOps.map((op, idx) => (
                              <div
                                key={`${msg.id}-diff-${idx}`}
                                className="rounded-lg border border-[var(--paper-border)] bg-[var(--paper-sidebar)]/70 p-2.5 text-[12px] space-y-1.5"
                              >
                                <div className="text-[var(--paper-ink-muted)] line-through whitespace-pre-wrap break-words">
                                  {op.oldText}
                                </div>
                                <div className="text-[var(--paper-success)] font-medium whitespace-pre-wrap break-words">
                                  {op.newText}
                                </div>
                              </div>
                            ))}
                            {parsedEdits.replaceAll !== null && (
                              <div className="rounded-lg border border-[var(--paper-border)] bg-[var(--paper-sidebar)]/70 px-2.5 py-2 text-[12px] text-[var(--paper-ink-secondary)]">
                                已生成全文修订稿
                              </div>
                            )}
                          </div>
                        )}
                        {appliedMeta && (
                          <div className="mt-2 inline-flex items-center gap-2 px-2.5 py-1 rounded-md text-[11.5px] bg-[var(--paper-accent-soft)] text-[var(--paper-accent)]">
                            <Check className="w-3 h-3 shrink-0" />
                            <span>
                              {appliedMeta.undone
                                ? '已撤销修改'
                                : `已应用 ${appliedMeta.count} 处修改到正文`}
                            </span>
                            {!appliedMeta.undone ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onReplaceDocument(appliedMeta.previousMarkdown);
                                  setAppliedEditsMap((prev) => ({
                                    ...prev,
                                    [msg.id]: { ...appliedMeta, undone: true },
                                  }));
                                  onNotify('已撤销本次修改', 'info');
                                }}
                                className="underline hover:opacity-75 font-medium"
                              >
                                撤销
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  applyParsedEditsToDoc(
                                    msg.id,
                                    msg.content,
                                    msg.quotedRawQuote,
                                    msg.quotedFrom,
                                    msg.quotedTo,
                                    false
                                  )
                                }
                                className="underline hover:opacity-75 font-medium"
                              >
                                重新应用
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    ) : streaming ? (
                      <span className="inline-flex items-center gap-1.5 text-[var(--paper-ink-muted)] text-xs py-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--paper-accent)] animate-pulse" />
                        思考与写作中…
                      </span>
                    ) : null}
                  </div>

                  {!streaming && msg.content && !msg.isError && (
                    <div className="flex flex-wrap items-center gap-1 text-[11.5px] text-[var(--paper-ink-muted)]">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors whitespace-nowrap"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-[var(--paper-success)]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedId === msg.id ? '已复制' : '复制'}
                      </button>
                      {msg.quotedRawQuote && (
                        <button
                          type="button"
                          onClick={() => {
                            const existingAnnId = addedAnnotationMap[msg.id];
                            if (existingAnnId) {
                              onOpenAnnotation(existingAnnId);
                              return;
                            }
                            const res = onAddReplyToAnnotation({
                              quote: msg.quotedRawQuote!,
                              content: msg.content,
                              annotationId: msg.quotedAnnotationId,
                              from: msg.quotedFrom,
                              to: msg.quotedTo,
                            });
                            setAddedAnnotationMap((prev) => ({
                              ...prev,
                              [msg.id]: res.annotationId,
                            }));
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded transition-colors whitespace-nowrap ${
                            addedAnnotationMap[msg.id]
                              ? 'text-[var(--paper-success)] hover:bg-[var(--paper-hover)]'
                              : 'text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)]'
                          }`}
                          title={
                            addedAnnotationMap[msg.id]
                              ? '已添加到批注，点击在右侧批注栏查看'
                              : '将此回答添加为引用段落的批注'
                          }
                        >
                          {addedAnnotationMap[msg.id] ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <MessageSquarePlus className="w-3 h-3" />
                          )}
                          {addedAnnotationMap[msg.id] ? '已添加 · 查看' : '添加到批注'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onInsertMarkdown(msg.content);
                          onNotify('已插入当前光标处', 'success');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors whitespace-nowrap"
                      >
                        <FileInput className="w-3 h-3" />
                        插入光标处
                      </button>
                      {permission === 'editable' && (
                        <button
                          type="button"
                          onClick={() =>
                            applyParsedEditsToDoc(
                              msg.id,
                              msg.content,
                              msg.quotedRawQuote,
                              msg.quotedFrom,
                              msg.quotedTo,
                              false
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--paper-accent-soft)] text-[var(--paper-accent)] transition-colors whitespace-nowrap"
                        >
                          <Replace className="w-3 h-3" />
                          {hasStructuredEdits ? '重新应用修改' : '应用到正文'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Composer Card — faithfully mirrors reference screenshot */}
      <div className="shrink-0 px-4 pb-4 pt-2">
        <div className="rounded-2xl border border-[var(--paper-border-strong)] bg-[var(--paper-bg)] focus-within:border-[var(--paper-accent)] transition-colors p-3 flex flex-col gap-2">
          {/* Attached Context Chips */}
          {(attachedQuote || selectedAnnotationIds.length > 0 || attachedImages.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {attachedImages.map((img, idx) => (
                <div
                  key={`attach-img-${idx}`}
                  className="relative group w-12 h-12 rounded-md overflow-hidden border border-[var(--paper-border-strong)] bg-[var(--paper-sidebar)] shrink-0"
                >
                  <img src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      setAttachedImages((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label="移除图片"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
              {attachedQuote && (
                <div className="inline-flex items-center gap-1.5 max-w-full px-2 py-1 rounded-md bg-[var(--paper-accent-soft)] text-[var(--paper-accent)] text-[11.5px]">
                  <span className="truncate max-w-[220px]">引用：{attachedQuote.text}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachedQuote(null);
                      onClearPendingQuote();
                    }}
                    className="hover:opacity-70 shrink-0"
                    aria-label="移除引用"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              {selectedAnnotationIds.length > 0 && (
                <div className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--paper-sidebar)] border border-[var(--paper-border)] text-[var(--paper-ink-secondary)] text-[11.5px]">
                  <Highlighter className="w-3 h-3" />
                  <span>已选 {selectedAnnotationIds.length} 条批注</span>
                  <button
                    type="button"
                    onClick={() => setSelectedAnnotationIds([])}
                    className="hover:opacity-70 shrink-0"
                    aria-label="清空已选批注"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          <textarea
            ref={textareaRef}
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                sendPrompt(input);
              }
            }}
            placeholder="让我帮你处理这份文件..."
            className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-[var(--paper-ink)] placeholder:text-[var(--paper-ink-muted)]/75 outline-none max-h-[140px]"
          />

          {/* Composer Footer Controls */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1">
              {/* + Context Attach Menu */}
              <div className="relative" ref={attachMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen((v) => {
                      const next = !v;
                      if (!next) setAnnotationsPickerOpen(false);
                      return next;
                    });
                  }}
                  className="w-7 h-7 flex items-center justify-center rounded-full text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] transition-colors"
                  title="添加上下文"
                >
                  <Plus className="w-4 h-4" />
                </button>
                {attachMenuOpen && (
                  <div className="absolute left-0 bottom-full mb-2 w-60 rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-lg p-1.5 z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        setAnnotationsPickerOpen(false);
                        imageInputRef.current?.click();
                      }}
                      className="w-full flex items-center gap-2 text-left px-2.5 py-2 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink)]"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[var(--paper-ink-secondary)] shrink-0" />
                      <span>上传图片</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const sel = onGetSelection();
                        if (sel && sel.text) {
                          setAttachedQuote({
                            text: sel.text,
                            rawQuote: sel.text,
                            from: sel.from,
                            to: sel.to,
                          });
                        } else {
                          onNotify('请先在编辑器中选中一段文字', 'info');
                        }
                        setAttachMenuOpen(false);
                        setAnnotationsPickerOpen(false);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink)]"
                    >
                      引用当前选中文本
                    </button>

                    <button
                      type="button"
                      onClick={() => setAnnotationsPickerOpen((v) => !v)}
                      className={`w-full flex items-center justify-between text-left px-2.5 py-2 rounded transition-colors ${
                        annotationsPickerOpen
                          ? 'bg-[var(--paper-hover)] text-[var(--paper-ink)] font-medium'
                          : 'text-[var(--paper-ink)] hover:bg-[var(--paper-hover)]'
                      }`}
                    >
                      <span>附带文档批注</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono-code text-[var(--paper-ink-muted)] tabular-nums">
                        {selectedAnnotationIds.length > 0
                          ? `${selectedAnnotationIds.length}/${annotations.length}`
                          : annotations.length}
                        <ChevronDown
                          className={`w-3 h-3 transition-transform ${
                            annotationsPickerOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </span>
                    </button>

                    {annotationsPickerOpen && (
                      <div className="mt-1 pt-1 border-t border-[var(--paper-border)]">
                        {annotations.length === 0 ? (
                          <div className="px-2.5 py-2 text-[11px] text-[var(--paper-ink-muted)]">
                            当前文档暂无批注
                          </div>
                        ) : (
                          <>
                            <div className="px-2 py-1 flex items-center justify-between text-[11px] text-[var(--paper-ink-muted)]">
                              <span>勾选要发送的批注</span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (selectedAnnotationIds.length === annotations.length) {
                                    setSelectedAnnotationIds([]);
                                  } else {
                                    setSelectedAnnotationIds(annotations.map((a) => a.id));
                                  }
                                }}
                                className="text-[var(--paper-accent)] hover:underline"
                              >
                                {selectedAnnotationIds.length === annotations.length ? '清空' : '全选'}
                              </button>
                            </div>
                            <div className="max-h-44 overflow-y-auto space-y-0.5">
                              {annotations.map((ann, idx) => {
                                const checked = selectedAnnotationIds.includes(ann.id);
                                return (
                                  <label
                                    key={ann.id}
                                    className="flex items-start gap-2 px-2 py-1.5 rounded hover:bg-[var(--paper-hover)] cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleAnnotationSelection(ann.id)}
                                      className="mt-0.5 w-3.5 h-3.5 accent-[var(--paper-accent)] shrink-0 cursor-pointer"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[11.5px] text-[var(--paper-ink)] truncate">
                                        批注 {idx + 1}：{ann.quote || '（无原文）'}
                                      </div>
                                      {ann.comment && (
                                        <div className="text-[10.5px] text-[var(--paper-ink-muted)] truncate">
                                          {ann.comment}
                                        </div>
                                      )}
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Permission Selector */}
              <div className="relative" ref={permMenuRef}>
                <button
                  type="button"
                  onClick={() => setPermMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[12px] transition-colors whitespace-nowrap ${
                    permission === 'editable'
                      ? 'text-[var(--paper-danger)] hover:bg-[var(--paper-danger-soft)]'
                      : 'text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)]'
                  }`}
                >
                  {permission === 'editable' ? (
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{permission === 'editable' ? '允许改写正文' : '仅阅读问答'}</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                {permMenuOpen && (
                  <div className="absolute left-0 bottom-full mb-2 w-48 rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-lg p-1 z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setPermission('editable');
                        setPermMenuOpen(false);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink)]"
                    >
                      <div className="font-medium text-[var(--paper-danger)]">允许改写正文</div>
                      <div className="text-[11px] text-[var(--paper-ink-muted)] mt-0.5">显示一键应用修改按钮</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPermission('readonly');
                        setPermMenuOpen(false);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink)]"
                    >
                      <div className="font-medium">仅阅读问答</div>
                      <div className="text-[11px] text-[var(--paper-ink-muted)] mt-0.5">仅分析总结，不改动文档</div>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Speed / Thinking Selector */}
              <div className="relative" ref={speedMenuRef}>
                <button
                  type="button"
                  onClick={() => setSpeedMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[12px] text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] transition-colors whitespace-nowrap"
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span>{speed === 'fast' ? '轻量' : '深度'}</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                {speedMenuOpen && (
                  <div className="absolute right-0 bottom-full mb-2 w-48 rounded-lg border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-lg p-1 z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSpeed('fast');
                        setSpeedMenuOpen(false);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink)]"
                    >
                      <div className="font-medium">轻量回复</div>
                      <div className="text-[11px] text-[var(--paper-ink-muted)] mt-0.5">适合日常问答与快速改写</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSpeed('deep');
                        setSpeedMenuOpen(false);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded hover:bg-[var(--paper-hover)] text-[var(--paper-ink)]"
                    >
                      <div className="font-medium">深度思考</div>
                      <div className="text-[11px] text-[var(--paper-ink-muted)] mt-0.5">适合复杂推敲与长文分析</div>
                    </button>
                  </div>
                )}
              </div>

              {/* Send / Stop Circular Button */}
              {streaming ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  className="w-8 h-8 rounded-full bg-[var(--paper-ink)] text-[var(--paper-bg)] flex items-center justify-center hover:opacity-90 transition-opacity shrink-0"
                  title="停止生成"
                >
                  <Square className="w-3 h-3 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => sendPrompt(input)}
                  disabled={!input.trim() && attachedImages.length === 0}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                    input.trim() || attachedImages.length > 0
                      ? 'bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] hover:bg-[var(--paper-accent-hover)] cursor-pointer'
                      : 'bg-[var(--paper-active)] text-[var(--paper-ink-muted)] cursor-not-allowed'
                  }`}
                  title="发送 (Enter)"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
