# What leaves for us

Roadmap 1.4.
This page is the one home for what may leave this machine for us, and the code that keeps the promise.
[Infinitary’s privacy policy](https://getinfinitary.com/privacy/) is the published policy for phone notifications.
Settings → General → Sharing on the computer and Settings → This phone → About on the phone link it (`PRIVACY_POLICY_PAGE` in `src/shared/sitePages.ts`); the policy is published in English only.
It does not cover Contribution, which stays hidden and off until approved terms are published.
Until then this page and the alpha notice (`packaging/alpha-notice.txt`) are what describe the build.

## The promise, in code

The app sends Infinitary Labs no usage events, no install ID and no count of copies in use.
There is no Diagnostics switch, no first-launch notice and no build-time address for usage events.
One switch on Settings → General → Sharing could send something to us, and no feature is gated on it:

| Switch | Default | What leaves | Where it goes today |
| --- | --- | --- | --- |
| Contribution | Off | Redacted records of the first mate's own decisions: the R2 `decided` task events, in the shapes the corpus export packages, run through the same redaction | Nowhere yet. The switch is absent from every build until the terms are published (`DATA_TERMS.published`), and there is no sender - the seam is `contributionSender` on the service |

The update check reads the release feed with no mark of use and no identifier: the Mac updater library's own per-install ID is neither sent nor kept (`docs/alpha.md`, "Update channels").
The app never reads whether the person starred Infinitary on GitHub; the star ask opens the project page and reads nothing back (`docs/release-notes.md`).
Two other things reach a service of ours.
One is a card notification for a paired phone that turned them on, sealed under that phone's key so we cannot read it, through the push relay (`docs/phone-push.md`, and the draft terms' section 2).
The other is a card the person shares as a link, which leaves only on their press of Create link or Update link, sealed under the link's own key so we cannot read it, to the share service, and ending the link deletes it (`docs/card-links.md`, "Sharing from the app").
Before that press, a card's menu asks the share service only whether it takes links, carrying nothing of the card, and only as the menu opens.
Those two are the services of ours a person's work passes through, and neither can open what it keeps or forwards.
When built-in Tailscale is turned on in Settings → Devices (off by default), Tailscale's log upload stays off (`ts_omit_logtail`), while Tailscale's coordination server learns the device's name, addresses and online times.
A `/feedback` report is not a switch: the person reads it whole and publishes it themselves, as a public issue on Infinitary's own project (`docs/feedback.md`).
A phone's Report sends nothing ("A report of a model's words" below).

### The coding clients' own telemetry

The app turns off what the coding clients it starts would send their makers on their own.
Every Claude Code run gets `DISABLE_TELEMETRY=1` and `DISABLE_ERROR_REPORTING=1` (`claudeEnvFor` in `src/core/claude/claudeCli.ts`, `docs/claude-client.md`); the client's export to the app's own loopback receiver for cost reports keeps working.
Every Codex app server starts with `-c analytics.enabled=false` (`src/core/codex/appServer.ts`, `docs/codex-client.md`).

### A phone's events

A phone app built before still hands its usage events to the computer it is paired with on `inf:settings:sharing:phone`, under the `phone-diagnostics` change.
The computer checks the request's shape, takes it from a paired phone only, and drops it (`src/core/phoneAsks.ts`); nothing is kept or sent.
Nothing about this shows on the phone.

### A report of a model's words

Google Play asks an app whose AI writes content to let a person report offensive output without leaving the app, so the phone apps offer Report.

- On Android, iPhone and iPad, Report sits in a card's top bar, on a card the first mate or a crewmate wrote, and in the long-press menu of the first mate's reply on the home screen; the app's own cards have none.
  The desktop app has no Report and keeps `/feedback`.
- The phone asks its computer for the preview on `inf:settings:sharing:report-preview` and sends on `inf:settings:sharing:report`; only a paired phone may ask either (`src/core/phoneAsks.ts`), and only of a computer that lists `output-report` (`src/shared/contract-changes/output-report.md`).
- The computer names who wrote the words and the kind of model connection for the sheet (`src/core/sharing/outputReport.ts`), and answers that it sends nowhere: the preview's `sends` is `nowhere`, so the sheet says this computer has no address to send reports to, and a send answers `nowhere`.
  The app's own card and a card never kept are still refused.
- The sent sheet points to `/feedback` for anyone who wants to say more, which they write and publish themselves.

### The administrator's policy

`disableDiagnostics` is still read and listed in Settings → General (`docs/managed-policy.md`), since the policy's keys are part of the published contract; with no Diagnostics, it changes nothing.

### What the app reads and never sends

