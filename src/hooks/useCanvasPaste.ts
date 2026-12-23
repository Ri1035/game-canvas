import { useEffect, type RefObject } from 'react';
import { fsAdapter } from '../adapters/fsAdapter';
import { parseTsvText } from '../components/TableModal';
import type { ContentBlock, NodeCategory } from '../types/schema';
import { KOKA_CLIPBOARD_MARKER } from '../utils/multiSelectUtils';

const uid = () => Math.random().toString(36).slice(2, 9);

interface UseCanvasPasteOptions {
  enabled: boolean;
  canvasRef: RefObject<HTMLElement | null>;
  projectDir: string | null;
  screenToFlowPosition: (position: { x: number; y: number }) => { x: number; y: number };
  addNodeWithBlock: (
    category: NodeCategory,
    title: string,
    block: ContentBlock,
    position: { x: number; y: number }
  ) => void;
  onPasteInternalNodes?: () => boolean;
  showToast: (msg: string) => void;
}

/**
 * Handles smart clipboard paste on empty canvas space (image assets, TSV tables, and Markdown text).
 */
export function useCanvasPaste({
  enabled,
  canvasRef,
  projectDir,
  screenToFlowPosition,
  addNodeWithBlock,
  onPasteInternalNodes,
  showToast
}: UseCanvasPasteOptions): void {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!enabled) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest('[contenteditable="true"]')))
      ) {
        return;
      }

      const items = Array.from(e.clipboardData?.items ?? []);
      const rect = canvasRef.current?.getBoundingClientRect();
      const centerScreen = rect
        ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      const flowPos = screenToFlowPosition(centerScreen);
      const nodePos = {
        x: Math.round((flowPos.x - 160) / 16) * 16,
        y: Math.round((flowPos.y - 100) / 16) * 16
      };

      const imgItem = items.find(i => i.type.startsWith('image/'));
      if (imgItem) {
        const file = imgItem.getAsFile();
        if (!file) return;
        e.preventDefault();
        const ext = file.type.split('/')[1]?.replace('+xml', '') || 'png';
        const filename = `pasted_${Date.now()}.${ext}`;
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result || '');
          try {
            const saved = await fsAdapter.saveImageAsset(projectDir, filename, dataUrl);
            addNodeWithBlock(
              'note',
              '粘贴参考图',
              {
                id: uid(),
                kind: 'image',
                filename,
                src: saved.src,
                assetPath: saved.assetPath,
                description: '',
                collapsed: false,
                previewSize: 'md'
              },
              nodePos
            );
            showToast(saved.storedOnDisk ? `已创建图片节点并归档至 ${saved.assetPath}` : '已从剪贴板创建图片节点');
          } catch (err) {
            showToast(`图片粘贴失败：${String(err)}`);
          }
        };
        reader.readAsDataURL(file);
        return;
      }

      const text = e.clipboardData?.getData('text/plain') ?? '';
      // 若剪贴板标记为最近画布 Ctrl+C 复制的节点/分组（或无外部文本但存在内部节点剪贴板），优先粘贴画布节点
      if ((!text.trim() || text.trim() === KOKA_CLIPBOARD_MARKER) && onPasteInternalNodes) {
        if (onPasteInternalNodes()) {
          e.preventDefault();
          return;
        }
      }
      if (!text.trim() || text.trim() === KOKA_CLIPBOARD_MARKER) return;
      e.preventDefault();

      if (text.includes('\t')) {
        const parsed = parseTsvText(text);
        if (parsed.length > 0) {
          const maxCols = Math.max(...parsed.map(r => r.length));
          const hasHeader = parsed.length >= 2;
          const columns = hasHeader
            ? Array.from({ length: maxCols }, (_, i) => parsed[0][i]?.trim() || `列${i + 1}`)
            : Array.from({ length: maxCols }, (_, i) => `列${i + 1}`);
          const dataRows = (hasHeader ? parsed.slice(1) : parsed).map(r =>
            Array.from({ length: maxCols }, (_, i) => r[i] ?? '')
          );
          addNodeWithBlock(
            'data_table',
            '粘贴数据表',
            { id: uid(), kind: 'table', title: '粘贴表格', columns, rows: dataRows },
            nodePos
          );
          showToast(`已从剪贴板创建表格节点（${dataRows.length} 行）`);
          return;
        }
      }

      const firstLine = text.split(/\r?\n/)[0].replace(/^#+\s*/, '').trim();
      addNodeWithBlock(
        'note',
        firstLine ? firstLine.slice(0, 24) : '粘贴文本节点',
        { id: uid(), kind: 'markdown', title: '剪贴板文本', content: text },
        nodePos
      );
      showToast('已从剪贴板创建文本节点');
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addNodeWithBlock, canvasRef, enabled, onPasteInternalNodes, projectDir, screenToFlowPosition, showToast]);
}
