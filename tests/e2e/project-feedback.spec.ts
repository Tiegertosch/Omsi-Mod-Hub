import { expect, test } from "@playwright/test";

import { createAdmin, fillModerationContext, randomIp, registerAndVerify, uniqueUser, waitForMail } from "./helpers";

const projectPath = "/de/mods/grenzland-ueberland";
const feedbackPath = `${projectPath}?tab=feedback`;

test.beforeEach(async ({ context }) => context.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() }));

test("Projektbereiche öffnen standardmäßig die Beschreibung und wechseln auf Mobilgeräten", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(projectPath);
  const sections = page.getByRole("navigation", { name: "Projektbereiche" });
  const description = sections.getByRole("link", { name: "Beschreibung" });
  const changelog = sections.getByRole("link", { name: "Changelog" });
  const feedback = sections.getByRole("link", { name: "Bewertungen & Kommentare" });
  await expect(description).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Beschreibung" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Changelog" })).toHaveCount(0);

  await changelog.click();
  await expect(page).toHaveURL(/\?tab=changelog#project-sections$/);
  await expect(changelog).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Changelog" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Beschreibung" })).toHaveCount(0);
  await feedback.click();
  await expect(feedback).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: "Bewertungen", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Changelog" })).toHaveCount(0);
  await page.reload();
  await expect(feedback).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(changelog).toHaveAttribute("aria-current", "page");
});

test("Eine Sternebewertung pro Konto, öffentlich nur als Durchschnitt", async ({ page, browser }) => {
  const guest = await browser.newContext({ locale: "de-DE" });
  const guestPage = await guest.newPage();
  await registerAndVerify(page, uniqueUser());
  await page.goto(feedbackPath);
  const ratings = page.getByRole("region", { name: "Bewertungen", exact: true });
  // Das Label bleibt die große, visuell anklickbare Fläche des Radios.
  await ratings.locator("label").filter({ has: page.getByRole("radio", { name: "2 Sterne" }) }).click();
  await ratings.getByRole("button", { name: "Bewertung speichern" }).click();
  await expect(ratings.getByRole("radio", { name: "2 Sterne" })).toBeChecked();
  await expect(ratings.getByText("2,0 von 5 (1 Bewertung)")).toBeVisible();

  await ratings.locator("label").filter({ has: page.getByRole("radio", { name: "5 Sterne" }) }).click();
  await ratings.getByRole("button", { name: "Bewertung speichern" }).click();
  await expect(ratings.getByText("5,0 von 5 (1 Bewertung)")).toBeVisible();
  await guestPage.goto(feedbackPath);
  await expect(guestPage.getByText("5,0 von 5 (1 Bewertung)")).toBeVisible();
  await expect(guestPage.getByRole("link", { name: "Anmelden, um zu bewerten" })).toBeVisible();
  await ratings.getByRole("button", { name: "Bewertung entfernen" }).click();
  await expect(ratings.getByText("Noch keine Bewertungen")).toBeVisible();
  await guest.close();
});

test("Kommentar bearbeiten, als Gast melden, ausblenden, per Widerspruch wiederherstellen und löschen", async ({ page, browser }) => {
  const author = uniqueUser("e2e-comment");
  const original = `Testkommentar von ${author.username}`;
  const revised = `${original} mit Ergänzung`;
  const reason = `Testmeldung zu ${author.username}`;
  const since = Date.now() - 1_000;
  await registerAndVerify(page, author);
  await page.goto(feedbackPath);
  await page.getByLabel("Kommentar schreiben").fill(original);
  await page.getByRole("button", { name: "Kommentar veröffentlichen" }).click();
  const ownComment = page.locator("li").filter({ hasText: original });
  await ownComment.getByText("Kommentar bearbeiten", { exact: true }).click();
  await ownComment.getByLabel("Kommentartext").fill(revised);
  await ownComment.getByRole("button", { name: "Änderung speichern" }).click();
  await expect(ownComment.locator("p").and(ownComment.getByText(revised, { exact: true }))).toBeVisible();

  const guest = await browser.newContext({ locale: "de-DE", extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  const guestPage = await guest.newPage();
  await guestPage.goto(feedbackPath);
  const guestComment = guestPage.locator("li").filter({ hasText: revised });
  await guestComment.getByRole("link", { name: "Kommentar melden" }).click();
  await expect(guestPage.getByRole("link", { name: "Bewertungen & Kommentare" })).toHaveAttribute("aria-current", "page");
  await guestComment.getByLabel("Grund", { exact: true }).selectOption("SPAM");
  await guestComment.getByLabel("Beschreibung (optional)").fill(reason);
  await guestComment.getByRole("button", { name: "Meldung absenden" }).click();
  await expect(guestComment.getByRole("link", { name: "Privater Statuslink" })).toBeVisible();

  const admin = await createAdmin(browser);
  await admin.page.goto("/de/admin/reports");
  const reported = admin.page.locator("li").filter({ hasText: reason });
  await expect(reported.getByText(revised, { exact: true })).toBeVisible();
  await reported.getByText("Kommentar moderieren", { exact: true }).click();
  await reported.getByLabel("Begründung für die Person, die kommentiert hat").fill("E2E: Der Kommentar wird geprüft.");
  await fillModerationContext(reported);
  await reported.getByRole("button", { name: "Kommentar ausblenden" }).click();
  await expect(reported.getByText("Der Kommentar ist ausgeblendet.")).toBeVisible();
  await guestPage.reload();
  await expect(guestPage.getByText(revised, { exact: true })).toHaveCount(0);

  const mail = await waitForMail(author.email, /Dein Kommentar wurde ausgeblendet/, since);
  const appeal = /https?:\/\/\S+\/de\/appeal\?token=[A-Za-z0-9_-]{43}/.exec(mail.text)?.[0];
  expect(appeal).toBeTruthy();
  await page.goto(appeal!);
  await page.getByLabel("Deine Begründung").fill("E2E: Bitte erneut prüfen.");
  await page.getByRole("button", { name: "Widerspruch einreichen" }).click();
  await expect(page.getByText(/wird geprüft|ist eingegangen/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/wird geprüft/)).toBeVisible();
  await admin.page.goto("/de/admin/appeals?status=OPEN");
  const request = admin.page.locator("li").filter({ hasText: revised });
  await request.getByLabel("Begründung (geht per E-Mail an die betroffene Person)").fill("E2E: Kommentar wieder einblenden.");
  await request.getByRole("button", { name: "Stattgeben" }).click();
  await expect(request).toHaveCount(0);
  await guestPage.reload();
  await expect(guestPage.getByText(revised, { exact: true })).toBeVisible();

  await page.goto(feedbackPath);
  await ownComment.locator("summary").filter({ hasText: /^Kommentar löschen$/ }).click();
  await ownComment.getByRole("button", { name: "Kommentar löschen" }).click();
  await expect(ownComment).toHaveCount(0);
  await guest.close();
});
