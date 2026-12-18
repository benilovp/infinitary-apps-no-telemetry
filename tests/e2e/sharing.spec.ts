import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { scratchDir } from "../helpers/scratchDirs";
import { firstRunHintOnThisComputer } from "./dictation";
import { chooseWhereFirstMateLives, committedStageGreeting } from "./firstLaunch";
import { type LaunchedApp, launchApp } from "./launch";
import { writeMockClaudeClient } from "./mockClaudeClient";
import { MOCK_KEY_PROVIDER_ID, mockProviderOverrideModelsJson } from "./mockModels";
import { ANSWER_PROMPT_MARKER, MOCK_ANSWER_TITLE } from "./mockProvider";
import { shownCard } from "./stack";

type StubEndpoint = { server: Server; url: string; received: string[] };

async function startStubEndpoint(): Promise<StubEndpoint> {
  const stub: StubEndpoint = { server: createServer(), url: "", received: [] };
  stub.server.on("request", (request, response) => {
    stub.received.push(`${request.method} ${request.url}`);
    request.resume();
    response.end("ok");
  });
  await new Promise<void>((resolve) => stub.server.listen(0, "127.0.0.1", resolve));
  const { port } = stub.server.address() as AddressInfo;
  stub.url = `http://127.0.0.1:${port}`;
  return stub;
}

function launchGated(stub: StubEndpoint): Promise<LaunchedApp> {
  return launchApp({
    withMockProvider: true,
    modelsJson: mockProviderOverrideModelsJson,
    env: {
      INFINITARY_CLAUDE_CLI: writeMockClaudeClient(scratchDir("infinitary-claude-stub-")),
      INFINITARY_UMAMI_HOST: stub.url,
      INFINITARY_UMAMI_WEBSITE_ID: "e2e-site",
    },
  });
}

const TURN_MS = 45_000;

test.describe("sharing: nothing leaves for us", () => {
  let stub: StubEndpoint;

  test.beforeEach(async () => {
    stub = await startStubEndpoint();
  });

  test.afterEach(async () => {
    await new Promise<void>((resolve) => stub.server.close(() => resolve()));
  });

  test("a first-run walk sends nothing, shows no notice, and Settings has no Diagnostics", async () => {
    const launched = await launchGated(stub);
    try {
      const { page } = launched;
      await test.step("the first launch shows no notice and keeps Diagnostics off", async () => {
        await expect(page.locator("[data-screen-label]")).toHaveAttribute(
          "data-screen-label",
          "Null state",
        );
        await expect(page.locator("[data-diagnostics-notice]")).toHaveCount(0);
        const view = await page.evaluate(() => window.infinitary.settings.getSharing());
        expect(view.diagnostics).toMatchObject({ enabled: false, installId: null, pending: [] });
        expect(view.diagnosticsDestination).toBeNull();
      });

      await test.step("the gate, a key sign-in and an answered turn", async () => {
        const gate = page.locator("[data-first-run-gate]");
        await chooseWhereFirstMateLives(page, "here");
        await gate.locator(`[data-connect-provider="${MOCK_KEY_PROVIDER_ID}"]`).click();
        await page
          .locator("[data-connect-method]")
          .getByRole("button", { name: "API key" })
          .click();
        const aside = gate.locator("[data-connect-aside]");
        await expect(aside.getByText(/API key/i)).toBeVisible({ timeout: 20_000 });
        await aside.locator("input[type='password']").fill("sk-first-launch");
        await aside.getByRole("button", { name: "Submit" }).click();
        await expect(gate).toHaveCount(0, { timeout: 30_000 });
        await committedStageGreeting(page);

        const input = page.getByPlaceholder(firstRunHintOnThisComputer());
        await expect(input).toBeEnabled({ timeout: 10_000 });
        await input.click();
        await input.fill(`hello firstmate, ${ANSWER_PROMPT_MARKER}`);
        await input.press("Enter");
        await expect(shownCard(page, MOCK_ANSWER_TITLE)).toBeVisible({ timeout: TURN_MS });
      });

      await test.step("Settings shows no Diagnostics row, update-check line or event viewer", async () => {
        await page.getByRole("button", { name: "Settings", exact: true }).click();
        await expect(page.locator("[data-screen-label]")).toHaveAttribute(
          "data-screen-label",
          "Settings",
        );
        await expect(page.locator("[data-sharing-privacy]")).toBeVisible();
        await expect(page.locator('[data-setting="diagnostics"]')).toHaveCount(0);
        await expect(page.locator("[data-sharing-update-check]")).toHaveCount(0);
        await expect(page.locator("[data-sharing-viewer]")).toHaveCount(0);
        const preview = await page.evaluate(() => window.infinitary.settings.sharingPreview());
        expect(preview.diagnostics).toEqual({ pending: [], sent: [] });
      });

      expect(stub.received).toEqual([]);
    } finally {
      await launched.close();
    }
  });
});
