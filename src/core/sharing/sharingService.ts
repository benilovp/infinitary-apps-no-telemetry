import {
  DATA_TERMS,
  DIAGNOSTICS_OFF,
  type Sharing,
  type SharingAskAnswer,
  type SharingChannel,
  type SharingPreview,
  type SharingView,
} from "@shared/sharing";
import type { CoreEventSink } from "../events";
import { redactDeep } from "../observe/redact";
import type { SettingsStore } from "../storage/settingsStore";
import type { TaskEvent } from "../storage/taskEventStore";

/** How many of the contribution backlog's records the viewer shows in full. */
export const CONTRIBUTION_PREVIEW_LIMIT = 20;

export type SharingTerms = { published: boolean; version: string };

export type DecisionBacklog = {
  /** The newest decision events newer than `since`, capped. */
  list: (since: number, limit: number) => TaskEvent[];
  /** How many there are in all. */
  count: (since: number) => number;
};

export type SharingServiceOptions = {
  settings: SettingsStore;
  emit: CoreEventSink;
  decisions: DecisionBacklog;
  /** The beta's sender; absent today, so the backlog is a preview only. */
  contributionSender?: (records: Record<string, unknown>[]) => Promise<void>;
  terms?: SharingTerms;
  now?: () => number;
};

export class SharingService {
  private readonly settings: SettingsStore;
  private readonly emit: CoreEventSink;
  private readonly decisions: DecisionBacklog;
  private readonly contributionSender: SharingServiceOptions["contributionSender"];
  private readonly terms: SharingTerms;
  private readonly now: () => number;

  constructor(options: SharingServiceOptions) {
    this.settings = options.settings;
    this.emit = options.emit;
    this.decisions = options.decisions;
    this.contributionSender = options.contributionSender;
    this.terms = options.terms ?? { published: DATA_TERMS.published, version: DATA_TERMS.version };
    this.now = options.now ?? (() => Date.now());
    const state = this.state();
    const contribution =
      !this.terms.published && state.contribution.enabled
        ? { ...state.contribution, enabled: false }
        : state.contribution;
    if (contribution !== state.contribution || !diagnosticsOff(state)) {
      this.write({ ...state, diagnostics: DIAGNOSTICS_OFF, contribution });
    }
  }

  get(): SharingView {
    const state = this.state();
    return {
      ...state,
      termsPublished: this.terms.published,
      termsVersion: this.terms.version,
      diagnosticsDestination: null,
      askPending: state.ask.askedAt !== null && state.ask.answeredAt === null,
    };
  }

  setSwitch(channel: SharingChannel, enabled: boolean): SharingView {
    if (channel === "diagnostics") return this.get();
    if (enabled && !this.terms.published) return this.get();
    const state = this.state();
    if (state.contribution.enabled === enabled) return this.get();
    this.write({ ...state, contribution: { ...state.contribution, enabled } });
    this.flushContribution();
    return this.get();
  }

  markViewed(channel: SharingChannel): SharingView {
    if (channel === "diagnostics") return this.get();
    const state = this.state();
    if (state.contribution.viewedAt === null) {
      this.write({ ...state, contribution: { ...state.contribution, viewedAt: this.now() } });
    }
    this.flushContribution();
    return this.get();
  }

  preview(): SharingPreview {
    const since = this.state().contribution.sentAt ?? 0;
    return {
      diagnostics: { pending: [], sent: [] },
      contribution: {
        pending: this.decisions
          .list(since, CONTRIBUTION_PREVIEW_LIMIT)
          .map((event) => redactDeep(contributionRecord(event))),
        pendingCount: this.decisions.count(since),
      },
    };
  }

  /**
   * The local model was just enabled (F4c's moment). Under published terms
   * this opens the ask once ever; unpublished, there is nothing to ask.
   */
  noteLocalModelEnabled(): SharingView {
    const state = this.state();
    if (!this.terms.published || state.ask.askedAt !== null) return this.get();
    this.write({ ...state, ask: { ...state.ask, askedAt: this.now() } });
    return this.get();
  }

  answerAsk(answer: SharingAskAnswer): SharingView {
    const state = this.state();
    if (state.ask.askedAt === null || state.ask.answeredAt !== null) return this.get();
    this.write({ ...state, ask: { ...state.ask, answeredAt: this.now(), answer } });
    if (answer === "contribute") return this.setSwitch("contribution", true);
    return this.get();
  }

  private flushContribution(): void {
    const row = this.state().contribution;
    if (!row.enabled || row.viewedAt === null || !this.terms.published) return;
    const sender = this.contributionSender;
    if (!sender) return;
    const since = row.sentAt ?? 0;
    const records = this.decisions
      .list(since, Number.MAX_SAFE_INTEGER)
      .map((event) => redactDeep(contributionRecord(event)));
    if (records.length === 0) return;
    const sentAt = this.now();
    void sender(records).then(() => {
      const latest = this.state();
      this.write({ ...latest, contribution: { ...latest.contribution, sentAt } });
    });
  }

  private state(): Sharing {
    return this.settings.getSharing();
  }

  private write(next: Sharing): void {
    this.settings.setSharing(next);
    this.emit("inf:sharing", this.get());
  }
}

function diagnosticsOff(state: Sharing): boolean {
  const { diagnostics } = state;
  return (
    !diagnostics.enabled &&
    diagnostics.viewedAt === null &&
    diagnostics.sentAt === null &&
    diagnostics.installId === null &&
    diagnostics.milestones.length === 0 &&
    diagnostics.pending.length === 0 &&
    Object.keys(diagnostics.phones).length === 0
  );
}

/** A contribution record: the decision event as the corpus export packages it. */
function contributionRecord(event: TaskEvent): Record<string, unknown> {
  return {
    taskId: event.taskId,
    at: event.at,
    actor: event.actor,
    kind: event.kind,
    ref: event.ref,
    data: event.data,
  };
}
