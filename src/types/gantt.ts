export type TimelineZoom = 'day' | 'week' | 'month';

export type TaskType = 'phase' | 'task' | 'milestone';

export interface ProjectMetadata {
  description: string;
  owner: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  zoom: TimelineZoom;
}

export interface GanttTask {
  id: string;
  title: string;
  type: TaskType;
  parentId: string | null;
  collapsed?: boolean;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  color: string;
  progress: number; // 0-100
  order: number; // Explicit manual order; NEVER auto-sorted
  dependencies: string[]; // Predecessor task IDs (purely visual; NEVER cascades dates)
}

export interface GanttProjectState {
  version: 1;
  title: string;
  metadata: ProjectMetadata;
  tasks: GanttTask[];
}

export const TASK_COLORS = [
  '#3b82f6', // blue
  '#6366f1', // indigo
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // amber
  '#10b981', // emerald
  '#06b6d4', // cyan
  '#64748b', // slate
] as const;
