import { DocumentMetrics, OutlineItem } from '../types';

export function computeDocumentMetrics(markdown: string): DocumentMetrics {
  // Strip fenced code block markers, image URLs, and HTML tags for realistic word counts
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/^```\w*\n?|```$/g, ''))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s+/gm, '')
    .replace(/[*_~`]/g, '');

  const cjkMatches = cleaned.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g);
  const cjkChars = cjkMatches ? cjkMatches.length : 0;

  const nonCjk = cleaned.replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, ' ');
  const englishWordsArr = nonCjk.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g);
  const englishWords = englishWordsArr ? englishWordsArr.length : 0;

  const totalWords = cjkChars + englishWords;
  const characters = markdown.length;
  const charactersNoSpace = markdown.replace(/\s+/g, '').length;

  const paragraphs = markdown
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !/^[-*_]{3,}$/.test(p)).length;

  // Reading speed: ~320 CJK chars/min or ~220 English words/min
  const readingMinutes = totalWords === 0 ? 0 : Math.max(1, Math.ceil(cjkChars / 320 + englishWords / 220));

  return {
    cjkChars,
    englishWords,
    totalWords,
    characters,
    charactersNoSpace,
    paragraphs,
    readingMinutes,
  };
}

export function extractOutline(markdown: string): OutlineItem[] {
  const lines = markdown.split('\n');
  const items: OutlineItem[] = [];
  let inFence = false;
  let index = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const match = rawLine.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (match) {
      const level = match[1].length;
      const text = match[2]
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[*_`~]/g, '')
        .replace(/\\([\\`*_{}[\]()#+\-.!~>|])/g, '$1')
        .trim();
      if (text) {
        items.push({
          id: `heading-${index}-${level}`,
          level,
          text,
          index,
        });
        index += 1;
      }
    }
  }

  return items;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 15) return '刚刚';
  if (diffSec < 60) return `${diffSec} 秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;
  const date = new Date(timestamp);
  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}`;
}
