import type { PushPayload } from "@shared/ipc";
import { DECISION_RECORD_SCHEMA, type DecisionRecord } from "@shared/provenance";
import { DATA_TERMS, DEFAULT_SHARING, DIAGNOSTICS_OFF } from "@shared/sharing";
import { describe, expect, it } from "vitest";
import { openInMemoryDatabase } from "../storage/db";
import { SettingsStore } from "../storage/settingsStore";
import { TaskService } from "../tasks/taskService";
import { seedProject } from "../workspace/seedProject";
import {
  CONTRIBUTION_PREVIEW_LIMIT,
  SharingService,
  type SharingServiceOptions,
} from "./sharingService";

function decision(id: string, endedAt: number, taskIds: string[]): DecisionRecord {
  return {
    schema: DECISION_RECORD_SCHEMA,
    decision: id,
    startedAt: endedAt - 1,
    endedAt,
    producer: {
      actor: "firstmate",
      role: "firstmate",
      model: { provider: "openai", id: "gpt-test" },
      accountId: "account-1",
      thinkingLevel: "low",
    },
    contract: { version: "3.9", promptSha: "prompt-sha", toolsSha: "tools-sha" },
    trigger: "wake",
    served: null,
    disposition: {
      outcome: "clean",
      error: null,
      inbox: "acked",
      asks: [],
      toolCalls: [],
      cards: [],
      tasks: taskIds,
      verdict: null,
      outcomeId: null,
      handoffInboxId: null,
    },
  };
}

function setup(overrides: Partial<SharingServiceOptions> = {}) {
  const db = openInMemoryDatabase();
  seedProject(db, {
    id: "r1",
    name: "nimbus-api",
    path: "/fleet/nimbus-api",
    delivery: "direct-pr",
    addedAt: 1,
  });
  let now = 10_000;
  const tasks = new TaskService({
    db,
    repos: { get: (id) => (id === "r1" ? { delivery: "direct-pr" as const } : undefined) },
    now: () => now,
    strict: true,
  });
  const settings = new SettingsStore(db);
  const pushes: PushPayload<"inf:sharing">[] = [];
  const service = new SharingService({
    settings,
    emit: (channel, payload) => {
      if (channel === "inf:sharing") pushes.push(payload as PushPayload<"inf:sharing">);
    },
    decisions: {
      list: (since, limit) => tasks.decisionBacklog(since, limit),
      count: (since) => tasks.decisionBacklogCount(since),
    },
    now: () => now,
    ...overrides,
  });
  return {
    db,
    service,
    settings,
    pushes,
    tasks,
    tick: (ms = 1) => {
      now += ms;
    },
  };
}

describe("SharingService - diagnostics", () => {
  it("reads off on a fresh install, with no destination, no ID and nothing waiting", () => {
    const { service, settings } = setup();
    const view = service.get();
    expect(view.diagnostics).toEqual(DIAGNOSTICS_OFF);
    expect(view.diagnosticsDestination).toBeNull();
    expect(view.diagnosticsLocked).toBeUndefined();
    expect(settings.getSharing()).toEqual(DEFAULT_SHARING);
    expect(service.preview().diagnostics).toEqual({ pending: [], sent: [] });
  });

  it("clears an earlier build's row: its install IDs, milestones and waiting events", () => {
    const db = openInMemoryDatabase();
    const settings = new SettingsStore(db);
    settings.setSharing({
      ...DEFAULT_SHARING,
      diagnostics: {
        enabled: true,
        viewedAt: 5,
        sentAt: 6,
        installId: "00000000-0000-4000-8000-000000000001",
        milestones: ["ftue_first_launch"],
        pending: [{ at: 7, name: "app_launch", data: {} }],
        phones: {
          phone: { installId: "00000000-0000-4000-8000-000000000002", milestones: [] },
        },
      },
      contribution: { enabled: false, viewedAt: 3, sentAt: null },
    });
    const pushes: unknown[] = [];
    const service = new SharingService({
      settings,
      emit: (_channel, payload) => void pushes.push(payload),
      decisions: { list: () => [], count: () => 0 },
    });
    expect(settings.getSharing()).toEqual({
      ...DEFAULT_SHARING,
      contribution: { enabled: false, viewedAt: 3, sentAt: null },
    });
    expect(service.get().diagnostics).toEqual(DIAGNOSTICS_OFF);
    expect(pushes).toHaveLength(1);
  });

  it("leaves a row that is already clear unwritten", () => {
    const db = openInMemoryDatabase();
    const settings = new SettingsStore(db);
    settings.setSharing(DEFAULT_SHARING);
    const pushes: unknown[] = [];
    new SharingService({
      settings,
      emit: (_channel, payload) => void pushes.push(payload),
      decisions: { list: () => [], count: () => 0 },
    });
    expect(pushes).toEqual([]);
  });

  it("stays off whatever a view asks, and writes nothing", () => {
    const { service, settings, pushes } = setup();
    expect(service.setSwitch("diagnostics", true).diagnostics.enabled).toBe(false);
    expect(service.markViewed("diagnostics").diagnostics.viewedAt).toBeNull();
    expect(settings.getSharing()).toEqual(DEFAULT_SHARING);
    expect(pushes).toEqual([]);
  });

  it("reads an unreadable row as everything off", () => {
    const { db, settings } = setup();
    settings.setSharing(DEFAULT_SHARING);
    db.prepare("UPDATE settings SET value = ? WHERE key = 'sharing'").run('{"diagnostics":1}');
    expect(settings.getSharing()).toEqual(DEFAULT_SHARING);
  });

  it("keeps this build's terms as the data terms", () => {
    const { service } = setup();
    expect(service.get().termsPublished).toBe(DATA_TERMS.published);
    expect(service.get().termsVersion).toBe(DATA_TERMS.version);
  });
});

