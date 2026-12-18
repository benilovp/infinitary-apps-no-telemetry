import * as m from "@shared/i18n/messages.generated";
import { DIAGNOSTICS_OFF, type SharingPreview, type SharingView } from "@shared/sharing";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  channelsAwaitingView,
  renderTerms,
  SharingAskView,
  SharingSectionView,
} from "./SharingSection";

const UNPUBLISHED: SharingView = {
  diagnostics: DIAGNOSTICS_OFF,
  contribution: { enabled: false, viewedAt: null, sentAt: null },
  ask: { askedAt: null, answeredAt: null, answer: null },
  termsPublished: false,
  termsVersion: "draft-1",
  diagnosticsDestination: null,
  askPending: false,
};

const PUBLISHED: SharingView = { ...UNPUBLISHED, termsPublished: true };

const PREVIEW: SharingPreview = {
  diagnostics: { pending: [], sent: [] },
  contribution: {
    pending: [{ taskId: "t1", ref: "d1", kind: "decided", at: 1_700_000_000_000, data: {} }],
    pendingCount: 3,
  },
};

const noop = () => {};

function render(
  view: SharingView | null,
  preview: SharingPreview | null,
  viewerOpen = false,
  termsOpen = false,
) {
  return renderToStaticMarkup(
    <SharingSectionView
      view={view}
      preview={preview}
      viewerOpen={viewerOpen}
      termsOpen={termsOpen}
      onSwitch={noop}
      onViewer={noop}
      onTerms={noop}
    />,
  );
}

describe("SharingSectionView", () => {
  it("shows no switch while the terms are unpublished, and the contribution switch once they are", () => {
    for (const view of [UNPUBLISHED, null]) {
      const html = render(view, PREVIEW, true, true);
      expect(html).not.toContain('role="switch"');
      expect(html).not.toContain("Contribution");
      expect(html).not.toContain("data-sharing-viewer");
      expect(html).not.toContain("data-sharing-terms");
      expect(html).not.toContain("draft-1");
    }

    const published = render(PUBLISHED, null, false, true);
    expect(published).toContain('data-setting="contribution"');
    expect(published).toContain("Redacted records of your first mate&#x27;s own decisions");
    expect(published).toContain("The terms</h3>");
  });

  it("shows no Diagnostics row, update-check line, install ID or event catalog", () => {
    for (const view of [UNPUBLISHED, PUBLISHED, null]) {
      const html = render(view, PREVIEW, true);
      expect(html).not.toContain('data-setting="diagnostics"');
      expect(html).not.toContain("data-sharing-update-check");
      expect(html).not.toContain("data-sharing-install-id");
      expect(html).not.toContain("data-sharing-catalog");
      expect(html).not.toContain("Diagnostics");
    }
  });

  // The App Store listing's piece of its approved plan: Settings links the
  // privacy policy, whatever the switches say.
  it("offers the privacy policy, with the terms published or not", () => {
    for (const view of [UNPUBLISHED, PUBLISHED, null]) {
      const html = render(view, null);
      expect(html).toMatch(
        new RegExp(`data-sharing-privacy[^>]*><button[^>]*>${m.settingsSharingPrivacyPolicy()}<`),
      );
    }
  });

  it("the viewer lists the contribution records in full under published terms", () => {
    const html = render(PUBLISHED, PREVIEW, true);
    expect(html).toContain("data-sharing-viewer");
    expect(html).toContain('data-sharing-records="contribution-pending"');
    expect(html).toContain("newest 1 of 3");
    expect(html).toContain('data-sharing-record="d1"');
  });

  it("knows when the contribution switch still awaits its first view", () => {
    expect(channelsAwaitingView(UNPUBLISHED)).toEqual([]);
    const on = { ...UNPUBLISHED, contribution: { enabled: true, viewedAt: null, sentAt: null } };
    expect(channelsAwaitingView(on)).toEqual([]);
    expect(channelsAwaitingView({ ...on, termsPublished: true })).toEqual(["contribution"]);
    expect(
      channelsAwaitingView({
        ...on,
        termsPublished: true,
        contribution: { ...on.contribution, viewedAt: 5 },
      }),
    ).toEqual([]);
  });

  it("keeps the machinery's words off the surface", () => {
    const html = render(PUBLISHED, PREVIEW, true).toLowerCase();
    for (const word of ["telemetry", "analytics", "umami"]) {
      expect(html).not.toContain(word);
    }
    const ask = renderToStaticMarkup(<SharingAskView onAnswer={noop} />).toLowerCase();
    for (const word of ["telemetry", "analytics", "umami"]) {
      expect(ask).not.toContain(word);
    }
  });
});

describe("the terms reader", () => {
  it("renders headings, paragraphs and a bold lead, and nothing it does not know", () => {
    const html = renderToStaticMarkup(
      renderTerms(
        "# Data terms\n\n**Status: draft.** Plain words follow.\n\n## 1. Who\n\nOne paragraph\nwrapped over two lines.",
      ),
    );
    expect(html).toContain("<h3");
    expect(html).toContain("Data terms</h3>");
    expect(html).toContain("<h4");
    expect(html).toContain("1. Who</h4>");
    expect(html).toContain("<strong");
    expect(html).toContain("Status: draft.</strong>");
    expect(html).toContain("One paragraph wrapped over two lines.");
    expect(html).not.toContain("**");
  });
});

describe("a refused change", () => {
  it("is told beside its own switch, and the switches wait while a change is saved", () => {
    const html = renderToStaticMarkup(
      <SharingSectionView
        view={PUBLISHED}
        refusal={{ channel: "contribution", message: "Could not change sharing: Locked." }}
        saving
        preview={null}
        viewerOpen={false}
        termsOpen={false}
        onSwitch={noop}
        onViewer={noop}
        onTerms={noop}
      />,
    );
    const rows = html.split("data-setting=");
    const contribution = rows.find((row) => row.startsWith('"contribution"')) ?? "";
    expect(contribution).toContain('role="alert"');
    expect(contribution).toContain("Could not change sharing: Locked.");
    expect(html.match(/role="switch"[^>]*disabled=""/g)).toHaveLength(1);
  });

  it("keeps the one-time ask up with the reason its answer was refused", () => {
    const html = renderToStaticMarkup(
      <SharingAskView onAnswer={noop} error="Could not save your answer: Locked." />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Could not save your answer: Locked.");
    expect(html).toContain("Contribute");
  });
});

describe("SharingAskView", () => {
  it("offers exactly the two answers", () => {
    const html = renderToStaticMarkup(<SharingAskView onAnswer={noop} />);
    expect(html).toContain("data-sharing-ask");
    expect(html).toContain("Not now");
    expect(html).toContain("Contribute");
    expect(html).toContain("this is the only time the app asks");
  });
});
