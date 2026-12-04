import type { GanttProjectState, TimelineZoom } from '../types/gantt';
import {
  addDays,
  diffDays,
  formatDisplayDate,
  parseDateUTC,
  todayDateString,
} from './dates';
import { buildTreeRows } from './tree';

const DAY_PX: Record<TimelineZoom, number> = {
  day: 36,
  week: 16,
  month: 6,
};

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const MARGIN = 16;
const SIDEBAR_WIDTH = 456; // Task Name (240) + Start (88) + End (88) + Dur (40)
const HEADER_HEIGHT = 52;
const ROW_HEIGHT = 36;
const DPR = 2;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export function exportGanttToPng(
  project: GanttProjectState,
  showBarLabels: boolean = true
): void {
  const zoom = project.metadata.zoom;
  const dayWidth = DAY_PX[zoom];
  const today = todayDateString();
  const visibleRows = buildTreeRows(project.tasks).filter((r) => r.visible);

  // 1. Tightly crop date range: (earliestStartDate - 2 days) to (latestEndDate + 3 days)
  let minDate = today;
  let maxDate = today;
  if (visibleRows.length > 0) {
    minDate = visibleRows[0].task.startDate;
    maxDate = visibleRows[0].task.endDate;
    for (const { task } of visibleRows) {
      if (task.startDate < minDate) minDate = task.startDate;
      if (task.endDate > maxDate) maxDate = task.endDate;
    }
  }

  const rangeStart = addDays(minDate, -2);
  const rangeEnd = addDays(maxDate, 3);
  let totalDays = Math.max(1, diffDays(rangeStart, rangeEnd) + 1);

  const fontSans =
    'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const fontMono =
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  // Measure external right-side labels so none are ever clipped at the right border
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let maxLabelRightInTimeline = totalDays * dayWidth;
  if (showBarLabels) {
    for (const { task, hasChildren } of visibleRows) {
      const startIdx = diffDays(rangeStart, task.startDate);
      const isSummary =
        task.type === 'phase' || (hasChildren && task.type !== 'milestone');

      if (task.type === 'milestone') {
        const cx = startIdx * dayWidth + dayWidth / 2;
        ctx.font = `500 11.5px ${fontSans}`;
        const labelEnd = cx + 15 + ctx.measureText(task.title).width + 18;
        if (labelEnd > maxLabelRightInTimeline) maxLabelRightInTimeline = labelEnd;
      } else if (isSummary) {
        const durationDays = Math.max(1, diffDays(task.startDate, task.endDate) + 1);
        const barW = Math.max(dayWidth, durationDays * dayWidth);
        ctx.font = `500 11.5px ${fontSans}`;
        const labelEnd =
          startIdx * dayWidth + barW + 12 + ctx.measureText(task.title).width + 18;
        if (labelEnd > maxLabelRightInTimeline) maxLabelRightInTimeline = labelEnd;
      } else {
        const durationDays = Math.max(1, diffDays(task.startDate, task.endDate) + 1);
        const barW = Math.max(dayWidth, durationDays * dayWidth);
        if (barW < 95) {
          ctx.font = `500 11.5px ${fontSans}`;
          const labelW = ctx.measureText(task.title).width;
          const labelEnd = startIdx * dayWidth + barW + 15 + labelW + 18;
          if (labelEnd > maxLabelRightInTimeline) maxLabelRightInTimeline = labelEnd;
        }
      }
    }
  }

  if (maxLabelRightInTimeline > totalDays * dayWidth) {
    totalDays = Math.ceil(maxLabelRightInTimeline / dayWidth);
  }

  const timelineWidth = totalDays * dayWidth;
  const chartWidth = SIDEBAR_WIDTH + timelineWidth;
  const rowCount = Math.max(1, visibleRows.length);
  const bodyHeight = rowCount * ROW_HEIGHT;
  const chartHeight = HEADER_HEIGHT + bodyHeight;

  const canvasWidth = chartWidth + MARGIN * 2;
  const canvasHeight = chartHeight + MARGIN * 2;

  // 2. Size 2x DPI canvas
  canvas.width = Math.ceil(canvasWidth * DPR);
  canvas.height = Math.ceil(canvasHeight * DPR);
  ctx.scale(DPR, DPR);

  // 3. Solid 16px white margin background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Translate origin to chart top-left inside 16px margin
  ctx.save();
  ctx.translate(MARGIN, MARGIN);

  // Clip all chart contents cleanly inside the outer 1px border
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, chartWidth, chartHeight);
  ctx.clip();

  // 4. Table & Timeline Header (52px)
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, chartWidth, HEADER_HEIGHT);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, HEADER_HEIGHT - 0.5);
  ctx.lineTo(chartWidth, HEADER_HEIGHT - 0.5);
  ctx.stroke();

  // Table vertical column dividers: Task Name | Start Date | End Date | Duration
  const cols = [240, 328, 416];
  ctx.strokeStyle = '#e2e8f0';
  for (const cx of cols) {
    ctx.beginPath();
    ctx.moveTo(cx - 0.5, 0);
    ctx.lineTo(cx - 0.5, HEADER_HEIGHT);
    ctx.stroke();
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#475569';
  ctx.font = `600 10px ${fontSans}`;
  const colHeaderY = HEADER_HEIGHT - 9;
  ctx.fillText('TASK NAME', 12, colHeaderY);
  ctx.fillText('START DATE', 248, colHeaderY);
  ctx.fillText('END DATE', 336, colHeaderY);
  ctx.textAlign = 'right';
  ctx.fillText('DUR.', SIDEBAR_WIDTH - 10, colHeaderY);

  // 5. Build Timeline Days & Groups
  const days = Array.from({ length: totalDays }, (_, i) => {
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

  const monthGroups: { label: string; shortLabel: string; count: number; year: number }[] = [];
  for (const d of days) {
    const label = `${MONTH_NAMES[d.month]} ${d.year}`;
    const last = monthGroups[monthGroups.length - 1];
    if (last && last.label === label) {
      last.count += 1;
    } else {
      monthGroups.push({
        label,
        shortLabel: MONTH_NAMES[d.month],
        count: 1,
        year: d.year,
      });
    }
  }

  const yearGroups: { year: number; count: number }[] = [];
  for (const d of days) {
    const last = yearGroups[yearGroups.length - 1];
    if (last && last.year === d.year) {
      last.count += 1;
    } else {
      yearGroups.push({ year: d.year, count: 1 });
    }
  }

  // Timeline top band (24px)
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(SIDEBAR_WIDTH, 24);
  ctx.lineTo(chartWidth, 24);
  ctx.stroke();

  let cursorX = SIDEBAR_WIDTH;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `600 11px ${fontSans}`;

  if (zoom === 'month') {
    for (const yg of yearGroups) {
      const w = yg.count * dayWidth;
      ctx.fillStyle = '#334155';
      ctx.fillText(String(yg.year), cursorX + 8, 12);
      cursorX += w;
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(cursorX - 0.5, 0);
      ctx.lineTo(cursorX - 0.5, 24);
      ctx.stroke();
    }
  } else {
    for (const mg of monthGroups) {
      const w = mg.count * dayWidth;
      ctx.fillStyle = '#334155';
      ctx.fillText(truncateText(ctx, mg.label, w - 12), cursorX + 8, 12);
      cursorX += w;
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(cursorX - 0.5, 0);
      ctx.lineTo(cursorX - 0.5, 24);
      ctx.stroke();
    }
  }

  // Timeline bottom band (28px)
  const subHeaderY = 24;
  if (zoom === 'month') {
    let mX = SIDEBAR_WIDTH;
    for (const mg of monthGroups) {
      const w = mg.count * dayWidth;
      ctx.fillStyle = '#475569';
      ctx.font = `500 10px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.fillText(mg.shortLabel, mX + w / 2, subHeaderY + 14);
      mX += w;
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(mX - 0.5, subHeaderY);
      ctx.lineTo(mX - 0.5, HEADER_HEIGHT);
      ctx.stroke();
    }
  } else {
    days.forEach((d, idx) => {
      const x = SIDEBAR_WIDTH + idx * dayWidth;
      if (d.isToday) {
        ctx.fillStyle = '#fff1f2';
        ctx.fillRect(x, subHeaderY, dayWidth, 28);
      } else if (d.isWeekend) {
        ctx.fillStyle = '#e2e8f0';
        ctx.globalAlpha = 0.4;
        ctx.fillRect(x, subHeaderY, dayWidth, 28);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(x + dayWidth - 0.5, subHeaderY);
      ctx.lineTo(x + dayWidth - 0.5, HEADER_HEIGHT);
      ctx.stroke();

      ctx.fillStyle = d.isToday ? '#be123c' : d.isWeekend ? '#94a3b8' : '#475569';
      ctx.font = `${d.isToday ? '700' : '500'} 10px ${fontSans}`;
      ctx.textAlign = 'center';
      if (zoom === 'day') {
        ctx.fillText(String(d.dayOfMonth), x + dayWidth / 2, subHeaderY + 14);
      } else if (d.isMonday) {
        ctx.textAlign = 'left';
        ctx.fillText(`${MONTH_NAMES[d.month]} ${d.dayOfMonth}`, x + 4, subHeaderY + 14);
      }
    });
  }

  // Today pill pinned neatly inside bottom of date header
  const todayOffset = diffDays(rangeStart, today);
  const todayX = SIDEBAR_WIDTH + todayOffset * dayWidth + dayWidth / 2;
  if (todayOffset >= 0 && todayOffset < totalDays) {
    ctx.fillStyle = '#e11d48';
    drawRoundedRect(ctx, todayX - 16, HEADER_HEIGHT - 12, 32, 12, 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 8px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TODAY', todayX, HEADER_HEIGHT - 6);
  }

  // 6. Zebra-Striped Rows & 1px Gridlines
  const bodyY = HEADER_HEIGHT;

  for (let i = 0; i < rowCount; i++) {
    const ry = bodyY + i * ROW_HEIGHT;
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#f8fafc';
    ctx.fillRect(0, ry, chartWidth, ROW_HEIGHT);
    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(0, ry + ROW_HEIGHT - 0.5);
    ctx.lineTo(chartWidth, ry + ROW_HEIGHT - 0.5);
    ctx.stroke();
  }

  // Table vertical lines
  ctx.strokeStyle = '#e2e8f0';
  for (const cx of cols) {
    ctx.beginPath();
    ctx.moveTo(cx - 0.5, bodyY);
    ctx.lineTo(cx - 0.5, chartHeight);
    ctx.stroke();
  }

  // Timeline horizontal & vertical gridlines (#edf2f7) + weekend shading
  for (let i = 0; i < rowCount; i++) {
    const ry = bodyY + i * ROW_HEIGHT;
    ctx.strokeStyle = '#edf2f7';
    ctx.beginPath();
    ctx.moveTo(SIDEBAR_WIDTH, ry + ROW_HEIGHT - 0.5);
    ctx.lineTo(chartWidth, ry + ROW_HEIGHT - 0.5);
    ctx.stroke();
  }

  if (zoom === 'month') {
    let mX = SIDEBAR_WIDTH;
    for (const mg of monthGroups) {
      mX += mg.count * dayWidth;
      ctx.strokeStyle = '#edf2f7';
      ctx.beginPath();
      ctx.moveTo(mX - 0.5, bodyY);
      ctx.lineTo(mX - 0.5, chartHeight);
      ctx.stroke();
    }
  } else {
    days.forEach((d, idx) => {
      const x = SIDEBAR_WIDTH + idx * dayWidth;
      if (d.isWeekend) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.05)';
        ctx.fillRect(x, bodyY, dayWidth, bodyHeight);
      }
      ctx.strokeStyle = '#edf2f7';
      ctx.beginPath();
      ctx.moveTo(x + dayWidth - 0.5, bodyY);
      ctx.lineTo(x + dayWidth - 0.5, chartHeight);
      ctx.stroke();
    });
  }

  // 7. Draw Task Rows (clean plain text) & Timeline Shapes
  const barMap = new Map<
    string,
    { left: number; right: number; centerY: number; rowIndex: number }
  >();
  const externalLabels: { x: number; y: number; text: string }[] = [];

  if (visibleRows.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = `400 11px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('No tasks', SIDEBAR_WIDTH / 2, bodyY + ROW_HEIGHT / 2);
  } else {
    visibleRows.forEach((row, idx) => {
      const { task, depth, hasChildren } = row;
      const isSummary =
        task.type === 'phase' || (hasChildren && task.type !== 'milestone');
      const y = bodyY + idx * ROW_HEIGHT;
      const centerY = y + ROW_HEIGHT / 2;

      // Subtle vertical tree guide lines for nested rows
      if (depth > 0) {
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        for (let lvl = 0; lvl < depth; lvl++) {
          const gx = 12 + lvl * 14 + 5;
          ctx.beginPath();
          ctx.moveTo(gx, y);
          ctx.lineTo(gx, y + ROW_HEIGHT);
          ctx.stroke();
        }
        const branchX = 12 + (depth - 1) * 14 + 5;
        ctx.beginPath();
        ctx.moveTo(branchX, centerY);
        ctx.lineTo(branchX + 7, centerY);
        ctx.stroke();
      }

      // Task Name (indented by depth * 14px; no color dots, type badges, or drag handles)
      const nameX = 12 + depth * 14;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isSummary ? '#0f172a' : '#1e293b';
      ctx.font = `${isSummary ? '600' : '500'} 11px ${fontSans}`;
      ctx.fillText(
        truncateText(ctx, task.title, 232 - nameX),
        nameX,
        centerY
      );

      // Plain-text Start & End Dates
      ctx.fillStyle = '#475569';
      ctx.font = `400 10px ${fontSans}`;
      ctx.fillText(formatDisplayDate(task.startDate), 248, centerY);
      ctx.fillText(
        task.type === 'milestone' ? '—' : formatDisplayDate(task.endDate),
        336,
        centerY
      );

      // Duration
      const durationDays =
        task.type === 'milestone'
          ? 0
          : Math.max(1, diffDays(task.startDate, task.endDate) + 1);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748b';
      ctx.font = `500 10px ${fontMono}`;
      ctx.fillText(`${durationDays}d`, SIDEBAR_WIDTH - 10, centerY);

      // Timeline Shape
      const startIdx = diffDays(rangeStart, task.startDate);
      const barX = SIDEBAR_WIDTH + startIdx * dayWidth;

      if (task.type === 'milestone') {
        const cx = barX + dayWidth / 2;
        barMap.set(task.id, {
          left: cx - 10,
          right: cx + 10,
          centerY,
          rowIndex: idx,
        });
        ctx.save();
        ctx.translate(cx, centerY);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = task.color;
        ctx.fillRect(-7, -7, 14, 14);
        ctx.restore();

        if (showBarLabels) {
          externalLabels.push({ x: cx + 15, y: centerY, text: task.title });
        }
      } else if (isSummary) {
        const barW = Math.max(dayWidth, durationDays * dayWidth);
        barMap.set(task.id, {
          left: barX,
          right: barX + barW,
          centerY,
          rowIndex: idx,
        });
        const topY = y + 12;
        ctx.fillStyle = task.color;
        ctx.fillRect(barX, topY, barW, 6);

        // Compact 5px downward-pointing end caps
        ctx.beginPath();
        ctx.moveTo(barX, topY + 6);
        ctx.lineTo(barX + 5, topY + 6);
        ctx.lineTo(barX, topY + 11);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(barX + barW, topY + 6);
        ctx.lineTo(barX + barW - 5, topY + 6);
        ctx.lineTo(barX + barW, topY + 11);
        ctx.closePath();
        ctx.fill();

        if (showBarLabels) {
          externalLabels.push({
            x: barX + barW + 12,
            y: centerY,
            text: task.title,
          });
        }
      } else {
        const barW = Math.max(dayWidth, durationDays * dayWidth);
        barMap.set(task.id, {
          left: barX,
          right: barX + barW,
          centerY,
          rowIndex: idx,
        });
        const barY = y + 9;
        const barH = 18;

        ctx.save();
        drawRoundedRect(ctx, barX, barY, barW, barH, 3);
        ctx.clip();
        ctx.fillStyle = `${task.color}30`;
        ctx.fillRect(barX, barY, barW, barH);
        if (task.progress > 0) {
          ctx.fillStyle = task.color;
          ctx.fillRect(barX, barY, (barW * task.progress) / 100, barH);
        }
        ctx.restore();

        ctx.strokeStyle = task.color;
        ctx.lineWidth = 1;
        drawRoundedRect(ctx, barX + 0.5, barY + 0.5, barW - 1, barH - 1, 3);
        ctx.stroke();

        if (showBarLabels) {
          if (barW >= 95) {
            ctx.textAlign = 'left';
            ctx.fillStyle = task.progress > 45 ? '#ffffff' : '#1e293b';
            ctx.font = `500 10.5px ${fontSans}`;
            ctx.fillText(truncateText(ctx, task.title, barW - 12), barX + 6, centerY);
          } else {
            externalLabels.push({
              x: barX + barW + 15,
              y: centerY,
              text: task.title,
            });
          }
        }
      }
    });
  }

  // 8. Orthogonal Dependency Arrows (row-gap routing, 7px stub, 1.35px #64748b, 5x5 arrowhead)
  ctx.strokeStyle = '#64748b';
  ctx.fillStyle = '#64748b';
  ctx.lineWidth = 1.35;
  ctx.lineJoin = 'miter';

  for (const row of visibleRows) {
    const to = barMap.get(row.task.id);
    if (!to) continue;

    for (const predId of row.task.dependencies) {
      const from = barMap.get(predId);
      if (!from) continue;

      const fromX = from.right;
      const fromY = from.centerY;
      const toX = to.left;
      const toY = to.centerY;

      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      if (toX >= fromX + 16) {
        const midX = fromX + (toX - fromX) / 2;
        ctx.lineTo(midX, fromY);
        ctx.lineTo(midX, toY);
        ctx.lineTo(toX - 4, toY);
      } else {
        const gapY =
          bodyY +
          (from.rowIndex < to.rowIndex
            ? (from.rowIndex + 1) * ROW_HEIGHT
            : from.rowIndex * ROW_HEIGHT);
        ctx.lineTo(fromX + 7, fromY);
        ctx.lineTo(fromX + 7, gapY);
        ctx.lineTo(toX - 7, gapY);
        ctx.lineTo(toX - 7, toY);
        ctx.lineTo(toX - 4, toY);
      }
      ctx.stroke();

      // 5x5 arrowhead tip touching (toX, toY)
      ctx.beginPath();
      ctx.moveTo(toX, toY);
      ctx.lineTo(toX - 5, toY - 2.5);
      ctx.lineTo(toX - 5, toY + 2.5);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 8b. External Labels with subtle translucent white halo (drawn after arrows so lines never obscure text)
  if (showBarLabels && externalLabels.length > 0) {
    ctx.font = `500 11.5px ${fontSans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const lbl of externalLabels) {
      const textW = ctx.measureText(lbl.text).width;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      drawRoundedRect(ctx, lbl.x - 4, lbl.y - 8, textW + 8, 16, 3);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillText(lbl.text, lbl.x, lbl.y);
    }
  }

  // 9. Red dashed Today line
  if (todayOffset >= 0 && todayOffset < totalDays) {
    ctx.save();
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.85)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(todayX, bodyY);
    ctx.lineTo(todayX, chartHeight);
    ctx.stroke();
    ctx.restore();
  }

  // Vertical divider between sidebar and timeline
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(SIDEBAR_WIDTH - 0.5, 0);
  ctx.lineTo(SIDEBAR_WIDTH - 0.5, chartHeight);
  ctx.stroke();

  ctx.restore(); // end inner clip

  // 10. Clean 1px outer border around the exported chart
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, chartWidth - 1, chartHeight - 1);

  ctx.restore(); // end margin translate

  // 11. Download PNG
  const slug =
    project.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'project';
  const link = document.createElement('a');
  link.download = `${slug}-gantt.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
