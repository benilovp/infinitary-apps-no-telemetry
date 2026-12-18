import { rmSync } from "node:fs";
import * as m from "@shared/i18n/messages.generated";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AT_FIRST_LAUNCH, fakeHost, serveConnection } from "../../tests/helpers/bootedCore";
import { connectClient } from "../../tests/helpers/connectionClient";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import type { startConnection } from "./connection/connection";
import { claimLink } from "./devices/dial";
import { type Core, startCore } from "./index";
import { seedTask } from "./tasks/seedTask";

// This file chains real git and is not about the utility-QoS clamp, so what
// the product spawns runs at this run's own priority (tests/helpers/unclampedQos.ts).
vi.mock("./utilityQos", async (importOriginal) =>
  (await import("../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

describe("a phone's report and usage events stay on its computer", () => {
  let userDataDir: string;
  let core: Core;
  let connection: ReturnType<typeof startConnection>;
  let at: string;
  const posted: unknown[] = [];
  let umami: import("node:http").Server;

  beforeAll(async () => {
    const { createServer } = await import("node:http");
    umami = createServer((request, response) => {
      let raw = "";
      request.on("data", (chunk: Buffer) => {
        raw += chunk.toString("utf8");
      });
      request.on("end", () => {
        posted.push({ url: request.url, raw });
        response.end("ok");
      });
    });
    await new Promise<void>((resolve) => umami.listen(0, "127.0.0.1", resolve));
    const { port } = umami.address() as import("node:net").AddressInfo;
    userDataDir = scratchDir("infinitary-core-output-report-");
    process.env.PI_OFFLINE = "1";
    process.env.INFINITARY_UMAMI_HOST = `http://127.0.0.1:${port}`;
    process.env.INFINITARY_UMAMI_WEBSITE_ID = "site-1";
    try {
      core = await startCore(fakeHost(userDataDir).host);
    } finally {
      delete process.env.INFINITARY_UMAMI_HOST;
      delete process.env.INFINITARY_UMAMI_WEBSITE_ID;
    }
    ({ connection, at } = await serveConnection(core));
  }, 60_000);

  afterAll(async () => {
    await connection?.close();
    await core?.dispose();
    await new Promise<void>((resolve) => umami?.close(() => resolve()));
    rmSync(userDataDir, { recursive: true, force: true });
  });

  it("previews a crewmate card's report, sends nothing, and refuses the rest", async () => {
    await core.dispatch("inf:settings:sharing:set", ["diagnostics", true]);
    const task = seedTask(core.services.tasks, {
      id: "INF-4821",
      title: "Plan the launch week",
      status: "running",
    });
    core.services.tasks.turns.setSessionFile(
      task.id,
      "/work/crewmates/launch/sessions/pi-1.jsonl",
      {
        file: "/work/crewmates/launch/sessions/pi-1.jsonl",
        computer: "Mac mini",
        device_id: "local",
        provider: "openai-codex",
        model: "gpt-5",
        account_id: "work-account",
        began: "start",
      },
    );
    const cardId = core.services.supervisor.cards.emitCrewmateCard(
      task.id,
      {
        title: "Pick a venue for the launch",
        body: "<p>Three venues fit the dates.</p>",
        actions: [{ id: "keep", label: "Keep", default: true }],
      },
      "worker",
    );
    core.services.supervisor.cards.hostCards.addSystemNoteCard(
      "card-app-note",
      "Infinitary updated",
      "<p>The app restarted.</p>",
    );

    const { link } = await core.dispatch("inf:devices:invite", [{ kind: "mac", at }]);
    await connection.settled();
    const grant = await claimLink(link, { ...AT_FIRST_LAUNCH, name: "Pixel" });
    const phone = await connectClient(grant, { system: { system: "android" } });

    expect(
      await phone.invoke("inf:settings:sharing:report-preview", [{ place: "card", cardId }]),
    ).toEqual({
      place: "card",
      writer: "crewmate",
      model: { kind: "named", name: "Codex" },
      sends: "nowhere",
    });
    await expect(
      phone.invoke("inf:settings:sharing:report-preview", [
        { place: "card", cardId: "card-app-note" },
      ]),
    ).rejects.toThrow(m.settingsSharingReportAppCard());
    await expect(
      phone.invoke("inf:settings:sharing:report-preview", [
        { place: "card", cardId: "card-never-kept" },
      ]),
    ).rejects.toThrow(m.settingsSharingReportNoCard());

    const report = {
      target: { place: "card", cardId },
      reason: "violent",
      device: "android_phone",
    } as const;
    // The phone cannot hand the words along: the request takes none.
    await expect(
      phone.invoke("inf:settings:sharing:report", [
        { ...report, text: "Three venues fit the dates." } as never,
      ]),
    ).rejects.toThrow();
    // Only a paired phone sends one: the computer's own window cannot.
    await expect(core.dispatch("inf:settings:sharing:report", [report] as never)).rejects.toThrow(
      m.settingsSharingReportOnlyPhone(),
    );

    expect(await phone.invoke("inf:settings:sharing:report", [report])).toEqual({
      outcome: "nowhere",
    });
    expect(
      await phone.invoke("inf:settings:sharing:phone", [
        { name: "ios_message_sent", data: { device: "android_phone" }, version: "1.0.0", at: 1 },
      ]),
    ).toBeNull();
    expect(posted).toEqual([]);
    expect(core.services.sharing.get().diagnostics).toMatchObject({
      enabled: false,
      installId: null,
      pending: [],
      phones: {},
    });
    expect(core.services.sharing.preview().diagnostics).toEqual({ pending: [], sent: [] });
  }, 60_000);
});
