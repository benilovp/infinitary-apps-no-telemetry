import { DEFAULT_SHARING, DIAGNOSTICS_OFF } from "@shared/sharing";
import { describe, expect, it } from "vitest";
import { openInMemoryDatabase } from "../storage/db";
import { SettingsStore } from "../storage/settingsStore";
import { SharingService } from "./sharingService";

const OPERATIONS = ["on", "off", "viewed", "contribute", "contributionViewed", "relaunch"] as const;
type Operation = (typeof OPERATIONS)[number];

function* sequencesUpTo(length: number): Generator<Operation[]> {
  yield [];
  if (length === 0) return;
  for (const op of OPERATIONS) for (const rest of sequencesUpTo(length - 1)) yield [op, ...rest];
}

describe("Diagnostics stays off", () => {
  it("for every sequence of up to four operations", () => {
    const settings = new SettingsStore(openInMemoryDatabase());
    const wrong: string[] = [];
    let cases = 0;
    for (const published of [false, true]) {
      for (const sequence of sequencesUpTo(4)) {
        cases += 1;
        settings.setSharing(DEFAULT_SHARING);
        const start = () =>
          new SharingService({
            settings,
            emit: () => undefined,
            decisions: { list: () => [], count: () => 0 },
            terms: { published, version: "1" },
          });
        let service = start();
        for (const [at, op] of sequence.entries()) {
          switch (op) {
            case "on":
              service.setSwitch("diagnostics", true);
              break;
            case "off":
              service.setSwitch("diagnostics", false);
              break;
            case "viewed":
              service.markViewed("diagnostics");
              break;
            case "contribute":
              service.setSwitch("contribution", true);
              break;
            case "contributionViewed":
              service.markViewed("contribution");
              break;
            case "relaunch":
              service = start();
              break;
          }
          const view = service.get();
          const row = settings.getSharing().diagnostics;
          if (
            JSON.stringify(row) !== JSON.stringify(DIAGNOSTICS_OFF) ||
            JSON.stringify(view.diagnostics) !== JSON.stringify(DIAGNOSTICS_OFF) ||
            view.diagnosticsDestination !== null ||
            JSON.stringify(service.preview().diagnostics) !== '{"pending":[],"sent":[]}'
          ) {
            if (wrong.length < 5) wrong.push(`${published} ${sequence.join(",")} @${at}`);
          }
        }
      }
    }
    expect(cases).toBe(2 * (1 + 6 + 36 + 216 + 1296));
    expect(wrong).toEqual([]);
  });
});
