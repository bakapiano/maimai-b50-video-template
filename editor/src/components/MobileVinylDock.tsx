import * as React from "react";
import { List, Type, X } from "lucide-react";
import type { B50Entry } from "@shared-types";
import type { StudioAdapter } from "../adapter";
import {
  getJacketFallbackUrls,
  isPrimaryAssetUrl,
  markPrimaryAssetFailed,
} from "../asset-urls";
import { getSlidePreviewTitle, type EditorTimelineItem } from "../importers";
import { getDifficultyBadgeClass, TimelineSidebar } from "./TimelineSidebar";

export interface MobileVinylDockProps {
  adapter: StudioAdapter;
  timelineItems: EditorTimelineItem[];
  activeSongKey: string | null;
  selectedSlideId: string | null;
  isPlaying: boolean;
  onSelectSong: (key: string) => void;
  onSelectSlide: (slideId: string) => void;
  onAddTextSlide: () => void;
  onDeleteSlide: (slideId: string) => void;
  onToggleHidden: (entry: B50Entry) => void;
  onReorderTimeline: (srcItemId: string, dstItemId: string, pos: "before" | "after") => void;
}

type CarouselAnimState =
  | { mode: "idle" }
  | { mode: "dragging"; offsetPx: number }
  | { mode: "snapback" }
  | { mode: "settling"; direction: "prev" | "next"; targetItem: EditorTimelineItem };

const TRANSITION_MS = 220;
const TRANSITION_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const RUBBER_BAND_FACTOR = 0.22;
const RUBBER_BAND_MAX_PX = 28;

interface DockSlideCardProps {
  adapter: StudioAdapter;
  item: EditorTimelineItem | null;
  slot: "prev" | "current" | "next";
}

const DockSlideCard = React.memo(function DockSlideCard({
  adapter,
  item,
  slot,
}: DockSlideCardProps) {
  if (!item) {
    return (
      <div
        data-testid={`mobile-vinyl-slide-${slot}`}
        aria-hidden="true"
        className="w-full shrink-0 h-12"
      />
    );
  }

  const isCurrent = slot === "current";
  const tagText =
    item.kind === "song" ? `${item.entry.section.toUpperCase()} #${item.entry.rank}` : "文字页";
  const titleText =
    item.kind === "song" ? item.entry.title : getSlidePreviewTitle(item.slide);

  return (
    <div
      data-testid={`mobile-vinyl-slide-${slot}`}
      aria-hidden={!isCurrent}
      className="flex w-full shrink-0 items-center gap-2.5 pr-1"
    >
      {/* Crisp 48x48 rounded-square jacket cover or clean Type icon tile */}
      {item.kind === "song" ? (
        <div
          data-testid={isCurrent ? "mobile-dock-cover" : undefined}
          className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-border/70 bg-secondary shadow-xs"
        >
          <img
            key={item.itemId}
            src={adapter.getCoverUrl(item.entry.lxnsMusicId, {
              musicId: item.entry.musicId,
              size: "thumb",
            })}
            alt=""
            draggable={false}
            className="h-full w-full object-cover"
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
              const initialUrl = adapter.getCoverUrl(item.entry.lxnsMusicId, {
                musicId: item.entry.musicId,
                size: "thumb",
              });
              const tried = new Set((img.dataset.triedUrls || initialUrl).split("\n"));
              tried.add(currentUrl);
              const nextUrl = getJacketFallbackUrls(
                item.entry.lxnsMusicId,
                item.entry.musicId,
                { size: "thumb" },
              ).find((u) => !tried.has(u));
              if (!nextUrl) return;
              tried.add(nextUrl);
              img.dataset.triedUrls = Array.from(tried).join("\n");
              img.src = nextUrl;
            }}
          />
        </div>
      ) : (
        <div
          data-testid={isCurrent ? "mobile-dock-cover" : undefined}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-secondary text-foreground/85 shadow-xs"
        >
          <Type className="h-5 w-5" />
        </div>
      )}

      {/* Compact 2-row track metadata (Option A: count lives in right pill, zero hint text, zero middle dots) */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            data-testid={isCurrent ? "mobile-vinyl-tag" : undefined}
            className="inline-flex shrink-0 items-center rounded-[4px] border border-zinc-200/90 bg-white px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/90 dark:text-zinc-200"
          >
            {tagText}
          </span>
          <span
            data-testid={isCurrent ? "mobile-vinyl-title" : undefined}
            className="truncate text-xs font-bold text-foreground"
          >
            {titleText}
          </span>
        </div>

        {item.kind === "song" ? (
          <div className="mt-1.5 flex items-center gap-1.5 min-w-0 text-[11px] tabular-nums">
            <span
              className={`inline-flex shrink-0 items-center rounded-[4px] px-1.5 py-0.5 text-[10px] font-bold leading-none ${getDifficultyBadgeClass(
                item.entry.chartIndex,
              )}`}
            >
              {item.entry.detailLevel > 0 ? item.entry.detailLevel.toFixed(1) : item.entry.level}
            </span>
            <span className="truncate font-semibold text-foreground/85">
              {(item.entry.achievement / 10000).toFixed(4)}%
            </span>
            <span className="shrink-0 text-[10px] text-muted-foreground">
              R {item.entry.rating}
            </span>
          </div>
        ) : (
          <div className="mt-1.5 flex items-center gap-2 min-w-0 text-[11px] text-muted-foreground tabular-nums">
            <span className="truncate">
              {(item.slide.blocks ?? []).length} 个文本块
            </span>
            <span className="shrink-0">{item.slide.durationSec.toFixed(1)}s</span>
          </div>
        )}
      </div>
    </div>
  );
});

