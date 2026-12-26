import * as React from "react";
import { Eye, EyeOff, GripVertical, ListMusic, Plus, Trash2 } from "lucide-react";
import type { B50Entry } from "@shared-types";
import type { StudioAdapter } from "../adapter";
import {
  getJacketFallbackUrls,
  isPrimaryAssetUrl,
  markPrimaryAssetFailed,
} from "../asset-urls";
import { getSlidePreviewTitle, type EditorTimelineItem } from "../importers";

export const BADGE_ASSET_BASE = `${import.meta.env.BASE_URL.replace(/\/+$/, "")}/skins/scorehub-card/assets/badges`;

export function getRankBadgeKey(achievement: number): string {
  if (achievement >= 1005000) return "SSSP";
  if (achievement >= 1000000) return "SSS";
  if (achievement >= 995000) return "SSP";
  if (achievement >= 990000) return "SS";
  if (achievement >= 980000) return "SP";
  if (achievement >= 970000) return "S";
  if (achievement >= 940000) return "AAA";
  if (achievement >= 900000) return "AA";
  if (achievement >= 800000) return "A";
  if (achievement >= 750000) return "BBB";
  if (achievement >= 700000) return "BB";
  if (achievement >= 600000) return "B";
  if (achievement >= 500000) return "C";
  return "D";
}

export function getFcBadgeKey(fc?: string | null): string | null {
  switch ((fc ?? "").toLowerCase()) {
    case "app":
      return "APP";
    case "ap":
      return "AP";
    case "fcp":
      return "FCP";
    case "fc":
      return "FC";
    default:
      return null;
  }
}

export function getFsBadgeKey(fs?: string | null): string | null {
  switch ((fs ?? "").toLowerCase()) {
    case "fsdp":
    case "fdxp":
      return "FDXP";
    case "fsd":
    case "fdx":
      return "FDX";
    case "fsp":
      return "FSP";
    case "fs":
      return "FS";
    default:
      return null;
  }
}

export function getDifficultyBadgeClass(chartIndex: number): string {
  switch (chartIndex) {
    case 0:
      return "bg-emerald-600 text-white";
    case 1:
      return "bg-amber-500 text-zinc-950";
    case 2:
      return "bg-rose-600 text-white";
    case 3:
      return "bg-purple-600 text-white";
    case 4:
      return "bg-purple-200 text-purple-950 border border-purple-400/60";
    default:
      return "bg-secondary text-foreground";
  }
}

export function getEntryKey(e: B50Entry): string {
  return `${e.section}_${e.musicId}_${e.chartIndex}`;
}

interface SongRowProps {
  rowIndex: number;
  itemId: string;
  entry: B50Entry;
  entryKeyStr: string;
  coverUrl: string;
  isSelected: boolean;
  isDraggingThis: boolean;
  dropPos: "before" | "after" | null;
  onSelect: (key: string) => void;
  onToggleHidden: (entry: B50Entry) => void;
  onDragStartRow: (itemId: string) => void;
  onDragOverRow: (itemId: string, pos: "before" | "after") => void;
  onDragLeaveRow: (itemId: string) => void;
  onDropRow: (srcId: string, dstId: string, pos: "before" | "after") => void;
  onDragEndRow: () => void;
  onTouchHandlePointerDown: (itemId: string, e: React.PointerEvent<HTMLSpanElement>) => void;
  onTouchHandlePointerMove: (e: React.PointerEvent<HTMLSpanElement>) => void;
  onTouchHandlePointerUp: (e: React.PointerEvent<HTMLSpanElement>) => void;
  onTouchHandlePointerCancel: (e: React.PointerEvent<HTMLSpanElement>) => void;
  wasRecentlyTouchDragged: () => boolean;
}

