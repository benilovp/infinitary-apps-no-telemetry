import {
  type ReleaseTrackingRecord,
  STAR_ASK_SPACING_MS,
  type StarAskRecord,
  starAskOf,
  starAskOpen,
} from "../../shared/releaseTracking";
import type { TrackingStore } from "../releaseTracking";

export type StarAskFacts = {
  /** The note lists changes: not one saying nothing is new or the notes could not be read. */
  listsChanges: boolean;
  /** `firstRun.thirdCrewmateDoneAt`: the person's crew has finished three tasks. */
  thirdCrewmateDoneAt: number | undefined;
  ask: StarAskRecord;
  now: number;
};

export function starAskDue(facts: StarAskFacts): boolean {
  const { ask, now } = facts;
  if (!facts.listsChanges || facts.thirdCrewmateDoneAt === undefined) return false;
  if (!starAskOpen(ask)) return false;
  const last = ask.shownAt.at(-1);
  return last === undefined || now - last >= STAR_ASK_SPACING_MS;
}

/** The record with one more show, stamped in the same write as the note's delivery. */
export function withStarAskShown(tracking: ReleaseTrackingRecord, at: number): StarAskRecord {
  const ask = starAskOf(tracking);
  return { ...ask, shownAt: [...ask.shownAt, at] };
}

/**
 * The person opened the project's page: later notes leave the ask out.
 * Only the first visit is kept.
 */
export function recordStarPageOpened(store: TrackingStore, now: number): void {
  const tracking = store.getReleaseTracking();
  const ask = starAskOf(tracking);
  if (ask.openedAt !== null) return;
  store.setReleaseTracking({ ...tracking, starAsk: { ...ask, openedAt: now } });
}
