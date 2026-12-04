import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  Plus,
} from 'lucide-react';
import type { GanttTask, TaskType } from '../types/gantt';
import {
  clampProgress,
  diffDays,
  formatDisplayDate,
  isValidDateString,
} from '../utils/dates';
import {
  buildTreeRows,
  getSubtreeRange,
  MAX_TREE_DEPTH,
  type TreeRow,
} from '../utils/tree';

interface TaskTableProps {
  tasks: GanttTask[];
  width: number;
  onWidthChange: (width: number) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
  onFocusTask: (taskId: string) => void;
  onOpenContextMenu: (taskId: string, x: number, y: number) => void;
  onAddItem: (type: TaskType) => void;
  onAddChildTask: (parentIndex: number) => void;
  onUpdateTask: (id: string, patch: Partial<GanttTask>) => void;
  onMoveSubtree: (
    sourceIndex: number,
    targetIndex: number,
    position: 'before' | 'after'
  ) => void;
  onIndentTask: (index: number) => void;
  onOutdentTask: (index: number) => void;
}

interface DropIndicator {
  targetIndex: number;
  position: 'before' | 'after';
}

interface TaskRowProps {
  row: TreeRow;
  visibleIndex: number;
  isSelected: boolean;
  dropIndicator: DropIndicator | null;
  dragSubtreeRange: [number, number] | null;
  onSelectTask: (taskId: string) => void;
  onFocusTask: (taskId: string) => void;
  onOpenContextMenu: (taskId: string, x: number, y: number) => void;
  onAddChildTask: (parentIndex: number) => void;
  onUpdateTask: (id: string, patch: Partial<GanttTask>) => void;
  onIndentTask: (index: number) => void;
  onOutdentTask: (index: number) => void;
  onDragStartRow: (index: number) => void;
  onDragOverRow: (targetIndex: number, position: 'before' | 'after') => void;
  onDropRow: (targetIndex: number, position: 'before' | 'after') => void;
  onDragEndRow: () => void;
}

const MIN_WIDTH = 440;
const MAX_WIDTH = 1040;

