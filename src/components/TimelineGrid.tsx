import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { GanttTask, TimelineZoom } from '../types/gantt';
import {
  addDays,
  diffDays,
  parseDateUTC,
  todayDateString,
} from '../utils/dates';
import { buildTreeRows, wouldCreateCycle } from '../utils/tree';

interface TimelineGridProps {
  tasks: GanttTask[];
  zoom: TimelineZoom;
  showBarLabels: boolean;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
  focusTaskRequest: { taskId: string; seq: number } | null;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  onUpdateTaskDates: (id: string, startDate: string, endDate: string) => void;
  onAddDependency: (predecessorId: string, successorId: string) => void;
  onRemoveDependency: (predecessorId: string, successorId: string) => void;
  onOpenContextMenu: (taskId: string, x: number, y: number) => void;
  todayTrigger: number;
}

type DragMode = 'move' | 'resize-start' | 'resize-end';

interface DragState {
  taskId: string;
  mode: DragMode;
  startX: number;
  origScrollLeft: number;
  origStart: string;
  origEnd: string;
  previewStart: string;
  previewEnd: string;
}

interface LinkDragState {
  sourceId: string;
  side: 'left' | 'right';
  startX: number;
  startY: number;
  currX: number;
  currY: number;
}

interface PanState {
  startX: number;
  startY: number;
  origScrollLeft: number;
  origScrollTop: number;
}

interface SelectedDep {
  fromId: string;
  toId: string;
}

interface DepContextMenu {
  fromId: string;
  toId: string;
  x: number;
  y: number;
}

const DAY_PX: Record<TimelineZoom, number> = {
  day: 36,
  week: 16,
  month: 6,
};

const MIN_SPAN_DAYS: Record<TimelineZoom, number> = {
  day: 60,
  week: 120,
  month: 260,
};