describe("SharingService - contribution", () => {
  it("cannot be turned on while the terms are unpublished, and a stale on row is coerced off", () => {
    const { service, settings } = setup({ terms: { published: false, version: "draft-1" } });
    expect(service.setSwitch("contribution", true).contribution.enabled).toBe(false);
    expect(service.answerAsk("contribute").contribution.enabled).toBe(false);
    expect(service.noteLocalModelEnabled().askPending).toBe(false);

    settings.setSharing({
      ...DEFAULT_SHARING,
      contribution: { enabled: true, viewedAt: 5, sentAt: null },
    });
    const again = new SharingService({
      settings,
      emit: () => {},
      decisions: { list: () => [], count: () => 0 },
      terms: { published: false, version: "draft-1" },
    });
    expect(again.get().contribution).toEqual({ enabled: false, viewedAt: 5, sentAt: null });
    expect(settings.getSharing().contribution.enabled).toBe(false);
  });

  it("previews the redacted decision backlog newer than the last send, capped, with the whole count", () => {
    const published = { published: true, version: "1" };
    const { service, tasks, tick } = setup({ terms: published });
    tasks.create({ id: "t1", title: "one", prompt: "p", repoId: "r1", status: "active" });
    tasks.create({ id: "t2", title: "two", prompt: "p", repoId: "r1", status: "active" });
    for (let index = 0; index < CONTRIBUTION_PREVIEW_LIMIT + 3; index += 1) {
      tick();
      const record = decision(`d${index}`, 10_000 + index + 1, ["t1"]);
      // A field the corpus export blanks must never survive into a record.
      record.producer.accountId = "sk-ant-api03-VERYSECRET";
      tasks.turns.recordDecision(record);
    }
    tick();
    tasks.turns.recordDecision(decision("last", 20_000, ["t1", "t2"]));

    const preview = service.preview();
    expect(preview.contribution.pendingCount).toBe(CONTRIBUTION_PREVIEW_LIMIT + 3 + 2);
    expect(preview.contribution.pending).toHaveLength(CONTRIBUTION_PREVIEW_LIMIT);
    // Newest first: the last decision's two rows, one per task it touched.
    const newest = preview.contribution.pending.slice(0, 2) as { taskId: string; ref: string }[];
    expect(newest.map((record) => record.taskId).sort()).toEqual(["t1", "t2"]);
    expect(preview.contribution.pending[0]).toMatchObject({
      kind: "decided",
      ref: "last",
      data: { decision: "last" },
    });
    expect(JSON.stringify(preview)).not.toContain("VERYSECRET");
  });

  it("sends the backlog through the sender once on, viewed and published, then stamps the send", async () => {
    const batches: Record<string, unknown>[][] = [];
    const { service, tasks, tick } = setup({
      terms: { published: true, version: "1" },
      contributionSender: async (records) => {
        batches.push(records);
      },
    });
    tasks.create({ id: "t1", title: "one", prompt: "p", repoId: "r1", status: "active" });
    tick();
    tasks.turns.recordDecision(decision("d1", 10_001, ["t1"]));
    service.setSwitch("contribution", true);
    expect(batches).toEqual([]);
    tick();
    service.markViewed("contribution");
    await Promise.resolve();
    expect(batches).toHaveLength(1);
    expect(batches[0]?.[0]).toMatchObject({ ref: "d1" });
    expect(service.get().contribution.sentAt).toBe(10_002);
    expect(service.preview().contribution).toEqual({ pending: [], pendingCount: 0 });
  });

  it("with no sender the backlog is a preview only, and nothing stamps a send", () => {
    const { service, tasks, tick } = setup({ terms: { published: true, version: "1" } });
    tasks.create({ id: "t1", title: "one", prompt: "p", repoId: "r1", status: "active" });
    tick();
    tasks.turns.recordDecision(decision("d1", 10_001, ["t1"]));
    service.setSwitch("contribution", true);
    service.markViewed("contribution");
    expect(service.get().contribution.sentAt).toBeNull();
    expect(service.preview().contribution.pendingCount).toBe(1);
  });

  it("asks once at local-model enablement, and either answer is final", () => {
    const { service, tick } = setup({ terms: { published: true, version: "1" } });
    expect(service.noteLocalModelEnabled().askPending).toBe(true);
    expect(service.get().ask).toEqual({ askedAt: 10_000, answeredAt: null, answer: null });
    tick();
    // Enabling again while pending does not restart the ask.
    expect(service.noteLocalModelEnabled().ask.askedAt).toBe(10_000);
    const answered = service.answerAsk("not-now");
    expect(answered.askPending).toBe(false);
    expect(answered.ask).toEqual({ askedAt: 10_000, answeredAt: 10_001, answer: "not-now" });
    expect(answered.contribution.enabled).toBe(false);
    tick();
    // Never again on the app's own initiative.
    expect(service.noteLocalModelEnabled().askPending).toBe(false);
    expect(service.answerAsk("contribute").ask.answer).toBe("not-now");
  });

  it("'contribute' turns the switch on, still pending its first view", () => {
    const { service, pushes } = setup({ terms: { published: true, version: "1" } });
    service.noteLocalModelEnabled();
    const view = service.answerAsk("contribute");
    expect(view.ask.answer).toBe("contribute");
    expect(view.contribution).toEqual({ enabled: true, viewedAt: null, sentAt: null });
    expect(pushes.at(-1)).toEqual(view);
  });
});
