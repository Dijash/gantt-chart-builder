import {
  TASK_COLORS,
  type GanttProjectState,
  type GanttTask,
  type TaskType,
  type TimelineZoom,
} from '../types/gantt';
import {
  addDays,
  clampProgress,
  isValidDateString,
  todayDateString,
} from './dates';

export const STORAGE_KEY = 'gantt_builder_v1';

export function createSampleProject(): GanttProjectState {
  const today = todayDateString();
  const nowIso = new Date().toISOString();

  // Intentionally includes nested phases, child tasks, grandchild task, and milestones
  const tasks: GanttTask[] = [
    {
      id: 'task-1',
      title: 'Discovery & Planning',
      type: 'phase',
      parentId: null,
      collapsed: false,
      startDate: addDays(today, -3),
      endDate: addDays(today, 5),
      color: '#334155',
      progress: 80,
      order: 0,
      dependencies: [],
    },
    {
      id: 'task-2',
      title: 'Project Kickoff & Scope',
      type: 'task',
      parentId: 'task-1',
      startDate: addDays(today, -3),
      endDate: addDays(today, 1),
      color: TASK_COLORS[0],
      progress: 100,
      order: 1,
      dependencies: [],
    },
    {
      id: 'task-3',
      title: 'Architecture & Schema Sign-off',
      type: 'milestone',
      parentId: 'task-1',
      startDate: addDays(today, 2),
      endDate: addDays(today, 2),
      color: '#e11d48',
      progress: 100,
      order: 2,
      dependencies: ['task-2'],
    },
    {
      id: 'task-4',
      title: 'Build & Verification',
      type: 'phase',
      parentId: null,
      collapsed: false,
      startDate: addDays(today, 2),
      endDate: addDays(today, 14),
      color: '#334155',
      progress: 35,
      order: 3,
      dependencies: [],
    },
    {
      id: 'task-5',
      title: 'UI Prototype & Timeline Grid',
      type: 'task',
      parentId: 'task-4',
      collapsed: false,
      startDate: addDays(today, 3),
      endDate: addDays(today, 9),
      color: TASK_COLORS[7],
      progress: 45,
      order: 4,
      dependencies: ['task-3'],
    },
    {
      id: 'task-5a',
      title: 'Canvas PNG Exporter',
      type: 'task',
      parentId: 'task-5',
      startDate: addDays(today, 5),
      endDate: addDays(today, 8),
      color: TASK_COLORS[8],
      progress: 70,
      order: 5,
      dependencies: [],
    },
    {
      id: 'task-6',
      title: 'QA & Release Readiness',
      type: 'task',
      parentId: 'task-4',
      startDate: addDays(today, 8),
      endDate: addDays(today, 14),
      color: TASK_COLORS[2],
      progress: 10,
      order: 6,
      dependencies: ['task-5'],
    },
  ];

  return {
    version: 1,
    title: 'Q4 Product Launch Roadmap',
    metadata: {
      description: 'Client-side Gantt plan with strict manual task ordering and dates.',
      owner: 'Product Team',
      createdAt: nowIso,
      updatedAt: nowIso,
      zoom: 'day',
    },
    tasks,
  };
}

function normalizeTask(raw: unknown, fallbackOrder: number): GanttTask | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const today = todayDateString();

  const id =
    typeof r.id === 'string' && r.id.trim().length > 0
      ? r.id
      : `task-${crypto.randomUUID()}`;
  const title =
    typeof r.title === 'string' ? r.title : 'Untitled Task';
  const type: TaskType =
    r.type === 'phase' || r.type === 'milestone' ? r.type : 'task';
  const parentId =
    typeof r.parentId === 'string' && r.parentId.trim().length > 0
      ? r.parentId
      : null;
  const collapsed = Boolean(r.collapsed);
  const startDate = isValidDateString(r.startDate) ? r.startDate : today;
  const rawEnd = isValidDateString(r.endDate) ? r.endDate : startDate;
  const endDate =
    type === 'milestone' ? startDate : rawEnd < startDate ? startDate : rawEnd;
  const color =
    typeof r.color === 'string' && r.color.trim().length > 0
      ? r.color
      : type === 'phase'
        ? '#334155'
        : TASK_COLORS[fallbackOrder % TASK_COLORS.length];
  const progress = clampProgress(Number(r.progress ?? 0));
  const order =
    typeof r.order === 'number' && Number.isFinite(r.order)
      ? r.order
      : fallbackOrder;
  const dependencies: string[] = Array.isArray(r.dependencies)
    ? r.dependencies.filter(
        (d): d is string => typeof d === 'string' && d.trim().length > 0 && d !== id
      )
    : typeof r.predecessorId === 'string' &&
        r.predecessorId.trim().length > 0 &&
        r.predecessorId !== id
      ? [r.predecessorId]
      : [];

  return {
    id,
    title,
    type,
    parentId,
    collapsed,
    startDate,
    endDate,
    color,
    progress,
    order,
    dependencies,
  };
}

