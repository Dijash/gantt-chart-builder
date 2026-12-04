import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  CornerDownRight,
  Diamond,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Trash2,
} from 'lucide-react';
import { TASK_COLORS, type GanttTask, type TaskType } from '../types/gantt';
import { MAX_TREE_DEPTH } from '../utils/tree';

export interface ContextMenuState {
  taskId: string;
  x: number;
  y: number;
}

interface TaskContextMenuProps {
  menu: ContextMenuState;
  task: GanttTask;
  index: number;
  depth: number;
  onClose: () => void;
  onAddChildTask: (parentIndex: number) => void;
  onAddBelow: (targetIndex: number, type: TaskType) => void;
  onChangeType: (task: GanttTask, nextType: TaskType) => void;
  onUpdateTask: (id: string, patch: Partial<GanttTask>) => void;
  onIndentTask: (index: number) => void;
  onOutdentTask: (index: number) => void;
  onDeleteTask: (index: number) => void;
}

export const TaskContextMenu: React.FC<TaskContextMenuProps> = ({
  menu,
  task,
  index,
  depth,
  onClose,
  onAddChildTask,
  onAddBelow,
  onChangeType,
  onUpdateTask,
  onIndentTask,
  onOutdentTask,
  onDeleteTask,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: menu.x, top: menu.y });

  // Clamp position within viewport so it never overflows edges
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    setPos({
      left: Math.min(Math.max(pad, menu.x), maxLeft),
      top: Math.min(Math.max(pad, menu.y), maxTop),
    });
  }, [menu.x, menu.y]);

  // Close on outside click, Escape, or scroll
  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const handleScroll = () => onClose();

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [onClose]);

  const canAddChild = depth < MAX_TREE_DEPTH;

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 w-60 rounded-lg border border-slate-200 bg-white py-1.5 text-xs text-slate-700 shadow-xl"
    >
      {/* Task Header */}
      <div className="truncate border-b border-slate-100 px-3 pb-1.5 pt-0.5 text-[11px] font-semibold text-slate-900">
        {task.title}
      </div>

      {/* Add Actions */}
      <div className="py-1">
        {canAddChild && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddChildTask(index);
              onClose();
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-indigo-50 hover:text-indigo-700"
          >
            <CornerDownRight className="h-3.5 w-3.5 text-slate-400" />
            <span>Add Child Task</span>
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onAddBelow(index, 'task');
            onClose();
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-indigo-50 hover:text-indigo-700"
        >
          <Plus className="h-3.5 w-3.5 text-slate-400" />
          <span>Add Task Below</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onAddBelow(index, 'milestone');
            onClose();
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-rose-50 hover:text-rose-700"
        >
          <Diamond className="h-3.5 w-3.5 text-rose-500" />
          <span>Add Milestone Below</span>
        </button>
      </div>

      <div className="my-1 border-t border-slate-100" />

      {/* Convert to Task / Phase / Milestone */}
      <div className="px-3 py-1.5">
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Convert to
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-0.5">
          {(['task', 'phase', 'milestone'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                onChangeType(task, t);
                onClose();
              }}
              className={`rounded px-1.5 py-1 text-[11px] font-medium capitalize transition ${
                task.type === t
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Color Swatches */}
      <div className="px-3 py-1.5">
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Color
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {TASK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                onUpdateTask(task.id, { color: c });
                onClose();
              }}
              aria-label={`Set color ${c}`}
              className={`h-4 w-4 rounded-full border transition hover:scale-110 ${
                task.color === c
                  ? 'ring-2 ring-indigo-500 ring-offset-1'
                  : 'border-black/10'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>

      <div className="my-1 border-t border-slate-100" />

      {/* Indent / Outdent */}
      <div className="py-1">
        <button
          type="button"
          role="menuitem"
          disabled={depth >= MAX_TREE_DEPTH}
          onClick={() => {
            onIndentTask(index);
            onClose();
          }}
          className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span className="flex items-center gap-2">
            <IndentIncrease className="h-3.5 w-3.5 text-slate-400" />
            <span>Indent</span>
          </span>
          <span className="font-mono text-[10px] text-slate-400">Tab</span>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={depth === 0}
          onClick={() => {
            onOutdentTask(index);
            onClose();
          }}
          className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span className="flex items-center gap-2">
            <IndentDecrease className="h-3.5 w-3.5 text-slate-400" />
            <span>Outdent</span>
          </span>
          <span className="font-mono text-[10px] text-slate-400">Shift+Tab</span>
        </button>
      </div>

      <div className="my-1 border-t border-slate-100" />

      {/* Delete Task */}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDeleteTask(index);
          onClose();
        }}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-medium text-rose-600 hover:bg-rose-50"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>Delete Task</span>
      </button>
    </div>
  );
};
