# Gantt Chart Builder

A fast, client-side **Gantt Chart Builder** inspired by Visual Paradigm's clean spreadsheet + timeline layout. Built with **Vite**, **React**, **TypeScript**, and **Tailwind CSS** — no backend, no authentication, and all data stays in your browser.

---

## Key Features

### Strict Manual Mode
- **Exact Order & Dates**: Tasks always stay in the exact manual order and dates you set.
- **No Auto-Sorting**: Changing dates never reorders rows.
- **No Date Cascading**: Moving, resizing, or linking tasks never auto-shifts other tasks.

### Hierarchy & Task Types
- **Up to 5 Levels of Nesting**: Organize work with `parentId` hierarchy, subtle tree guide lines, and recursive collapse/expand chevrons (`▾` / `▸`).
- **Three Item Types**:
  - **Task**: Sleek `18px` colored bar with an inner completion fill (`0–100%`) and adaptive label placement (external right-side labels on narrow/1-day bars).
  - **Phase**: Dark summary bracket bar with downward-pointing end caps.
  - **Milestone**: Crisp `0d` rotated diamond marker centered on its date.
- **Quick Creation**: Add items from the bottom `+ Task`, `+ Phase`, and `+ Milestone` bar, hover `+` to add a child task, or right-click any row/bar for the context menu.

### Interactive Timeline & Visual Dependencies
- **Drag & Resize**: Drag any bar body to move dates (snapping to whole days) or drag left/right edges to resize independently (1-day minimum).
- **Drag-to-Link Dependencies**: Hover over any bar or milestone to reveal `9px` connector dots, then drag between tasks to draw Finish-to-Start orthogonal connector arrows (with automatic cycle prevention).
- **Row-Gap Orthogonal Routing**: Arrows route cleanly around back-to-back or overlapping tasks along row gridlines without cutting across bars. Click any arrow and press `Delete`/`Backspace` (or right-click) to remove it.
- **Smooth Navigation**: Grab empty timeline space to pan, use `Shift + Wheel` or wheel over the date header to scroll horizontally, switch between **Day / Week / Month** zoom levels, toggle **Bar Labels**, or jump to **Today**.
- **Synchronized Selection**: Clicking a row or bar highlights both sides together; double-clicking a row centers its bar in the timeline.

### Persistence, History & Exports
- **Auto-Saved Locally**: Every change persists automatically to `localStorage` under `"gantt_builder_v1"`.
- **50-Step Undo / Redo**: Full in-memory history stack with `Ctrl+Z` / `Ctrl+Y` (`Cmd+Z` / `Cmd+Shift+Z` on macOS).
- **2x High-DPI PNG Export**: Dedicated HTML5 `<canvas>` renderer exports only the tightly cropped chart (no app chrome or empty viewport whitespace) with `16px` margins and a `1px` border as `<project-title>-gantt.png`.
- **JSON Backup & Restore**: Export your project state as `.json` and import backups with strict schema validation.

---

## Controls & Shortcuts

| Action | Shortcut / Gesture |
| --- | --- |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` (`Cmd+Z` / `Cmd+Shift+Z`) |
| Navigate Tasks | `ArrowUp` / `ArrowDown` |
| Clear Selection | `Escape` or click empty timeline space |
| Indent / Outdent Task | `Tab` / `Shift+Tab` (while row is focused) |
| Center Task on Timeline | Double-click row in left table |
| Open Task Actions Menu | Right-click row or timeline bar |
| Pan Timeline | Click and drag empty grid space |
| Horizontal Scroll | Trackpad swipe, `Shift + Wheel`, or wheel over date header |
| Remove Selected Arrow | Click arrow, then press `Delete` or `Backspace` |

---

## Getting Started

### Prerequisites
- **Node.js** (v18+ recommended) and **npm**

### Run Locally
```bash
npm install
npm run dev
```
Open the local URL printed in your terminal (typically `http://localhost:5173`).

### Other Scripts
- `npm run build` — Type-check (`tsc -b`) and build the production bundle into `dist/`
- `npm run preview` — Preview the production build locally
- `npm run lint` — Run `oxlint` across the codebase

---

## Project Structure

```text
src/
├── App.tsx                     # Root state, keyboard navigation, and layout sync
├── components/
│   ├── Toolbar.tsx             # Project title, metadata, Undo/Redo, Zoom, Today, Exports, Clear All
│   ├── TaskTable.tsx           # Resizable left spreadsheet table & 5-level tree hierarchy
│   ├── TimelineGrid.tsx        # Interactive timeline, bars, hover dots, panning & SVG arrows
│   └── TaskContextMenu.tsx     # Right-click context menu for task actions
├── hooks/
│   └── useGanttHistory.ts      # 50-step in-memory Undo/Redo stack + localStorage sync
├── types/
│   └── gantt.ts                # Strict TypeScript schema for project & tasks
└── utils/
    ├── dates.ts                # UTC YYYY-MM-DD date math & display formatting
    ├── tree.ts                 # 5-level tree traversal, subtree drag-drop & cycle checks
    ├── storage.ts              # localStorage hydration, sample project & JSON validation
    └── exportPng.ts            # 2x DPI offscreen Canvas PNG renderer
```