const TimelineSongRow = React.memo(
  function TimelineSongRow({
    rowIndex,
    itemId,
    entry,
    entryKeyStr,
    coverUrl,
    isSelected,
    isDraggingThis,
    dropPos,
    onSelect,
    onToggleHidden,
    onDragStartRow,
    onDragOverRow,
    onDragLeaveRow,
    onDropRow,
    onDragEndRow,
    onTouchHandlePointerDown,
    onTouchHandlePointerMove,
    onTouchHandlePointerUp,
    onTouchHandlePointerCancel,
    wasRecentlyTouchDragged,
  }: SongRowProps) {
    const rankBadge = getRankBadgeKey(entry.achievement);
    const fcBadge = getFcBadgeKey(entry.fc);
    const fsBadge = getFsBadgeKey(entry.fs);
    const isSyncOnly = (entry.fs ?? "").toLowerCase() === "sync";

    return (
      <div
        draggable
        data-testid={`song-item-${entryKeyStr}`}
        data-timeline-id={itemId}
        data-timeline-row-index={rowIndex}
        data-timeline-active={isSelected ? "true" : undefined}
        data-song-key={entryKeyStr}
        data-section={entry.section}
        data-rank={entry.rank}
        role="button"
        tabIndex={0}
        onDragStart={(e) => {
          onDragStartRow(itemId);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", itemId);
        }}
        onDragOver={(e) => {
          if (isDraggingThis) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          const rect = e.currentTarget.getBoundingClientRect();
          const pos: "before" | "after" =
            e.clientY - rect.top < rect.height / 2 ? "before" : "after";
          onDragOverRow(itemId, pos);
        }}
        onDragLeave={() => onDragLeaveRow(itemId)}
        onDrop={(e) => {
          e.preventDefault();
          const srcId = e.dataTransfer.getData("text/plain");
          const rect = e.currentTarget.getBoundingClientRect();
          const pos: "before" | "after" =
            dropPos ?? (e.clientY - rect.top < rect.height / 2 ? "before" : "after");
          onDropRow(srcId, itemId, pos);
        }}
        onDragEnd={onDragEndRow}
        onClick={() => {
          if (wasRecentlyTouchDragged()) return;
          onSelect(entryKeyStr);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            onSelect(entryKeyStr);
          }
        }}
        className={`group relative flex items-center gap-2 overflow-hidden rounded-xl border px-2 py-2.5 transition-colors cursor-pointer select-none ${
          isSelected
            ? "border-[var(--border-strong)] bg-accent shadow-xs"
            : "border-border/50 bg-secondary/25 hover:border-border hover:bg-secondary/70"
        } ${entry.hidden ? "opacity-45" : ""} ${
          isDraggingThis ? "opacity-55 ring-2 ring-sky-500/70 scale-[0.99]" : ""
        }`}
      >
        {dropPos === "before" && (
          <div className="pointer-events-none absolute top-0 left-2 right-2 h-0.5 rounded-full bg-sky-500 shadow-[0_0_6px_rgba(14,165,233,0.8)]" />
        )}
        {dropPos === "after" && (
          <div className="pointer-events-none absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-sky-500 shadow-[0_0_6px_rgba(14,165,233,0.8)]" />
        )}
        <span
          data-testid="timeline-drag-handle"
          onPointerDown={(e) => onTouchHandlePointerDown(itemId, e)}
          onPointerMove={onTouchHandlePointerMove}
          onPointerUp={onTouchHandlePointerUp}
          onPointerCancel={onTouchHandlePointerCancel}
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 flex h-10 w-8 -ml-1.5 items-center justify-center rounded-lg text-muted-foreground/55 group-hover:text-muted-foreground active:text-foreground cursor-grab active:cursor-grabbing touch-none"
          title="拖拽调整播放顺序"
          aria-label="拖拽调整播放顺序"
        >
          <GripVertical className="h-4 w-4" />
        </span>
        <img
          key={entryKeyStr}
          className="h-[52px] w-[52px] shrink-0 rounded-lg bg-secondary object-cover shadow-xs"
          loading="lazy"
          draggable={false}
          src={coverUrl}
          alt=""
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.dataset.primaryFailed === "1" && !isPrimaryAssetUrl(img.currentSrc || img.src)) {
              markPrimaryAssetFailed();
              delete img.dataset.primaryFailed;
            }
          }}
          onError={(e) => {
            const img = e.currentTarget;
            const currentUrl = img.currentSrc || img.src;
            if (isPrimaryAssetUrl(currentUrl)) {
              img.dataset.primaryFailed = "1";
            }
            const tried = new Set((img.dataset.triedUrls || coverUrl).split("\n"));
            tried.add(currentUrl);
            const nextUrl = getJacketFallbackUrls(entry.lxnsMusicId, entry.musicId, {
              size: "thumb",
            }).find(
              (u) => !tried.has(u),
            );
            if (!nextUrl) return;
            tried.add(nextUrl);
            img.dataset.triedUrls = Array.from(tried).join("\n");
            img.src = nextUrl;
          }}
        />
        <div className="min-w-0 flex-1 overflow-hidden space-y-1.5" data-testid="song-card-middle">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex shrink-0 items-center rounded-[4px] border border-zinc-200/90 bg-white px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums leading-none text-zinc-700 shadow-[0_1px_1px_rgba(0,0,0,0.03)] dark:border-zinc-700 dark:bg-zinc-800/90 dark:text-zinc-200">
              {entry.section.toUpperCase()} #{entry.rank}
            </span>
            <span className="truncate flex-1 min-w-0 text-[13.5px] font-semibold text-foreground leading-snug">
              {entry.title}
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-nowrap overflow-hidden">
            <span
              className={`inline-flex shrink-0 items-center rounded-[4px] px-1.5 py-0.5 text-[11px] font-mono font-bold leading-none ${getDifficultyBadgeClass(
                entry.chartIndex,
              )}`}
            >
              {entry.detailLevel.toFixed(1)}
            </span>
            <span className="inline-flex shrink-0 items-center rounded-[4px] border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-mono font-semibold leading-none text-amber-600 dark:text-amber-400">
              {entry.rating}
            </span>
            <img
              src={`${BADGE_ASSET_BASE}/${rankBadge}.webp`}
              alt={rankBadge}
              loading="lazy"
              data-testid="badge-rank"
              draggable={false}
              className="h-6 w-auto shrink-0 object-contain"
            />
            {fcBadge && (
              <img
                src={`${BADGE_ASSET_BASE}/${fcBadge}.webp`}
                alt={fcBadge}
                loading="lazy"
                data-testid="badge-fc"
                draggable={false}
                className="h-6 w-auto shrink-0 object-contain"
              />
            )}
            {fsBadge && (
              <img
                src={`${BADGE_ASSET_BASE}/${fsBadge}.webp`}
                alt={fsBadge}
                loading="lazy"
                data-testid="badge-fs"
                draggable={false}
                className="h-6 w-auto shrink-0 object-contain"
              />
            )}
            {isSyncOnly && (
              <span className="inline-flex shrink-0 items-center rounded-[4px] border border-sky-500/35 bg-sky-500/15 px-1 py-0.5 text-[10px] font-semibold leading-none text-sky-500">
                SYNC
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          className="shrink-0 self-center rounded p-1 text-muted-foreground opacity-55 hover:bg-background hover:text-foreground group-hover:opacity-100 cursor-pointer"
          title={entry.hidden ? "在视频中显示" : "在视频中隐藏此曲"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleHidden(entry);
          }}
        >
          {entry.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </div>
    );
  },
  (prev, next) =>
    prev.rowIndex === next.rowIndex &&
    prev.itemId === next.itemId &&
    prev.entryKeyStr === next.entryKeyStr &&
    prev.coverUrl === next.coverUrl &&
    prev.isSelected === next.isSelected &&
    prev.isDraggingThis === next.isDraggingThis &&
    prev.dropPos === next.dropPos &&
    prev.entry.rank === next.entry.rank &&
    prev.entry.hidden === next.entry.hidden &&
    prev.entry.title === next.entry.title &&
    prev.entry.rating === next.entry.rating &&
    prev.entry.achievement === next.entry.achievement &&
    prev.entry.detailLevel === next.entry.detailLevel &&
    prev.entry.fc === next.entry.fc &&
    prev.entry.fs === next.entry.fs,
);

