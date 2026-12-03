import { expect, test, type Browser, type Page } from "@playwright/test";

import {
  becomeCreator,
  createAdmin,
  createSubmittableProject,
  fillModerationContext,
  login,
  randomIp,
  registerAndVerify,
  uniqueUser,
  waitForMail,
  waitForMailLink,
} from "./helpers";

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Creator legt ein Projekt an und reicht es ein, ein Admin gibt es frei. */
async function publishedProject(page: Page, browser: Browser) {
  const creator = uniqueUser("e2e-creator");
  await registerAndVerify(page, creator);
  await becomeCreator(page, "E2E Moderation");
  const title = `E2E Moderation ${uid()}`;
  const project = await createSubmittableProject(page, title);
  await page.getByRole("button", { name: "Zur Prüfung einreichen" }).click();
  await expect(page.getByText("In Prüfung", { exact: true })).toBeVisible();

  const admin = await createAdmin(browser);
  await admin.page.goto("/de/admin/projects");
  const item = admin.page.locator("li", { hasText: title });
  await item.getByRole("button", { name: "Freigeben" }).click();
  await expect(item).toHaveCount(0);
  return { creator, title, project, admin };
}

test("Ausblenden mit Begründung, Benachrichtigung und Wiedereinblenden", async ({ page, browser }) => {
  const since = Date.now() - 1000;
  const { creator, title, project, admin } = await publishedProject(page, browser);
  await waitForMailLink(creator.email, /Freigegeben/, since);

  await admin.page.goto("/de/admin/projects?status=PUBLISHED");
  const published = admin.page.locator("li", { hasText: title });
  await published.locator("summary", { hasText: "Ausblenden" }).click();
  await published.getByRole("button", { name: "Ausblenden" }).click();
  await expect(published.getByText("Dieses Feld ist erforderlich.")).toBeVisible();
  await published.getByLabel("Begründung für den Creator").fill("E2E: Downloadlink wird geprüft.");
  await fillModerationContext(published);
  await published.getByRole("button", { name: "Ausblenden" }).click();
  await expect(published).toHaveCount(0);

  // Nicht mehr öffentlich (echter 404)
  const hiddenResponse = await page.goto(`/de/mods/${project.slug}`);
  expect(hiddenResponse?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();

  // Creator erhält eine Mail mit Link ins Dashboard und sieht dort die Begründung
  const link = await waitForMailLink(creator.email, /Ausgeblendet/, since);
  expect(link).toMatch(new RegExp(`/de/dashboard/projects/${project.id}/edit$`));
  await page.goto(link);
  await expect(page.getByText("Ausgeblendet", { exact: true })).toBeVisible();
  await expect(page.getByText("E2E: Downloadlink wird geprüft.")).toBeVisible();

  await admin.page.goto("/de/admin/projects?status=HIDDEN");
  const hidden = admin.page.locator("li", { hasText: title });
  await hidden.getByRole("button", { name: "Wieder einblenden" }).click();
  await expect(hidden).toHaveCount(0);

  await page.goto(`/de/mods/${project.slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await waitForMailLink(creator.email, /Wieder sichtbar/, since);
});

test("Widerspruch gegen das Ausblenden: Link aus der Mail, Stattgeben veröffentlicht wieder", async ({ page, browser }) => {
  const since = Date.now() - 1000;
  const { creator, title, project, admin } = await publishedProject(page, browser);

  await admin.page.goto("/de/admin/projects?status=PUBLISHED");
  const published = admin.page.locator("li", { hasText: title });
  await published.locator("summary", { hasText: "Ausblenden" }).click();
  await published.getByLabel("Begründung für den Creator").fill("E2E: Lizenz unklar.");
  await fillModerationContext(published);
  await published.getByRole("button", { name: "Ausblenden" }).click();
  await expect(published).toHaveCount(0);

  // Die Mail enthält Frist und geheimen Widerspruchslink
  const mail = await waitForMail(creator.email, /Ausgeblendet/, since);
  const appealUrl = /https?:\/\/\S+\/de\/appeal\?token=[A-Za-z0-9_-]{43}/.exec(mail.text)?.[0];
  expect(appealUrl, mail.text).toBeTruthy();
  expect(mail.text).toContain("widersprechen");

  // Kein Login nötig: eigener Browser-Kontext ohne Sitzung
  const guest = await browser.newContext({ locale: "de-DE", extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  const guestPage = await guest.newPage();
  await guestPage.goto(appealUrl!);
  await expect(guestPage.getByText("E2E: Lizenz unklar.")).toBeVisible();
  await expect(guestPage.getByText("Projekt ausgeblendet")).toBeVisible();
  await guestPage.getByRole("button", { name: "Widerspruch einreichen" }).click();
  await expect(guestPage.getByText("Bitte gib eine Begründung ein")).toBeVisible();
  await guestPage.getByLabel("Deine Begründung").fill("E2E: Die Lizenz steht in der Beschreibung.");
  await guestPage.getByRole("button", { name: "Widerspruch einreichen" }).click();
  await expect(guestPage.getByText(/wird geprüft|ist eingegangen/)).toBeVisible();

  // Ein manipulierter Link zeigt nur einen Hinweis
  await guestPage.goto(appealUrl!.replace(/token=(.)/, (_, first) => `token=${first === "A" ? "B" : "A"}`));
  await expect(guestPage.getByText("Dieser Link ist ungültig.")).toBeVisible();

  // Admin entscheidet; ohne Begründung geht es nicht
  await admin.page.goto("/de/admin/appeals");
  const appeal = admin.page.locator("li", { hasText: title });
  await expect(appeal.getByText("E2E: Die Lizenz steht in der Beschreibung.")).toBeVisible();
  await appeal.getByRole("button", { name: "Stattgeben" }).click();
  await expect(appeal.getByText("Dieses Feld ist erforderlich.")).toBeVisible();
  await appeal.getByLabel("Begründung (geht per E-Mail an die betroffene Person)").fill("E2E: Stimmt, Lizenz vorhanden.");
  await appeal.getByRole("button", { name: "Stattgeben" }).click();
  await expect(appeal).toHaveCount(0);

  // Wieder öffentlich, Creator erhält das Ergebnis, der Link zeigt den Abschluss
  await page.goto(`/de/mods/${project.slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  const result = await waitForMail(creator.email, /Widerspruch erfolgreich/, since);
  expect(result.text).toContain("E2E: Stimmt, Lizenz vorhanden.");
  await guestPage.goto(appealUrl!);
  await expect(guestPage.getByText(/stattgegeben/)).toBeVisible();
  await expect(guestPage.getByRole("button", { name: "Widerspruch einreichen" })).toHaveCount(0);
  await guest.close();
});

test("Meldung bearbeiten, mit Notiz abschließen und im Protokoll finden", async ({ page, browser }) => {
  const { project, admin } = await publishedProject(page, browser);
  const description = `E2E-Meldung ${uid()}: Link führt ins Leere.`;

  // Meldung als Gast
  const guest = await browser.newContext({ locale: "de-DE", extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  const guestPage = await guest.newPage();
  await guestPage.goto(`/de/mods/${project.slug}`);
  await guestPage.getByText("Problem melden").click();
  await guestPage.getByLabel("Grund").selectOption("BROKEN_LINK");
  await guestPage.getByLabel("Beschreibung (optional)").fill(description);
  await guestPage.getByRole("button", { name: "Meldung absenden" }).click();
  await expect(guestPage.getByRole("status")).toContainText("Danke!");
  await guest.close();

  await admin.page.goto("/de/admin/reports");
  const open = admin.page.locator("li", { hasText: description });
  await expect(open.getByText("Gemeldet von Gast")).toBeVisible();
  await open.getByRole("button", { name: "In Bearbeitung nehmen" }).click();
  await expect(open).toHaveCount(0);

  await admin.page.goto("/de/admin/reports?status=IN_REVIEW");
  const inReview = admin.page.locator("li", { hasText: description });
  await inReview.getByLabel("Interne Notiz (optional)").fill("Ersatzlink beim Creator angefragt.");
  await inReview.getByRole("button", { name: "Als erledigt markieren" }).click();
  await expect(inReview).toHaveCount(0);

  await admin.page.goto("/de/admin/reports?status=RESOLVED");
  const resolved = admin.page.locator("li", { hasText: description });
  await expect(resolved.getByText("Ersatzlink beim Creator angefragt.")).toBeVisible();
  await expect(resolved.getByText(`Abgeschlossen von @${admin.user.username}`)).toBeVisible();
  await expect(resolved.getByRole("button", { name: "Wieder öffnen" })).toBeVisible();

  // Protokoll gefiltert nach Bereich und Aktion (GET-Formular)
  await admin.page.goto("/de/admin/audit");
  await admin.page.getByLabel("Bereich", { exact: true }).selectOption("report");
  await admin.page.getByLabel("Aktion suchen").fill("resolve");
  await admin.page.getByRole("button", { name: "Filtern" }).click();
  await expect(admin.page).toHaveURL(/area=report/);
  const row = admin.page.locator("tr", { hasText: "report.resolve" }).filter({ hasText: `@${admin.user.username}` });
  await expect(row.first()).toBeVisible();
  await expect(admin.page.locator("tbody tr").filter({ hasNotText: "report." })).toHaveCount(0);
});

for (const outcome of ["resolve", "dismiss", "anonymous"] as const) test(`Meldung rechtswidriger Inhalte (${outcome})`, async ({ page, browser }) => {
  const since = Date.now() - 1000;
  const email = uniqueUser("e2e-notice").email;
  const explanation = `E2E-Rechtsmeldung ${uid()}: Der genannte Inhalt muss überprüft werden.`;
  const decision = `E2E-Entscheidung ${uid()}`;
  const anonymous = outcome === "anonymous";
  const dismissed = outcome === "dismiss";

  await page.goto("/de/mods/grenzland-ueberland");
  const target = page.url();
  await page.getByText("Problem melden").click();
  await page.getByRole("main").getByRole("link", { name: "Rechtswidrigen Inhalt melden" }).click();
  await expect(page.getByLabel("Genaue URL des Inhalts")).toHaveValue(target);
  await page.getByLabel("Warum hältst du den Inhalt für rechtswidrig?").fill(explanation);
  if (anonymous) {
    await page.getByRole("checkbox", { name: /zum Schutz von Kindern/ }).check();
    await expect(page.getByLabel("E-Mail-Adresse")).toHaveCount(0);
  } else {
    await page.getByLabel("Name oder Name der Organisation").fill("E2E Organisation");
    await page.getByLabel("E-Mail-Adresse").fill(email);
  }
  await page.getByRole("checkbox", { name: /nach bestem Wissen/ }).check();
  await page.getByRole("button", { name: "Meldung absenden" }).click();
  const statusLink = await page.getByRole("link", { name: "Privater Statuslink" }).getAttribute("href");
  expect(statusLink).toBeTruthy();
  if (!anonymous) {
    const acknowledgement = await waitForMail(email, /Meldung über rechtswidrigen Inhalt eingegangen/, since);
    expect(acknowledgement.text).toContain("Meldungsnummer");
    expect(acknowledgement.text).not.toContain(explanation);
  }

  const admin = await createAdmin(browser);
  await admin.page.goto("/de/admin/reports");
  const notice = admin.page.locator("li", { hasText: explanation });
  await expect(notice.getByText(target, { exact: true })).toBeVisible();
  await notice.getByLabel("Entscheidung und öffentliche Begründung").fill(decision);
  if (dismissed) await notice.getByRole("checkbox", { name: /automatisierte Mittel/ }).check();
  await notice.getByRole("button", { name: dismissed ? "Verwerfen" : "Als erledigt markieren" }).click();
  await expect(notice).toHaveCount(0);

  await page.goto(statusLink!);
  await expect(page.getByText(decision, { exact: true })).toBeVisible();
  if (!anonymous) {
    const result = await waitForMail(email, /Entscheidung zu deiner Meldung/, since);
    expect(result.text).toContain(decision);
    if (dismissed) {
      expect(result.text).toContain("automatisierte Mittel");
      const emailLink = /https?:\/\/\S+\/de\/appeal\?token=[A-Za-z0-9_-]{43}/.exec(result.text)?.[0];
      expect(emailLink).toBeTruthy();
      await page.goto(emailLink!);
      await page.getByLabel("Deine Begründung").fill("E2E: Bitte die Entscheidung erneut prüfen.");
      await page.getByRole("button", { name: "Widerspruch einreichen" }).click();
      await expect(page.getByText(/wird geprüft|ist eingegangen/)).toBeVisible();
    }
  }
});

test("Downloadlinks direkt am Projekt ohne Meldung moderieren", async ({ page, browser }) => {
  const { title, project, admin } = await publishedProject(page, browser);

  await admin.page.goto("/de/admin/projects?status=PUBLISHED");
  const projectRow = admin.page.locator("li", { hasText: title });
  await projectRow.getByRole("link", { name: "Downloadlinks moderieren" }).click();
  await expect(admin.page).toHaveURL(`/de/admin/projects/${project.id}`);
  await expect(admin.page.getByRole("heading", { level: 1 })).toHaveText(title);

  const links = admin.page.getByRole("region", { name: "Downloadlinks (1)" });
  await links.getByText("example.com/e2e-download").click();
  await links.getByRole("button", { name: "Als defekt markieren" }).click();
  await expect(links.getByText("Defekt", { exact: true })).toBeVisible();
  await links.getByLabel("Begründung zum Link").fill("E2E: Link vorübergehend gesperrt.");
  await fillModerationContext(links);
  await links.getByRole("button", { name: "Sperren" }).click();
  await expect(links.getByText("Gesperrt", { exact: true })).toBeVisible();
  await links.getByRole("button", { name: "Freigeben" }).click();
  await expect(links.getByText("In Ordnung", { exact: true })).toBeVisible();

  // Auch der Projektbesitzer braucht für diese Seite Admin-Rechte.
  await page.goto(`/de/admin/projects/${project.id}`);
  await expect(page.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();
  await expect(page.getByText("example.com/e2e-download")).toHaveCount(0);
});

test("Downloadlink sperren: verschwindet öffentlich, bleibt bei URL-Änderung gesperrt, Freigabe stellt ihn wieder her", async ({
  page,
  browser,
}) => {
  const since = Date.now() - 1000;
  const { creator, title, project, admin } = await publishedProject(page, browser);
  const description = `E2E-Link ${uid()}: Datei enthält Schadsoftware.`;

  // Gast meldet; dabei die /go-Adresse des Links merken
  const guest = await browser.newContext({ locale: "de-DE", extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  const guestPage = await guest.newPage();
  await guestPage.goto(`/de/mods/${project.slug}`);
  const goHref = await guestPage.locator('a[href^="/go/"]').first().getAttribute("href");
  expect(goHref).toBeTruthy();
  await guestPage.getByText("Problem melden").click();
  await guestPage.getByLabel("Grund").selectOption("MALWARE");
  await guestPage.getByLabel("Beschreibung (optional)").fill(description);
  await guestPage.getByRole("button", { name: "Meldung absenden" }).click();
  await expect(guestPage.getByRole("status")).toContainText("Danke!");

  // Admin sperrt den Link direkt aus der Meldung; ohne Begründung geht es nicht
  await admin.page.goto("/de/admin/reports");
  const report = admin.page.locator("li", { hasText: description });
  await report.getByText("Downloadlinks (1)").click();
  await report.getByText("example.com/e2e-download").click();
  await report.getByRole("button", { name: "Sperren" }).click();
  await expect(report.getByText("Dieses Feld ist erforderlich.")).toBeVisible();
  await report.getByLabel("Begründung zum Link").fill("E2E: Datei als Schadsoftware erkannt.");
  await fillModerationContext(report.locator("form").filter({ has: admin.page.getByLabel("Begründung zum Link") }));
  await report.getByRole("button", { name: "Sperren" }).click();
  await expect(report.getByText("Gesperrt", { exact: true })).toBeVisible();

  // Öffentlich verschwunden, /go liefert 404
  await guestPage.goto(`/de/mods/${project.slug}`);
  await expect(guestPage.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(guestPage.locator('a[href^="/go/"]')).toHaveCount(0);
  expect((await guestPage.request.get(goHref!, { maxRedirects: 0 })).status()).toBe(404);

  // Creator erfährt es per Mail und im Editor; eine neue URL hebt die Sperre nicht auf
  const mail = await waitForMail(creator.email, /Downloadlink gesperrt/, since);
  expect(mail.text).toContain("Grundlage der Maßnahme: Nutzungsbedingungen, Abschnitt 6");
  expect(mail.text).toContain("E2E: Datei als Schadsoftware erkannt.");
  // Erst eine andere Seite: Ein goto nur mit neuem Anker würde die alte Seite (vor der Freigabe) behalten.
  await page.goto("/de/dashboard/projects");
  await page.goto(`/de/dashboard/projects/${project.id}/edit#versions`);
  const version = page.locator("li > details").filter({ has: page.locator("summary", { hasText: "1.0.0" }) });
  await version.locator("summary").click();
  await expect(version.getByText("Von der Moderation gesperrt")).toBeVisible();
  await version.getByLabel("URL").fill("https://example.com/e2e-download-neu");
  await version.getByRole("button", { name: "Version speichern" }).click();
  await expect(version.getByText("Version gespeichert.")).toBeVisible();
  await guestPage.goto(`/de/mods/${project.slug}`);
  await expect(guestPage.locator('a[href^="/go/"]')).toHaveCount(0);

  // Freigabe: wieder sichtbar
  await admin.page.goto("/de/admin/reports");
  const again = admin.page.locator("li", { hasText: description });
  await again.getByText("Downloadlinks (1)").click();
  await again.getByText("example.com/e2e-download-neu").click();
  await again.getByRole("button", { name: "Freigeben" }).click();
  await expect(again.getByText("In Ordnung", { exact: true })).toBeVisible();
  await guestPage.goto(`/de/mods/${project.slug}`);
  await expect(guestPage.locator('a[href^="/go/"]')).toHaveCount(1);
  await guest.close();
});

test("Admin ordnet ein Projekt einer anderen Kategorie zu", async ({ page, browser }) => {
  const { title, project, admin } = await publishedProject(page, browser);
  await admin.page.goto("/de/admin/projects?status=PUBLISHED");
  const item = admin.page.locator("li", { hasText: title });
  await item.getByText("Kategorie ändern").click();
  const select = item.getByLabel("Neue Kategorie");
  const current = await select.inputValue();
  // Nur Stammkategorien: Testkategorien anderer, parallel laufender Tests müssen löschbar bleiben.
  const other = await select.locator("option").evaluateAll(
    (options, value) =>
      (options as HTMLOptionElement[]).find((o) => o.value !== value && !/^e2e/i.test(o.textContent ?? ""))?.value ?? "",
    current,
  );
  expect(other).not.toBe("");
  await select.selectOption(other);
  await item.getByRole("button", { name: "Kategorie speichern" }).click();
  await expect(item.getByText("Kategorie geändert.")).toBeVisible();

  await admin.page.goto("/de/admin/audit?area=project&q=category");
  await expect(admin.page.locator("tr", { hasText: "project.category" }).filter({ hasText: project.id }).first()).toBeVisible();
});

test("Sperren beendet Sitzungen und verhindert die Anmeldung bis zur Aufhebung", async ({ page, browser }) => {
  const since = Date.now() - 1000;
  const user = uniqueUser();
  await registerAndVerify(page, user);
  const admin = await createAdmin(browser);

  // Eigenes Konto ist geschützt
  await admin.page.goto(`/de/admin/users?q=${admin.user.username}`);
  await expect(admin.page.getByText("Das ist dein eigenes Konto.")).toBeVisible();

  await admin.page.goto(`/de/admin/users?q=${user.username}`);
  const item = admin.page.locator("li", { hasText: `@${user.username}` });
  await item.locator("summary", { hasText: "Konto sperren" }).click();
  await item.getByRole("button", { name: `@${user.username} sperren` }).click();
  await expect(item.getByText("Dieses Feld ist erforderlich.")).toBeVisible();
  await item.getByLabel("Grund der Sperre").fill("E2E: Spam in Meldungen.");
  await fillModerationContext(item);
  await item.getByLabel("Dauer").selectOption("1d");
  await item.getByRole("button", { name: `@${user.username} sperren` }).click();
  await expect(item.getByText("gesperrt", { exact: true })).toBeVisible();
  await expect(item.getByText(/Gesperrt bis/)).toBeVisible();

  // Das Konto erfährt Grund und Dauer per E-Mail
  const banMail = await waitForMail(user.email, /Konto wurde gesperrt/, since);
  expect(banMail.text).toContain("E2E: Spam in Meldungen.");
  expect(banMail.text).toContain("bis zum");
  expect(banMail.text).toContain("Grundlage der Maßnahme: Nutzungsbedingungen, Abschnitt 6");

  // Die bestehende Sitzung ist beendet …
  await page.goto("/de/dashboard");
  await expect(page).toHaveURL(/\/de\/login\?next=/);
  // … und eine neue Anmeldung wird abgelehnt.
  await login(page, user.email, user.password);
  await expect(page.getByRole("alert").filter({ hasText: "Dieses Konto ist gesperrt." })).toBeVisible();

  const appealUrl = /https?:\/\/\S+\/de\/appeal\?token=[A-Za-z0-9_-]{43}/.exec(banMail.text)?.[0];
  expect(appealUrl).toBeTruthy();
  await page.goto(appealUrl!);
  await expect(page.getByLabel("Deine Begründung")).toBeVisible();

  // Derselbe Mail-Link kann in einem Browser mit einer anderen Anmeldung geöffnet werden.
  await admin.page.goto(appealUrl!);
  const header = admin.page.getByRole("banner");
  await header.getByRole("button", { name: /Konto$/ }).click();
  await expect(header.getByText(`@${admin.user.username}`, { exact: true })).toBeVisible();
  const appealContent = admin.page.getByRole("main");
  await expect(appealContent.getByText("Betroffenes Konto", { exact: true })).toBeVisible();
  await expect(appealContent.getByText(`@${user.username}`, { exact: true })).toBeVisible();
  await expect(appealContent.getByText(/unabhängig von deiner Anmeldung im Browser/)).toBeVisible();
  await appealContent.getByLabel("Deine Begründung").fill("E2E: Bitte die Kontosperre prüfen.");
  await appealContent.getByRole("button", { name: "Widerspruch einreichen" }).click();
  await expect(appealContent.getByText(/wird geprüft|ist eingegangen/)).toBeVisible();

  await admin.page.goto("/de/admin/appeals");
  const appeal = admin.page.locator("li", { hasText: `@${user.username}` });
  await appeal.getByLabel("Begründung (geht per E-Mail an die betroffene Person)").fill("E2E: Sperre aufgehoben.");
  await appeal.getByRole("button", { name: "Stattgeben" }).click();
  await expect(appeal).toHaveCount(0);
  expect((await waitForMail(user.email, /Widerspruch stattgegeben/, since)).text).toContain("Deine Kontosperre wurde aufgehoben.");

  await login(page, user.email, user.password);
  await expect(page).toHaveURL(/\/de\/dashboard$/);
});

for (const guest of [false, true]) test(`Widerspruch gegen eine verworfene Meldung öffnet sie erneut (${guest ? "Gast" : "Konto"})`, async ({ page, browser }) => {
  const since = Date.now() - 1000;
  const reporter = guest ? null : uniqueUser("e2e-reporter");
  if (reporter) await registerAndVerify(page, reporter);
  const description = `E2E-Meldung ${uid()}: Download link prüfen.`;
  await page.goto("/de/mods/gelenkbus-gl18");
  await page.getByText("Problem melden").click();
  await page.getByLabel("Grund").selectOption("BROKEN_LINK");
  await page.getByLabel("Beschreibung (optional)").fill(description);
  await page.getByRole("button", { name: "Meldung absenden" }).click();
  await expect(page.getByRole("status")).toContainText("Danke!");
  const receipt = guest ? await page.getByRole("link", { name: "Privater Statuslink" }).getAttribute("href") : null;
  if (guest) {
    expect(receipt).toBeTruthy();
    const receiptPage = await page.goto(receipt!);
    expect(receiptPage?.headers()["referrer-policy"]).toBe("no-referrer");
    await expect(page.getByText("Offen", { exact: true })).toBeVisible();
  }

  const admin = await createAdmin(browser);
  await admin.page.goto("/de/admin/reports");
  const report = admin.page.locator("li", { hasText: description });
  await report.getByRole("button", { name: "Verwerfen" }).click();
  await expect(report.getByText("Dieses Feld ist erforderlich.")).toBeVisible();
  await report.getByLabel("Interne Notiz (optional)").fill("E2E: Nur intern.");
  await report.getByLabel("Begründung für die meldende Person").fill("E2E: Der Download war erreichbar.");
  await report.getByRole("button", { name: "Verwerfen" }).click();
  await expect(report).toHaveCount(0);

  const mail = reporter ? await waitForMail(reporter.email, /Meldung wurde verworfen/, since) : null;
  if (mail) {
    expect(mail.text).toContain("E2E: Der Download war erreichbar.");
    expect(mail.text).not.toContain("Nur intern.");
  }
  const url = receipt ?? /https?:\/\/\S+\/de\/appeal\?token=[A-Za-z0-9_-]{43}/.exec(mail?.text ?? "")?.[0];
  expect(url).toBeTruthy();
  await page.goto(url!);
  await expect(page.getByText("E2E: Der Download war erreichbar.")).toBeVisible();
  await expect(page.getByText("Nur intern.")).toHaveCount(0);
  const message = `E2E: Der Link war erneut defekt. ${uid()}`;
  await page.getByLabel("Deine Begründung").fill(message);
  await page.getByRole("button", { name: "Widerspruch einreichen" }).click();
  await expect(page.getByText(/wird geprüft|ist eingegangen/)).toBeVisible();

  await admin.page.goto("/de/admin/appeals");
  const appeal = admin.page.locator("li", { hasText: message });
  await appeal.getByLabel("Begründung (geht per E-Mail an die betroffene Person)").fill("E2E: Der Link wird erneut geprüft.");
  await appeal.getByRole("button", { name: "Stattgeben" }).click();
  await expect(appeal).toHaveCount(0);
  if (reporter) expect((await waitForMail(reporter.email, /Widerspruch stattgegeben/, since)).text).toContain("erneute Prüfung geöffnet");
  else {
    await page.goto(url!);
    await expect(page.getByText(/wurde am .* stattgegeben/)).toBeVisible();
    await expect(page.getByText("Offen", { exact: true })).toBeVisible();
  }
  await admin.page.goto("/de/admin/reports");
  await expect(report).toBeVisible();
});

test("Kategorien und Tags anlegen, umbenennen und löschen", async ({ browser }) => {
  const { page } = await createAdmin(browser);
  const slug = `e2e-${uid()}`;

  // Tag anlegen
  await page.goto("/de/admin/tags");
  await page.locator("#tag-new-slug").fill(slug);
  await page.locator("#tag-new-de-name").fill("E2E Schlagwort");
  await page.locator("#tag-new-en-name").fill("E2E keyword");
  await page.getByRole("button", { name: "Tag anlegen" }).click();
  const tag = page.locator("li", { hasText: slug });
  await expect(tag).toBeVisible();
  await expect(page.locator("#tag-new-slug")).toHaveValue("");

  // Doppelter Slug wird abgelehnt
  await page.locator("#tag-new-slug").fill(slug);
  await page.locator("#tag-new-de-name").fill("Doppelt");
  await page.locator("#tag-new-en-name").fill("Duplicate");
  await page.getByRole("button", { name: "Tag anlegen" }).click();
  await expect(page.getByText("Dieses Kürzel ist bereits vergeben")).toBeVisible();

  // Umbenennen
  await tag.locator("summary").first().click();
  await tag.getByLabel("Name (Deutsch)").fill("E2E Umbenannt");
  await tag.getByRole("button", { name: "Speichern" }).click();
  await expect(tag.getByText("Gespeichert.")).toBeVisible();
  await expect(tag.locator("summary").first()).toContainText("E2E Umbenannt");

  // Löschen
  await tag.locator("summary", { hasText: "Löschen" }).click();
  await tag.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(tag).toHaveCount(0);

  // Kategorie: Kürzel eines bestehenden Projekts ist reserviert
  await page.goto("/de/admin/categories");
  await page.locator("#category-new-slug").fill("gelenkbus-gl18");
  await page.locator("#category-new-de-name").fill("Kollision");
  await page.locator("#category-new-en-name").fill("Collision");
  await page.getByRole("button", { name: "Kategorie anlegen" }).click();
  await expect(page.getByText("Dieses Kürzel ist bereits vergeben")).toBeVisible();

  await page.locator("#category-new-slug").fill(slug);
  await page.locator("#category-new-de-name").fill("E2E Haltestellen");
  await page.locator("#category-new-en-name").fill("E2E bus stops");
  await page.locator("#category-new-icon").selectOption("map");
  await page.getByRole("button", { name: "Kategorie anlegen" }).click();
  const category = page.locator("li", { hasText: `/mods/${slug}` });
  await expect(category).toBeVisible();

  // Öffentlich erreichbar, solange sie existiert; Umbenennen wirkt sofort
  const visitor = await browser.newPage();
  await visitor.goto(`/de/mods/${slug}`);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("E2E Haltestellen");
  await category.locator("summary").first().click();
  await category.getByLabel("Name (Deutsch)").fill("E2E Wartehallen");
  await category.getByRole("button", { name: "Speichern" }).click();
  await expect(category.getByText("Gespeichert.")).toBeVisible();
  await visitor.goto(`/de/mods/${slug}`);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("E2E Wartehallen");

  await category.locator("summary", { hasText: "Löschen" }).click();
  await category.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(category).toHaveCount(0);

  const gone = await visitor.goto(`/de/mods/${slug}`);
  expect(gone?.status()).toBe(404);
  await expect(visitor.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();
  await visitor.close();
});

test("Admin-Unterseiten sind für normale Nutzer nicht erreichbar", async ({ page }) => {
  await registerAndVerify(page, uniqueUser());
  for (const path of ["/de/admin/reports", "/de/admin/users", "/de/admin/categories", "/de/admin/tags", "/de/admin/audit"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Adminbereich" })).toHaveCount(0);
  }
});