export function normalizeProjectState(raw: unknown): GanttProjectState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const nowIso = new Date().toISOString();

  const title =
    typeof r.title === 'string' && r.title.trim().length > 0
      ? r.title
      : 'Untitled Project';

  const metaRaw =
    r.metadata && typeof r.metadata === 'object'
      ? (r.metadata as Record<string, unknown>)
      : {};

  const zoom: TimelineZoom =
    metaRaw.zoom === 'week' || metaRaw.zoom === 'month' ? metaRaw.zoom : 'day';

  const rawTasks = Array.isArray(r.tasks) ? r.tasks : [];
  // Preserve explicit order field without ever sorting by date
  const tasks = rawTasks
    .map((t, idx) => normalizeTask(t, idx))
    .filter((t): t is GanttTask => t !== null)
    .sort((a, b) => a.order - b.order)
    .map((t, idx) => ({ ...t, order: idx }));

  return {
    version: 1,
    title,
    metadata: {
      description:
        typeof metaRaw.description === 'string' ? metaRaw.description : '',
      owner: typeof metaRaw.owner === 'string' ? metaRaw.owner : '',
      createdAt:
        typeof metaRaw.createdAt === 'string' ? metaRaw.createdAt : nowIso,
      updatedAt:
        typeof metaRaw.updatedAt === 'string' ? metaRaw.updatedAt : nowIso,
      zoom,
    },
    tasks,
  };
}

export function loadProjectState(): GanttProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      const sample = createSampleProject();
      saveProjectState(sample);
      return sample;
    }
    const parsed: unknown = JSON.parse(raw);
    const normalized = normalizeProjectState(parsed);
    if (normalized) return normalized;
  } catch {
    // Fall through to default sample project if storage is corrupted
  }
  const sample = createSampleProject();
  saveProjectState(sample);
  return sample;
}

export type ImportResult =
  | { ok: true; state: GanttProjectState }
  | { ok: false; error: string };

export function validateAndParseProjectJson(raw: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Invalid JSON file: unable to parse syntax.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Invalid schema: root value must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.title !== 'string' || obj.title.trim().length === 0) {
    return { ok: false, error: 'Invalid schema: project "title" must be a non-empty string.' };
  }

  if (!Array.isArray(obj.tasks)) {
    return { ok: false, error: 'Invalid schema: "tasks" must be an array.' };
  }

  for (let i = 0; i < obj.tasks.length; i++) {
    const t = obj.tasks[i];
    if (!t || typeof t !== 'object' || Array.isArray(t)) {
      return { ok: false, error: `Invalid schema: task #${i + 1} must be an object.` };
    }
    const task = t as Record<string, unknown>;
    if (typeof task.id !== 'string' || task.id.trim().length === 0) {
      return { ok: false, error: `Invalid schema: task #${i + 1} is missing a valid "id".` };
    }
    if (typeof task.title !== 'string') {
      return { ok: false, error: `Invalid schema: task #${i + 1} is missing a string "title".` };
    }
    if (!isValidDateString(task.startDate)) {
      return {
        ok: false,
        error: `Invalid schema: task "${task.title || `#${i + 1}`}" has invalid startDate (expected YYYY-MM-DD).`,
      };
    }
    if (!isValidDateString(task.endDate)) {
      return {
        ok: false,
        error: `Invalid schema: task "${task.title || `#${i + 1}`}" has invalid endDate (expected YYYY-MM-DD).`,
      };
    }
    if (task.endDate < task.startDate) {
      return {
        ok: false,
        error: `Invalid dates: task "${task.title || `#${i + 1}`}" has endDate before startDate.`,
      };
    }
    if (
      typeof task.progress !== 'number' ||
      !Number.isFinite(task.progress) ||
      task.progress < 0 ||
      task.progress > 100
    ) {
      return {
        ok: false,
        error: `Invalid schema: task "${task.title || `#${i + 1}`}" progress must be 0–100.`,
      };
    }
    if (typeof task.order !== 'number' || !Number.isFinite(task.order)) {
      return {
        ok: false,
        error: `Invalid schema: task "${task.title || `#${i + 1}`}" must have a numeric "order".`,
      };
    }
  }

  const normalized = normalizeProjectState(parsed);
  if (!normalized) {
    return { ok: false, error: 'Invalid project schema.' };
  }
  return { ok: true, state: normalized };
}

export function saveProjectState(state: GanttProjectState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or privacy-mode storage errors gracefully
  }
}
