import React from 'react';

interface MarkdownPreviewProps {
  content: string;
  compact?: boolean;
  onJumpToShortId?: (shortId: string) => void;
}

function renderInline(
  text: string,
  onJumpToShortId?: (shortId: string) => void,
  compact?: boolean
): React.ReactNode {
  const pattern =
    /(\*\*[^*\n]+\*\*|~~[^~\n]+~~|(?<!\*)\*[^*\n]+\*(?!\*)|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|(?<![\w.])@[A-Za-z0-9_-]+(?::[A-Za-z0-9_-]+)?)/g;
  if (!pattern.test(text)) return text;
  pattern.lastIndex = 0;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**') && tok.endsWith('**')) {
      parts.push(
        <strong key={`b_${m.index}`} className="font-semibold text-slate-900 dark:text-slate-100">
          {tok.slice(2, -2)}
        </strong>
      );
    } else if (tok.startsWith('~~') && tok.endsWith('~~')) {
      parts.push(
        <del key={`s_${m.index}`} className="opacity-65 line-through">
          {tok.slice(2, -2)}
        </del>
      );
    } else if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      parts.push(
        <em key={`i_${m.index}`} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      parts.push(
        <code
          key={`c_${m.index}`}
          className={`px-1 py-0 rounded bg-slate-200/80 dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 font-mono ${
            compact ? 'text-[10px]' : 'text-[11px]'
          }`}
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith('[')) {
      const lm = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(tok);
      if (lm) {
        parts.push(
          <a
            key={`a_${m.index}`}
            href={lm[2]}
            target="_blank"
            rel="noopener noreferrer"
            onClick={e => e.stopPropagation()}
            className="text-indigo-500 dark:text-indigo-400 underline underline-offset-2"
          >
            {lm[1]}
          </a>
        );
      } else {
        parts.push(tok);
      }
    } else if (tok.startsWith('@')) {
      const refId = tok.slice(1);
      if (onJumpToShortId) {
        parts.push(
          <button
            key={`r_${m.index}`}
            type="button"
            onClick={e => {
              e.stopPropagation();
              onJumpToShortId(refId);
            }}
            className="text-cyan-600 dark:text-cyan-400 hover:underline font-mono"
            title={`点击跳转到 ${refId}`}
          >
            {tok}
          </button>
        );
      } else {
        parts.push(
          <span key={`r_${m.index}`} className="text-cyan-600 dark:text-cyan-400 font-mono">
            {tok}
          </span>
        );
      }
    }
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

interface ParsedBlock {
  kind: 'heading' | 'code' | 'quote' | 'checklist' | 'ul' | 'ol' | 'hr' | 'paragraph';
  level?: number;
  lang?: string;
  lines: string[];
}

function parseBlocks(markdown: string): ParsedBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const blocks: ParsedBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    const fence = /^```([^\s`]*)/.exec(line);
    if (fence) {
      const lang = fence[1] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ kind: 'code', lang, lines: codeLines });
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      blocks.push({ kind: 'hr', lines: [] });
      i++;
      continue;
    }

    const hm = /^(#{1,4})\s+(.+)$/.exec(line);
    if (hm) {
      blocks.push({ kind: 'heading', level: hm[1].length, lines: [hm[2]] });
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const qLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push({ kind: 'quote', lines: qLines });
      continue;
    }

    if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
        items.push(lines[i]);
        i++;
      }
      blocks.push({ kind: 'checklist', lines: items });
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]) && !/^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
        items.push(lines[i]);
        i++;
      }
      blocks.push({ kind: 'ul', lines: items });
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i]);
        i++;
      }
      blocks.push({ kind: 'ol', lines: items });
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({ kind: 'paragraph', lines: paraLines });
  }

  return blocks;
}

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({
  content,
  compact = false,
  onJumpToShortId
}) => {
  const blocks = parseBlocks(content);
  if (blocks.length === 0) {
    return <div className="text-slate-400 italic text-xs">暂无内容</div>;
  }

  return (
    <div className={compact ? 'space-y-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300' : 'space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200'}>
      {blocks.map((block, idx) => {
        if (block.kind === 'hr') {
          return <hr key={idx} className="border-slate-300 dark:border-slate-700 my-1.5" />;
        }
        if (block.kind === 'heading') {
          const cls = compact
            ? 'font-bold text-slate-900 dark:text-slate-100 text-xs'
            : block.level === 1
              ? 'text-lg font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-1'
              : block.level === 2
                ? 'text-base font-bold text-slate-900 dark:text-white'
                : 'text-sm font-semibold text-slate-800 dark:text-slate-100';
          return (
            <div key={idx} className={cls}>
              {renderInline(block.lines[0], onJumpToShortId, compact)}
            </div>
          );
        }
        if (block.kind === 'code') {
          return (
            <pre
              key={idx}
              className={`rounded-lg bg-slate-200/70 dark:bg-[#0d1117] border border-slate-300 dark:border-slate-700 font-mono overflow-x-auto ${
                compact ? 'px-2 py-1 text-[10px]' : 'px-3 py-2 text-xs'
              }`}
            >
              {block.lang && !compact && (
                <div className="text-[10px] text-slate-400 mb-1 uppercase">{block.lang}</div>
              )}
              <code>{block.lines.join('\n')}</code>
            </pre>
          );
        }
        if (block.kind === 'quote') {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-indigo-400/80 pl-2.5 text-slate-600 dark:text-slate-300/90 italic space-y-0.5"
            >
              {block.lines.map((l, li) => (
                <div key={li}>{renderInline(l, onJumpToShortId, compact)}</div>
              ))}
            </blockquote>
          );
        }
        if (block.kind === 'checklist') {
          return (
            <ul key={idx} className="space-y-0.5">
              {block.lines.map((l, li) => {
                const cm = /^(\s*)[-*]\s+\[([ xX])\]\s+(.*)$/.exec(l);
                if (!cm) return null;
                const checked = cm[2].toLowerCase() === 'x';
                const indent = Math.min(cm[1].length * 6, 24);
                return (
                  <li key={li} className="flex items-start gap-1.5" style={{ paddingLeft: indent }}>
                    <span
                      className={`inline-flex items-center justify-center rounded border shrink-0 mt-0.5 ${
                        compact ? 'w-3 h-3 text-[8px]' : 'w-3.5 h-3.5 text-[9px]'
                      } ${
                        checked
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : 'border-slate-400 dark:border-slate-600'
                      }`}
                    >
                      {checked ? '✓' : ''}
                    </span>
                    <span className={checked ? 'line-through opacity-60' : ''}>
                      {renderInline(cm[3], onJumpToShortId, compact)}
                    </span>
                  </li>
                );
              })}
            </ul>
          );
        }
        if (block.kind === 'ul') {
          return (
            <ul key={idx} className="space-y-0.5">
              {block.lines.map((l, li) => {
                const lm = /^(\s*)[-*]\s+(.*)$/.exec(l);
                if (!lm) return null;
                const indent = Math.min(lm[1].length * 6, 24);
                return (
                  <li key={li} className="flex items-start gap-1.5" style={{ paddingLeft: indent }}>
                    <span className="text-indigo-400 shrink-0 select-none">•</span>
                    <span>{renderInline(lm[2], onJumpToShortId, compact)}</span>
                  </li>
                );
              })}
            </ul>
          );
        }
        if (block.kind === 'ol') {
          return (
            <ol key={idx} className="space-y-0.5">
              {block.lines.map((l, li) => {
                const om = /^(\s*)(\d+[.)])\s+(.*)$/.exec(l);
                if (!om) return null;
                const indent = Math.min(om[1].length * 6, 24);
                return (
                  <li key={li} className="flex items-start gap-1.5" style={{ paddingLeft: indent }}>
                    <span className="text-slate-400 font-mono shrink-0">{om[2]}</span>
                    <span>{renderInline(om[3], onJumpToShortId, compact)}</span>
                  </li>
                );
              })}
            </ol>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-wrap break-words">
            {block.lines.map((l, li) => (
              <React.Fragment key={li}>
                {li > 0 && <br />}
                {renderInline(l, onJumpToShortId, compact)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
};
