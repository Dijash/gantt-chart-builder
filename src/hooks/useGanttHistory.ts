import { useCallback, useEffect, useState } from 'react';
import type { GanttProjectState } from '../types/gantt';
import { loadProjectState, saveProjectState } from '../utils/storage';

export const MAX_HISTORY = 50;

interface HistoryState {
  past: GanttProjectState[];
  present: GanttProjectState;
  future: GanttProjectState[];
}

function isTextInputElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA') return true;
  if (target.tagName === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    return type === 'text' || type === 'search' || type === 'email' || type === 'url';
  }
  return false;
}

export function useGanttHistory() {
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: loadProjectState(),
    future: [],
  }));

  // Persist every present state change to localStorage under versioned key
  useEffect(() => {
    saveProjectState(history.present);
  }, [history.present]);

  const commit = useCallback(
    (updater: (prev: GanttProjectState) => GanttProjectState) => {
      setHistory((prev) => {
        const nextRaw = updater(prev.present);
        if (nextRaw === prev.present) return prev;

        const next: GanttProjectState = {
          ...nextRaw,
          metadata: {
            ...nextRaw.metadata,
            updatedAt: new Date().toISOString(),
          },
        };

        const nextPast =
          prev.past.length >= MAX_HISTORY
            ? [...prev.past.slice(prev.past.length - MAX_HISTORY + 1), prev.present]
            : [...prev.past, prev.present];

        return {
          past: nextPast,
          present: next,
          future: [],
        };
      });
    },
    []
  );

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      const nextPast = prev.past.slice(0, -1);
      return {
        past: nextPast,
        present: previous,
        future: [prev.present, ...prev.future].slice(0, MAX_HISTORY),
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      const nextFuture = prev.future.slice(1);
      const nextPast =
        prev.past.length >= MAX_HISTORY
          ? [...prev.past.slice(prev.past.length - MAX_HISTORY + 1), prev.present]
          : [...prev.past, prev.present];
      return {
        past: nextPast,
        present: next,
        future: nextFuture,
      };
    });
  }, []);

  // Global Ctrl+Z / Ctrl+Y (and Cmd+Z / Cmd+Shift+Z) keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTextInputElement(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo]);

  return {
    state: history.present,
    commit,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undoCount: history.past.length,
    redoCount: history.future.length,
  };
}
