import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  TaskContextMenu,
  type ContextMenuState,
} from './components/TaskContextMenu';
import { TaskTable } from './components/TaskTable';
import { TimelineGrid } from './components/TimelineGrid';
import { Toolbar } from './components/Toolbar';
import { MAX_HISTORY, useGanttHistory } from './hooks/useGanttHistory';
import {
  TASK_COLORS,
  type GanttProjectState,
  type GanttTask,
  type TaskType,
} from './types/gantt';
import { addDays, todayDateString } from './utils/dates';
import {
  createSampleProject,
  STORAGE_KEY,
  validateAndParseProjectJson,
} from './utils/storage';
import {
  buildTreeRows,
  deleteTaskSubtree,
  indentTaskSubtree,
  insertChildTask,
  insertSiblingBelow,
  moveSubtreeToRow,
  outdentTaskSubtree,
} from './utils/tree';

const SIDEBAR_WIDTH_KEY = 'gantt_builder_sidebar_width_v1';
const BAR_LABELS_KEY = 'gantt_builder_bar_labels_v1';

function loadBarLabels(): boolean {
  try {
    const raw = localStorage.getItem(BAR_LABELS_KEY);
    if (raw === 'false') return false;
  } catch {
    // Ignore storage read errors
  }
  return true;
}

function loadSidebarWidth(): number {
  try {
    const raw = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= 440 && parsed <= 1040) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return 620;
}

