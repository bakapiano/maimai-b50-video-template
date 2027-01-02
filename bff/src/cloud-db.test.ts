import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  detectInAppBrowser,
  hashCloudSessionToken,
  resolveSessionFromToken,
  signBffJwt,
  signEdgeDownloadUrl,
  verifyBffJwt,
} from "./cloud-auth.js";
import {
  CloudDb,
  CloudDbError,
  DEFAULT_FIXED_OVERHEAD_SEC,
  DEFAULT_SEC_PER_SONG_1080P60,
  getResolutionFpsFactor,
} from "./cloud-db.js";

function createTestDb(overrides?: ConstructorParameters<typeof CloudDb>[0]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "b50-cloud-db-test-"));
  const db = new CloudDb({ dataDir: dir, ...overrides });
  return {
    db,
    cleanup: () => {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function registerOnlineWorker(db: CloudDb, workerId = "macmini-m4", now = Date.now()) {
  db.upsertWorkerHeartbeat({
    workerId,
    hostname: "bakapianos-Mac-mini.local",
    platform: "darwin",
    arch: "arm64",
    encoder: "h264_videotoolbox",
    concurrency: 2,
    status: "idle",
    currentJobId: null,
    now,
  });
}

describe("CloudDb queue, quotas, leases, download limits & EdgeScript signing", () => {
  it("rejects enqueue when no worker is online", () => {
    const { db, cleanup } = createTestDb();
    try {
      assert.throws(
        () =>
          db.enqueueJob({
            id: "cj_offline_1",
            userSub: "u1",
            userDisplayName: "Alice",
            resolution: "1080p",
            fps: 60,
            totalSteps: 52,
            snapshotPath: "/tmp/a.json",
            skinZipPath: null,
            outputFilename: "b50-alice.mp4",
          }),
        (err: unknown) => err instanceof CloudDbError && err.status === 503 && err.code === "NO_ONLINE_WORKER",
      );
    } finally {
      cleanup();
    }
  });

  it("enqueues in FIFO order, tracks queue position, and atomically claims without conflict", () => {
    const { db, cleanup } = createTestDb();
    try {
      const t0 = 1_750_000_000_000;
      registerOnlineWorker(db, "w1", t0);
      registerOnlineWorker(db, "w2", t0);

      db.enqueueJob({
        id: "cj_1",
        userSub: "u1",
        userDisplayName: "U1",
        resolution: "1080p",
        fps: 60,
        totalSteps: 10,
        snapshotPath: "/tmp/1.json",
        skinZipPath: null,
        outputFilename: "u1.mp4",
        now: t0 + 10,
      });
      db.enqueueJob({
        id: "cj_2",
        userSub: "u2",
        userDisplayName: "U2",
        resolution: "720p",
        fps: 30,
        totalSteps: 10,
        snapshotPath: "/tmp/2.json",
        skinZipPath: null,
        outputFilename: "u2.mp4",
        now: t0 + 20,
      });

      assert.equal(db.getQueuePosition("cj_1"), 1);
      assert.equal(db.getQueuePosition("cj_2"), 2);

      const claimed1 = db.claimNextQueuedJob("w1", 90_000, t0 + 30);
      assert.equal(claimed1?.id, "cj_1");
      assert.equal(claimed1?.status, "running");
      assert.equal(claimed1?.attempt, 1);
      assert.equal(db.getQueuePosition("cj_1"), null);
      assert.equal(db.getQueuePosition("cj_2"), 1);

      const claimed2 = db.claimNextQueuedJob("w2", 90_000, t0 + 40);
      assert.equal(claimed2?.id, "cj_2");

      // Third claim sees empty queue
      assert.equal(db.claimNextQueuedJob("w1", 90_000, t0 + 50), null);
    } finally {
      cleanup();
    }
  });

  it("enforces per-user 1 concurrent, 3 daily (failed/cancelled excluded), and global queue limit", () => {
    const { db, cleanup } = createTestDb({ maxGlobalQueue: 3 });
    try {
      const t0 = 1_750_000_000_000;
      registerOnlineWorker(db, "w1", t0);

      // Enqueue 1st job for u1
      db.enqueueJob({
        id: "cj_u1_1",
        userSub: "u1",
        userDisplayName: "U1",
        resolution: "1080p",
        fps: 60,
        totalSteps: 5,
        snapshotPath: "/tmp/1.json",
        skinZipPath: null,
        outputFilename: "1.mp4",
        now: t0,
      });

      // Concurrent 2nd job for u1 rejected (409)
      assert.throws(
        () =>
          db.enqueueJob({
            id: "cj_u1_dup",
            userSub: "u1",
            userDisplayName: "U1",
            resolution: "1080p",
            fps: 60,
            totalSteps: 5,
            snapshotPath: "/tmp/dup.json",
            skinZipPath: null,
            outputFilename: "dup.mp4",
            now: t0 + 1,
          }),
        (err: unknown) => err instanceof CloudDbError && err.status === 409 && err.code === "CONCURRENT_LIMIT",
      );

      // Cancel cj_u1_1 -> should NOT count toward daily 3 limit!
      const cancelled = db.cancelUserJob("cj_u1_1", "u1", t0 + 2);
      assert.equal(cancelled.status, "cancelled");
      assert.equal(db.getUserQuota("u1", t0 + 2).dailyUsed, 0);

      // Complete 3 renders for u1 (failed 4th attempt doesn't count)
      for (let i = 1; i <= 3; i++) {
        const id = `cj_u1_ok_${i}`;
        db.enqueueJob({
          id,
          userSub: "u1",
          userDisplayName: "U1",
          resolution: "1080p",
          fps: 60,
          totalSteps: 5,
          snapshotPath: `/tmp/${id}.json`,
          skinZipPath: null,
          outputFilename: `${id}.mp4`,
          now: t0 + i * 10,
        });
        db.claimNextQueuedJob("w1", 90_000, t0 + i * 10 + 1);
        db.completeJob(
          id,
          "w1",
          { outputObjectKey: `exports/b50-video/${id}.mp4`, outputSizeBytes: 1024 },
          t0 + i * 10 + 2,
        );
      }

      assert.equal(db.getUserQuota("u1", t0 + 100).dailyRemaining, 0);

      // 4th render for u1 rejected (429 DAILY_LIMIT)
      assert.throws(
        () =>
          db.enqueueJob({
            id: "cj_u1_4",
            userSub: "u1",
            userDisplayName: "U1",
            resolution: "1080p",
            fps: 60,
            totalSteps: 5,
            snapshotPath: "/tmp/4.json",
            skinZipPath: null,
            outputFilename: "4.mp4",
            now: t0 + 100,
          }),
        (err: unknown) => err instanceof CloudDbError && err.status === 429 && err.code === "DAILY_LIMIT",
      );

      // Global queue cap (3)
      for (let i = 1; i <= 3; i++) {
        db.enqueueJob({
          id: `cj_q_${i}`,
          userSub: `other_${i}`,
          userDisplayName: `O${i}`,
          resolution: "1080p",
          fps: 60,
          totalSteps: 5,
          snapshotPath: `/tmp/q${i}.json`,
          skinZipPath: null,
          outputFilename: `q${i}.mp4`,
          now: t0 + 200 + i,
        });
      }
      assert.throws(
        () =>
          db.enqueueJob({
            id: "cj_q_overflow",
            userSub: "other_4",
            userDisplayName: "O4",
            resolution: "1080p",
            fps: 60,
            totalSteps: 5,
            snapshotPath: "/tmp/q4.json",
            skinZipPath: null,
            outputFilename: "q4.mp4",
            now: t0 + 210,
          }),
        (err: unknown) => err instanceof CloudDbError && err.status === 429 && err.code === "QUEUE_FULL",
      );
    } finally {
      cleanup();
    }
  });

  it("reaps expired leases: retries once on attempt 1, fails and refunds quota on attempt 2", () => {
    const { db, cleanup } = createTestDb();
    try {
      const t0 = 1_750_000_000_000;
      registerOnlineWorker(db, "w1", t0);

      db.enqueueJob({
        id: "cj_lease",
        userSub: "u_lease",
        userDisplayName: "LeaseUser",
        resolution: "1080p",
        fps: 60,
        totalSteps: 10,
        snapshotPath: "/tmp/lease.json",
        skinZipPath: null,
        outputFilename: "lease.mp4",
        now: t0,
      });

      // Attempt 1 claimed with 30s lease
      const c1 = db.claimNextQueuedJob("w1", 30_000, t0 + 1000);
      assert.equal(c1?.attempt, 1);

      // Progress reports cancelRequested=false until user cancels
      const p1 = db.updateJobProgress(
        "cj_lease",
        "w1",
        { phase: "clips", completedSteps: 3, totalSteps: 10, currentTask: "Song 3", leaseMs: 30_000 },
        t0 + 5_000,
      );
      assert.equal(p1.cancelRequested, false);
      assert.equal(p1.job.completed_steps, 3);

      // Lease expires -> re-queued!
      const reaped1 = db.reapExpiredLeases(t0 + 40_000);
      assert.equal(reaped1.length, 1);
      assert.equal(reaped1[0].status, "queued");
      assert.equal(reaped1[0].worker_id, null);

      // Attempt 2 claimed
      const c2 = db.claimNextQueuedJob("w1", 30_000, t0 + 41_000);
      assert.equal(c2?.attempt, 2);

      // Lease expires again -> failed & daily quota refunded!
      const reaped2 = db.reapExpiredLeases(t0 + 80_000);
      assert.equal(reaped2.length, 1);
      assert.equal(reaped2[0].status, "failed");
      assert.equal(db.getUserQuota("u_lease", t0 + 80_000).dailyUsed, 0);
    } finally {
      cleanup();
    }
  });

  it("enforces 3 downloads per video and daily/monthly global egress soft cap (429)", () => {
    const { db, cleanup } = createTestDb({
      maxDownloadsPerVideo: 3,
      dailyEgressCapBytes: 500 * 1024 * 1024, // 500 MB cap for test
      monthlyEgressCapBytes: 1000 * 1024 * 1024,
    });
    try {
      const t0 = 1_750_000_000_000;
      registerOnlineWorker(db, "w1", t0);

      // Job 1: 100 MB video -> 3 downloads succeed (300 MB total), 4th fails DOWNLOAD_LIMIT
      db.enqueueJob({
        id: "cj_dl_1",
        userSub: "u_dl",
        userDisplayName: "DL",
        resolution: "1080p",
        fps: 60,
        totalSteps: 2,
        snapshotPath: "/tmp/dl1.json",
        skinZipPath: null,
        outputFilename: "dl1.mp4",
        now: t0,
      });
      db.claimNextQueuedJob("w1", 60_000, t0 + 1);
      db.completeJob(
        "cj_dl_1",
        "w1",
        {
          outputObjectKey: "exports/b50-video/cj_dl_1.mp4",
          outputSizeBytes: 100 * 1024 * 1024,
        },
        t0 + 2,
      );

      // 3 distinct IPs (or outside 30-min same-IP window) consume 3 grants (300 MB total)
      for (let i = 1; i <= 3; i++) {
        const g = db.consumeDownloadGrant("cj_dl_1", "u_dl", `1.2.3.${i}`, t0 + 10 + i);
        assert.equal(g.remainingDownloads, 3 - i);
        assert.equal(g.reusedGrant, false);
      }

      // Same IP within 30-min window reuses grant without consuming count or egress even at 3/3!
      const reused = db.consumeDownloadGrant("cj_dl_1", "u_dl", "1.2.3.3", t0 + 5 * 60_000);
      assert.equal(reused.reusedGrant, true);
      assert.equal(reused.remainingDownloads, 0);
      assert.equal(reused.job.download_count, 3);
      assert.equal(reused.grantCreatedAt, t0 + 13);
      assert.equal(db.getEgressUsage(t0 + 5 * 60_000).dailyBytes, 300 * 1024 * 1024);

      // New IP (or after 30-min window) hits 429 DOWNLOAD_LIMIT
      assert.throws(
        () => db.consumeDownloadGrant("cj_dl_1", "u_dl", "1.2.3.99", t0 + 20),
        (err: unknown) => err instanceof CloudDbError && err.status === 429 && err.code === "DOWNLOAD_LIMIT",
      );
      assert.throws(
        () => db.consumeDownloadGrant("cj_dl_1", "u_dl", "1.2.3.3", t0 + 31 * 60_000),
        (err: unknown) => err instanceof CloudDbError && err.status === 429 && err.code === "DOWNLOAD_LIMIT",
      );

      // Job 2: 250 MB video -> daily usage is 300 MB, +250 MB = 550 MB > 500 MB cap -> 429 DAILY_EGRESS_CAP!
      db.enqueueJob({
        id: "cj_dl_2",
        userSub: "u_dl_2",
        userDisplayName: "DL2",
        resolution: "1080p",
        fps: 60,
        totalSteps: 2,
        snapshotPath: "/tmp/dl2.json",
        skinZipPath: null,
        outputFilename: "dl2.mp4",
        now: t0 + 30,
      });
      db.claimNextQueuedJob("w1", 60_000, t0 + 31);
      db.completeJob(
        "cj_dl_2",
        "w1",
        {
          outputObjectKey: "exports/b50-video/cj_dl_2.mp4",
          outputSizeBytes: 250 * 1024 * 1024,
        },
        t0 + 32,
      );

      assert.throws(
        () => db.consumeDownloadGrant("cj_dl_2", "u_dl_2", "5.6.7.8", t0 + 40),
        (err: unknown) => err instanceof CloudDbError && err.status === 429 && err.code === "DAILY_EGRESS_CAP",
      );
    } finally {
      cleanup();
    }
  });

  it("computes exact EdgeScript IP-bound MD5 and Type-A aliauth signatures", () => {
    const nowMs = 1_750_000_000_000;
    const signed = signEdgeDownloadUrl({
      baseUrl: "https://export-cdn.maiscorehub.bakapiano.com/",
      objectKey: "exports/b50-video/cj_abc.mp4",
      clientIp: "175.178.13.169",
      edgeSecret: "secret_edge_hex",
      aliauthKey: "secret_aliauth_key",
      ttlSeconds: 600,
      aliauthDeltaSeconds: 300,
      nowMs,
      randHex: "0123456789abcdef",
    });

    const parsed = new URL(signed.url);
    assert.equal(parsed.pathname, "/exports/b50-video/cj_abc.mp4");
    const expectedExp = 1_750_000_000 + 600;
    assert.equal(parsed.searchParams.get("exp"), String(expectedExp));

    // Default TTL is now 30 minutes (1800s), and supports up to 3600s
    const defaultSigned = signEdgeDownloadUrl({
      baseUrl: "https://export-cdn.maiscorehub.bakapiano.com/",
      objectKey: "exports/b50-video/cj_abc.mp4",
      clientIp: "175.178.13.169",
      edgeSecret: "secret_edge_hex",
      aliauthKey: "secret_aliauth_key",
      nowMs,
    });
    assert.equal(defaultSigned.exp, 1_750_000_000 + 1800);

    const expectedSig = crypto
      .createHash("md5")
      .update(`/exports/b50-video/cj_abc.mp4-${expectedExp}-175.178.13.169-secret_edge_hex`)
      .digest("hex");
    assert.equal(parsed.searchParams.get("sig"), expectedSig);

    const expectedTs = expectedExp - 300;
    const expectedAuthHash = crypto
      .createHash("md5")
      .update(`/exports/b50-video/cj_abc.mp4-${expectedTs}-0123456789abcdef-0-secret_aliauth_key`)
      .digest("hex");
    assert.equal(
      parsed.searchParams.get("auth_key"),
      `${expectedTs}-0123456789abcdef-0-${expectedAuthHash}`,
    );

    assert.throws(() =>
      signEdgeDownloadUrl({
        baseUrl: "https://export-cdn.maiscorehub.bakapiano.com",
        objectKey: "exports/main-site-image.jpg",
        clientIp: "1.2.3.4",
        edgeSecret: "secret",
      }),
    );

    // Real WeChat / QQ in-app WebView User-Agent detection
    assert.equal(
      detectInAppBrowser(
        "Mozilla/5.0 (Linux; Android 16; 24117RK2CC) AppleWebKit/537.36 Chrome/138.0.0.0 Mobile Safari/537.36 MMWEBID/0000 MicroMessenger/8.0.56 WeChat/arm64",
      ),
      "wechat",
    );
    assert.equal(
      detectInAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 QQ/9.3.25.6020 V1_IPH_SQ_9.3.25.6020 NetType/WIFI",
      ),
      "qq",
    );
    assert.equal(
      detectInAppBrowser(
        "Mozilla/5.0 (Linux; Android 16; 24117RK2CC; wv) MQQBrowser/6.2 TBS/047935 Mobile Safari/537.36 V1_AND_SQ_9.3.25_15220_YYB_D QQ/9.3.25.38950",
      ),
      "qq",
    );
    assert.equal(
      detectInAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/27.3.1 Mobile/15E148 Safari/604.1",
      ),
      null,
    );
    assert.equal(
      detectInAppBrowser(
        "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 MQQBrowser/14.0 Mobile Safari/537.36",
      ),
      null,
    );
  });

  it("computes queue position, aheadCount, rolling speed, and live-blended ETA across queued/running/terminal", () => {
    const { db, cleanup } = createTestDb();
    try {
      const t0 = 1_750_000_000_000;
      registerOnlineWorker(db, "w1", t0);

      // Idle summary -> 0 wait, fallback prior 4.5s/song + 12s overhead
      const idleSummary = db.getQueueEtaSummary(t0);
      assert.equal(idleSummary.estimatedQueueWaitSec, 0);
      assert.equal(idleSummary.secPerSong1080p60, DEFAULT_SEC_PER_SONG_1080P60);
      assert.equal(idleSummary.fixedOverheadSec, DEFAULT_FIXED_OVERHEAD_SEC);

      // Verify pixel-rate scale factors
      assert.equal(getResolutionFpsFactor("1080p", 60), 1.0);
      assert.equal(getResolutionFpsFactor("1080p", 30), 0.55);
      assert.equal(getResolutionFpsFactor("720p", 60), 0.52);
      assert.equal(getResolutionFpsFactor("720p", 30), 0.3);

      // Enqueue 3 jobs: j1 (10 songs 1080p60), j2 (20 songs 720p60), j3 (10 songs 720p30)
      db.enqueueJob({
        id: "cj_eta_1",
        userSub: "u1",
        userDisplayName: "U1",
        resolution: "1080p",
        fps: 60,
        totalSteps: 12,
        songCount: 10,
        snapshotPath: "/tmp/e1.json",
        skinZipPath: null,
        outputFilename: "e1.mp4",
        now: t0 + 10,
      });
      db.enqueueJob({
        id: "cj_eta_2",
        userSub: "u2",
        userDisplayName: "U2",
        resolution: "720p",
        fps: 60,
        totalSteps: 22,
        songCount: 20,
        snapshotPath: "/tmp/e2.json",
        skinZipPath: null,
        outputFilename: "e2.mp4",
        now: t0 + 20,
      });
      db.enqueueJob({
        id: "cj_eta_3",
        userSub: "u3",
        userDisplayName: "U3",
        resolution: "720p",
        fps: 30,
        totalSteps: 12,
        songCount: 10,
        snapshotPath: "/tmp/e3.json",
        skinZipPath: null,
        outputFilename: "e3.mp4",
        now: t0 + 30,
      });

      // Claim j1 -> now 1 running + 2 queued
      const j1 = db.claimNextQueuedJob("w1", 90_000, t0 + 1000)!;
      const v1Start = db.toJobView(j1, t0 + 1000);
      assert.equal(v1Start.queuePosition, null);
      assert.equal(v1Start.aheadCount, 0);
      assert.equal(v1Start.estimatedWaitSec, 0);
      assert.equal(v1Start.estimatedRenderSec, Math.round(12 + 10 * 2.8 * 1.0)); // 40s
      assert.equal(v1Start.estimatedTotalSec, 40);
      assert.equal(v1Start.songCount, 10);

      // Update j1 progress (6/12 done in 30s -> live pace 5s/step -> 30s remaining, blended with prior 20s)
      const p1 = db.updateJobProgress(
        "cj_eta_1",
        "w1",
        { phase: "clips", completedSteps: 6, totalSteps: 12, currentTask: "Song 6" },
        t0 + 31_000,
      );
      const v1Mid = db.toJobView(p1.job, t0 + 31_000);
      assert.ok(v1Mid.estimatedRenderSec! >= 22 && v1Mid.estimatedRenderSec! <= 32);

      // Inspect j2 (queuePosition=1, aheadCount=1 because j1 is running!)
      const v2 = db.toJobView(db.getJobById("cj_eta_2")!, t0 + 31_000);
      assert.equal(v2.queuePosition, 1);
      assert.equal(v2.aheadCount, 1);
      assert.equal(v2.estimatedWaitSec, v1Mid.estimatedRenderSec);
      assert.equal(v2.estimatedRenderSec, Math.round(12 + 20 * 2.8 * 0.52)); // 41s
      assert.equal(v2.estimatedTotalSec, v2.estimatedWaitSec! + v2.estimatedRenderSec!);

      // Inspect j3 (queuePosition=2, aheadCount=2: j1 running + j2 queued)
      const v3 = db.toJobView(db.getJobById("cj_eta_3")!, t0 + 31_000);
      assert.equal(v3.queuePosition, 2);
      assert.equal(v3.aheadCount, 2);
      assert.equal(v3.estimatedWaitSec, v1Mid.estimatedRenderSec! + v2.estimatedRenderSec!);
      assert.equal(v3.estimatedRenderSec, Math.round(12 + 10 * 2.8 * 0.3)); // 20s
      assert.equal(v3.estimatedTotalSec, v3.estimatedWaitSec! + v3.estimatedRenderSec!);

      // Queue summary includes j1 remaining + j2 + j3
      const busySummary = db.getQueueEtaSummary(t0 + 31_000);
      assert.equal(
        busySummary.estimatedQueueWaitSec,
        v1Mid.estimatedRenderSec! + v2.estimatedRenderSec! + v3.estimatedRenderSec!,
      );

      // Complete j1 after 72s (net 60s / 10 songs = 6.0s/song) -> terminal ETA fields null & rolling speed updates to 6.0!
      const j1Done = db.completeJob(
        "cj_eta_1",
        "w1",
        { outputObjectKey: "exports/b50-video/cj_eta_1.mp4", outputSizeBytes: 5_000_000 },
        t0 + 73_000,
      );
      const v1Done = db.toJobView(j1Done, t0 + 73_000);
      assert.equal(v1Done.queuePosition, null);
      assert.equal(v1Done.aheadCount, 0);
      assert.equal(v1Done.estimatedWaitSec, null);
      assert.equal(v1Done.estimatedRenderSec, null);
      assert.equal(v1Done.estimatedTotalSec, null);

      const updatedSpeed = db.getRollingSpeedMetrics();
      assert.equal(updatedSpeed.secPerSong1080p60, 6);
    } finally {
      cleanup();
    }
  });

  it("seamlessly migrates an existing DB missing song_count column", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "b50-cloud-mig-test-"));
    const dbPath = path.join(dir, "cloud-jobs.db");
    try {
      // Simulate pre-#303 schema without song_count
      const legacy = new DatabaseSync(dbPath);
      legacy.exec(`
        CREATE TABLE cloud_jobs (
          id TEXT PRIMARY KEY,
          user_sub TEXT NOT NULL,
          user_display_name TEXT NOT NULL,
          status TEXT NOT NULL,
          phase TEXT NOT NULL,
          completed_steps INTEGER NOT NULL DEFAULT 0,
          total_steps INTEGER NOT NULL DEFAULT 0,
          current_task TEXT NOT NULL DEFAULT '',
          resolution TEXT NOT NULL DEFAULT '1080p',
          fps INTEGER NOT NULL DEFAULT 60,
          snapshot_path TEXT NOT NULL,
          skin_zip_path TEXT,
          worker_id TEXT,
          attempt INTEGER NOT NULL DEFAULT 0,
          lease_expires_at INTEGER,
          cancel_requested INTEGER NOT NULL DEFAULT 0,
          output_object_key TEXT,
          output_filename TEXT,
          output_size_bytes INTEGER,
          download_count INTEGER NOT NULL DEFAULT 0,
          max_downloads INTEGER NOT NULL DEFAULT 3,
          error TEXT,
          logs_json TEXT NOT NULL DEFAULT '[]',
          created_at INTEGER NOT NULL,
          started_at INTEGER,
          finished_at INTEGER,
          expires_at INTEGER
        );
      `);
      legacy.close();

      const db = new CloudDb({ dataDir: dir });
      const cols = db.db.prepare(`PRAGMA table_info(cloud_jobs)`).all() as Array<{ name: string }>;
      assert.ok(cols.some((c) => c.name === "song_count"));
      db.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("handles preview_audio_jobs dedupe, 10-min failed cooldown, atomic claim, stale recovery, and complete", () => {
    const { db, cleanup } = createTestDb();
    try {
      const t0 = 1_750_000_000_000;

      // 1st warm enqueues; 2nd warm dedupes
      const w1 = db.requestPreviewAudioWarm(1814, t0);
      assert.deepEqual(w1, { status: "queued", enqueued: true });
      const w2 = db.requestPreviewAudioWarm(1814, t0 + 1000);
      assert.deepEqual(w2, { status: "queued", enqueued: false });

      // Enqueue a second song and claim in FIFO order
      db.requestPreviewAudioWarm(2025, t0 + 2000);
      const c1 = db.claimNextPreviewAudioJob(t0 + 3000);
      assert.deepEqual(c1, { lxnsMusicId: 1814, attempts: 1 });
      // Warm while running -> no-op
      assert.deepEqual(db.requestPreviewAudioWarm(1814, t0 + 4000), { status: "running", enqueued: false });

      const c2 = db.claimNextPreviewAudioJob(t0 + 5000);
      assert.deepEqual(c2, { lxnsMusicId: 2025, attempts: 1 });
      assert.equal(db.claimNextPreviewAudioJob(t0 + 6000), null);

      // Complete 1814 as ready -> subsequent warm is no-op
      const r1 = db.completePreviewAudioJob(1814, { status: "ready", sizeBytes: 1_656_843 }, t0 + 7000);
      assert.equal(r1.status, "ready");
      assert.equal(r1.size_bytes, 1_656_843);
      assert.deepEqual(db.requestPreviewAudioWarm(1814, t0 + 8000), { status: "ready", enqueued: false });

      // Fail 2025 -> stays failed during 10-min cooldown, retries after 10 min
      db.completePreviewAudioJob(2025, { status: "failed", error: "upstream 502" }, t0 + 9000);
      assert.deepEqual(db.requestPreviewAudioWarm(2025, t0 + 9000 + 60_000), { status: "failed", enqueued: false });
      assert.deepEqual(db.requestPreviewAudioWarm(2025, t0 + 9000 + 10 * 60_000 + 1), {
        status: "queued",
        enqueued: true,
      });

      // Stale running job recovery after 5 min
      const c3 = db.claimNextPreviewAudioJob(t0 + 9000 + 10 * 60_000 + 100);
      assert.deepEqual(c3, { lxnsMusicId: 2025, attempts: 2 });
      const c3Recovered = db.claimNextPreviewAudioJob(t0 + 9000 + 10 * 60_000 + 6 * 60_000);
      assert.deepEqual(c3Recovered, { lxnsMusicId: 2025, attempts: 3 });
    } finally {
      cleanup();
    }
  });

  it("signs/verifies HS256 JWT, enforces server-side logout revocation, and preserves legacy b50_cs_ compat", () => {
    const { db, cleanup } = createTestDb();
    try {
      const secret = "test_bff_jwt_secret_32bytes_hex_0001";
      const nowSec = 1_750_000_000;
      const nowMs = nowSec * 1000;

      // 1. Sign & verify HS256 JWT
      const { token, iat, exp } = signBffJwt(
        {
          sub: "user-42",
          name: "Bakapiano",
          username: "bakapiano",
          avatar: "https://example.com/a.png",
          fc: "1234567890",
        },
        { secret, nowSec },
      );
      assert.equal(iat, nowSec);
      assert.equal(exp, nowSec + 30 * 24 * 60 * 60);

      const verified = verifyBffJwt(token, { secret, nowSec: nowSec + 10 });
      assert.equal(verified?.sub, "user-42");
      assert.equal(verified?.name, "Bakapiano");
      assert.equal(verified?.fc, "1234567890");

      // Tampered signature / wrong secret / expired -> rejected
      assert.equal(verifyBffJwt(token, { secret: "wrong-secret", nowSec }), null);
      assert.equal(verifyBffJwt(token + "x", { secret, nowSec }), null);
      assert.equal(verifyBffJwt(token, { secret, nowSec: exp + 1 }), null);

      // Resolves cleanly via DB auth resolver
      const resolved1 = resolveSessionFromToken(token, db, { secret, nowMs: nowMs + 5000 });
      assert.equal(resolved1?.user_sub, "user-42");
      assert.equal(resolved1?.display_name, "Bakapiano");
      assert.equal(resolved1?.friend_code, "1234567890");

      // 2. Server-side logout revocation rejects old JWT immediately
      db.revokeUserTokensBefore("user-42", nowSec + 1);
      assert.equal(resolveSessionFromToken(token, db, { secret, nowMs: nowMs + 1000 }), null);

      // Fresh login after logout with minIatSec succeeds immediately
      const fresh = signBffJwt(
        { sub: "user-42", name: "Bakapiano" },
        { secret, nowSec, minIatSec: db.getTokenValidAfter("user-42") },
      );
      assert.equal(resolveSessionFromToken(fresh.token, db, { secret, nowMs })?.user_sub, "user-42");

      // 3. Legacy opaque b50_cs_... token remains backward-compatible
      const legacyToken = "b50_cs_legacy_compat_token_1234567890";
      db.createSession({
        tokenHash: hashCloudSessionToken(legacyToken),
        userSub: "legacy-user",
        username: "legacy",
        displayName: "Legacy Player",
        avatarUrl: null,
        expiresAt: nowMs + 60_000,
        now: nowMs,
      });
      const resolvedLegacy = resolveSessionFromToken(legacyToken, db, { secret, nowMs });
      assert.equal(resolvedLegacy?.user_sub, "legacy-user");
      assert.equal(resolvedLegacy?.display_name, "Legacy Player");
    } finally {
      cleanup();
    }
  });

  it("supports Cloud Draft Sync: create, update, optimistic 409 conflict, force overwrite, and delete", () => {
    const { db, cleanup } = createTestDb();
    try {
      const t0 = 1_750_000_000_000;

      // Empty initial draft
      assert.deepEqual(db.getUserDraftMeta("u-draft"), {
        hasDraft: false,
        draftUpdatedAt: null,
        draftVersion: 0,
      });
      assert.equal(db.getUserDraft("u-draft").exists, false);

      // Create v1
      const v1 = db.upsertUserDraft("u-draft", { user: { username: "Alice" }, b35: [1] }, { now: t0 });
      assert.equal(v1.conflict, false);
      assert.equal(v1.version, 1);
      assert.equal(db.getUserDraftMeta("u-draft").hasDraft, true);
      assert.equal(db.getUserDraftMeta("u-draft").draftVersion, 1);

      // Update with matching expectedVersion=1 -> v2
      const v2 = db.upsertUserDraft(
        "u-draft",
        { user: { username: "Alice" }, b35: [1, 2] },
        { expectedVersion: 1, now: t0 + 1000 },
      );
      assert.equal(v2.conflict, false);
      assert.equal(v2.version, 2);

      // Stale client with expectedVersion=1 -> 409 conflict returning latest server v2
      const conflict = db.upsertUserDraft(
        "u-draft",
        { user: { username: "Stale" }, b35: [] },
        { expectedVersion: 1, now: t0 + 2000 },
      );
      assert.equal(conflict.conflict, true);
      assert.equal(conflict.version, 2);
      assert.deepEqual(conflict.b50, { user: { username: "Alice" }, b35: [1, 2] });

      // Force overwrite with expectedVersion=1 -> v3
      const forced = db.upsertUserDraft(
        "u-draft",
        { user: { username: "Forced" }, b35: [9] },
        { expectedVersion: 1, force: true, now: t0 + 3000 },
      );
      assert.equal(forced.conflict, false);
      assert.equal(forced.version, 3);
      const loaded = db.getUserDraft("u-draft");
      assert.equal(loaded.exists, true);
      assert.equal(loaded.version, 3);
      assert.deepEqual(loaded.b50, { user: { username: "Forced" }, b35: [9] });

      // Delete draft
      assert.equal(db.deleteUserDraft("u-draft"), true);
      assert.equal(db.getUserDraft("u-draft").exists, false);
      assert.equal(db.getUserDraftMeta("u-draft").hasDraft, false);
    } finally {
      cleanup();
    }
  });
});
