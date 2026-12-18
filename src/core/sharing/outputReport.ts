import { CUSTOM_API_PROVIDER_PREFIX } from "@shared/customApi";
import * as m from "@shared/i18n/messages.generated";
import type {
  OutputReportAnswer,
  OutputReportModel,
  OutputReportPreview,
  OutputReportRequest,
  OutputReportTarget,
  OutputReportWriter,
} from "@shared/outputReport";
import { catalogEntry } from "@shared/providers";

/** The computer's records a report reads, each by id; none returns words. */
export type OutputReportReads = {
  /** A live or closed card's author and task, or null for a card this computer never kept. */
  card: (cardId: string) => { author: "firstmate" | "crewmate" | "host"; taskId?: string } | null;
  /** The provider id of the newest session a task ran, or null when it ran none. */
  taskProvider: (taskId: string) => string | null;
  /** The provider id the first mate runs on now, or null before it has a model. */
  firstmateProvider: () => string | null;
};

/** The provider of a task's newest session by its last turn, or null when it ran none or named none. */
export function newestProvider(
  sessions: readonly { provider: string | null; last_at: number }[],
): string | null {
  const newest = [...sessions].sort((a, b) => b.last_at - a.last_at)[0];
  return newest?.provider ?? null;
}

function sheetModel(providerId: string | null): OutputReportModel {
  if (providerId === null) return { kind: "unknown" };
  const entry = catalogEntry(providerId);
  if (entry) return { kind: "named", name: entry.name };
  return providerId.startsWith(CUSTOM_API_PROVIDER_PREFIX)
    ? { kind: "custom" }
    : { kind: "unknown" };
}

/** Who wrote the target and on which provider; a card the app wrote, or one never kept, is refused. */
function writerOf(
  target: OutputReportTarget,
  reads: OutputReportReads,
): { writer: OutputReportWriter; providerId: string | null } {
  if (target.place === "reply")
    return { writer: "firstmate", providerId: reads.firstmateProvider() };
  const card = reads.card(target.cardId);
  if (!card) throw new Error(m.settingsSharingReportNoCard());
  if (card.author === "host") throw new Error(m.settingsSharingReportAppCard());
  if (card.author === "firstmate")
    return { writer: "firstmate", providerId: reads.firstmateProvider() };
  return {
    writer: "crewmate",
    providerId: card.taskId ? reads.taskProvider(card.taskId) : null,
  };
}

export class OutputReports {
  constructor(private readonly reads: OutputReportReads) {}

  /** What the phone's sheet lists before Send. */
  preview(target: OutputReportTarget): OutputReportPreview {
    const { writer, providerId } = writerOf(target, this.reads);
    return { place: target.place, writer, model: sheetModel(providerId), sends: "nowhere" };
  }

  send(request: OutputReportRequest): OutputReportAnswer {
    writerOf(request.target, this.reads);
    return { outcome: "nowhere" };
  }
}
