import { useEffect } from 'react';

interface UseCanvasShortcutsOptions {
  viewMode: 'canvas' | 'table';
  onEscape: () => void;
  onToggleSearch: () => void;
  onSave: () => void;
  onToggleTrace: () => void;
  onDeleteSelected: () => void;
  onToggleLeftSidebar: () => void;
  onToggleRightSidebar: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function useCanvasShortcuts({
  viewMode,
  onEscape,
  onToggleSearch,
  onSave,
  onToggleTrace,
  onDeleteSelected,
  onToggleLeftSidebar,
  onToggleRightSidebar,
  onUndo,
  onRedo
}: UseCanvasShortcutsOptions) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'Escape') {
        onEscape();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onToggleSearch();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onSave();
        return;
      }
      if (!isEditingText && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        onToggleLeftSidebar();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        onToggleRightSidebar();
        return;
      }
      if (!isEditingText && viewMode === 'canvas' && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        onDeleteSelected();
        return;
      }
      if (!isEditingText && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 't' && viewMode === 'canvas') {
        e.preventDefault();
        onToggleTrace();
        return;
      }
      if (!isEditingText && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        onUndo();
        return;
      }
      if (
        !isEditingText &&
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        onRedo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    onDeleteSelected,
    onEscape,
    onRedo,
    onSave,
    onToggleLeftSidebar,
    onToggleRightSidebar,
    onToggleSearch,
    onToggleTrace,
    onUndo,
    viewMode
  ]);
}
