import type { GanttTask } from '../types/gantt';

// 0-indexed depths 0..4 => 5 nesting levels (Level 1 to Level 5)
export const MAX_TREE_DEPTH = 4;

export interface TreeRow {
  task: GanttTask;
  index: number;
  depth: number; // 0..4
  hasChildren: boolean;
  visible: boolean;
}

/**
 * Computes depth, hasChildren, and recursive collapse visibility from manual order & parentId.
 * NEVER sorts tasks by date.
 */
export function buildTreeRows(tasks: GanttTask[]): TreeRow[] {
  const byId = new Map<string, GanttTask>();
  const childCount = new Map<string, number>();

  for (const t of tasks) {
    byId.set(t.id, t);
  }
  for (const t of tasks) {
    if (t.parentId && byId.has(t.parentId) && t.parentId !== t.id) {
      childCount.set(t.parentId, (childCount.get(t.parentId) ?? 0) + 1);
    }
  }

  return tasks.map((task, index) => {
    let depth = 0;
    let visible = true;
    let currParentId = task.parentId;
    const visited = new Set<string>([task.id]);

    while (currParentId && byId.has(currParentId) && !visited.has(currParentId)) {
      visited.add(currParentId);
      const parent = byId.get(currParentId)!;
      if (parent.collapsed) {
        visible = false;
      }
      depth += 1;
      currParentId = parent.parentId;
      if (depth >= MAX_TREE_DEPTH) break;
    }

    return {
      task,
      index,
      depth: Math.min(MAX_TREE_DEPTH, depth),
      hasChildren: (childCount.get(task.id) ?? 0) > 0,
      visible,
    };
  });
}

/**
 * Returns [startIndex, endIndex] (inclusive) of the task and all its descendants.
 */
export function getSubtreeRange(
  tasks: GanttTask[],
  rootIndex: number
): [number, number] {
  const root = tasks[rootIndex];
  if (!root) return [rootIndex, rootIndex];

  const subtreeIds = new Set<string>([root.id]);
  let endIndex = rootIndex;

  for (let i = rootIndex + 1; i < tasks.length; i++) {
    const t = tasks[i];
    if (t.parentId && subtreeIds.has(t.parentId)) {
      subtreeIds.add(t.id);
      endIndex = i;
    } else {
      break;
    }
  }

  return [rootIndex, endIndex];
}

/**
 * Returns the maximum relative depth inside a subtree (0 for a leaf).
 */
export function getSubtreeHeight(tasks: GanttTask[], rootIndex: number): number {
  const [start, end] = getSubtreeRange(tasks, rootIndex);
  const relDepth = new Map<string, number>([[tasks[start].id, 0]]);
  let maxRel = 0;

  for (let i = start + 1; i <= end; i++) {
    const t = tasks[i];
    const pDepth = t.parentId ? (relDepth.get(t.parentId) ?? 0) : 0;
    const d = pDepth + 1;
    relDepth.set(t.id, d);
    if (d > maxRel) maxRel = d;
  }

  return maxRel;
}

export function getTaskDepth(tasks: GanttTask[], taskId: string | null): number {
  if (!taskId) return -1;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let depth = 0;
  let curr = byId.get(taskId);
  const visited = new Set<string>();
  while (curr && curr.parentId && byId.has(curr.parentId) && !visited.has(curr.id)) {
    visited.add(curr.id);
    depth += 1;
    curr = byId.get(curr.parentId);
    if (depth >= MAX_TREE_DEPTH) break;
  }
  return depth;
}

export function insertChildTask(
  tasks: GanttTask[],
  parentIndex: number,
  newTask: GanttTask
): GanttTask[] {
  const parent = tasks[parentIndex];
  if (!parent) return [...tasks, newTask];
  const parentDepth = getTaskDepth(tasks, parent.id);
  if (parentDepth >= MAX_TREE_DEPTH) return tasks;

  const [, endIdx] = getSubtreeRange(tasks, parentIndex);
  const next = [...tasks];
  next.splice(endIdx + 1, 0, { ...newTask, parentId: parent.id });
  return next.map((t, idx) => ({ ...t, order: idx }));
}

export function insertSiblingBelow(
  tasks: GanttTask[],
  targetIndex: number,
  newTask: GanttTask
): GanttTask[] {
  const target = tasks[targetIndex];
  if (!target) return [...tasks, newTask];
  const [, endIdx] = getSubtreeRange(tasks, targetIndex);
  const next = [...tasks];
  next.splice(endIdx + 1, 0, { ...newTask, parentId: target.parentId });
  return next.map((t, idx) => ({ ...t, order: idx }));
}

export function deleteTaskSubtree(tasks: GanttTask[], index: number): GanttTask[] {
  const [start, end] = getSubtreeRange(tasks, index);
  const removedIds = new Set(tasks.slice(start, end + 1).map((t) => t.id));
  const next = [...tasks.slice(0, start), ...tasks.slice(end + 1)];
  return next.map((t, idx) => ({
    ...t,
    order: idx,
    dependencies: t.dependencies.filter((depId) => !removedIds.has(depId)),
  }));
}