export const MobileVinylDock = React.memo(function MobileVinylDock({
  adapter,
  timelineItems = [],
  activeSongKey,
  selectedSlideId,
  isPlaying: _isPlaying,
  onSelectSong,
  onSelectSlide,
  onAddTextSlide,
  onDeleteSlide,
  onToggleHidden,
  onReorderTimeline,
}: MobileVinylDockProps) {
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [anim, setAnim] = React.useState<CarouselAnimState>({ mode: "idle" });

  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const pointerRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    rawDx: number;
    axis: "x" | "y" | null;
  } | null>(null);
  const settleTimerRef = React.useRef<number | null>(null);
  const committedForAnimRef = React.useRef(false);

  const currentIdx = React.useMemo(() => {
    if (timelineItems.length === 0) return 0;
    if (selectedSlideId) {
      const idx = timelineItems.findIndex(
        (it) => it.kind === "slide" && it.slideId === selectedSlideId,
      );
      if (idx >= 0) return idx;
    }
    if (activeSongKey) {
      const idx = timelineItems.findIndex(
        (it) => it.kind === "song" && it.entryKeyStr === activeSongKey,
      );
      if (idx >= 0) return idx;
    }
    return 0;
  }, [timelineItems, selectedSlideId, activeSongKey]);

  const currentItem = timelineItems[currentIdx] ?? null;
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx < timelineItems.length - 1;
  const prevItem = hasPrev ? timelineItems[currentIdx - 1] ?? null : null;
  const nextItem = hasNext ? timelineItems[currentIdx + 1] ?? null : null;

  const clearSettleTimer = React.useCallback(() => {
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => {
      clearSettleTimer();
    };
  }, [clearSettleTimer]);

  // Reset track to center slot (-100%) before paint whenever active item changes,
  // eliminating any flicker between slide animation end and parent selection update.
  React.useLayoutEffect(() => {
    clearSettleTimer();
    committedForAnimRef.current = false;
    setAnim({ mode: "idle" });
  }, [currentItem?.itemId, clearSettleTimer]);

  const activateItem = React.useCallback(
    (item: EditorTimelineItem | null | undefined) => {
      if (!item) return;
      if (item.kind === "song") {
        onSelectSong(item.entryKeyStr);
      } else {
        onSelectSlide(item.slideId);
      }
    },
    [onSelectSong, onSelectSlide],
  );

  const commitSettlingTarget = React.useCallback(
    (targetItem: EditorTimelineItem) => {
      if (committedForAnimRef.current) return;
      committedForAnimRef.current = true;
      clearSettleTimer();
      activateItem(targetItem);
    },
    [activateItem, clearSettleTimer],
  );

  const handleTrackTransitionEnd = React.useCallback(
    (e: React.TransitionEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget || e.propertyName !== "transform") return;
      if (anim.mode === "settling") {
        commitSettlingTarget(anim.targetItem);
      } else if (anim.mode === "snapback") {
        clearSettleTimer();
        setAnim({ mode: "idle" });
      }
    },
    [anim, commitSettlingTarget, clearSettleTimer],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (anim.mode === "settling") return;
    clearSettleTimer();
    pointerRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      rawDx: 0,
      axis: null,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;

    if (state.axis === null) {
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        state.axis = "x";
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      } else {
        state.axis = "y";
        return;
      }
    }

    if (state.axis !== "x") return;

    state.rawDx = dx;
    const viewportWidth = viewportRef.current?.getBoundingClientRect().width || 240;

    // Apply soft iOS rubber-band damping at strict boundaries (no looping!)
    let offsetPx = dx;
    if (dx > 0 && !hasPrev) {
      offsetPx = Math.min(RUBBER_BAND_MAX_PX, dx * RUBBER_BAND_FACTOR);
    } else if (dx < 0 && !hasNext) {
      offsetPx = Math.max(-RUBBER_BAND_MAX_PX, dx * RUBBER_BAND_FACTOR);
    } else {
      offsetPx = Math.max(-viewportWidth, Math.min(viewportWidth, dx));
    }

    setAnim({ mode: "dragging", offsetPx });
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    pointerRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (state.axis !== "x") return;

    const viewportWidth = viewportRef.current?.getBoundingClientRect().width || 240;
    const threshold = Math.min(48, Math.max(32, viewportWidth * 0.25));
    const dx = state.rawDx;

    if (dx < -threshold && hasNext && nextItem) {
      committedForAnimRef.current = false;
      setAnim({ mode: "settling", direction: "next", targetItem: nextItem });
      clearSettleTimer();
      settleTimerRef.current = window.setTimeout(() => {
        commitSettlingTarget(nextItem);
      }, TRANSITION_MS + 40);
      return;
    }

    if (dx > threshold && hasPrev && prevItem) {
      committedForAnimRef.current = false;
      setAnim({ mode: "settling", direction: "prev", targetItem: prevItem });
      clearSettleTimer();
      settleTimerRef.current = window.setTimeout(() => {
        commitSettlingTarget(prevItem);
      }, TRANSITION_MS + 40);
      return;
    }

    // Cancel or boundary bounce -> snap smoothly back to 0px
    setAnim({ mode: "snapback" });
    clearSettleTimer();
    settleTimerRef.current = window.setTimeout(() => {
      setAnim({ mode: "idle" });
    }, TRANSITION_MS + 40);
  };

  const handleDrawerSelectSong = React.useCallback(
    (key: string) => {
      onSelectSong(key);
      setDrawerOpen(false);
    },
    [onSelectSong],
  );

  const handleDrawerSelectSlide = React.useCallback(
    (slideId: string) => {
      onSelectSlide(slideId);
      setDrawerOpen(false);
    },
    [onSelectSlide],
  );

  const handleDrawerAddSlide = React.useCallback(() => {
    onAddTextSlide();
    setDrawerOpen(false);
  }, [onAddTextSlide]);

  if (!currentItem) return null;

  let trackTransform = "translate3d(-100%, 0, 0)";
  let trackTransition = "none";

  if (anim.mode === "dragging") {
    trackTransform = `translate3d(calc(-100% + ${anim.offsetPx}px), 0, 0)`;
    trackTransition = "none";
  } else if (anim.mode === "snapback") {
    trackTransform = "translate3d(-100%, 0, 0)";
    trackTransition = `transform ${TRANSITION_MS}ms ${TRANSITION_EASING}`;
  } else if (anim.mode === "settling") {
    trackTransform =
      anim.direction === "next"
        ? "translate3d(-200%, 0, 0)"
        : "translate3d(0%, 0, 0)";
    trackTransition = `transform ${TRANSITION_MS}ms ${TRANSITION_EASING}`;
  }

  return (
    <>
      {/* Mobile Bottom Mini-Player Sliding Carousel Dock (Option A: Progress Pill) */}
      <div className="shrink-0 border-t border-border bg-background/95 backdrop-blur-sm px-2.5 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <div
          data-testid="mobile-vinyl-dock"
          data-tour="mobile-playlist"
          className="flex items-center gap-2 rounded-xl border border-border bg-card px-2 py-2 shadow-md"
        >
          {/* Live Peeking Horizontal Carousel Viewport */}
          <div
            ref={viewportRef}
            data-testid="mobile-vinyl-swipe-viewport"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishSwipe}
            onPointerCancel={finishSwipe}
            className="min-w-0 flex-1 overflow-hidden select-none touch-pan-y cursor-grab active:cursor-grabbing"
          >
            <div
              data-testid="mobile-vinyl-track"
              onTransitionEnd={handleTrackTransitionEnd}
              style={{
                transform: trackTransform,
                transition: trackTransition,
              }}
              className="flex w-full will-change-transform"
            >
              <DockSlideCard adapter={adapter} item={prevItem} slot="prev" />
              <DockSlideCard adapter={adapter} item={currentItem} slot="current" />
              <DockSlideCard adapter={adapter} item={nextItem} slot="next" />
            </div>
          </div>

          {/* Option A: Clean Progress Capsule Button (opens full playlist drawer) */}
          <button
            type="button"
            data-testid="mobile-vinyl-drawer-btn"
            onClick={() => setDrawerOpen(true)}
            className="shrink-0 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full border border-zinc-200 bg-zinc-100 text-zinc-800 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 text-xs font-semibold tabular-nums cursor-pointer transition-colors"
            title="展开全部播放列表与排序"
            aria-label="展开全部播放列表与排序"
          >
            <List className="h-3.5 w-3.5 shrink-0" />
            <span data-testid="mobile-dock-counter">
              {currentIdx + 1}/{timelineItems.length}
            </span>
          </button>
        </div>
      </div>

      {/* Slide-up Full Timeline Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/55 backdrop-blur-[1px]"
          data-testid="mobile-timeline-drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            data-testid="mobile-timeline-drawer"
            className="relative flex h-[76dvh] flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card shadow-2xl pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-3.5 py-2 shrink-0">
              <div className="mx-auto h-1 w-9 rounded-full bg-muted-foreground/30 absolute left-1/2 -translate-x-1/2 top-2" />
              <span className="text-xs font-semibold text-foreground">播放列表与排序</span>
              <button
                type="button"
                data-testid="mobile-timeline-drawer-close"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                完成
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <TimelineSidebar
                adapter={adapter}
                timelineItems={timelineItems}
                activeSongKey={activeSongKey}
                selectedSlideId={selectedSlideId}
                onSelectSong={handleDrawerSelectSong}
                onSelectSlide={handleDrawerSelectSlide}
                onAddTextSlide={handleDrawerAddSlide}
                onDeleteSlide={onDeleteSlide}
                onToggleHidden={onToggleHidden}
                onReorderTimeline={onReorderTimeline}
                scrollActiveIntoViewOnMount
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
});
