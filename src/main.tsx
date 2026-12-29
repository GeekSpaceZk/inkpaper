import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { installTauriDesktopBridge } from './lib/tauriBridge';
import './index.css';

installTauriDesktopBridge();

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || '页面渲染时发生未知错误' };
  }

  handleReset = () => {
    try {
      localStorage.removeItem('inkpaper_workspace_nodes_v1');
      localStorage.removeItem('inkpaper_tabs_v1');
      localStorage.removeItem('inkpaper_preferences_v1');
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#faf8f4',
            color: '#23201c',
            padding: '24px',
            textAlign: 'center',
            fontFamily: '"Plus Jakarta Sans", "PingFang SC", sans-serif',
          }}
        >
          <h1 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '8px' }}>知页加载遇到了一点问题</h1>
          <p style={{ fontSize: '13px', color: '#6e685f', marginBottom: '20px', maxWidth: '420px' }}>
            {this.state.message}
          </p>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                border: '1px solid #d5cec0',
                background: '#ffffff',
                color: '#23201c',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              重新加载
            </button>
            <button
              type="button"
              onClick={this.handleReset}
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                border: 'none',
                background: '#2b4c6f',
                color: '#ffffff',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              重置本地缓存并刷新
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
