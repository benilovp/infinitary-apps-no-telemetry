import { rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import * as m from "../../src/shared/i18n/messages.generated";
import { scratchDir } from "../helpers/scratchDirs";
import { launchApp } from "./launch";
import { settingRow, settingsSection } from "./settings";
import { usageTab } from "./usage";
import { pressKey, pressWindowKey, runFromSearch } from "./windowKeys";

async function startEndpoint() {
  const server = createServer((request, response) => {
    request.resume();
    request.on("end", () => response.end("{}"));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, close: () => new Promise<void>((done) => server.close(() => done())) };
}

function intelligence(page: Page) {
  return page.locator('[role="tab"][id$="-tab-subscriptions"]');
}

function general(page: Page) {
  return page.locator('[role="tab"][id$="-tab-general"]');
}

test("Administrator policy: the person's reporting connection, locked in place with its source", async () => {
  const endpoint = await startEndpoint();
  const policyDir = scratchDir("infinitary-policy-switches-");
  const file = join(policyDir, "managed-policy.json");
  const app = await launchApp({
    env: {
      INFINITARY_MANAGED_POLICY_DIR: policyDir,
    },
  });
  try {
    const { page } = app;
    const connection = settingRow(page, "usage-connection");

    await test.step("unmanaged, the person saves a reporting connection", async () => {
      await page.evaluate(
        (url) =>
          window.infinitary.settings.saveUsageConnection({
            endpoint: url,
            format: "standard",
            headers: [],
          }),
        endpoint.url,
      );
    });

    await test.step("the policy names both keys, and Settings lists each as off", async () => {
      writeFileSync(
        file,
        JSON.stringify({ disableDiagnostics: true, disableUsageConnection: true }),
      );
      await pressWindowKey(app.app, ",", ["meta"]);
      await expect(settingsSection(page, "general")).toBeVisible();
      await expect(settingRow(page, "diagnostics")).toHaveCount(0);
      for (const key of ["disableDiagnostics", "disableUsageConnection"])
        await expect(
          settingRow(page, `policy-${key}`).locator("[data-policy-value]"),
        ).toHaveAttribute("data-policy-value", "off");
    });

    await test.step("the saved connection shows stopped, with Remove and no Edit, and a save is refused", async () => {
      await intelligence(page).click();
      await expect(connection).toBeVisible();
      await expect(connection).toContainText(
        m.settingsUsageConnectionLockedSaved({ host: new URL(endpoint.url).host }),
      );
      await expect(connection.locator('[data-policy-locked="disableUsageConnection"]')).toHaveText(
        m.settingsPolicyLockedFrom({ sources: file }),
      );
      await expect(connection.locator("[data-usage-connection-edit]")).toHaveCount(0);
      await expect(connection.locator("[data-usage-connection-add]")).toHaveCount(0);
      await expect(connection.locator("[data-usage-connection-remove]")).toBeVisible();
      const refused = await page.evaluate(
        (url) =>
          window.infinitary.settings
            .saveUsageConnection({ endpoint: url, format: "standard", headers: [] })
            .then(
              () => "",
              (error: Error) => error.message,
            ),
        endpoint.url,
      );
      expect(refused).toContain(
        m.settingsPolicyRefused({ setting: m.settingsPolicyUsageConnection() }),
      );
    });

    await test.step("Settings → Usage names no reporting connection while it is stopped", async () => {
      await runFromSearch(app.app, page, "settings.usage");
      await expect(usageTab(page).section).toBeVisible();
      await expect(usageTab(page).section.locator("[data-usage-reporting-connection]")).toHaveCount(
        0,
      );
    });

    await test.step("Remove, by keys, forgets it, and the row offers no Add", async () => {
      await intelligence(page).click();
      await pressKey(
        connection.getByRole("button", { name: m.settingsUsageConnectionRemove() }),
        "Enter",
      );
      const confirm = connection.getByRole("button", {
        name: m.settingsUsageConnectionRemoveConfirm(),
      });
      await expect(confirm).toBeFocused();
      await pressKey(confirm, "Enter");
      await expect(connection).toContainText(m.settingsUsageConnectionLockedNone());
      await expect(connection.locator("button")).toHaveCount(0);
      expect(await page.evaluate(() => window.infinitary.settings.getUsageConnection())).toBeNull();
    });

    await test.step("a policy file that is not JSON locks both and is named", async () => {
      writeFileSync(file, "{ disableDiagnostics: true");
      await expect(connection).toContainText(m.settingsUsageConnectionLockedNone());
      await general(page).click();
      await expect(
        settingRow(page, "policy-unreadable").locator("[data-policy-source]"),
      ).toHaveText(file);
    });

    await test.step("an empty policy gives the connection back", async () => {
      writeFileSync(file, "{}");
      await intelligence(page).click();
      await expect(connection.locator("[data-usage-connection-add]")).toBeVisible();
      rmSync(file);
    });
  } finally {
    await app.close();
    await endpoint.close();
  }
});