const ROW_HEIGHT = 36;
const EDGE_SCROLL_ZONE = 48;
const EDGE_SCROLL_SPEED = 10;

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export const TimelineGrid: React.FC<TimelineGridProps> = ({
  tasks,
  zoom,
  showBarLabels,
  selectedTaskId,
  onSelectTask,
  focusTaskRequest,
  scrollRef,
  onScroll,
  onUpdateTaskDates,
  onAddDependency,
  onRemoveDependency,
  onOpenContextMenu,
  todayTrigger,
}) => {
  const dayWidth = DAY_PX[zoom];
  const today = todayDateString();
  const [drag, setDrag] = useState<DragState | null>(null);
  const [linkDrag, setLinkDrag] = useState<LinkDragState | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null);
  const [selectedDep, setSelectedDep] = useState<SelectedDep | null>(null);
  const [depMenu, setDepMenu] = useState<DepContextMenu | null>(null);

  const dragRef = useRef<DragState | null>(null);
  const linkDragRef = useRef<LinkDragState | null>(null);
  const panRef = useRef<PanState | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const lastClientXRef = useRef<number>(0);

  const visibleRows = useMemo(
    () => buildTreeRows(tasks).filter((r) => r.visible),
    [tasks]
  );

  // Generous date padding before earliest & after latest task
  const { rangeStart, totalDays } = useMemo(() => {
    const minSpan = MIN_SPAN_DAYS[zoom];
    if (tasks.length === 0) {
      return {
        rangeStart: addDays(today, -14),
        totalDays: minSpan,
      };
    }

    let minDate = tasks[0].startDate;
    let maxDate = tasks[0].endDate;
    for (const t of tasks) {
      if (t.startDate < minDate) minDate = t.startDate;
      if (t.endDate > maxDate) maxDate = t.endDate;
    }
    if (today < minDate) minDate = today;
    if (today > maxDate) maxDate = today;

    const padBefore = zoom === 'month' ? -30 : -21;
    const padAfter = zoom === 'month' ? 45 : 30;
    const paddedStart = addDays(minDate, padBefore);
    const paddedEnd = addDays(maxDate, padAfter);
    const span = Math.max(minSpan, diffDays(paddedStart, paddedEnd) + 1);
    return { rangeStart: paddedStart, totalDays: span };
  }, [tasks, today, zoom]);

  const days = useMemo(() => {
    return Array.from({ length: totalDays }, (_, i) => {
      const dateStr = addDays(rangeStart, i);
      const dt = parseDateUTC(dateStr);
      const dow = dt.getUTCDay();
      return {
        dateStr,
        dayOfMonth: dt.getUTCDate(),
        month: dt.getUTCMonth(),
        year: dt.getUTCFullYear(),
        isWeekend: dow === 0 || dow === 6,
        isMonday: dow === 1,
        isToday: dateStr === today,
      };
    });
  }, [rangeStart, totalDays, today]);

  const monthGroups = useMemo(() => {
    const groups: {
      key: string;
      label: string;
      shortLabel: string;
      count: number;
      year: number;
    }[] = [];
    for (const d of days) {
      const key = `${d.year}-${d.month}`;
      const label = `${MONTH_NAMES[d.month]} ${d.year}`;
      const shortLabel = MONTH_NAMES[d.month];
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.count += 1;
      } else {
        groups.push({ key, label, shortLabel, count: 1, year: d.year });
      }
    }
    return groups;
  }, [days]);

  const yearGroups = useMemo(() => {
    const groups: { year: number; count: number }[] = [];
    for (const d of days) {
      const last = groups[groups.length - 1];
      if (last && last.year === d.year) {
        last.count += 1;
      } else {
        groups.push({ year: d.year, count: 1 });
      }
    }
    return groups;
  }, [days]);

  const totalWidth = totalDays * dayWidth;
  const todayOffset = diffDays(rangeStart, today);
  const todayX = todayOffset * dayWidth + dayWidth / 2;

  // Smooth jump to Today when triggered from Toolbar
  useEffect(() => {
    if (todayTrigger === 0) return;
    const el = scrollRef.current;
    if (!el) return;
    const targetLeft = Math.max(0, todayX - el.clientWidth / 2);
    el.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }, [todayTrigger, todayX, scrollRef]);

  // Delete / Backspace removes selected dependency arrow
  useEffect(() => {
    if (!selectedDep) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onRemoveDependency(selectedDep.fromId, selectedDep.toId);
        setSelectedDep(null);
      } else if (e.key === 'Escape') {
        setSelectedDep(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDep, onRemoveDependency]);

  // Close dependency right-click menu on outside click or Escape
  useEffect(() => {
    if (!depMenu) return;
    const close = () => setDepMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [depMenu]);

  // Shared helper to update bar preview dates from pointer + scroll offset
  const updateDragPreview = useCallback(
    (clientX: number) => {
      const current = dragRef.current;
      const el = scrollRef.current;
      if (!current) return;
      const scrollDelta = el ? el.scrollLeft - current.origScrollLeft : 0;
      const deltaPx = clientX - current.startX + scrollDelta;
      const deltaDays = Math.round(deltaPx / dayWidth);

      let nextStart = current.origStart;
      let nextEnd = current.origEnd;

      if (current.mode === 'move') {
        nextStart = addDays(current.origStart, deltaDays);
        nextEnd = addDays(current.origEnd, deltaDays);
      } else if (current.mode === 'resize-start') {
        const candidate = addDays(current.origStart, deltaDays);
        nextStart = candidate > current.origEnd ? current.origEnd : candidate;
      } else if (current.mode === 'resize-end') {
        const candidate = addDays(current.origEnd, deltaDays);
        nextEnd = candidate < current.origStart ? current.origStart : candidate;
      }

      if (
        nextStart !== current.previewStart ||
        nextEnd !== current.previewEnd
      ) {
        const updated: DragState = {
          ...current,
          previewStart: nextStart,
          previewEnd: nextEnd,
        };
        dragRef.current = updated;
        setDrag(updated);
      }
    },
    [dayWidth, scrollRef]
  );

  const isDraggingActive = drag !== null;

  // Bar drag/resize mousemove, mouseup, and smooth edge auto-scroll
  useEffect(() => {
    if (!isDraggingActive) return;

    let rafId = 0;

    const tickAutoScroll = () => {
      const el = scrollRef.current;
      if (el && dragRef.current) {
        const rect = el.getBoundingClientRect();
        const x = lastClientXRef.current;
        let step = 0;

        if (x < rect.left + EDGE_SCROLL_ZONE) {
          const ratio = Math.min(
            1,
            (rect.left + EDGE_SCROLL_ZONE - x) / EDGE_SCROLL_ZONE
          );
          step = -Math.ceil(ratio * EDGE_SCROLL_SPEED);
        } else if (x > rect.right - EDGE_SCROLL_ZONE) {
          const ratio = Math.min(
            1,
            (x - (rect.right - EDGE_SCROLL_ZONE)) / EDGE_SCROLL_ZONE
          );
          step = Math.ceil(ratio * EDGE_SCROLL_SPEED);
        }

        if (step !== 0) {
          el.scrollLeft += step;
          updateDragPreview(x);
        }
      }
      rafId = window.requestAnimationFrame(tickAutoScroll);
    };

    rafId = window.requestAnimationFrame(tickAutoScroll);

    const handleMouseMove = (e: MouseEvent) => {
      lastClientXRef.current = e.clientX;
      updateDragPreview(e.clientX);
    };

    const handleMouseUp = () => {
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (
        current &&
        (current.previewStart !== current.origStart ||
          current.previewEnd !== current.origEnd)
      ) {
        onUpdateTaskDates(
          current.taskId,
          current.previewStart,
          current.previewEnd
        );
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingActive, onUpdateTaskDates, scrollRef, updateDragPreview]);

  const isLinkingActive = linkDrag !== null;

  // Drag-to-connect dependency interaction
  useEffect(() => {
    if (!isLinkingActive) return;

    const handleMouseMove = (e: MouseEvent) => {
      const bodyEl = bodyRef.current;
      const current = linkDragRef.current;
      if (!bodyEl || !current) return;
      const rect = bodyEl.getBoundingClientRect();
      const updated: LinkDragState = {
        ...current,
        currX: e.clientX - rect.left,
        currY: e.clientY - rect.top,
      };
      linkDragRef.current = updated;
      setLinkDrag(updated);
    };

    const handleMouseUp = (e: MouseEvent) => {
      const current = linkDragRef.current;
      linkDragRef.current = null;
      setLinkDrag(null);
      if (!current) return;

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const targetEl = el?.closest('[data-link-task-id]');
      const targetId = targetEl?.getAttribute('data-link-task-id') ?? null;

      if (!targetId || targetId === current.sourceId) return;

      const predecessorId =
        current.side === 'right' ? current.sourceId : targetId;
      const successorId =
        current.side === 'right' ? targetId : current.sourceId;

      if (!wouldCreateCycle(tasks, successorId, predecessorId)) {
        onAddDependency(predecessorId, successorId);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isLinkingActive, tasks, onAddDependency]);

  // Grab-to-pan on empty timeline space / date header
  useEffect(() => {
    if (!isPanning) return;

    const handleMouseMove = (e: MouseEvent) => {
      const pan = panRef.current;
      const el = scrollRef.current;
      if (!pan || !el) return;
      el.scrollLeft = pan.origScrollLeft - (e.clientX - pan.startX);
      el.scrollTop = pan.origScrollTop - (e.clientY - pan.startY);
    };

    const handleMouseUp = () => {
      panRef.current = null;
      setIsPanning(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isPanning, scrollRef]);

  // Shift+Wheel or Wheel over Date Header scrolls horizontally
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const overHeader =
        headerRef.current !== null &&
        e.target instanceof Node &&
        headerRef.current.contains(e.target);

      if ((e.shiftKey || overHeader) && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [scrollRef]);

  const handleContainerMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setSelectedDep(null);
    onSelectTask(null);
    const el = scrollRef.current;
    if (!el) return;
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origScrollLeft: el.scrollLeft,
      origScrollTop: el.scrollTop,
    };
    setIsPanning(true);
  };

  const startDrag = (
    e: React.MouseEvent,
    task: GanttTask,
    mode: DragMode
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelectTask(task.id);
    lastClientXRef.current = e.clientX;
    const initial: DragState = {
      taskId: task.id,
      mode,
      startX: e.clientX,
      origScrollLeft: scrollRef.current?.scrollLeft ?? 0,
      origStart: task.startDate,
      origEnd: task.endDate,
      previewStart: task.startDate,
      previewEnd: task.endDate,
    };
    dragRef.current = initial;
    setDrag(initial);
  };

  const startLinkDrag = (
    e: React.MouseEvent,
    taskId: string,
    side: 'left' | 'right',
    dotX: number,
    dotY: number
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const initial: LinkDragState = {
      sourceId: taskId,
      side,
      startX: dotX,
      startY: dotY,
      currX: dotX,
      currY: dotY,
    };
    linkDragRef.current = initial;
    setLinkDrag(initial);
  };

  // Compute exact bar geometry & rowIndex per visible task
  const barPositions = useMemo(() => {
    const map = new Map<
      string,
      { left: number; right: number; centerY: number; rowIndex: number }
    >();
    visibleRows.forEach((row, visibleIdx) => {
      const t = row.task;
      const isDragging = drag?.taskId === t.id;
      const startStr = isDragging ? drag.previewStart : t.startDate;
      const endStr = isDragging ? drag.previewEnd : t.endDate;
      const startIdx = diffDays(rangeStart, startStr);
      const centerY = visibleIdx * ROW_HEIGHT + ROW_HEIGHT / 2;

      if (t.type === 'milestone') {
        const cx = startIdx * dayWidth + dayWidth / 2;
        map.set(t.id, {
          left: cx - 10,
          right: cx + 10,
          centerY,
          rowIndex: visibleIdx,
        });
      } else {
        const durationDays = Math.max(1, diffDays(startStr, endStr) + 1);
        const left = startIdx * dayWidth;
        const width = Math.max(dayWidth, durationDays * dayWidth);
        map.set(t.id, {
          left,
          right: left + width,
          centerY,
          rowIndex: visibleIdx,
        });
      }
    });
    return map;
  }, [visibleRows, drag, rangeStart, dayWidth]);

  // Double-clicking a row in TaskTable smoothly centers that task's bar horizontally
  useEffect(() => {
    if (!focusTaskRequest) return;
    const el = scrollRef.current;
    const geom = barPositions.get(focusTaskRequest.taskId);
    if (!el || !geom) return;
    const barCenterX = (geom.left + geom.right) / 2;
    const targetLeft = Math.max(0, barCenterX - el.clientWidth / 2);
    el.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }, [focusTaskRequest, barPositions, scrollRef]);

  // Row-gap orthogonal routing: strictly centered Y and gridline-gap routing when overlapping
  const dependencyPaths = useMemo(() => {
    const paths: {
      id: string;
      fromId: string;
      toId: string;
      d: string;
    }[] = [];

    for (const row of visibleRows) {
      const to = barPositions.get(row.task.id);
      if (!to) continue;

      for (const predId of row.task.dependencies) {
        const from = barPositions.get(predId);
        if (!from) continue;

        const fromX = from.right;
        const fromY = from.centerY;
        const toX = to.left;
        const toY = to.centerY;

        let d: string;
        if (toX >= fromX + 16) {
          // Case A: Standard gap -> 3-segment orthogonal line through midX
          const midX = fromX + (toX - fromX) / 2;
          d = `M ${fromX} ${fromY} L ${midX} ${fromY} L ${midX} ${toY} L ${toX} ${toY}`;
        } else {
          // Case B: Back-to-back or overlapping -> route strictly along gridline gapY with 7px stub
          const gapY =
            from.rowIndex < to.rowIndex
              ? (from.rowIndex + 1) * ROW_HEIGHT
              : from.rowIndex * ROW_HEIGHT;
          d = `M ${fromX} ${fromY} L ${fromX + 7} ${fromY} L ${fromX + 7} ${gapY} L ${toX - 7} ${gapY} L ${toX - 7} ${toY} L ${toX} ${toY}`;
        }

        paths.push({
          id: `${predId}->${row.task.id}`,
          fromId: predId,
          toId: row.task.id,
          d,
        });
      }
    }
    return paths;
  }, [visibleRows, barPositions]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white select-none">
      {/* Scrollable & Pannable Timeline Canvas */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        onMouseDown={handleContainerMouseDown}
        className={`relative min-w-0 flex-1 overflow-auto ${isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
      >
        <div style={{ width: totalWidth }}>
          {/* Sticky 52px Timeline Header (synced horizontally with grid) */}
          <div
            ref={headerRef}
            className="sticky top-0 z-20 h-[52px] border-b border-slate-300 bg-slate-100/95"
          >
            <div className="flex h-6 border-b border-slate-200">
              {zoom === 'month'
                ? yearGroups.map((yg) => (
                  <div
                    key={yg.year}
                    style={{ width: yg.count * dayWidth }}
                    className="shrink-0 truncate border-r border-slate-200 px-2 text-[11px] font-semibold leading-6 text-slate-700"
                  >
                    {yg.year}
                  </div>
                ))
                : monthGroups.map((g) => (
                  <div
                    key={g.key}
                    style={{ width: g.count * dayWidth }}
                    className="shrink-0 truncate border-r border-slate-200 px-2 text-[11px] font-semibold leading-6 text-slate-700"
                  >
                    {g.label}
                  </div>
                ))}
            </div>

            <div className="relative flex h-7">
              {zoom === 'month'
                ? monthGroups.map((g) => (
                  <div
                    key={g.key}
                    style={{ width: g.count * dayWidth }}
                    className="flex shrink-0 items-center justify-center border-r border-slate-200 text-[10px] font-medium text-slate-600"
                  >
                    {g.shortLabel}
                  </div>
                ))
                : days.map((d) => (
                  <div
                    key={d.dateStr}
                    style={{ width: dayWidth }}
                    className={`flex shrink-0 items-center justify-center border-r border-slate-200 text-[10px] font-medium ${d.isToday
                      ? 'bg-rose-50 font-bold text-rose-700'
                      : d.isWeekend
                        ? 'bg-slate-200/50 text-slate-400'
                        : 'text-slate-600'
                      }`}
                  >
                    {zoom === 'day' ? (
                      d.dayOfMonth
                    ) : d.isMonday ? (
                      <span className="whitespace-nowrap pl-1 text-[10px]">
                        {MONTH_NAMES[d.month]} {d.dayOfMonth}
                      </span>
                    ) : (
                      ''
                    )}
                  </div>
                ))}

              {todayOffset >= 0 && todayOffset < totalDays && (
                <div
                  style={{ left: todayX }}
                  className="pointer-events-none absolute bottom-0 -translate-x-1/2 rounded-t bg-rose-600 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-wider text-white shadow-2xs"
                >
                  Today
                </div>
              )}
            </div>
          </div>

          {/* Grid Body (SVG dependency overlay anchored strictly here at top: 0) */}
          <div ref={bodyRef} className="relative">
            {visibleRows.length === 0 ? (
              <div className="h-48" />
            ) : (
              visibleRows.map((row, visibleIdx) => {
                const { task, hasChildren } = row;
                const isSummary =
                  task.type === 'phase' ||
                  (hasChildren && task.type !== 'milestone');
                const isDragging = drag?.taskId === task.id;
                const startStr = isDragging ? drag.previewStart : task.startDate;
                const endStr = isDragging ? drag.previewEnd : task.endDate;

                const startIdx = diffDays(rangeStart, startStr);
                const durationDays =
                  task.type === 'milestone'
                    ? 0
                    : Math.max(1, diffDays(startStr, endStr) + 1);
                const leftPx = startIdx * dayWidth;
                const widthPx = Math.max(dayWidth, durationDays * dayWidth);
                const rowBg =
                  visibleIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70';

                const geom = barPositions.get(task.id);
                const showDots =
                  hoveredTaskId === task.id || linkDrag !== null;
                const isSelected = selectedTaskId === task.id;

                return (
                  <div
                    key={task.id}
                    onMouseEnter={() => setHoveredTaskId(task.id)}
                    onMouseLeave={() =>
                      setHoveredTaskId((prev) =>
                        prev === task.id ? null : prev
                      )
                    }
                    style={{
                      height: ROW_HEIGHT,
                      backgroundColor: isSelected
                        ? 'rgba(37, 99, 235, 0.06)'
                        : undefined,
                    }}
                    className={`relative box-border flex items-center border-b border-[#edf2f7] ${
                      isSelected ? '' : rowBg
                    }`}
                  >
                    {/* Summary Bracket (Phase or Parent with children: 6px bar + 5px end-caps) */}
                    {isSummary && (
                      <div
                        data-link-task-id={task.id}
                        onMouseDown={(e) => startDrag(e, task, 'move')}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenContextMenu(task.id, e.clientX, e.clientY);
                        }}
                        title={`${task.title} (Phase)\n${startStr} → ${endStr} (${durationDays}d)`}
                        style={{
                          left: leftPx,
                          width: widthPx,
                          boxShadow: isSelected
                            ? '0 0 0 2px #2563eb'
                            : undefined,
                        }}
                        className={`group/bar relative z-10 flex h-4 cursor-pointer items-start rounded-xs ${
                          isDragging ? 'z-30 opacity-90' : ''
                        }`}
                      >
                        <div
                          className="relative h-[6px] w-full rounded-t-[2px]"
                          style={{ backgroundColor: task.color }}
                        >
                          <div
                            className="h-full bg-white/25"
                            style={{ width: `${task.progress}%` }}
                          />
                        </div>
                        <div
                          className="absolute left-0 top-[6px] h-[5px] w-[5px]"
                          style={{
                            backgroundColor: task.color,
                            clipPath: 'polygon(0 0, 100% 0, 0 100%)',
                          }}
                        />
                        <div
                          className="absolute right-0 top-[6px] h-[5px] w-[5px]"
                          style={{
                            backgroundColor: task.color,
                            clipPath: 'polygon(0 0, 100% 0, 100% 100%)',
                          }}
                        />
                        {showBarLabels && (
                          <span
                            style={{
                              left: widthPx + 12,
                              background: 'rgba(255, 255, 255, 0.88)',
                              padding: '1px 4px',
                              borderRadius: '3px',
                            }}
                            className="pointer-events-none absolute -top-1 whitespace-nowrap text-[11.5px] font-medium text-[#334155]"
                          >
                            {task.title}
                          </span>
                        )}
                        <div
                          onMouseDown={(e) =>
                            startDrag(e, task, 'resize-start')
                          }
                          className="absolute bottom-0 left-0 top-0 w-2 cursor-ew-resize"
                        />
                        <div
                          onMouseDown={(e) => startDrag(e, task, 'resize-end')}
                          className="absolute bottom-0 right-0 top-0 w-2 cursor-ew-resize"
                        />
                      </div>
                    )}

                    {/* Milestone Diamond (14x14 rotated, centered on date column) */}
                    {task.type === 'milestone' && (
                      <div
                        data-link-task-id={task.id}
                        onMouseDown={(e) => startDrag(e, task, 'move')}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenContextMenu(task.id, e.clientX, e.clientY);
                        }}
                        title={`${task.title} (Milestone)\n${startStr}`}
                        style={{ left: leftPx + dayWidth / 2 - 7 }}
                        className={`group/bar absolute z-10 flex cursor-pointer items-center ${isDragging ? 'z-30 scale-110' : ''
                          }`}
                      >
                        <div
                          className="h-3.5 w-3.5 rotate-45 border border-white shadow-xs"
                          style={{
                            backgroundColor: task.color,
                            boxShadow: isSelected
                              ? '0 0 0 2px #2563eb'
                              : undefined,
                          }}
                        />
                        {showBarLabels && (
                          <span
                            style={{
                              left: 22,
                              background: 'rgba(255, 255, 255, 0.88)',
                              padding: '1px 4px',
                              borderRadius: '3px',
                            }}
                            className="pointer-events-none absolute whitespace-nowrap text-[11.5px] font-medium text-[#334155]"
                          >
                            {task.title}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Standard Task Bar (sleek 18px height) */}
                    {!isSummary && task.type === 'task' && (
                      <>
                        <div
                          data-link-task-id={task.id}
                          onMouseDown={(e) => startDrag(e, task, 'move')}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onSelectTask(task.id);
                            onOpenContextMenu(task.id, e.clientX, e.clientY);
                          }}
                          title={`${task.title}\n${startStr} → ${endStr} (${durationDays}d) · ${task.progress}%`}
                          style={{
                            left: leftPx,
                            width: widthPx,
                            backgroundColor: `${task.color}30`,
                            borderColor: task.color,
                            boxShadow: isSelected
                              ? '0 0 0 2px #2563eb'
                              : undefined,
                          }}
                          className={`group/bar absolute z-10 flex h-[18px] cursor-pointer items-center overflow-hidden rounded-[3px] border shadow-2xs transition-shadow ${
                            isDragging
                              ? 'z-30 ring-2 ring-indigo-500/40 shadow-md'
                              : 'hover:shadow-sm'
                          }`}
                        >
                          <div
                            style={{
                              width: `${task.progress}%`,
                              backgroundColor: task.color,
                            }}
                            className="pointer-events-none h-full transition-[width] duration-150"
                          />

                          {showBarLabels && widthPx >= 95 && (
                            <div className="pointer-events-none absolute inset-0 flex items-center px-1.5 text-[10.5px] font-medium">
                              <span
                                className="truncate"
                                style={{
                                  color: task.progress > 45 ? '#ffffff' : '#1e293b',
                                }}
                              >
                                {task.title}
                              </span>
                            </div>
                          )}

                          <div
                            onMouseDown={(e) =>
                              startDrag(e, task, 'resize-start')
                            }
                            className="absolute bottom-0 left-0 top-0 w-2 cursor-ew-resize opacity-0 transition group-hover/bar:opacity-100"
                            style={{ backgroundColor: `${task.color}88` }}
                          />

                          <div
                            onMouseDown={(e) => startDrag(e, task, 'resize-end')}
                            className="absolute bottom-0 right-0 top-0 w-2 cursor-ew-resize opacity-0 transition group-hover/bar:opacity-100"
                            style={{ backgroundColor: `${task.color}88` }}
                          />
                        </div>

                        {showBarLabels && widthPx < 95 && (
                          <span
                            style={{
                              left: leftPx + widthPx + 15,
                              background: 'rgba(255, 255, 255, 0.88)',
                              padding: '1px 4px',
                              borderRadius: '3px',
                            }}
                            className="pointer-events-none absolute top-1/2 z-10 -translate-y-1/2 whitespace-nowrap text-[11.5px] font-medium text-[#334155]"
                          >
                            {task.title}
                          </span>
                        )}
                      </>
                    )}

                    {/* Left & Right 9px Hover Connector Dots (10px outside bar/diamond edges, crisp 2px white ring) */}
                    {geom && showDots && !isDragging && (
                      <>
                        <button
                          type="button"
                          aria-label={`Connect predecessor to ${task.title}`}
                          data-link-task-id={task.id}
                          onMouseDown={(e) =>
                            startLinkDrag(
                              e,
                              task.id,
                              'left',
                              geom.left - 10,
                              geom.centerY
                            )
                          }
                          style={{ left: geom.left - 10 - 12 }}
                          className="group/dot absolute top-1/2 z-30 flex h-6 w-6 -translate-y-1/2 cursor-crosshair items-center justify-center rounded-full bg-transparent"
                        >
                          <span
                            style={{ boxShadow: '0 0 0 2px #ffffff' }}
                            className="h-[9px] w-[9px] rounded-full bg-slate-900 transition-transform group-hover/dot:scale-125"
                          />
                        </button>
                        <button
                          type="button"
                          aria-label={`Connect ${task.title} to successor`}
                          data-link-task-id={task.id}
                          onMouseDown={(e) =>
                            startLinkDrag(
                              e,
                              task.id,
                              'right',
                              geom.right + 10,
                              geom.centerY
                            )
                          }
                          style={{ left: geom.right + 10 - 12 }}
                          className="group/dot absolute top-1/2 z-30 flex h-6 w-6 -translate-y-1/2 cursor-crosshair items-center justify-center rounded-full bg-transparent"
                        >
                          <span
                            style={{ boxShadow: '0 0 0 2px #ffffff' }}
                            className="h-[9px] w-[9px] rounded-full bg-slate-900 transition-transform group-hover/dot:scale-125"
                          />
                        </button>
                      </>
                    )}

                    {/* Floating Drag Tooltip */}
                    {isDragging && (
                      <div
                        style={{ left: Math.max(4, leftPx) }}
                        className={`pointer-events-none absolute z-40 whitespace-nowrap rounded bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white shadow-lg ${visibleIdx === 0 ? 'top-8' : '-top-6'
                          }`}
                      >
                        {task.type === 'milestone'
                          ? startStr
                          : `${startStr} → ${endStr} (${durationDays}d)`}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* 1px Vertical Gridlines & Weekend Shading Overlay (#edf2f7) */}
            <div className="pointer-events-none absolute inset-0 flex">
              {zoom === 'month'
                ? monthGroups.map((g) => (
                    <div
                      key={g.key}
                      style={{ width: g.count * dayWidth }}
                      className="h-full shrink-0 border-r border-[#edf2f7]"
                    />
                  ))
                : days.map((d) => (
                    <div
                      key={d.dateStr}
                      style={{ width: dayWidth }}
                      className={`h-full shrink-0 border-r border-[#edf2f7] ${
                        d.isWeekend ? 'bg-slate-400/[0.04]' : ''
                      }`}
                  />
                ))}
            </div>

            {/* Orthogonal Dependency Arrows SVG Overlay (anchored strictly to body top: 0, left: 0) */}
            {(dependencyPaths.length > 0 || linkDrag) && (
              <svg
                style={{ top: 0, left: 0 }}
                width={totalWidth}
                height={visibleRows.length * ROW_HEIGHT}
                className="pointer-events-none absolute z-10 overflow-visible"
              >
                <defs>
                  <marker
                    id="gantt-arrow"
                    viewBox="0 0 6 6"
                    refX="5"
                    refY="3"
                    markerWidth="5"
                    markerHeight="5"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M 0 0.75 L 5 3 L 0 5.25 z" fill="#64748b" />
                  </marker>
                  <marker
                    id="gantt-arrow-selected"
                    viewBox="0 0 6 6"
                    refX="5"
                    refY="3"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M 0 0.75 L 5 3 L 0 5.25 z" fill="#dc2626" />
                  </marker>
                </defs>

                {dependencyPaths.map((p) => {
                  const isSelected =
                    selectedDep?.fromId === p.fromId &&
                    selectedDep?.toId === p.toId;
                  return (
                    <g key={p.id}>
                      {/* Wide invisible stroke for easy clicking/right-clicking */}
                      <path
                        d={p.d}
                        fill="none"
                        stroke="transparent"
                        strokeWidth="12"
                        className="pointer-events-stroke cursor-pointer"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDep({ fromId: p.fromId, toId: p.toId });
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedDep({ fromId: p.fromId, toId: p.toId });
                          setDepMenu({
                            fromId: p.fromId,
                            toId: p.toId,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                      />
                      <path
                        d={p.d}
                        fill="none"
                        stroke={isSelected ? '#dc2626' : '#64748b'}
                        strokeWidth={isSelected ? '1.85' : '1.35'}
                        strokeLinejoin="miter"
                        style={
                          isSelected
                            ? { filter: 'drop-shadow(0 0 3px rgba(220,38,38,0.45))' }
                            : undefined
                        }
                        markerEnd={
                          isSelected
                            ? 'url(#gantt-arrow-selected)'
                            : 'url(#gantt-arrow)'
                        }
                      />
                    </g>
                  );
                })}

                {/* Live Drag-to-Connect Preview Line */}
                {linkDrag && (
                  <line
                    x1={linkDrag.startX}
                    y1={linkDrag.startY}
                    x2={linkDrag.currX}
                    y2={linkDrag.currY}
                    stroke="#2563eb"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                  />
                )}
              </svg>
            )}

            {/* Thin Vertical Red Dashed "Today" Line */}
            {todayOffset >= 0 && todayOffset < totalDays && (
              <div
                style={{ left: todayX }}
                className="pointer-events-none absolute bottom-0 top-0 z-20 border-l border-dashed border-rose-500/85"
              />
            )}
          </div>
        </div>
      </div>

      {/* Dependency Right-Click Remove Menu */}
      {depMenu && (
        <div
          style={{ left: depMenu.x, top: depMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed z-50 rounded-lg border border-slate-200 bg-white py-1 shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              onRemoveDependency(depMenu.fromId, depMenu.toId);
              setSelectedDep(null);
              setDepMenu(null);
            }}
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Dependency</span>
          </button>
        </div>
      )}

      {/* Matching 44px bottom bar for 1:1 vertical scroll viewport alignment */}
      <div className="flex h-11 shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50/80 px-3 text-[11px] text-slate-500">
        <span>
          Hover bar &amp; drag dots to link · Click arrow + Del to remove · Drag empty grid to pan
        </span>
        <span className="hidden font-mono sm:inline">
          Zoom: {zoom.toUpperCase()} ({dayWidth}px/day)
        </span>
      </div>
    </div>
  );
};
