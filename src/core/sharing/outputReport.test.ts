import * as m from "@shared/i18n/messages.generated";
import { describe, expect, it } from "vitest";
import { type OutputReportReads, OutputReports } from "./outputReport";

function reportsOn(firstmate: string | null, crew: string | null) {
  const reads: OutputReportReads = {
    card: (cardId) =>
      ({
        "card-crew": { author: "crewmate" as const, taskId: "INF-4821" },
        "card-firstmate": { author: "firstmate" as const },
        "card-app": { author: "host" as const },
      })[cardId] ?? null,
    taskProvider: () => crew,
    firstmateProvider: () => firstmate,
  };
  return new OutputReports(reads);
}

describe("what a report names as its writer and model", () => {
  it("names the first mate's model for its reply and its cards, by the app's own name", () => {
    const reports = reportsOn("anthropic-claude", "openai-codex");
    expect(reports.preview({ place: "reply" })).toEqual({
      place: "reply",
      writer: "firstmate",
      model: { kind: "named", name: "Claude" },
      sends: "nowhere",
    });
    expect(reports.preview({ place: "card", cardId: "card-firstmate" }).model).toEqual({
      kind: "named",
      name: "Claude",
    });
  });

  it("says only custom for a custom connection, and not known for a task with no session", () => {
    expect(
      reportsOn(null, "fm-custom-office-llama").preview({ place: "card", cardId: "card-crew" }),
    ).toEqual({
      place: "card",
      writer: "crewmate",
      model: { kind: "custom" },
      sends: "nowhere",
    });
    expect(reportsOn(null, null).preview({ place: "card", cardId: "card-crew" }).model).toEqual({
      kind: "unknown",
    });
  });

  it("refuses a card the app wrote and a card this computer never kept", () => {
    const reports = reportsOn("anthropic-claude", null);
    expect(() => reports.preview({ place: "card", cardId: "card-app" })).toThrow(
      m.settingsSharingReportAppCard(),
    );
    expect(() => reports.preview({ place: "card", cardId: "card-gone" })).toThrow(
      m.settingsSharingReportNoCard(),
    );
  });
});

describe("sending a report", () => {
  it("sends nothing and answers that there is nowhere to send it", () => {
    const reports = reportsOn("anthropic-claude", "openai-codex");
    expect(
      reports.send({
        target: { place: "card", cardId: "card-crew" },
        reason: "violent",
        device: "iphone",
      }),
    ).toEqual({ outcome: "nowhere" });
  });

  it("still refuses a card the app wrote", () => {
    const reports = reportsOn("anthropic-claude", null);
    expect(() =>
      reports.send({
        target: { place: "card", cardId: "card-app" },
        reason: "other",
        device: "ipad",
      }),
    ).toThrow(m.settingsSharingReportAppCard());
  });
});
