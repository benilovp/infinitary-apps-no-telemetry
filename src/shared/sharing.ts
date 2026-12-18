import { z } from "zod";

export const DATA_TERMS = {
  /**
   * Only published contribution terms can enable this: it puts
   * the contribution switch on the General tab and lets the ask fire.
   */
  published: false,
  version: "unpublished",
} as const;

export const PHONE_DEVICES = ["iphone", "ipad", "android_phone", "android_tablet"] as const;
export type PhoneDevice = (typeof PHONE_DEVICES)[number];

const PHONE_DIAGNOSTIC_EVENT_NAMES = [
  "ios_launch",
  "ios_opened",
  "ios_ftue_joined",
  "ios_ftue_first_message",
  "ios_message_sent",
  "ios_card_answered",
  "ios_scene_level",
] as const;
const PHONE_SCENE_LEVELS = ["full", "light", "lean"] as const;
const PHONE_APP_VERSION_PATTERN =
  /^\d{1,6}\.\d{1,6}\.\d{1,6}(?:-[0-9A-Za-z.-]{1,40})?(?:\+[0-9A-Za-z.-]{1,40})?$/;

export const phoneDiagnosticSchema = z
  .strictObject({
    name: z.enum(PHONE_DIAGNOSTIC_EVENT_NAMES),
    data: z.strictObject({
      device: z.enum(PHONE_DEVICES),
      // Only `ios_scene_level` carries it, and it always does (`contract-changes/phone-scene-level.md`).
      level: z.enum(PHONE_SCENE_LEVELS).optional(),
    }),
    version: z.string().regex(PHONE_APP_VERSION_PATTERN),
    at: z.number().int().nonnegative(),
  })
  .refine((event) => (event.name === "ios_scene_level") === (event.data.level !== undefined), {
    path: ["data", "level"],
  });
export type PhoneDiagnostic = z.infer<typeof phoneDiagnosticSchema>;

export const sharingChannelSchema = z.enum(["diagnostics", "contribution"]);
export type SharingChannel = z.infer<typeof sharingChannelSchema>;

export const sharingSwitchSchema = z.strictObject({
  enabled: z.boolean(),
  /** When the person was first shown what this channel sends; null = never, so nothing sent. */
  viewedAt: z.number().nullable(),
  sentAt: z.number().nullable(),
});
export type SharingSwitch = z.infer<typeof sharingSwitchSchema>;

export const pendingDiagnosticSchema = z.strictObject({
  at: z.number(),
  name: z.string(),
  data: z.record(z.string(), z.unknown()),
  phone: z.string().optional(),
  version: z.string().optional(),
});
export type PendingDiagnostic = z.infer<typeof pendingDiagnosticSchema>;

export const phoneDiagnosticsSchema = z.strictObject({
  installId: z.string(),
  milestones: z.array(z.string()).default([]),
});
export type PhoneDiagnostics = z.infer<typeof phoneDiagnosticsSchema>;

export const diagnosticsSwitchSchema = sharingSwitchSchema.extend({
  installId: z.string().nullable().default(null),
  milestones: z.array(z.string()).default([]),
  pending: z.array(pendingDiagnosticSchema).default([]),
  phones: z.record(z.string(), phoneDiagnosticsSchema).default({}),
});
export type DiagnosticsSwitch = z.infer<typeof diagnosticsSwitchSchema>;

export const sharingAskAnswerSchema = z.enum(["contribute", "not-now"]);
export type SharingAskAnswer = z.infer<typeof sharingAskAnswerSchema>;

export const sharingAskSchema = z.strictObject({
  askedAt: z.number().nullable(),
  answeredAt: z.number().nullable(),
  answer: sharingAskAnswerSchema.nullable(),
});
export type SharingAsk = z.infer<typeof sharingAskSchema>;

export const sharingSchema = z.strictObject({
  diagnostics: diagnosticsSwitchSchema,
  contribution: sharingSwitchSchema,
  ask: sharingAskSchema,
});
export type Sharing = z.infer<typeof sharingSchema>;

const OFF: SharingSwitch = { enabled: false, viewedAt: null, sentAt: null };

export const DIAGNOSTICS_OFF: DiagnosticsSwitch = {
  ...OFF,
  installId: null,
  milestones: [],
  pending: [],
  phones: {},
};

export const DEFAULT_SHARING: Sharing = {
  diagnostics: DIAGNOSTICS_OFF,
  contribution: OFF,
  ask: { askedAt: null, answeredAt: null, answer: null },
};

/** The row plus what the window needs to render it honestly. */
const sharingViewObject = sharingSchema.extend({
  /** False hides the contribution switch and refuses to turn it on. */
  termsPublished: z.boolean(),
  termsVersion: z.string(),
  diagnosticsDestination: z.string().nullable(),
  /** The local model was enabled and the ask has not been answered yet. */
  askPending: z.boolean(),
  diagnosticsLocked: z.literal(true).optional(),
});
// Interfaces, so the four channels that answer with the view print its name
// rather than its whole shape (TS7056 on the IPC contract, as ManagedPolicy).
export interface SharingView extends z.output<typeof sharingViewObject> {}
export interface SharingViewInput extends z.input<typeof sharingViewObject> {}
export const sharingViewSchema: z.ZodType<SharingView, SharingViewInput> = sharingViewObject;

export const diagnosticRecordSchema = z.strictObject({
  at: z.number(),
  name: z.string(),
  body: z.record(z.string(), z.unknown()),
});
export type DiagnosticRecord = z.infer<typeof diagnosticRecordSchema>;

export const sharingPreviewSchema = z.strictObject({
  diagnostics: z.strictObject({
    pending: z.array(diagnosticRecordSchema),
    sent: z.array(diagnosticRecordSchema),
  }),
  contribution: z.strictObject({
    /** The newest pending decision records, redacted; `pendingCount` is the whole backlog. */
    pending: z.array(z.record(z.string(), z.unknown())),
    pendingCount: z.number(),
  }),
});
export type SharingPreview = z.infer<typeof sharingPreviewSchema>;
