import { z } from "zod";
import { PHONE_DEVICES } from "./sharing";

export const OUTPUT_REPORT_REASONS = ["offensive", "sexual", "violent", "other"] as const;

export const OUTPUT_REPORT_PLACES = ["card", "reply"] as const;

export const OUTPUT_REPORT_WRITERS = ["firstmate", "crewmate"] as const;
export type OutputReportWriter = (typeof OUTPUT_REPORT_WRITERS)[number];

/** What is reported: a card the first mate or a crewmate wrote, or the first mate's reply to a message. */
export const outputReportTargetSchema = z.discriminatedUnion("place", [
  z.strictObject({ place: z.literal("card"), cardId: z.string().min(1).max(200) }),
  z.strictObject({ place: z.literal("reply") }),
]);
export type OutputReportTarget = z.infer<typeof outputReportTargetSchema>;

/**
 * The model that wrote it, as the sheet names it: a provider the app offers
 * by its own name, a custom connection, or unknown. A custom connection's
 * own name never shows, since the report sends only that it was custom.
 */
export const outputReportModelSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("named"), name: z.string().min(1).max(80) }),
  z.strictObject({ kind: z.literal("custom") }),
  z.strictObject({ kind: z.literal("unknown") }),
]);
export type OutputReportModel = z.infer<typeof outputReportModelSchema>;

export const OUTPUT_REPORT_SENDS = ["yes", "off", "nowhere"] as const;
export type OutputReportSends = (typeof OUTPUT_REPORT_SENDS)[number];

/** The facts a report would carry besides the reason and the phone's kind, which the phone holds itself. */
export const outputReportPreviewSchema = z.strictObject({
  place: z.enum(OUTPUT_REPORT_PLACES),
  writer: z.enum(OUTPUT_REPORT_WRITERS),
  model: outputReportModelSchema,
  sends: z.enum(OUTPUT_REPORT_SENDS),
});
export type OutputReportPreview = z.infer<typeof outputReportPreviewSchema>;

export const outputReportRequestSchema = z.strictObject({
  target: outputReportTargetSchema,
  reason: z.enum(OUTPUT_REPORT_REASONS),
  device: z.enum(PHONE_DEVICES),
});
export type OutputReportRequest = z.infer<typeof outputReportRequestSchema>;

export const OUTPUT_REPORT_OUTCOMES = ["sent", "failed", "off", "nowhere"] as const;
export type OutputReportOutcome = (typeof OUTPUT_REPORT_OUTCOMES)[number];

export const outputReportAnswerSchema = z.strictObject({
  outcome: z.enum(OUTPUT_REPORT_OUTCOMES),
});
export type OutputReportAnswer = z.infer<typeof outputReportAnswerSchema>;
