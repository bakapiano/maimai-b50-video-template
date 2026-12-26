import { useState } from "react";
import { ArrowRight, Cloud, LogIn, Upload } from "lucide-react";
import type { B50Data } from "@shared-types";
import type { StudioAdapter } from "../adapter";
import { normalizeB50Json, startMshOAuthLogin } from "../importers";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

export function ImportModal({
  adapter: _adapter,
  isOnboarding = false,
  onUseSampleData,
  onClose,
  onImported,
}: {
  adapter: StudioAdapter;
  isOnboarding?: boolean;
  onUseSampleData?: () => void;
  onClose: () => void;
  onImported: (data: B50Data, label: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState("");
  const baseUrl = import.meta.env.BASE_URL;

  const handleStartMshOAuth = async () => {
    setLoading(true);
    setError("");
    setStatusMessage("");
    try {
      const mode = await startMshOAuthLogin(isOnboarding ? "login" : "import");
      if (mode === "external") {
        setLoading(false);
        setStatusMessage("已在默认浏览器中打开授权页面，完成登录后将自动同步回桌面端。");
      }
    } catch (err) {
      setError((err as Error).message || String(err));
      setLoading(false);
    }
  };

  const handleJsonFile = async (file: File) => {
    setLoading(true);
    setError("");
    try {
      const text = await file.text();
      const normalized = normalizeB50Json(JSON.parse(text));
      onImported(normalized, file.name);
      onClose();
    } catch (err) {
      setError((err as Error).message || String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[440px]" data-testid={isOnboarding ? "onboarding-import-modal" : "import-modal"}>
        <DialogHeader>
          <div className="space-y-1 pr-6">
            <DialogTitle>{isOnboarding ? "欢迎使用 B50 Studio" : "导入数据"}</DialogTitle>
            {isOnboarding && (
              <DialogDescription>
                登录同步 B50 成绩与云端草稿，或离线开始体验
              </DialogDescription>
            )}
          </div>
        </DialogHeader>

        <div className="space-y-2.5 px-5 py-4">
          {error && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-500 dark:text-red-400">
              {error}
            </div>
          )}

          {isOnboarding ? (
            <>
              {/* Unified Primary Login Card: maimai score hub */}
              <button
                type="button"
                data-testid="msh-oauth-import-btn"
                disabled={loading}
                onClick={handleStartMshOAuth}
                className="group w-full rounded-xl border border-foreground/20 bg-secondary/70 p-3.5 text-left transition-colors hover:border-foreground/50 hover:bg-secondary cursor-pointer disabled:opacity-60"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={`${baseUrl}favicon.webp`}
                      alt="maimai score hub"
                      data-testid="prober-icon-msh"
                      className="h-10 w-10 shrink-0 rounded-lg border border-border/70 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-foreground">
                          使用 maimai score hub 登录
                        </span>
                        <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                          自动保存进度
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Cloud className="h-3 w-3 shrink-0" />
                        <span className="truncate">自动导入 B50，跨设备同步草稿与云端渲染</span>
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity group-hover:opacity-90">
                    <LogIn className="h-3.5 w-3.5" />
                    <span>{loading ? "跳转中..." : "登录"}</span>
                  </span>
                </div>
              </button>

              {/* Divider */}
              <div className="flex items-center gap-2.5 py-0.5">
                <div className="h-px flex-1 bg-border" />
                <span className="text-[11px] font-medium text-muted-foreground">或离线使用</span>
                <div className="h-px flex-1 bg-border" />
              </div>

              {/* Offline Actions: Local JSON + Demo Data */}
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={loading}
                  data-testid="onboarding-use-sample-btn"
                  onClick={() => (onUseSampleData ?? onClose)()}
                  className="flex h-10 w-full items-center justify-between rounded-xl border border-border bg-secondary/45 px-3.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/40 hover:bg-secondary cursor-pointer disabled:opacity-60"
                >
                  <span>离线使用（先用示例数据体验）</span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </button>

                <label
                  data-testid="import-local-json-btn"
                  className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background/60 px-3 text-xs font-medium text-muted-foreground hover:border-foreground/40 hover:bg-secondary/50 hover:text-foreground transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>离线上传 b50.json</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    disabled={loading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (file) void handleJsonFile(file);
                    }}
                  />
                </label>
              </div>
            </>
          ) : (
            <>
              {/* Card 1: maimai score hub (Active OAuth 2.0 PKCE) */}
              <button
                type="button"
                data-testid="msh-oauth-import-btn"
                disabled={loading}
                onClick={handleStartMshOAuth}
                className="group flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-secondary/55 px-3.5 py-3 text-left transition-colors hover:border-foreground/50 hover:bg-secondary cursor-pointer disabled:opacity-60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={`${baseUrl}favicon.webp`}
                    alt="maimai score hub"
                    data-testid="prober-icon-msh"
                    className="h-9 w-9 shrink-0 rounded-lg border border-border/70 object-cover"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="truncate text-sm font-semibold text-foreground">
                      maimai score hub
                    </span>
                    <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      自动保存进度
                    </span>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity group-hover:opacity-90">
                  <LogIn className="h-3.5 w-3.5" />
                  <span>{loading ? "跳转中..." : "登录网站"}</span>
                </span>
              </button>

              {/* Card 2: 水鱼查分器 (Coming Soon) */}
              <button
                type="button"
                disabled
                data-testid="prober-card-diving-fish"
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-secondary/25 px-3.5 py-3 text-left opacity-60 cursor-not-allowed"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={`${baseUrl}icons/diving-fish.ico`}
                    alt="水鱼查分器"
                    data-testid="prober-icon-diving-fish"
                    className="h-9 w-9 shrink-0 rounded-lg border border-border/60 bg-background p-1 object-contain"
                  />
                  <span className="truncate text-sm font-semibold text-foreground">水鱼查分器</span>
                </div>
                <span className="shrink-0 rounded-[4px] border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  Coming Soon
                </span>
              </button>

              {/* Card 3: 落雪查分器 (Coming Soon) */}
              <button
                type="button"
                disabled
                data-testid="prober-card-lxns"
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-secondary/25 px-3.5 py-3 text-left opacity-60 cursor-not-allowed"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={`${baseUrl}icons/lxns.webp`}
                    alt="落雪查分器"
                    data-testid="prober-icon-lxns"
                    className="h-9 w-9 shrink-0 rounded-lg border border-border/60 bg-background p-1 object-contain"
                  />
                  <span className="truncate text-sm font-semibold text-foreground">落雪查分器</span>
                </div>
                <span className="shrink-0 rounded-[4px] border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  Coming Soon
                </span>
              </button>

              {/* Bottom Local File Option */}
              <div className="pt-1.5">
                <label
                  data-testid="import-local-json-btn"
                  className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background/60 px-3 text-xs font-medium text-muted-foreground hover:border-foreground/40 hover:bg-secondary/50 hover:text-foreground transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>上传 b50.json</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    disabled={loading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (file) void handleJsonFile(file);
                    }}
                  />
                </label>
              </div>
            </>
          )}

          {statusMessage && (
            <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300">
              {statusMessage}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