const TaskRow: React.FC<TaskRowProps> = ({
  row,
  visibleIndex,
  isSelected,
  dropIndicator,
  dragSubtreeRange,
  onSelectTask,
  onFocusTask,
  onOpenContextMenu,
  onAddChildTask,
  onUpdateTask,
  onIndentTask,
  onOutdentTask,
  onDragStartRow,
  onDragOverRow,
  onDropRow,
  onDragEndRow,
}) => {
  const { task, index, depth, hasChildren } = row;
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [editingStart, setEditingStart] = useState(false);
  const [editingEnd, setEditingEnd] = useState(false);
  const [editingProgress, setEditingProgress] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isSelected) {
      rowRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [isSelected]);

  useEffect(() => {
    if (!dateError) return;
    const timer = window.setTimeout(() => setDateError(null), 2600);
    return () => window.clearTimeout(timer);
  }, [dateError]);

  const commitTitle = () => {
    setEditingTitle(false);
    if (titleDraft === null) return;
    const trimmed = titleDraft.trim();
    setTitleDraft(null);
    if (trimmed && trimmed !== task.title) {
      onUpdateTask(task.id, { title: trimmed });
    }
  };

  const handleStartDateChange = (newStart: string) => {
    if (!isValidDateString(newStart)) return;
    if (task.type === 'milestone') {
      setDateError(null);
      onUpdateTask(task.id, { startDate: newStart, endDate: newStart });
      return;
    }
    if (newStart > task.endDate) {
      setDateError('Start date cannot be after end date');
      return;
    }
    setDateError(null);
    onUpdateTask(task.id, { startDate: newStart });
  };

  const handleEndDateChange = (newEnd: string) => {
    if (!isValidDateString(newEnd)) return;
    if (newEnd < task.startDate) {
      setDateError('End date must be >= start date');
      return;
    }
    setDateError(null);
    onUpdateTask(task.id, { endDate: newEnd });
  };

  const durationDays =
    task.type === 'milestone'
      ? 0
      : Math.max(1, diffDays(task.startDate, task.endDate) + 1);

  const isPhase = task.type === 'phase';
  const isMilestone = task.type === 'milestone';
  const isSummary = isPhase || hasChildren;
  const rowBg = isSelected
    ? 'bg-[#eff6ff]'
    : visibleIndex % 2 === 0
      ? 'bg-white hover:bg-indigo-50/40'
      : 'bg-slate-50/70 hover:bg-indigo-50/40';

  const isBeingDragged =
    dragSubtreeRange !== null &&
    index >= dragSubtreeRange[0] &&
    index <= dragSubtreeRange[1];

  const isDropBefore =
    dropIndicator?.targetIndex === index && dropIndicator.position === 'before';
  const isDropAfter =
    dropIndicator?.targetIndex === index && dropIndicator.position === 'after';

  const getDropPos = (e: React.DragEvent): 'before' | 'after' => {
    const rect = e.currentTarget.getBoundingClientRect();
    return e.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
  };

  return (
    <div
      ref={rowRef}
      draggable
      onMouseDown={() => onSelectTask(task.id)}
      onDoubleClick={() => onFocusTask(task.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        onSelectTask(task.id);
        onOpenContextMenu(task.id, e.clientX, e.clientY);
      }}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStartRow(index);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (isBeingDragged) return;
        onDragOverRow(index, getDropPos(e));
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (isBeingDragged) return;
        onDropRow(index, getDropPos(e));
      }}
      onDragEnd={onDragEndRow}
      onKeyDown={(e) => {
        if (e.key === 'Tab' && !editingStart && !editingEnd && !editingProgress) {
          e.preventDefault();
          if (e.shiftKey) {
            onOutdentTask(index);
          } else {
            onIndentTask(index);
          }
        }
      }}
      style={{ height: 36 }}
      className={`group relative box-border flex items-center border-b text-[11px] ${rowBg} ${
        isSelected
          ? 'border-t border-t-[#bfdbfe] border-b-[#bfdbfe]'
          : 'border-slate-200'
      } ${isBeingDragged ? 'opacity-45' : ''} ${
        isDropBefore ? 'border-t-2 border-t-indigo-500' : ''
      } ${isDropAfter ? 'border-b-2 border-b-indigo-500' : ''}`}
    >
      {/* 3px Left Edge Accent Bar on Selected Row */}
      {isSelected && (
        <div className="pointer-events-none absolute bottom-0 left-0 top-0 z-10 w-[3px] bg-[#2563eb]" />
      )}
      {/* Dedicated Drag Handle Column (28px) */}
      <div className="flex h-full w-[28px] shrink-0 items-center justify-center border-r border-slate-200">
        <span
          title="Drag to reorder · Right-click for options"
          className="cursor-grab text-slate-300 hover:text-slate-600 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* Task Name (no type badges or color dots — only chevron + indented title) */}
      <div className="relative flex h-full min-w-[260px] flex-1 items-center gap-1 border-r border-slate-200 px-1.5">
        {/* Subtle vertical tree guide lines */}
        {depth > 0 && (
          <div
            style={{ width: depth * 14 }}
            className="relative flex h-full shrink-0 items-center"
          >
            {Array.from({ length: depth }, (_, lvl) => (
              <span
                key={lvl}
                style={{ left: lvl * 14 + 5 }}
                className="pointer-events-none absolute bottom-0 top-0 border-l border-slate-200"
              />
            ))}
            <span
              style={{ left: (depth - 1) * 14 + 5, width: 7 }}
              className="pointer-events-none absolute top-1/2 border-t border-slate-200"
            />
          </div>
        )}

        {/* Collapse/Expand chevron (only when task has children or is a phase) */}
        {hasChildren || isPhase ? (
          <button
            type="button"
            onClick={() =>
              onUpdateTask(task.id, { collapsed: !task.collapsed })
            }
            title={task.collapsed ? 'Expand children' : 'Collapse children'}
            className="shrink-0 rounded p-0.5 text-slate-600 hover:bg-slate-200"
          >
            {task.collapsed ? (
              <ChevronRight className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
        ) : null}

        {/* Task Name (click to edit; native title tooltip) */}
        {editingTitle ? (
          <input
            type="text"
            autoFocus
            aria-label={`Task name ${task.title}`}
            value={titleDraft ?? task.title}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                setTitleDraft(null);
                setEditingTitle(false);
              }
            }}
            className="min-w-0 flex-1 rounded border border-indigo-400 bg-white px-1 py-0.5 text-[11px] font-medium text-slate-900 focus:outline-none"
          />
        ) : (
          <span
            title={task.title}
            onClick={() => {
              setTitleDraft(task.title);
              setEditingTitle(true);
            }}
            className={`min-w-0 flex-1 cursor-text truncate px-0.5 py-0.5 ${
              isSelected
                ? 'font-semibold text-[#0f172a]'
                : isSummary
                  ? 'font-semibold text-slate-900'
                  : isMilestone
                    ? 'font-medium italic text-slate-800'
                    : 'font-medium text-slate-800'
            }`}
          >
            {task.title}
          </span>
        )}

        {/* Quick "+ Add Child" button on hover (hidden at max depth 5) */}
        {depth < MAX_TREE_DEPTH && (
          <button
            type="button"
            onClick={() => onAddChildTask(index)}
            title="Add child task"
            aria-label={`Add child under ${task.title}`}
            className="shrink-0 rounded p-0.5 text-indigo-600 opacity-0 transition hover:bg-indigo-100 group-hover:opacity-100"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Start Date (92px, plain-text cell, click to edit) */}
      <div className="flex h-full w-[92px] shrink-0 items-center border-r border-slate-200 px-1.5">
        {editingStart ? (
          <input
            type="date"
            autoFocus
            max={isMilestone ? undefined : task.endDate}
            value={task.startDate}
            onChange={(e) => handleStartDateChange(e.target.value)}
            onBlur={() => setEditingStart(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') setEditingStart(false);
            }}
            className="w-full rounded border border-indigo-400 bg-white px-0.5 py-0 text-[10px] text-slate-800 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingStart(true)}
            title="Click to edit start date"
            className="w-full truncate text-left text-[11px] text-slate-700 hover:text-indigo-600"
          >
            {formatDisplayDate(task.startDate)}
          </button>
        )}
      </div>

      {/* End Date (92px, plain-text cell, click to edit) */}
      <div className="flex h-full w-[92px] shrink-0 items-center border-r border-slate-200 px-1.5">
        {isMilestone ? (
          <span className="w-full text-center text-slate-400">—</span>
        ) : editingEnd ? (
          <input
            type="date"
            autoFocus
            min={task.startDate}
            value={task.endDate}
            onChange={(e) => handleEndDateChange(e.target.value)}
            onBlur={() => setEditingEnd(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') setEditingEnd(false);
            }}
            className="w-full rounded border border-indigo-400 bg-white px-0.5 py-0 text-[10px] text-slate-800 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingEnd(true)}
            title="Click to edit end date"
            className="w-full truncate text-left text-[11px] text-slate-700 hover:text-indigo-600"
          >
            {formatDisplayDate(task.endDate)}
          </button>
        )}
      </div>

      {/* Duration (48px, auto-calculated, read-only) */}
      <div
        title={`${durationDays} day${durationDays === 1 ? '' : 's'} (read-only)`}
        className="flex h-full w-[48px] shrink-0 select-none items-center justify-end border-r border-slate-200 px-1.5 font-mono text-[10px] font-medium text-slate-500"
      >
        {durationDays}d
      </div>

      {/* Progress % (44px, click to edit) */}
      <div className="flex h-full w-[44px] shrink-0 items-center justify-end px-1.5">
        {editingProgress ? (
          <input
            type="number"
            autoFocus
            min={0}
            max={100}
            value={task.progress}
            onChange={(e) =>
              onUpdateTask(task.id, {
                progress: clampProgress(Number(e.target.value)),
              })
            }
            onBlur={() => setEditingProgress(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape')
                setEditingProgress(false);
            }}
            className="w-full rounded border border-indigo-400 bg-white px-0.5 text-right text-[10px] text-slate-800 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingProgress(true)}
            title="Click to edit progress %"
            className="w-full text-right font-mono text-[10px] text-slate-600 hover:text-indigo-600"
          >
            {task.progress}%
          </button>
        )}
      </div>

      {/* Inline Date Validation Toast */}
      {dateError && (
        <div
          role="alert"
          className="absolute right-4 top-0.5 z-40 rounded bg-rose-600 px-2 py-0.5 text-[10px] font-medium text-white shadow"
        >
          {dateError}
        </div>
      )}
    </div>
  );
};

