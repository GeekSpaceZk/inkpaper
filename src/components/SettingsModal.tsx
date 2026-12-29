import { useEffect, useRef, useState } from 'react';
import { Sun, Moon, Leaf, Eye, EyeOff, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { AiProviderType, EditorPreferences, FontFamilyMode, PageWidthMode, ThemeMode } from '../types';

const OPENAI_PRESETS = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { label: 'Ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:7b' },
];

interface SettingsModalProps {
  open: boolean;
  preferences: EditorPreferences;
  onChange: (next: EditorPreferences) => void;
  onClose: () => void;
}

function clonePreferences(prefs: EditorPreferences): EditorPreferences {
  return {
    ...prefs,
    imageHost: { ...prefs.imageHost },
    aiConfig: { ...prefs.aiConfig },
  };
}

export function SettingsModal({ open, preferences, onChange, onClose }: SettingsModalProps) {
  const [draft, setDraft] = useState<EditorPreferences>(() => clonePreferences(preferences));
  const [showApiKey, setShowApiKey] = useState(false);
  const [testState, setTestState] = useState<{
    status: 'idle' | 'testing' | 'ok' | 'error';
    message?: string;
  }>({ status: 'idle' });
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(clonePreferences(preferences));
      setTestState({ status: 'idle' });
    }
    wasOpenRef.current = open;
  }, [open, preferences]);

  if (!open) return null;

  const handleCancel = () => {
    onClose();
  };

  const handleConfirm = () => {
    onChange(clonePreferences(draft));
    onClose();
  };

  const update = (partial: Partial<EditorPreferences>) => {
    setDraft((prev) => ({ ...prev, ...partial }));
  };

  const updateImageHost = (partial: Partial<EditorPreferences['imageHost']>) => {
    setDraft((prev) => ({
      ...prev,
      imageHost: { ...prev.imageHost, ...partial },
    }));
  };

  const updateAiConfig = (partial: Partial<EditorPreferences['aiConfig']>) => {
    setDraft((prev) => ({
      ...prev,
      aiConfig: { ...prev.aiConfig, ...partial },
    }));
    if (testState.status !== 'idle') {
      setTestState({ status: 'idle' });
    }
  };

  const handleProviderChange = (provider: AiProviderType) => {
    if (provider === 'openai') {
      updateAiConfig({
        provider,
        baseUrl: draft.aiConfig.provider === 'openai' ? draft.aiConfig.baseUrl : 'https://api.openai.com/v1',
        model: draft.aiConfig.provider === 'openai' ? draft.aiConfig.model : 'gpt-4o-mini',
      });
    } else if (provider === 'gemini') {
      updateAiConfig({
        provider,
        baseUrl: '',
        model: 'gemini-2.5-flash',
      });
    } else {
      updateAiConfig({
        provider,
        baseUrl: 'https://api.anthropic.com',
        model: 'claude-3-5-sonnet-latest',
      });
    }
  };

  const handleTestConnection = async () => {
    const cfg = draft.aiConfig;
    if (!cfg.apiKey.trim()) {
      setTestState({ status: 'error', message: '请先填写 API Key' });
      return;
    }
    if (cfg.provider === 'openai' && !cfg.baseUrl.trim()) {
      setTestState({ status: 'error', message: '请先填写 API Base URL' });
      return;
    }
    setTestState({ status: 'testing' });
    try {
      if (window.desktopAPI?.aiTest) {
        const data = await window.desktopAPI.aiTest(cfg);
        if (!data?.ok) {
          setTestState({ status: 'error', message: data?.error || '连接失败' });
          return;
        }
        const latency = typeof data.latencyMs === 'number' ? ` · ${data.latencyMs}ms` : '';
        setTestState({ status: 'ok', message: `连接成功${latency}` });
        return;
      }

      const res = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aiConfig: cfg }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setTestState({ status: 'error', message: data?.error || `连接失败 (${res.status})` });
        return;
      }
      const latency = typeof data.latencyMs === 'number' ? ` · ${data.latencyMs}ms` : '';
      setTestState({ status: 'ok', message: `连接成功${latency}` });
    } catch (err) {
      setTestState({
        status: 'error',
        message: err instanceof Error ? err.message : '网络请求失败',
      });
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4"
    >
      <div
        className="w-full max-w-[520px] max-h-[85vh] flex flex-col rounded-xl border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--paper-border)]">
          <h2 className="text-base font-semibold font-ui text-[var(--paper-ink)]">偏好设置</h2>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 text-sm font-ui">
          {/* Theme */}
          <section>
            <h3 className="text-xs font-medium text-[var(--paper-ink-muted)] mb-3">纸张外观</h3>
            <div className="grid grid-cols-3 gap-2.5">
              {([
                { id: 'light', label: '和纸浅色', icon: Sun, swatch: '#faf8f4', border: '#e4dfd5' },
                { id: 'eye', label: '护眼淡绿', icon: Leaf, swatch: '#edf4ee', border: '#b8cbb9' },
                { id: 'dark', label: '夜墨深色', icon: Moon, swatch: '#161614', border: '#383630' },
              ] as { id: ThemeMode; label: string; icon: typeof Sun; swatch: string; border: string }[]).map((opt) => {
                const Icon = opt.icon;
                const active = draft.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update({ theme: opt.id })}
                    className={`flex flex-col items-center gap-2 px-3 py-2.5 rounded-lg border transition-colors ${
                      active
                        ? 'border-[var(--paper-accent)] bg-[var(--paper-accent-soft)] text-[var(--paper-accent)]'
                        : 'border-[var(--paper-border)] text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)]'
                    }`}
                  >
                    <span
                      className="w-7 h-5 rounded border flex items-center justify-center"
                      style={{ backgroundColor: opt.swatch, borderColor: opt.border }}
                    >
                      <Icon className="w-3 h-3" style={{ color: opt.id === 'dark' ? '#e8e3d9' : opt.id === 'eye' ? '#2c6447' : '#2b4c6f' }} />
                    </span>
                    <span className="font-medium text-[12.5px] whitespace-nowrap">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-[var(--paper-border)]" />

          {/* Typography */}
          <section className="space-y-4">
            <h3 className="text-xs font-medium text-[var(--paper-ink-muted)]">排版与版心</h3>

            <div className="flex items-center justify-between gap-4">
              <span className="text-[13px] text-[var(--paper-ink)]">正文字体</span>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--paper-sidebar)] border border-[var(--paper-border)]">
                {([
                  { value: 'serif', label: '衬线书卷' },
                  { value: 'sans', label: '现代黑体' },
                ] as { value: FontFamilyMode; label: string }[]).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => update({ fontFamily: opt.value })}
                    className={`px-3 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
                      draft.fontFamily === opt.value
                        ? 'bg-[var(--paper-elevated)] text-[var(--paper-ink)] font-medium shadow-xs'
                        : 'text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-[13px] text-[var(--paper-ink)]">
                正文字号 <span className="font-mono-code text-xs text-[var(--paper-ink-muted)] ml-1 tabular-nums">{draft.fontSize}px</span>
              </span>
              <input
                type="range"
                min={14}
                max={20}
                step={1}
                value={draft.fontSize}
                onChange={(e) => update({ fontSize: Number(e.target.value) })}
                className="w-40 accent-[var(--paper-accent)] cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-[13px] text-[var(--paper-ink)]">版心宽度</span>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--paper-sidebar)] border border-[var(--paper-border)]">
                {([
                  { value: 'narrow', label: '窄栏' },
                  { value: 'standard', label: '标准' },
                  { value: 'wide', label: '宽阔' },
                ] as { value: PageWidthMode; label: string }[]).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => update({ pageWidth: opt.value })}
                    className={`px-3 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
                      draft.pageWidth === opt.value
                        ? 'bg-[var(--paper-elevated)] text-[var(--paper-ink)] font-medium shadow-xs'
                        : 'text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-[13px] text-[var(--paper-ink)]">自动保存</div>
                <div className="text-[11px] text-[var(--paper-ink-muted)] mt-0.5">停止输入后自动写入本地存储或磁盘</div>
              </div>
              <input
                type="checkbox"
                checked={draft.autoSave}
                onChange={(e) => update({ autoSave: e.target.checked })}
                className="w-4 h-4 accent-[var(--paper-accent)] cursor-pointer"
              />
            </label>
          </section>

          <hr className="border-[var(--paper-border)]" />

          {/* Custom Image Host */}
          <section className="space-y-3.5">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <h3 className="text-[13px] font-medium text-[var(--paper-ink)]">自定义图床上传接口</h3>
                <p className="text-[11px] text-[var(--paper-ink-muted)] mt-0.5">
                  关闭时默认存入本地资源库（存至同级 assets/）
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.imageHost.enabled}
                onChange={(e) => updateImageHost({ enabled: e.target.checked })}
                className="w-4 h-4 accent-[var(--paper-accent)] cursor-pointer"
              />
            </label>

            {draft.imageHost.enabled && (
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-[11px] text-[var(--paper-ink-muted)] mb-1">上传接口 URL</label>
                  <input
                    type="url"
                    value={draft.imageHost.endpointUrl}
                    onChange={(e) => updateImageHost({ endpointUrl: e.target.value })}
                    placeholder="https://your-host.example/api/upload"
                    className="w-full px-3 py-2 text-xs font-mono-code rounded-md bg-[var(--paper-bg)] border border-[var(--paper-border)] text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[var(--paper-ink-muted)] mb-1">表单字段名</label>
                    <input
                      type="text"
                      value={draft.imageHost.fieldName}
                      onChange={(e) => updateImageHost({ fieldName: e.target.value })}
                      placeholder="file"
                      className="w-full px-3 py-2 text-xs font-mono-code rounded-md bg-[var(--paper-bg)] border border-[var(--paper-border)] text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--paper-ink-muted)] mb-1">响应地址路径</label>
                    <input
                      type="text"
                      value={draft.imageHost.responseUrlPath}
                      onChange={(e) => updateImageHost({ responseUrlPath: e.target.value })}
                      placeholder="data.url"
                      className="w-full px-3 py-2 text-xs font-mono-code rounded-md bg-[var(--paper-bg)] border border-[var(--paper-border)] text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--paper-ink-muted)] mb-1">
                    Authorization 请求头（可选）
                  </label>
                  <input
                    type="text"
                    value={draft.imageHost.authHeader}
                    onChange={(e) => updateImageHost({ authHeader: e.target.value })}
                    placeholder="Bearer your-token"
                    className="w-full px-3 py-2 text-xs font-mono-code rounded-md bg-[var(--paper-bg)] border border-[var(--paper-border)] text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
                  />
                </div>
              </div>
            )}
          </section>

          <hr className="border-[var(--paper-border)]" />

          {/* LLM API Settings */}
          <section className="space-y-3.5">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <h3 className="text-[13px] font-medium text-[var(--paper-ink)]">大模型 API 设置</h3>
                <p className="text-[11px] text-[var(--paper-ink-muted)] mt-0.5">
                  仅使用此处配置调用「知页 AI」，不会读取环境变量
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.aiConfig.enabled}
                onChange={(e) => updateAiConfig({ enabled: e.target.checked })}
                className="w-4 h-4 accent-[var(--paper-accent)] cursor-pointer shrink-0"
              />
            </label>

            {draft.aiConfig.enabled && (
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-[11px] text-[var(--paper-ink-muted)] mb-1.5">接口协议</label>
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--paper-sidebar)] border border-[var(--paper-border)]">
                    {([
                      { value: 'openai', label: 'OpenAI 兼容' },
                      { value: 'gemini', label: 'Gemini' },
                      { value: 'anthropic', label: 'Anthropic' },
                    ] as { value: AiProviderType; label: string }[]).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleProviderChange(opt.value)}
                        className={`flex-1 px-2.5 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
                          draft.aiConfig.provider === opt.value
                            ? 'bg-[var(--paper-elevated)] text-[var(--paper-ink)] font-medium shadow-xs'
                            : 'text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {draft.aiConfig.provider === 'openai' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[var(--paper-ink-muted)] mr-0.5">快捷预设：</span>
                    {OPENAI_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          updateAiConfig({
                            provider: 'openai',
                            baseUrl: preset.baseUrl,
                            model: preset.model,
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                          draft.aiConfig.baseUrl === preset.baseUrl
                            ? 'border-[var(--paper-accent)] bg-[var(--paper-accent-soft)] text-[var(--paper-accent)]'
                            : 'border-[var(--paper-border)] text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}

                {draft.aiConfig.provider !== 'gemini' && (
                  <div>
                    <label className="block text-[11px] text-[var(--paper-ink-muted)] mb-1">
                      API Base URL
                    </label>
                    <input
                      type="url"
                      value={draft.aiConfig.baseUrl}
                      onChange={(e) => updateAiConfig({ baseUrl: e.target.value })}
                      placeholder={
                        draft.aiConfig.provider === 'anthropic'
                          ? 'https://api.anthropic.com'
                          : 'https://api.openai.com/v1'
                      }
                      className="w-full px-3 py-2 text-xs font-mono-code rounded-md bg-[var(--paper-bg)] border border-[var(--paper-border)] text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] text-[var(--paper-ink-muted)] mb-1">API Key</label>
                  <div className="relative">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={draft.aiConfig.apiKey}
                      onChange={(e) => updateAiConfig({ apiKey: e.target.value })}
                      placeholder={
                        draft.aiConfig.provider === 'gemini'
                          ? 'AIza...'
                          : draft.aiConfig.provider === 'anthropic'
                          ? 'sk-ant-...'
                          : 'sk-...'
                      }
                      autoComplete="off"
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono-code rounded-md bg-[var(--paper-bg)] border border-[var(--paper-border)] text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      title={showApiKey ? '隐藏密钥' : '显示密钥'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-[var(--paper-ink-muted)] hover:text-[var(--paper-ink)] transition-colors"
                    >
                      {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--paper-ink-muted)] mb-1">模型名称</label>
                  <input
                    type="text"
                    value={draft.aiConfig.model}
                    onChange={(e) => updateAiConfig({ model: e.target.value })}
                    placeholder={
                      draft.aiConfig.provider === 'gemini'
                        ? 'gemini-2.5-flash'
                        : draft.aiConfig.provider === 'anthropic'
                        ? 'claude-3-5-sonnet-latest'
                        : 'gpt-4o-mini'
                    }
                    className="w-full px-3 py-2 text-xs font-mono-code rounded-md bg-[var(--paper-bg)] border border-[var(--paper-border)] text-[var(--paper-ink)] outline-none focus:border-[var(--paper-accent)]"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 pt-0.5">
                  <div className="min-w-0 flex-1 text-[11.5px]">
                    {testState.status === 'ok' && (
                      <span className="inline-flex items-center gap-1 text-[var(--paper-success)]">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{testState.message}</span>
                      </span>
                    )}
                    {testState.status === 'error' && (
                      <span className="inline-flex items-center gap-1 text-[var(--paper-danger)]">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate" title={testState.message}>{testState.message}</span>
                      </span>
                    )}
                    {testState.status === 'idle' && (
                      <span className="text-[var(--paper-ink-muted)]">密钥仅保存在本地浏览器配置中</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testState.status === 'testing'}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--paper-border-strong)] bg-[var(--paper-bg)] text-[var(--paper-ink)] hover:bg-[var(--paper-hover)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    {testState.status === 'testing' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {testState.status === 'testing' ? '测试中...' : '测试连接'}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="px-6 py-3.5 border-t border-[var(--paper-border)] bg-[var(--paper-sidebar)]/60 flex justify-end gap-2">
          <button
            type="button"
            onClick={handleCancel}
            className="px-4 py-1.5 rounded-md text-xs font-medium border border-[var(--paper-border-strong)] bg-[var(--paper-bg)] text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)] transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="px-4 py-1.5 rounded-md text-xs font-medium bg-[var(--paper-accent)] text-[var(--paper-accent-ink)] hover:bg-[var(--paper-accent-hover)] transition-colors"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