export interface TimelineSidebarProps {
  adapter: StudioAdapter;
  timelineItems: EditorTimelineItem[];
  activeSongKey: string | null;
  selectedSlideId: string | null;
  onSelectSong: (key: string) => void;
  onSelectSlide: (slideId: string) => void;
  onAddTextSlide: () => void;
  onDeleteSlide: (slideId: string) => void;
  onToggleHidden: (entry: B50Entry) => void;
  onReorderTimeline: (srcItemId: string, dstItemId: string, pos: "before" | "after") => void;
  scrollActiveIntoViewOnMount?: boolean;
}

export const TimelineSidebar = React.memo(function TimelineSidebar({
  adapter,
  timelineItems = [],
  activeSongKey,
  selectedSlideId,
  onSelectSong,
  onSelectSlide,
  onAddTextSlide,
  onDeleteSlide,
  onToggleHidden,
  onReorderTimeline,
  scrollActiveIntoViewOnMount = false,
}: TimelineSidebarProps) {
  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  const [dragOverState, setDragOverState] = React.useState<{
    id: string;
    position: "before" | "after";
  } | null>(null);
  const draggingIdRef = React.useRef<string | null>(null);
  draggingIdRef.current = draggingId;
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const lastTouchDragEndMsRef = React.useRef(0);
  const autoScrollRafRef = React.useRef<number>(0);
  const touchDragRef = React.useRef<{
    pointerId: number;
    srcItemId: string;
    lastClientY: number;
    targetId: string | null;
    targetPos: "before" | "after";
  } | null>(null);

  const stopAutoScroll = React.useCallback(() => {
    if (autoScrollRafRef.current) {
      window.cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = 0;
    }
  }, []);

  React.useEffect(() => {
    return () => stopAutoScroll();
  }, [stopAutoScroll]);

  React.useEffect(() => {
    if (!scrollActiveIntoViewOnMount) return;
    const rafId = window.requestAnimationFrame(() => {
      const activeEl = listRef.current?.querySelector<HTMLElement>('[data-timeline-active="true"]');
      if (activeEl) {
        activeEl.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [scrollActiveIntoViewOnMount]);

  const updateTouchDropTarget = React.useCallback((clientY: number) => {
    const drag = touchDragRef.current;
    const container = listRef.current;
    if (!drag || !container) return;

    const rows = container.querySelectorAll<HTMLElement>("[data-timeline-row-index]");
    if (rows.length === 0) return;

    let chosenId: string | null = null;
    let chosenPos: "before" | "after" = "after";

    const firstRect = rows[0].getBoundingClientRect();
    const lastRect = rows[rows.length - 1].getBoundingClientRect();

    if (clientY <= firstRect.top) {
      chosenId = rows[0].dataset.timelineId ?? null;
      chosenPos = "before";
    } else if (clientY >= lastRect.bottom) {
      chosenId = rows[rows.length - 1].dataset.timelineId ?? null;
      chosenPos = "after";
    } else {
      let closestDist = Infinity;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rect = row.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (clientY >= rect.top && clientY <= rect.bottom) {
          chosenId = row.dataset.timelineId ?? null;
          chosenPos = clientY < midY ? "before" : "after";
          break;
        }
        const dist = Math.abs(clientY - midY);
        if (dist < closestDist) {
          closestDist = dist;
          chosenId = row.dataset.timelineId ?? null;
          chosenPos = clientY < midY ? "before" : "after";
        }
      }
    }

    if (!chosenId || chosenId === drag.srcItemId) {
      drag.targetId = null;
      setDragOverState(null);
      return;
    }

    drag.targetId = chosenId;
    drag.targetPos = chosenPos;
    setDragOverState((prev) =>
      prev && prev.id === chosenId && prev.position === chosenPos
        ? prev
        : { id: chosenId, position: chosenPos },
    );
  }, []);

  const runAutoScrollLoop = React.useCallback(() => {
    const drag = touchDragRef.current;
    const container = listRef.current;
    if (!drag || !container) {
      autoScrollRafRef.current = 0;
      return;
    }

    const rect = container.getBoundingClientRect();
    const edgeThreshold = 56;
    let scrollDelta = 0;
    if (drag.lastClientY < rect.top + edgeThreshold) {
      const ratio = Math.min(1, (rect.top + edgeThreshold - drag.lastClientY) / edgeThreshold);
      scrollDelta = -Math.max(4, Math.round(ratio * 14));
    } else if (drag.lastClientY > rect.bottom - edgeThreshold) {
      const ratio = Math.min(1, (drag.lastClientY - (rect.bottom - edgeThreshold)) / edgeThreshold);
      scrollDelta = Math.max(4, Math.round(ratio * 14));
    }

    if (scrollDelta !== 0) {
      const prevTop = container.scrollTop;
      container.scrollTop += scrollDelta;
      if (container.scrollTop !== prevTop) {
        updateTouchDropTarget(drag.lastClientY);
      }
    }

    autoScrollRafRef.current = window.requestAnimationFrame(runAutoScrollLoop);
  }, [updateTouchDropTarget]);

  const handleTouchHandlePointerDown = React.useCallback(
    (itemId: string, e: React.PointerEvent<HTMLSpanElement>) => {
      if (e.pointerType === "mouse") return;
      e.stopPropagation();
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events without active pointer capture
      }
      touchDragRef.current = {
        pointerId: e.pointerId,
        srcItemId: itemId,
        lastClientY: e.clientY,
        targetId: null,
        targetPos: "after",
      };
      setDraggingId(itemId);
      setDragOverState(null);
      stopAutoScroll();
      autoScrollRafRef.current = window.requestAnimationFrame(runAutoScrollLoop);
    },
    [stopAutoScroll, runAutoScrollLoop],
  );

  const handleTouchHandlePointerMove = React.useCallback(
    (e: React.PointerEvent<HTMLSpanElement>) => {
      const drag = touchDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      e.preventDefault();
      drag.lastClientY = e.clientY;
      updateTouchDropTarget(e.clientY);
    },
    [updateTouchDropTarget],
  );

  const finishTouchDrag = React.useCallback(
    (e: React.PointerEvent<HTMLSpanElement>, commit: boolean) => {
      const drag = touchDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      stopAutoScroll();
      touchDragRef.current = null;
      lastTouchDragEndMsRef.current = performance.now();

      if (commit && drag.targetId && drag.targetId !== drag.srcItemId) {
        onReorderTimeline(drag.srcItemId, drag.targetId, drag.targetPos);
      }
      setDraggingId(null);
      setDragOverState(null);
    },
    [onReorderTimeline, stopAutoScroll],
  );

  const handleTouchHandlePointerUp = React.useCallback(
    (e: React.PointerEvent<HTMLSpanElement>) => finishTouchDrag(e, true),
    [finishTouchDrag],
  );

  const handleTouchHandlePointerCancel = React.useCallback(
    (e: React.PointerEvent<HTMLSpanElement>) => finishTouchDrag(e, false),
    [finishTouchDrag],
  );

  const wasRecentlyTouchDragged = React.useCallback(
    () => performance.now() - lastTouchDragEndMsRef.current < 250,
    [],
  );

  const handleDragStartRow = React.useCallback((itemId: string) => {
    setDraggingId(itemId);
  }, []);

  const handleDragOverRow = React.useCallback((itemId: string, pos: "before" | "after") => {
    setDragOverState((prev) =>
      prev && prev.id === itemId && prev.position === pos ? prev : { id: itemId, position: pos },
    );
  }, []);

  const handleDragLeaveRow = React.useCallback((itemId: string) => {
    setDragOverState((prev) => (prev && prev.id === itemId ? null : prev));
  }, []);

  const handleDropRow = React.useCallback(
    (srcIdFromTransfer: string, dstId: string, pos: "before" | "after") => {
      const srcId = draggingIdRef.current || srcIdFromTransfer;
      if (srcId && srcId !== dstId) {
        onReorderTimeline(srcId, dstId, pos);
      }
      setDraggingId(null);
      setDragOverState(null);
    },
    [onReorderTimeline],
  );

  const handleDragEndRow = React.useCallback(() => {
    setDraggingId(null);
    setDragOverState(null);
  }, []);

  return (
    <div className="flex h-full flex-col min-h-0">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <ListMusic className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">播放列表</span>
        </div>
        <button
          type="button"
          data-testid="timeline-add-slide-btn"
          onClick={onAddTextSlide}
          className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-accent transition-colors cursor-pointer shrink-0"
          title="在当前位置后插入一页文字卡片（可拖拽到任意位置）"
        >
          <Plus className="h-3 w-3" />
          文字页
        </button>
      </div>

      <div
        ref={listRef}
        className="flex-1 overflow-x-hidden overflow-y-auto p-2.5 space-y-1.5"
        data-testid="unified-timeline-list"
      >
        {timelineItems.map((item, rowIndex) => {
          if (item.kind === "song") {
            return (
              <TimelineSongRow
                key={item.itemId}
                rowIndex={rowIndex}
                itemId={item.itemId}
                entry={item.entry}
                entryKeyStr={item.entryKeyStr}
                coverUrl={adapter.getCoverUrl(item.entry.lxnsMusicId, {
                  musicId: item.entry.musicId,
                  size: "thumb",
                })}
                isSelected={!selectedSlideId && activeSongKey === item.entryKeyStr}
                isDraggingThis={draggingId === item.itemId}
                dropPos={dragOverState?.id === item.itemId ? dragOverState.position : null}
                onSelect={onSelectSong}
                onToggleHidden={onToggleHidden}
                onDragStartRow={handleDragStartRow}
                onDragOverRow={handleDragOverRow}
                onDragLeaveRow={handleDragLeaveRow}
                onDropRow={handleDropRow}
                onDragEndRow={handleDragEndRow}
                onTouchHandlePointerDown={handleTouchHandlePointerDown}
                onTouchHandlePointerMove={handleTouchHandlePointerMove}
                onTouchHandlePointerUp={handleTouchHandlePointerUp}
                onTouchHandlePointerCancel={handleTouchHandlePointerCancel}
                wasRecentlyTouchDragged={wasRecentlyTouchDragged}
              />
            );
          }

          const isSelected = selectedSlideId === item.slideId;
          const isDraggingThis = draggingId === item.itemId;
          const dropPos = dragOverState?.id === item.itemId ? dragOverState.position : null;
          const labelText = getSlidePreviewTitle(item.slide);

          return (
            <div
              key={item.itemId}
              draggable
              role="button"
              tabIndex={0}
              data-testid={`timeline-slide-${item.slideId}`}
              data-timeline-id={item.itemId}
              data-timeline-row-index={rowIndex}
              data-timeline-active={isSelected ? "true" : undefined}
              data-slide-id={item.slideId}
              onDragStart={(e) => {
                handleDragStartRow(item.itemId);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", item.itemId);
              }}
              onDragOver={(e) => {
                if (isDraggingThis) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                const rect = e.currentTarget.getBoundingClientRect();
                const pos: "before" | "after" =
                  e.clientY - rect.top < rect.height / 2 ? "before" : "after";
                handleDragOverRow(item.itemId, pos);
              }}
              onDragLeave={() => handleDragLeaveRow(item.itemId)}
              onDrop={(e) => {
                e.preventDefault();
                const srcId = e.dataTransfer.getData("text/plain");
                const rect = e.currentTarget.getBoundingClientRect();
                const pos: "before" | "after" =
                  dropPos ?? (e.clientY - rect.top < rect.height / 2 ? "before" : "after");
                handleDropRow(srcId, item.itemId, pos);
              }}
              onDragEnd={handleDragEndRow}
              onClick={() => {
                if (wasRecentlyTouchDragged()) return;
                onSelectSlide(item.slideId);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") onSelectSlide(item.slideId);
              }}
              className={`group relative w-full text-left flex items-center gap-2 rounded-xl border px-2 py-2.5 transition-colors cursor-pointer select-none ${
                isSelected
                  ? "border-[var(--border-strong)] bg-accent shadow-xs"
                  : "border-border/50 bg-secondary/40 hover:border-border hover:bg-secondary"
              } ${isDraggingThis ? "opacity-55 ring-2 ring-sky-500/70 scale-[0.99]" : ""}`}
            >
              {dropPos === "before" && (
                <div className="pointer-events-none absolute -top-1 left-2 right-2 h-0.5 rounded-full bg-sky-500 shadow-[0_0_6px_rgba(14,165,233,0.8)]" />
              )}
              {dropPos === "after" && (
                <div className="pointer-events-none absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-sky-500 shadow-[0_0_6px_rgba(14,165,233,0.8)]" />
              )}
              <span
                data-testid="timeline-drag-handle"
                onPointerDown={(e) => handleTouchHandlePointerDown(item.itemId, e)}
                onPointerMove={handleTouchHandlePointerMove}
                onPointerUp={handleTouchHandlePointerUp}
                onPointerCancel={handleTouchHandlePointerCancel}
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 flex h-10 w-8 -ml-1.5 items-center justify-center rounded-lg text-muted-foreground/55 group-hover:text-muted-foreground active:text-foreground cursor-grab active:cursor-grabbing touch-none"
                title="拖拽移动到时间线任意位置"
                aria-label="拖拽移动到时间线任意位置"
              >
                <GripVertical className="h-4 w-4" />
              </span>
              <span className="inline-flex shrink-0 items-center rounded-[4px] border border-zinc-200/90 bg-white px-1.5 py-0.5 text-[10.5px] font-semibold leading-none text-zinc-700 shadow-[0_1px_1px_rgba(0,0,0,0.03)] dark:border-zinc-700 dark:bg-zinc-800/90 dark:text-zinc-200">
                文字页
              </span>
              <span className="truncate flex-1 min-w-0 text-[13px] font-semibold text-foreground">
                {labelText}
              </span>
              <button
                type="button"
                className="shrink-0 self-center rounded p-1 text-muted-foreground opacity-55 hover:bg-background hover:text-foreground group-hover:opacity-100 cursor-pointer"
                title="删除此文字页"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSlide(item.slideId);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
});