export const TaskTable: React.FC<TaskTableProps> = ({
  tasks,
  width,
  onWidthChange,
  scrollRef,
  onScroll,
  selectedTaskId,
  onSelectTask,
  onFocusTask,
  onOpenContextMenu,
  onAddItem,
  onAddChildTask,
  onUpdateTask,
  onMoveSubtree,
  onIndentTask,
  onOutdentTask,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null);
  const [isResizing, setIsResizing] = useState(false);

  const allRows = useMemo(() => buildTreeRows(tasks), [tasks]);
  const visibleRows = useMemo(
    () => allRows.filter((r) => r.visible),
    [allRows]
  );

  const dragSubtreeRange = useMemo(
    () => (dragIndex !== null ? getSubtreeRange(tasks, dragIndex) : null),
    [tasks, dragIndex]
  );

  const handleDropRow = (
    targetIndex: number,
    position: 'before' | 'after'
  ) => {
    if (dragIndex !== null && dragIndex !== targetIndex) {
      onMoveSubtree(dragIndex, targetIndex, position);
    }
    setDragIndex(null);
    setDropIndicator(null);
  };

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    setIsResizing(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const next = Math.max(
        MIN_WIDTH,
        Math.min(MAX_WIDTH, startWidth + (moveEvent.clientX - startX))
      );
      onWidthChange(next);
    };

    const onMouseUp = () => {
      setIsResizing(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  return (
    <aside
      style={{ '--sidebar-width': `${width}px` } as React.CSSProperties}
      className="relative flex h-64 w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:h-full lg:w-[var(--sidebar-width)] lg:border-b-0 lg:border-r"
    >
      {/* Header matching 52px timeline header (No DEPS or ACTIONS column) */}
      <div className="flex h-[52px] shrink-0 items-end border-b border-slate-300 bg-slate-100/80 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
        <div className="h-full w-[28px] shrink-0 border-r border-slate-200" />
        <div className="flex h-full min-w-[260px] flex-1 items-end border-r border-slate-200 px-2 pb-2">
          Task Name
        </div>
        <div className="flex h-full w-[92px] shrink-0 items-end border-r border-slate-200 px-1.5 pb-2">
          Start
        </div>
        <div className="flex h-full w-[92px] shrink-0 items-end border-r border-slate-200 px-1.5 pb-2">
          End
        </div>
        <div className="flex h-full w-[48px] shrink-0 items-end justify-end border-r border-slate-200 px-1.5 pb-2">
          Dur.
        </div>
        <div className="flex h-full w-[44px] shrink-0 items-end justify-end px-1.5 pb-2">
          %
        </div>
      </div>

      {/* Scrollable task rows */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="flex-1 overflow-y-auto overflow-x-hidden"
      >
        {visibleRows.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-700">
                No tasks yet
              </p>
              <p className="text-[11px] text-slate-400">
                Add your first task to start building your timeline.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onAddItem('task')}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add First Task</span>
            </button>
          </div>
        ) : (
          visibleRows.map((row, visibleIdx) => (
            <TaskRow
              key={row.task.id}
              row={row}
              visibleIndex={visibleIdx}
              isSelected={selectedTaskId === row.task.id}
              dropIndicator={dropIndicator}
              dragSubtreeRange={dragSubtreeRange}
              onSelectTask={onSelectTask}
              onFocusTask={onFocusTask}
              onOpenContextMenu={onOpenContextMenu}
              onAddChildTask={onAddChildTask}
              onUpdateTask={onUpdateTask}
              onIndentTask={onIndentTask}
              onOutdentTask={onOutdentTask}
              onDragStartRow={(idx) => setDragIndex(idx)}
              onDragOverRow={(targetIndex, position) =>
                setDropIndicator({ targetIndex, position })
              }
              onDropRow={handleDropRow}
              onDragEndRow={() => {
                setDragIndex(null);
                setDropIndicator(null);
              }}
            />
          ))
        )}
      </div>

      {/* Bottom 3-button Action Bar: + Task, + Phase, + Milestone */}
      <div className="flex h-11 shrink-0 items-center gap-1.5 border-t border-slate-200 bg-slate-50/80 px-2">
        <button
          type="button"
          onClick={() => onAddItem('task')}
          className="flex flex-1 items-center justify-center gap-1 rounded-md border border-dashed border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-indigo-600 transition hover:border-indigo-400 hover:bg-indigo-50/60"
        >
          <Plus className="h-3 w-3" />
          <span>Task</span>
        </button>
        <button
          type="button"
          onClick={() => onAddItem('phase')}
          className="flex flex-1 items-center justify-center gap-1 rounded-md border border-dashed border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-100"
        >
          <Plus className="h-3 w-3" />
          <span>Phase</span>
        </button>
        <button
          type="button"
          onClick={() => onAddItem('milestone')}
          className="flex flex-1 items-center justify-center gap-1 rounded-md border border-dashed border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-rose-600 transition hover:border-rose-300 hover:bg-rose-50/60"
        >
          <Plus className="h-3 w-3" />
          <span>Milestone</span>
        </button>
      </div>

      {/* Vertical Resize Splitter (desktop) */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize task list sidebar"
        onMouseDown={handleResizeStart}
        className={`absolute bottom-0 right-0 top-0 z-20 hidden w-1.5 cursor-col-resize transition-colors lg:block ${
          isResizing ? 'bg-indigo-500' : 'hover:bg-indigo-400/60'
        }`}
      />
    </aside>
  );
};
