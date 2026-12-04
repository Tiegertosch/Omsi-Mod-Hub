import { expect, test } from "@playwright/test";

const adsenseUrl = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1645916752530419";
type TestConsentWindow = Window & { emitTestConsent?: (purpose: boolean, vendor: boolean, status?: string) => void };

test("AdSense lädt nur auf öffentlichen Seiten und wartet auf die Werbeeinwilligung", async ({ page }) => {
  test.skip(process.env.ADSENSE_ENABLED !== "true", "Erfordert einen Testbuild mit ADSENSE_ENABLED=true");

  await page.route(adsenseUrl, (route) => route.fulfill({
    contentType: "application/javascript",
    headers: { "Access-Control-Allow-Origin": "*" },
    body: `
    document.documentElement.dataset.adsPausedAtLoad = String(window.adsbygoogle.pauseAdRequests);
    const listeners = new Map();
    let nextListenerId = 1;
    window.__tcfapi = (command, version, callback, id) => {
      if (command === 'addEventListener') listeners.set(nextListenerId++, callback);
      if (command === 'removeEventListener') { listeners.delete(id); callback(true); }
    };
    window.emitTestConsent = (purpose, vendor, eventStatus = 'useractioncomplete') => {
      for (const [listenerId, listener] of listeners) {
        listener({ listenerId, eventStatus, tcString: 'test',
          purpose: { consents: { 1: purpose } }, vendor: { consents: { 755: vendor } } }, true);
      }
      document.documentElement.dataset.adsPaused = String(window.adsbygoogle.pauseAdRequests);
    };
    window.googlefc.showRevocationMessage = () => {
      document.documentElement.dataset.adsPaused = String(window.adsbygoogle.pauseAdRequests);
    };
    for (const callback of window.googlefc.callbackQueue) callback.CONSENT_API_READY();
    window.googlefc.callbackQueue = { push: (callback) => callback.CONSENT_API_READY() };
  `,
  }));

  await page.goto("/de/login");
  await expect(page.getByRole("button", { name: "Werbe-Datenschutzeinstellungen" })).toHaveCount(0);
  await expect(page.locator("#google-adsense")).toHaveCount(0);

  await page.goto("/de");
  const settings = page.getByRole("button", { name: "Werbe-Datenschutzeinstellungen" });
  const choices = page.getByRole("region", { name: "Optionale Google-Werbung" });
  const html = page.locator("html");
  await expect(page.locator('head meta[name="google-adsense-account"]')).toHaveAttribute("content", "ca-pub-1645916752530419");
  await expect(choices).toBeVisible();
  await expect(page.locator("#google-adsense")).toHaveCount(0);
  await choices.getByRole("button", { name: "Ablehnen" }).click();
  await page.reload();
  await expect(choices).toHaveCount(0);
  await expect(page.locator("#google-adsense")).toHaveCount(0);

  await settings.click();
  await choices.getByRole("button", { name: "Google-Werbeauswahl öffnen" }).click();
  await expect(html).toHaveAttribute("data-ads-paused-at-load", "1");
  await expect(page.locator("#google-adsense")).toHaveAttribute("crossorigin", "anonymous");

  await page.evaluate(() => (window as TestConsentWindow).emitTestConsent?.(true, false));
  await expect(html).toHaveAttribute("data-ads-paused", "1");
  await page.evaluate(() => (window as TestConsentWindow).emitTestConsent?.(true, true));
  await expect(html).toHaveAttribute("data-ads-paused", "0");
  await settings.click();
  await choices.getByRole("button", { name: "Google-Werbeeinwilligung ändern" }).click();
  await expect(html).toHaveAttribute("data-ads-paused", "1");

  await settings.click();
  await Promise.all([
    page.waitForEvent("load"),
    choices.getByRole("button", { name: "Ablehnen" }).click(),
  ]);
  await expect(page.locator("#google-adsense")).toHaveCount(0);

  await settings.click();
  await choices.getByRole("button", { name: "Google-Werbeauswahl öffnen" }).click();
  await expect(html).toHaveAttribute("data-ads-paused-at-load", "1");
  await page.evaluate(() => (window as TestConsentWindow).emitTestConsent?.(true, true, "tcloaded"));
  await expect(html).toHaveAttribute("data-ads-paused", "1");
});

test("Beide Datenschutzerklärungen enthalten die AdSense-Informationen", async ({ page }) => {
  await page.route(adsenseUrl, (route) => route.abort());
  await page.goto("/de/legal/privacy");
  await expect(page.getByRole("heading", { name: /Google AdSense und Werbeeinwilligung/ })).toBeVisible();
  await page.goto("/en/legal/privacy");
  await expect(page.getByRole("heading", { name: /Google AdSense and advertising consent/ })).toBeVisible();
});