export function App() {
  const {
    state: project,
    commit,
    undo,
    redo,
    canUndo,
    canRedo,
    undoCount,
    redoCount,
  } = useGanttHistory();

  const [sidebarWidth, setSidebarWidth] = useState<number>(loadSidebarWidth);
  const [showBarLabels, setShowBarLabels] = useState<boolean>(loadBarLabels);
  const [importError, setImportError] = useState<string | null>(null);
  const [todayTrigger, setTodayTrigger] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [focusTaskRequest, setFocusTaskRequest] = useState<{
    taskId: string;
    seq: number;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const syncingScrollRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth));
    } catch {
      // Ignore storage write errors
    }
  }, [sidebarWidth]);

  useEffect(() => {
    try {
      localStorage.setItem(BAR_LABELS_KEY, String(showBarLabels));
    } catch {
      // Ignore storage write errors
    }
  }, [showBarLabels]);

  const syncScroll = (source: 'table' | 'timeline') => {
    if (syncingScrollRef.current) return;
    const tableEl = tableScrollRef.current;
    const timelineEl = timelineScrollRef.current;
    if (!tableEl || !timelineEl) return;

    syncingScrollRef.current = true;
    if (source === 'table') {
      timelineEl.scrollTop = tableEl.scrollTop;
    } else {
      tableEl.scrollTop = timelineEl.scrollTop;
    }
    requestAnimationFrame(() => {
      syncingScrollRef.current = false;
    });
  };

  const handleUpdateTitle = useCallback(
    (title: string) => {
      commit((prev) => ({ ...prev, title }));
    },
    [commit]
  );

  const handleUpdateMetadata = useCallback(
    (patch: Partial<GanttProjectState['metadata']>) => {
      commit((prev) => ({
        ...prev,
        metadata: { ...prev.metadata, ...patch },
      }));
    },
    [commit]
  );

  const handleAddItem = useCallback(
    (type: TaskType) => {
      const today = todayDateString();
      commit((prev) => {
        const nextOrder = prev.tasks.length;
        const label =
          type === 'phase'
            ? `New Phase ${nextOrder + 1}`
            : type === 'milestone'
              ? `New Milestone ${nextOrder + 1}`
              : `New Task ${nextOrder + 1}`;
        const color =
          type === 'phase'
            ? '#334155'
            : type === 'milestone'
              ? '#e11d48'
              : TASK_COLORS[nextOrder % TASK_COLORS.length];

        const newTask: GanttTask = {
          id: `task-${crypto.randomUUID()}`,
          title: label,
          type,
          parentId: null,
          collapsed: false,
          startDate: today,
          endDate: type === 'milestone' ? today : addDays(today, 4),
          color,
          progress: 0,
          order: nextOrder,
          dependencies: [],
        };
        return {
          ...prev,
          tasks: [...prev.tasks, newTask],
        };
      });
    },
    [commit]
  );

  const handleAddChildTask = useCallback(
    (parentIndex: number) => {
      const today = todayDateString();
      commit((prev) => {
        const parent = prev.tasks[parentIndex];
        if (!parent) return prev;
        const newTask: GanttTask = {
          id: `task-${crypto.randomUUID()}`,
          title: 'New Child Task',
          type: 'task',
          parentId: parent.id,
          collapsed: false,
          startDate: parent.startDate || today,
          endDate: parent.endDate || addDays(today, 3),
          color: TASK_COLORS[prev.tasks.length % TASK_COLORS.length],
          progress: 0,
          order: prev.tasks.length,
          dependencies: [],
        };
        const updatedTasks = insertChildTask(
          prev.tasks.map((t, idx) =>
            idx === parentIndex ? { ...t, collapsed: false } : t
          ),
          parentIndex,
          newTask
        );
        return { ...prev, tasks: updatedTasks };
      });
    },
    [commit]
  );

  const handleAddBelow = useCallback(
    (targetIndex: number, type: TaskType) => {
      const today = todayDateString();
      commit((prev) => {
        const target = prev.tasks[targetIndex];
        if (!target) return prev;
        const start = target.startDate || today;
        const end =
          type === 'milestone' ? start : target.endDate || addDays(today, 3);
        const newTask: GanttTask = {
          id: `task-${crypto.randomUUID()}`,
          title:
            type === 'milestone'
              ? `New Milestone ${prev.tasks.length + 1}`
              : `New Task ${prev.tasks.length + 1}`,
          type,
          parentId: target.parentId,
          collapsed: false,
          startDate: start,
          endDate: end,
          color:
            type === 'milestone'
              ? '#e11d48'
              : TASK_COLORS[prev.tasks.length % TASK_COLORS.length],
          progress: 0,
          order: prev.tasks.length,
          dependencies: [],
        };
        return {
          ...prev,
          tasks: insertSiblingBelow(prev.tasks, targetIndex, newTask),
        };
      });
    },
    [commit]
  );

  const handleUpdateTask = useCallback(
    (id: string, patch: Partial<GanttTask>) => {
      commit((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }));
    },
    [commit]
  );

  const handleChangeType = useCallback(
    (task: GanttTask, nextType: TaskType) => {
      const patch: Partial<GanttTask> = { type: nextType };
      if (nextType === 'milestone') {
        patch.endDate = task.startDate;
        patch.color = '#e11d48';
      } else if (nextType === 'phase') {
        patch.collapsed = false;
        patch.color = '#334155';
      } else if (task.type === 'phase' || task.type === 'milestone') {
        patch.color = TASK_COLORS[task.order % TASK_COLORS.length];
      }
      handleUpdateTask(task.id, patch);
    },
    [handleUpdateTask]
  );

  const handleUpdateTaskDates = useCallback(
    (id: string, startDate: string, endDate: string) => {
      // Strict Manual Control: ONLY update this single task's dates; never cascade.
      commit((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === id ? { ...t, startDate, endDate } : t
        ),
      }));
    },
    [commit]
  );

  const handleAddDependency = useCallback(
    (predecessorId: string, successorId: string) => {
      // Strictly non-cascading visual link
      commit((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === successorId && !t.dependencies.includes(predecessorId)
            ? { ...t, dependencies: [...t.dependencies, predecessorId] }
            : t
        ),
      }));
    },
    [commit]
  );

  const handleRemoveDependency = useCallback(
    (predecessorId: string, successorId: string) => {
      commit((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === successorId
            ? {
                ...t,
                dependencies: t.dependencies.filter(
                  (id) => id !== predecessorId
                ),
              }
            : t
        ),
      }));
    },
    [commit]
  );

  const handleMoveSubtree = useCallback(
    (sourceIndex: number, targetIndex: number, position: 'before' | 'after') => {
      commit((prev) => ({
        ...prev,
        tasks: moveSubtreeToRow(prev.tasks, sourceIndex, targetIndex, position),
      }));
    },
    [commit]
  );

  const handleIndentTask = useCallback(
    (index: number) => {
      commit((prev) => ({
        ...prev,
        tasks: indentTaskSubtree(prev.tasks, index),
      }));
    },
    [commit]
  );

  const handleOutdentTask = useCallback(
    (index: number) => {
      commit((prev) => ({
        ...prev,
        tasks: outdentTaskSubtree(prev.tasks, index),
      }));
    },
    [commit]
  );

  const handleDeleteTask = useCallback(
    (index: number) => {
      commit((prev) => ({
        ...prev,
        tasks: deleteTaskSubtree(prev.tasks, index),
      }));
    },
    [commit]
  );

  const handleClearAll = useCallback(() => {
    commit((prev) => ({
      ...prev,
      tasks: [],
    }));
  }, [commit]);

  const handleResetSample = useCallback(() => {
    commit(() => createSampleProject());
  }, [commit]);

  const handleImportJson = useCallback(
    (raw: string) => {
      const result = validateAndParseProjectJson(raw);
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      setImportError(null);
      commit(() => result.state);
    },
    [commit]
  );

  const handleOpenContextMenu = useCallback(
    (taskId: string, x: number, y: number) => {
      setContextMenu({ taskId, x, y });
    },
    []
  );

  const visibleRows = useMemo(
    () => buildTreeRows(project.tasks).filter((r) => r.visible),
    [project.tasks]
  );

  // ArrowUp / ArrowDown / Escape keyboard navigation across visible rows
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (selectedTaskId !== null) {
          setSelectedTaskId(null);
        }
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (visibleRows.length === 0) return;
        e.preventDefault();
        const currIdx = visibleRows.findIndex(
          (r) => r.task.id === selectedTaskId
        );
        if (e.key === 'ArrowDown') {
          const nextIdx =
            currIdx === -1 ? 0 : Math.min(visibleRows.length - 1, currIdx + 1);
          setSelectedTaskId(visibleRows[nextIdx].task.id);
        } else {
          const prevIdx =
            currIdx === -1 ? visibleRows.length - 1 : Math.max(0, currIdx - 1);
          setSelectedTaskId(visibleRows[prevIdx].task.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visibleRows, selectedTaskId]);

  const contextMenuRow = useMemo(() => {
    if (!contextMenu) return null;
    const rows = buildTreeRows(project.tasks);
    return rows.find((r) => r.task.id === contextMenu.taskId) ?? null;
  }, [contextMenu, project.tasks]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
      <Toolbar
        project={project}
        canUndo={canUndo}
        canRedo={canRedo}
        undoCount={undoCount}
        redoCount={redoCount}
        showBarLabels={showBarLabels}
        onToggleBarLabels={() => setShowBarLabels((v) => !v)}
        onUndo={undo}
        onRedo={redo}
        onUpdateTitle={handleUpdateTitle}
        onUpdateMetadata={handleUpdateMetadata}
        onJumpToToday={() => setTodayTrigger((n) => n + 1)}
        onClearAll={handleClearAll}
        onResetSample={handleResetSample}
        onImportJson={handleImportJson}
        importError={importError}
        onDismissImportError={() => setImportError(null)}
      />

      <main className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
        <TaskTable
          tasks={project.tasks}
          width={sidebarWidth}
          onWidthChange={setSidebarWidth}
          scrollRef={tableScrollRef}
          onScroll={() => syncScroll('table')}
          selectedTaskId={selectedTaskId}
          onSelectTask={setSelectedTaskId}
          onFocusTask={(taskId) =>
            setFocusTaskRequest((prev) => ({
              taskId,
              seq: (prev?.seq ?? 0) + 1,
            }))
          }
          onOpenContextMenu={handleOpenContextMenu}
          onAddItem={handleAddItem}
          onAddChildTask={handleAddChildTask}
          onUpdateTask={handleUpdateTask}
          onMoveSubtree={handleMoveSubtree}
          onIndentTask={handleIndentTask}
          onOutdentTask={handleOutdentTask}
        />
        <TimelineGrid
          tasks={project.tasks}
          zoom={project.metadata.zoom}
          showBarLabels={showBarLabels}
          selectedTaskId={selectedTaskId}
          onSelectTask={setSelectedTaskId}
          focusTaskRequest={focusTaskRequest}
          scrollRef={timelineScrollRef}
          onScroll={() => syncScroll('timeline')}
          onUpdateTaskDates={handleUpdateTaskDates}
          onAddDependency={handleAddDependency}
          onRemoveDependency={handleRemoveDependency}
          onOpenContextMenu={handleOpenContextMenu}
          todayTrigger={todayTrigger}
        />
      </main>

      {contextMenu && contextMenuRow && (
        <TaskContextMenu
          menu={contextMenu}
          task={contextMenuRow.task}
          index={contextMenuRow.index}
          depth={contextMenuRow.depth}
          onClose={() => setContextMenu(null)}
          onAddChildTask={handleAddChildTask}
          onAddBelow={handleAddBelow}
          onChangeType={handleChangeType}
          onUpdateTask={handleUpdateTask}
          onIndentTask={handleIndentTask}
          onOutdentTask={handleOutdentTask}
          onDeleteTask={handleDeleteTask}
        />
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-1.5 text-[11px] text-slate-500">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Auto-saved to{' '}
            <code className="font-mono text-slate-700">{STORAGE_KEY}</code>
          </span>
          <span className="hidden text-slate-300 sm:inline">|</span>
          <span className="hidden sm:inline">
            Strict Manual Mode · Right-click any task for actions
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span>{project.tasks.length} tasks</span>
          <span className="text-slate-300">|</span>
          <span>
            History: {undoCount}/{MAX_HISTORY} undo · {redoCount} redo (Ctrl+Z /
            Ctrl+Y)
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