export function indentTaskSubtree(tasks: GanttTask[], index: number): GanttTask[] {
  const target = tasks[index];
  if (!target) return tasks;

  // Find immediately preceding sibling with the same parentId
  let prevSiblingIdx = -1;
  for (let i = index - 1; i >= 0; i--) {
    if (tasks[i].parentId === target.parentId) {
      prevSiblingIdx = i;
      break;
    }
    // Stop if we hit an ancestor
    if (tasks[i].id === target.parentId) break;
  }
  if (prevSiblingIdx === -1) return tasks;

  const newParent = tasks[prevSiblingIdx];
  const newParentDepth = getTaskDepth(tasks, newParent.id);
  const subtreeHeight = getSubtreeHeight(tasks, index);
  if (newParentDepth + 1 + subtreeHeight > MAX_TREE_DEPTH) {
    return tasks; // Enforce 5-level max depth
  }

  return tasks.map((t, idx) =>
    idx === index ? { ...t, parentId: newParent.id } : t
  );
}

export function outdentTaskSubtree(tasks: GanttTask[], index: number): GanttTask[] {
  const target = tasks[index];
  if (!target || !target.parentId) return tasks;

  const parentIdx = tasks.findIndex((t) => t.id === target.parentId);
  if (parentIdx === -1) {
    return tasks.map((t, idx) =>
      idx === index ? { ...t, parentId: null } : t
    );
  }

  const grandParentId = tasks[parentIdx].parentId ?? null;
  const [subStart, subEnd] = getSubtreeRange(tasks, index);
  const [, parentEnd] = getSubtreeRange(tasks, parentIdx);

  const subtree = tasks.slice(subStart, subEnd + 1);
  subtree[0] = { ...subtree[0], parentId: grandParentId };

  // If subtree is already at the end of parent's subtree, just update parentId
  if (subEnd === parentEnd) {
    const next = [...tasks];
    next[subStart] = subtree[0];
    return next;
  }

  // Move subtree to immediately after parent's remaining descendants
  const without = [...tasks.slice(0, subStart), ...tasks.slice(subEnd + 1)];
  const insertAt = parentEnd - subtree.length + 1;
  without.splice(insertAt, 0, ...subtree);
  return without.map((t, idx) => ({ ...t, order: idx }));
}

export function moveSubtreeToRow(
  tasks: GanttTask[],
  sourceIndex: number,
  targetIndex: number,
  position: 'before' | 'after'
): GanttTask[] {
  if (sourceIndex === targetIndex) return tasks;
  const [subStart, subEnd] = getSubtreeRange(tasks, sourceIndex);

  // Prevent dropping a parent into itself or any of its own descendants
  if (targetIndex >= subStart && targetIndex <= subEnd) {
    return tasks;
  }

  const targetTask = tasks[targetIndex];
  if (!targetTask) return tasks;

  // Determine new parentId based on drop target
  let newParentId = targetTask.parentId;
  if (position === 'after') {
    const targetRowHasChildren =
      targetIndex + 1 < tasks.length &&
      tasks[targetIndex + 1].parentId === targetTask.id;
    if (targetRowHasChildren && !targetTask.collapsed) {
      // Dropping directly below an expanded parent places it as first child of that parent
      newParentId = targetTask.id;
    }
  }

  const newParentDepth = newParentId ? getTaskDepth(tasks, newParentId) : -1;
  const subtreeHeight = getSubtreeHeight(tasks, sourceIndex);
  if (newParentDepth + 1 + subtreeHeight > MAX_TREE_DEPTH) {
    newParentId = targetTask.parentId;
    const fallbackDepth = newParentId ? getTaskDepth(tasks, newParentId) : -1;
    if (fallbackDepth + 1 + subtreeHeight > MAX_TREE_DEPTH) {
      return tasks;
    }
  }

  const subtree = tasks.slice(subStart, subEnd + 1);
  subtree[0] = { ...subtree[0], parentId: newParentId };

  // If dropping 'after' a leaf or collapsed parent, place after target's subtree
  const [, targetSubEnd] = getSubtreeRange(tasks, targetIndex);
  let rawInsertIdx =
    position === 'before'
      ? targetIndex
      : newParentId === targetTask.id
        ? targetIndex + 1
        : targetSubEnd + 1;

  const without = [...tasks.slice(0, subStart), ...tasks.slice(subEnd + 1)];
  if (rawInsertIdx > subStart) {
    rawInsertIdx -= subtree.length;
  }
  rawInsertIdx = Math.max(0, Math.min(without.length, rawInsertIdx));

  without.splice(rawInsertIdx, 0, ...subtree);
  return without.map((t, idx) => ({ ...t, order: idx }));
}

/**
 * Returns true if adding `candidatePredId` as a predecessor of `taskId`
 * would create a self-link or circular dependency.
 */
export function wouldCreateCycle(
  tasks: GanttTask[],
  taskId: string,
  candidatePredId: string
): boolean {
  if (taskId === candidatePredId) return true;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const visited = new Set<string>();
  const stack = [candidatePredId];

  while (stack.length > 0) {
    const currId = stack.pop()!;
    if (currId === taskId) return true;
    if (visited.has(currId)) continue;
    visited.add(currId);
    const curr = byId.get(currId);
    if (curr) {
      for (const depId of curr.dependencies) {
        stack.push(depId);
      }
    }
  }
  return false;
}

