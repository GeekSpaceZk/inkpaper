import { useState, useRef, useEffect } from 'react';
import { OutlineItem } from '../types';

interface FloatingOutlineProps {
  outline: OutlineItem[];
  activeIndex: number;
  onJump: (index: number) => void;
}

export function FloatingOutline({ outline, activeIndex, onJump }: FloatingOutlineProps) {
  const [hovered, setHovered] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const openPanel = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setHovered(true);
  };

  const scheduleClose = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 160);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Keep active heading visible when the floating outline opens
  useEffect(() => {
    if (!hovered) return;
    const activeEl = listRef.current?.querySelector(`[data-outline-idx="${activeIndex}"]`);
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [hovered, activeIndex]);

  if (outline.length === 0) return null;

  const minLevel = Math.min(...outline.map((item) => item.level));

  return (
    <div
      className="no-print hidden md:block absolute right-3.5 top-12 z-20 select-none"
      onMouseEnter={openPanel}
      onMouseLeave={scheduleClose}
      aria-label="文档目录"
    >
      {/* Collapsed state: minimal right-edge short horizontal ticks */}
      <div
        className={`flex flex-col items-end gap-[9px] py-2 pl-6 pr-1.5 cursor-pointer transition-opacity duration-150 ${
          hovered ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {outline.map((item) => {
          const depth = Math.max(0, item.level - minLevel);
          const isActive = item.index === activeIndex;
          const widthClass = depth === 0 ? 'w-4' : depth === 1 ? 'w-3' : 'w-2';

          return (
            <span
              key={item.id}
              className={`block h-[2px] rounded-full transition-all duration-150 ${widthClass} ${
                isActive
                  ? 'bg-[var(--paper-accent)] scale-x-110'
                  : 'bg-[var(--paper-ink-muted)]/45'
              }`}
              title={item.text}
            />
          );
        })}
      </div>

      {/* Expanded state: floating TOC popover card */}
      <div
        className={`absolute right-0 top-0 w-[244px] max-h-[min(68vh,480px)] flex flex-col rounded-xl border border-[var(--paper-border-strong)] bg-[var(--paper-elevated)]/96 backdrop-blur-sm shadow-lg font-ui transition-all duration-150 origin-top-right ${
          hovered
            ? 'opacity-100 scale-100 translate-x-0 pointer-events-auto'
            : 'opacity-0 scale-95 translate-x-1 pointer-events-none'
        }`}
      >
        <div className="px-4 pt-3.5 pb-2 text-[13px] font-semibold text-[var(--paper-ink)] shrink-0">
          目录
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
          {outline.map((item) => {
            const depth = Math.max(0, item.level - minLevel);
            const isActive = item.index === activeIndex;
            const indentPx = 8 + depth * 14;

            return (
              <button
                key={item.id}
                type="button"
                data-outline-idx={item.index}
                onClick={() => onJump(item.index)}
                style={{ paddingLeft: `${indentPx}px` }}
                className={`w-full text-left pr-2.5 py-1.5 rounded-md text-[12.5px] leading-snug truncate transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[var(--paper-accent-soft)] text-[var(--paper-accent)] font-medium'
                    : 'text-[var(--paper-ink-secondary)] hover:bg-[var(--paper-hover)] hover:text-[var(--paper-ink)]'
                }`}
                title={item.text}
              >
                {item.text}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