Infinitary Labs never receives anything the app reads from another tool's sign-in.
For the Claude subscription the app reads Claude Code's saved sign-in on the person's own computer, the Keychain item `Claude Code-credentials` or `~/.claude/.credentials.json`, and `~/.claude.json` (the account's email, account ID and organization ID), only to ask Anthropic for the allowance and to label the account in the app (`src/core/claude/claudeQuota.ts`, `docs/quota.md`).
The token goes only to Anthropic's own allowance request; a SHA-256 of it exists only in memory to tell one sign-in from another, and the email and IDs stay on the computer, shown in the app.
Each Claude sign-in renewal leaves one line in `logs/claude-renewals.jsonl` in the app's data folder on the computer that ran it, newest 200 kept and never sent: typed outcomes, the account's internal id, the client's version and the client's own refresh lines with tokens and email addresses removed (`docs/claude-renew-probe.md`, "The record").
Each failed try at a direct Mac copy's update leaves one line in `logs/update-failures.jsonl` in the app's data folder on that computer, newest 200 kept and never sent: typed facts, both versions and the error's own words with the updater's loopback address, any address's sign-in and query, the home folder, secrets and email addresses removed; a followed version's report to its home carries only the typed words (`docs/mac-installation.md`, "When an update does not go through").
Other providers' sign-ins live in the app's own folder, never in another tool's.
The published privacy policy should say this in the person's words (a gap those words still owe); a change that reads another tool's files, or sends one of these values anywhere, moves this section, the policy and the notice together.

### The switch is the core's

The `sharing` settings row is written only by `SharingService` (`src/core/sharing/sharingService.ts`) and pushed whole as `inf:sharing` on every write, the way the captain's preferences travel.
A relaunch reads the row; a fresh window profile cannot forget it.
A row an earlier build wrote with Diagnostics on is cleared at start, with its install IDs and anything it kept waiting, and a `sharing` row that exists but cannot be read counts as the default, with Diagnostics off (`SettingsStore.getSharing`).

## How it is built

- `src/shared/sharing.ts` is the shape: `DATA_TERMS` (`published`, `file`, `version`), the row (`enabled`/`viewedAt`/`sentAt` per channel, plus the one-time ask), `DEFAULT_SHARING` (both channels off), the view the window renders and the preview.
  The row, the view and the preview keep their Diagnostics fields, held off (`DIAGNOSTICS_OFF`), because they are part of the published contract that phones and other computers read.
- `SharingService` is the one writer: Diagnostics' `set` and `viewed` answer the view unchanged, and its preview is empty.
  The contribution backlog is `TaskService.decisionBacklog` (the `decided` events newer than the last send), redacted with `redactDeep` on the way to the viewer and the sender alike.
- The channels are `inf:settings:sharing:get|set|viewed|preview|ask|phone|report-preview|report` on the core surface (`phone`, `report-preview` and `report` are reached only by a paired phone); the push is `inf:sharing`.
- The window is `src/renderer/src/settings/SharingSection.tsx`: the privacy policy link, and once `DATA_TERMS.published` is true, the Contribution row, the "What would leave this computer" viewer and "The terms" (the file this build ships, bundled with `?raw`), plus the ask panel `SharingAsk` at the top of Settings while an ask is pending.
- The ask (terms §6) is `SharingService.noteLocalModelEnabled()`: the seam the local model's own enablement calls, once, under published terms.
  No local model option exists yet, so nothing calls it today; when one lands, its enablement is the one caller.
  "Not now" is a full answer and the app never asks again on its own.

## Evidence

- `tests/e2e/sharing.spec.ts`: a fresh gated install, launched with a stand-in usage-event endpoint in its environment, walks the key sign-in and a first turn; no notice shows, Settings has no Diagnostics row, and the stand-in receives nothing.
- `src/core/core.connection.phonePush.test.ts`: a paired phone's events taken and none posted, whatever the switch is asked, and the window refused.
- `src/core/core.connection.outputReport.test.ts`: a paired phone's report preview and send answering `nowhere`, nothing posted, and the window refused.
- `src/core/sharing/outputReport.test.ts`: the writer and kind of model a report names, a custom connection named only as custom, and the app's own card refused.
- `src/core/sharing/sharingService.test.ts` and `src/core/sharing/sharingService.bounded.test.ts`: Diagnostics off by default, an earlier row cleared, every order of switch, viewer, contribution and relaunch leaving it off, the unpublished refusal, the ask.
- `src/core/update/updateChecker.test.ts` and `src/main/host/macUpdateFeed.test.ts`: the update check's reads carry no mark of use.
- `src/core/claude/claudeCli.test.ts`: the Claude client's own telemetry and error reporting off over any inherited value.
- `src/renderer/src/settings/SharingSection.test.tsx`: the section before and after the terms are published.

## Words

"Contribution", "Sharing", "What would leave this computer", "The terms".
The words telemetry, analytics and the vendor's name reach no user surface.
