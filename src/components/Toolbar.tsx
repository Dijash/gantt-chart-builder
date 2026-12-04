import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  Download,
  Image as ImageIcon,
  Info,
  Redo2,
  RotateCcw,
  Tag,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { GanttProjectState, TimelineZoom } from '../types/gantt';
import { exportGanttToPng } from '../utils/exportPng';

interface ToolbarProps {
  project: GanttProjectState;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  showBarLabels: boolean;
  onToggleBarLabels: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onUpdateTitle: (title: string) => void;
  onUpdateMetadata: (patch: Partial<GanttProjectState['metadata']>) => void;
  onJumpToToday: () => void;
  onClearAll: () => void;
  onResetSample: () => void;
  onImportJson: (raw: string) => void;
  importError: string | null;
  onDismissImportError: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  project,
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  showBarLabels,
  onToggleBarLabels,
  onUndo,
  onRedo,
  onUpdateTitle,
  onUpdateMetadata,
  onJumpToToday,
  onClearAll,
  onResetSample,
  onImportJson,
  importError,
  onDismissImportError,
}) => {
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [showMeta, setShowMeta] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const commitTitle = () => {
    if (titleDraft === null) return;
    const trimmed = titleDraft.trim();
    setTitleDraft(null);
    if (trimmed && trimmed !== project.title) {
      onUpdateTitle(trimmed);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'gantt-project'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const setZoom = (zoom: TimelineZoom) => {
    if (project.metadata.zoom !== zoom) {
      onUpdateMetadata({ zoom });
    }
  };

  return (
    <>
      <header className="relative z-20 border-b border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Project title + metadata toggle */}
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white shadow-xs">
              GC
            </div>
            <input
              type="text"
              aria-label="Project title"
              value={titleDraft ?? project.title}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setTitleDraft(null);
                  e.currentTarget.blur();
                }
              }}
              className="min-w-[180px] max-w-xs rounded-md border border-transparent bg-transparent px-2 py-1 text-base font-semibold text-slate-900 transition hover:border-slate-200 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowMeta((v) => !v)}
              title="Project metadata"
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition ${
                showMeta
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Info className="h-3.5 w-3.5" />
              <span>Metadata</span>
            </button>
            <span
              title="All changes are auto-saved in browser localStorage (no server storage)"
              className="hidden items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 sm:inline-flex"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Saved locally
            </span>
          </div>

          {/* Right: History, Zoom, Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Undo / Redo */}
            <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title={`Undo (Ctrl+Z) · ${undoCount} available`}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Undo</span>
              </button>
              <div className="mx-0.5 h-4 w-px bg-slate-200" />
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title={`Redo (Ctrl+Y) · ${redoCount} available`}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Redo2 className="h-3.5 w-3.5" />
                <span>Redo</span>
              </button>
            </div>

            {/* Bar Labels Toggle */}
            <button
              type="button"
              onClick={onToggleBarLabels}
              aria-pressed={showBarLabels}
              title="Toggle timeline bar labels On/Off"
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                showBarLabels
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100/70'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              <span>Bar Labels</span>
            </button>

            {/* Today Jump */}
            <button
              type="button"
              onClick={onJumpToToday}
              title="Scroll timeline to Today"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <CalendarCheck className="h-3.5 w-3.5 text-rose-600" />
              <span>Today</span>
            </button>

            {/* Zoom */}
            <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
              {(['day', 'week', 'month'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setZoom(level)}
                  className={`rounded px-2.5 py-1 text-xs font-medium capitalize transition ${
                    project.metadata.zoom === level
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>

            {/* Import / Export / Sample */}
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Import JSON backup"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Import JSON</span>
            </button>
            <button
              type="button"
              onClick={handleExport}
              title="Export JSON backup"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => exportGanttToPng(project, showBarLabels)}
              title="Export full Gantt chart as 2x PNG"
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 active:bg-indigo-800"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>Export PNG</span>
            </button>
            <button
              type="button"
              onClick={onResetSample}
              title="Reset to sample project"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sample</span>
            </button>

            {/* Clear All */}
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              disabled={project.tasks.length === 0}
              title="Clear all tasks"
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear All</span>
            </button>
          </div>
        </div>

        {/* Collapsible Metadata Panel */}
        {showMeta && (
          <div className="mt-2.5 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Owner
              <input
                type="text"
                value={project.metadata.owner}
                onChange={(e) => onUpdateMetadata({ owner: e.target.value })}
                placeholder="e.g. Engineering"
                className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 sm:col-span-2">
              Description
              <input
                type="text"
                value={project.metadata.description}
                onChange={(e) =>
                  onUpdateMetadata({ description: e.target.value })
                }
                placeholder="Project scope or notes..."
                className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
          </div>
        )}

        {/* JSON Import Validation Error Banner */}
        {importError && (
          <div
            role="alert"
            className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{importError}</span>
            </div>
            <button
              type="button"
              onClick={onDismissImportError}
              aria-label="Dismiss import error"
              className="rounded p-0.5 text-rose-600 hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </header>

      {/* Clear All Confirmation Modal */}
      {showClearConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-all-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
          onClick={() => setShowClearConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2
                  id="clear-all-title"
                  className="text-sm font-semibold text-slate-900"
                >
                  Clear all tasks?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  This will remove all {project.tasks.length} task
                  {project.tasks.length === 1 ? '' : 's'} from &ldquo;
                  {project.title}&rdquo;. You can still undo this action with
                  Ctrl+Z.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setShowClearConfirm(false);
                }}
                className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700"
              >
                Clear All Tasks
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
