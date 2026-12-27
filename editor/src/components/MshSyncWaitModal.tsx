import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ExternalLink, Loader2, RefreshCw, Upload } from "lucide-react";
import type { B50Data } from "@shared-types";
import { fetchMshOAuthB50, hasB50Songs, type MshOAuthIntent } from "../importers";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

const MSH_HOME_URL = "https://maiscorehub.bakapiano.com/";
const AUTO_POLL_INTERVAL_MS = 4000;
const AUTO_POLL_MAX_ATTEMPTS = 12;

export interface PendingMshSyncState {
  accessToken: string;
  intent: MshOAuthIntent;
  userName: string;
  sessionToken: string;
  initialSyncStatus?: "syncing" | "idle" | "never_synced";
  /** Dev-only local preview mode (`?previewEmptySync=1`) */
  devSimulateEmpty?: boolean;
}

export function MshSyncWaitModal({
  pending,
  onResolved,
  onReauthorize,
  onOpenImport,
  onUseSampleData,
  onClose,
}: {
  pending: PendingMshSyncState;
  onResolved: (data: B50Data, label: string) => void;
  onReauthorize: () => void;
  onOpenImport: () => void;
  onUseSampleData: () => void;
  onClose: () => void;
}) {
  const startInEmptyState = pending.initialSyncStatus === "never_synced";
  const maxAttempts = pending.devSimulateEmpty ? 3 : AUTO_POLL_MAX_ATTEMPTS;
  const pollIntervalMs = pending.devSimulateEmpty ? 2000 : AUTO_POLL_INTERVAL_MS;

  const [phase, setPhase] = useState<"polling" | "empty" | "expired">(
    startInEmptyState ? "empty" : "polling",
  );
  const [attempt, setAttempt] = useState(startInEmptyState ? 0 : 1);
  const [checking, setChecking] = useState(false);
  const [visitedMainSite, setVisitedMainSite] = useState(false);
  const [statusError, setStatusError] = useState("");
  const baseUrl = import.meta.env.BASE_URL;

  const mountedRef = useRef(true);
  const checkingRef = useRef(false);
  const resolvedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runCheck = useCallback(
    async (opts?: { manual?: boolean; nextAttempt?: number }) => {
      if (checkingRef.current || resolvedRef.current) return;
      checkingRef.current = true;
      setChecking(true);
      setStatusError("");

      try {
        if (pending.devSimulateEmpty) {
          await new Promise((r) => window.setTimeout(r, 450));
          if (!mountedRef.current || resolvedRef.current) return;
          const currentAttempt = opts?.nextAttempt ?? attempt;
          if (opts?.manual) {
            setStatusError("本地预览模式：模拟主站暂未获取到 B50 成绩");
            setPhase("empty");
          } else if (currentAttempt >= maxAttempts) {
            setPhase("empty");
          }
          return;
        }

        const result = await fetchMshOAuthB50(pending.accessToken);
        if (!mountedRef.current || resolvedRef.current) return;

        if (hasB50Songs(result.data)) {
          resolvedRef.current = true;
          onResolved(result.data, result.label);
          return;
        }

        if (result.syncStatus === "never_synced") {
          setPhase("empty");
          return;
        }

        const currentAttempt = opts?.nextAttempt ?? attempt;
        if (opts?.manual) {
          setStatusError("主站暂时还没有获取到你的 B50 成绩，请稍后再试或前往主站确认更新状态");
        } else if (currentAttempt >= maxAttempts) {
          setPhase("empty");
        }
      } catch (err) {
        if (!mountedRef.current || resolvedRef.current) return;
        const status = (err as Error & { status?: number }).status;
        if (status === 401 || status === 403) {
          setPhase("expired");
          setStatusError("本次授权令牌已过期，请点击下方重新授权以拉取最新 B50");
          return;
        }
        if (opts?.manual) {
          setStatusError((err as Error).message || "拉取 B50 失败，请稍后重试");
        } else if ((opts?.nextAttempt ?? attempt) >= maxAttempts) {
          setPhase("empty");
        }
      } finally {
        checkingRef.current = false;
        if (mountedRef.current) {
          setChecking(false);
        }
      }
    },
    [attempt, maxAttempts, onResolved, pending.accessToken, pending.devSimulateEmpty],
  );

  // Auto-poll while in polling phase
  useEffect(() => {
    if (phase !== "polling") return;
    if (attempt > maxAttempts) {
      setPhase("empty");
      return;
    }

    const timer = window.setTimeout(() => {
      if (!mountedRef.current || resolvedRef.current) return;
      const next = attempt + 1;
      void runCheck({ nextAttempt: attempt }).then(() => {
        if (!mountedRef.current || resolvedRef.current) return;
        if (next <= maxAttempts) {
          setAttempt(next);
        } else {
          setPhase((prev) => (prev === "polling" ? "empty" : prev));
        }
      });
    }, pollIntervalMs);

    return () => window.clearTimeout(timer);
  }, [attempt, maxAttempts, phase, pollIntervalMs, runCheck]);

  const progressPct = Math.min(100, Math.round((attempt / maxAttempts) * 100));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[440px]" data-testid="msh-sync-wait-modal">
        <DialogHeader>
          <div className="flex items-center gap-3 pr-6">
            <img
              src={`${baseUrl}favicon.webp`}
              alt="maimai score hub"
              className="h-9 w-9 shrink-0 rounded-lg border border-border/70 object-cover"
            />
            <div className="min-w-0 space-y-0.5">
              <DialogTitle>
                {phase === "polling"
                  ? "正在等待主站同步 B50"
                  : phase === "expired"
                    ? "授权已过期，请重新拉取"
                    : "主站暂未查到 B50 成绩"}
              </DialogTitle>
              <DialogDescription className="truncate">
                已登录账号：{pending.userName}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3.5 px-5 py-4">
          {phase === "polling" ? (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-sky-500" />
                <div className="space-y-1 text-xs leading-relaxed text-foreground">
                  <div className="font-medium">
                    主站正在首次同步你的舞萌成绩，通常需要 10 到 30 秒，获取到后会自动进入编辑器。
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    正在自动检查（第 {Math.min(attempt, maxAttempts)} / {maxAttempts} 次）
                  </div>
                </div>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-background/70">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1.5 px-2.5 text-xs"
                  disabled={checking}
                  onClick={() => void runCheck({ manual: true })}
                >
                  <RefreshCw className={`h-3 w-3 ${checking ? "animate-spin" : ""}`} />
                  <span>{checking ? "检查中..." : "立即检查"}</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-foreground">
              {phase === "expired"
                ? "本次授权令牌已过期。若主站已完成成绩更新，点击下方按钮即可重新拉取 B50。"
                : "主站当前还没有查到你的 B50 曲目。如果你是刚注册的新账号，可能自动更新仍在进行中，或尚未在主站完成首次成绩上传。"}
            </div>
          )}

          {statusError && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400">
              {statusError}
            </div>
          )}

          {/* Primary recovery actions */}
          <div className="space-y-2">
            {phase === "expired" ? (
              <Button
                type="button"
                className="h-10 w-full gap-2 text-xs font-semibold"
                onClick={onReauthorize}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>重新授权并拉取 B50</span>
              </Button>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <a
                  href={MSH_HOME_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setVisitedMainSite(true)}
                  className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                    visitedMainSite
                      ? "border border-border bg-secondary/60 text-foreground hover:bg-secondary"
                      : "bg-primary text-primary-foreground hover:opacity-90"
                  }`}
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span>前往主站更新成绩</span>
                </a>
                <button
                  type="button"
                  disabled={checking}
                  data-testid="msh-sync-retry-btn"
                  onClick={() => void runCheck({ manual: true })}
                  className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                    visitedMainSite
                      ? "bg-primary text-primary-foreground hover:opacity-90"
                      : "border border-border bg-secondary/60 text-foreground hover:border-foreground/40 hover:bg-secondary"
                  }`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${checking ? "animate-spin" : ""}`} />
                  <span>{checking ? "拉取中..." : visitedMainSite ? "更新好了，拉取 B50" : "重新拉取 B50"}</span>
                </button>
              </div>
            )}

            <div className="flex items-center gap-2.5 py-0.5">
              <div className="h-px flex-1 bg-border" />
              <span className="text-[11px] font-medium text-muted-foreground">或先使用其他方式</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <button
              type="button"
              onClick={onOpenImport}
              className="flex h-10 w-full items-center justify-between rounded-xl border border-border bg-secondary/45 px-3.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/40 hover:bg-secondary cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Upload className="h-3.5 w-3.5 text-muted-foreground" />
                <span>上传本地 b50.json 导入</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
            </button>

            <button
              type="button"
              data-testid="msh-sync-use-sample-btn"
              onClick={onUseSampleData}
              className="flex h-10 w-full items-center justify-between rounded-xl border border-border bg-background/60 px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/40 hover:bg-secondary/50 hover:text-foreground cursor-pointer"
            >
              <span>先用示例数据体验编辑器（不覆盖云端草稿）</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
