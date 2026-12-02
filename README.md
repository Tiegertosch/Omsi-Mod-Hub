<p align="center">
  <a href="README.md">🇩🇪 Deutsch</a> · <a href="README.en.md">🇬🇧 English</a>
</p>

<p align="center">
  <img src="docs/images/made-with-ai.png" alt="Made with AI – dieses Projekt wurde mit KI erstellt" width="400">
</p>

# OMSI Mod Hub

Internationales Katalog- und Downloadportal für Mods des Omnibus-Simulators **OMSI 2** (Arbeitstitel).

Spieler finden Mods, sehen Voraussetzungen, Versionen und Kompatibilität und gelangen zur Originalquelle des Erstellers. Das Portal **hostet selbst keine Mod-Archive** – Downloads verweisen immer auf externe Seiten, die klar als solche gekennzeichnet sind.

> **Status:** Öffentliche Beta. Öffentlicher Bereich, Benutzerkonten, Creator-Dashboard und Adminbereich (Freigaben, Ausblenden, Meldungen, Sperren, Kategorien/Tags, Protokoll) sind umgesetzt. Was noch fehlt, steht unter [Bekannte Einschränkungen](#bekannte-einschränkungen) und [Nächste Schritte](#nächste-schritte).
>
> OMSI ist eine Marke der jeweiligen Rechteinhaber. OMSI Mod Hub ist ein Community-Projekt und kein offizielles Angebot der Entwickler oder Publisher.

## Funktionsumfang (aktueller Stand)

| Bereich | Stand |
| --- | --- |
| Startseite mit Kategorien, neuen, aktualisierten und beliebten Projekten, Creatorn | ✅ aus der Datenbank |
| Mod-Katalog `/mods` und Kategorien `/mods/busse`, `/mods/karten`, … | ✅ |
| Serverseitige Suche, Tag-Filter (UND), Preisfilter (Freeware/Payware), Sortierung, Pagination, teilbare URLs | ✅ |
| Projekt-Detailseite mit Versionen, Changelog, Installation, Voraussetzungen, Lizenz, Mitwirkenden | ✅ |
| Voraussetzungen & benötigte Add-ons als Liste: Name, optionaler Link, Freeware („Download“) oder Payware („Zum Shop“) | ✅ |
| Merkliste: Projekte merken (Knopf auf der Projektseite, Gäste werden zur Anmeldung geführt), Übersicht unter `/dashboard/favorites` | ✅ |
| E-Mail bei neuen Versionen gemerkter Projekte: standardmäßig an, abschaltbar in den Einstellungen (Konto) und per Abmeldelink in jeder Mail (auch Ein-Klick-Abmeldung `List-Unsubscribe`), höchstens eine Runde pro Projekt in 6 Stunden | ✅ |
| Benötigte Projekte im Hub: im Editor per Suche auswählbar (nur veröffentlichte, höchstens 20), auf der Projektseite unter „Voraussetzungen“ verlinkt, umgekehrt „Wird benötigt von“ | ✅ |
| Projekte als Freeware oder Payware: Payware mit Badge auf Karten und Projektseite, Downloadbuttons „Zum Shop“ | ✅ |
| Externe Downloadlinks mit Kennzeichnung, Zählung der Aufrufe über `/go/[id]` | ✅ |
| Meldefunktion (Server Action, Rate-Limit, Honeypot, CAPTCHA) | ✅ Bearbeitung unter `/admin/reports` |
| Creator-Verzeichnis und -Profile | ✅ |
| Deutsch/Englisch: sprachabhängige Routen, Metadaten, Fallback für Projekttexte | ✅ |
| SEO: Titel, Beschreibungen, Canonical, hreflang, Open Graph, Sitemap, robots.txt | ✅ |
| Zwischenspeicherung öffentlicher Daten (`use cache` mit Tags), echte HTTP-404 für unbekannte Projekte, Kategorien, Creator und Seiten | ✅ |
| Registrierung in zwei Schritten mit Fortschrittsanzeige: Kontodaten, dann 6-stelliger Code aus der E-Mail (eine Box pro Ziffer, erneut senden, Adresse korrigieren), Anmeldung (E-Mail oder Benutzername), Abmeldung | ✅ Better Auth |
| Passwort vergessen / zurücksetzen per E-Mail-Link | ✅ |
| Selbst gehostetes CAPTCHA [Cap](https://trycap.dev) (Proof-of-Work im Browser, Anzeige „Wird geprüft …“ direkt im Absende-Button) für Registrierung, Anmeldung, „Passwort vergessen“ und Meldungen; keine Daten an Dritte | ✅ |
| Dashboard und Einstellungen (Anzeigename, bevorzugte Sprache, Passwort ändern) | ✅ |
| Konto: E-Mail-Adresse ändern (Bestätigung über alte und neue Adresse), angemeldete Geräte anzeigen und abmelden, Konto mit allen Projekten löschen | ✅ |
| Zwei-Faktor-Anmeldung mit Authenticator-App und Backup-Codes (freiwillig, Pflicht für Admins) | ✅ |
| Rollen `user` / `creator` / `admin`, serverseitig geprüft; Adminübersicht (Kennzahlen, Meldungen, neue Konten) | ✅ |
| Creator werden (Creator-Profil), Projektliste, Editor in Tabs: Texte DE/EN mit Formatierung, Kategorie, Tags, Lizenz, Add-ons, Mitwirkende, Bilder, Downloads | ✅ |
| Titelbild und Screenshots: sicherer Upload (Signaturprüfung, ≤ 5 MB, Neukodierung zu WebP ohne Metadaten); auf der Projektseite gemeinsam in einem Karussell (Wischen, Pfeile, Vorschaubilder), Vorschaukarten zeigen nur das Titelbild | ✅ |
| Versionen mit formatiertem Changelog und mehreren externen Downloadlinks | ✅ |
| Status: Entwurf → Einreichen → Freigabe/Zurückweisung (mit Begründung), Zurückziehen, Archivieren; Vorschau | ✅ |
| Projekt löschen (in jedem Status, Bestätigung mit Code per E-Mail) | ✅ |
| Admin: Freigabe-Warteschlange und Ausblenden/Wiedereinblenden veröffentlichter Projekte (mit Begründung) `/admin/projects` | ✅ |
| Admin: Meldungen bearbeiten (offen → in Bearbeitung → erledigt/verworfen, interne Notiz) `/admin/reports` | ✅ |
| Admin: Konten suchen und befristet/unbefristet sperren (beendet Sitzungen, optional Projekte ausblenden, E-Mail mit Grund und Dauer) `/admin/users` | ✅ |
| Widerspruch gegen ausgeblendete oder zurückgewiesene Projekte, Kontosperren und verworfene Meldungen. Sechs Monate ab Entscheidung. Zugang per Mail oder privatem Gast-Statuslink, Bearbeitung unter `/admin/appeals` | ✅ |
| Admin: Kategorien und Tags anlegen, bearbeiten, löschen `/admin/categories`, `/admin/tags`; Projekte einer anderen Kategorie zuordnen; Protokoll mit Filter nach Bereich und Aktion, seitenweise `/admin/audit` | ✅ |
| Admin: Downloadlinks direkt am Projekt oder aus einer Meldung heraus als defekt markieren, sperren (mit Begründung, E-Mail an den Creator) oder freigeben; gesperrte Links verschwinden öffentlich, `/go` liefert 404, die Sperre bleibt auch bei einer URL-Änderung durch den Creator | ✅ |
| Automatische Downloadlink-Prüfung: Bei zwei bestätigten 404/410-Antworten erscheint ein Hinweis für die Moderation | ✅ |
| E-Mail an Creator bei Freigabe, Zurückweisung, Ausblenden, Wiedereinblenden und nach der Entscheidung über einen Widerspruch | ✅ |
| E-Mails als gestaltetes HTML im Stil der Website (dunkle Kopfzeile, Button für den Hauptlink) mit Klartext-Fassung | ✅ |
| Mail-Warteschlange: Versand im Hintergrund mit Wiederholung bei SMTP-Fehlern, Codes vor Benachrichtigungen, Inhalt nach dem Versand gelöscht, eigener Health-Check `/api/health/mail` | ✅ |
| Fehlerüberwachung: `/api/health/application` meldet ab fünf unerwarteten Serverfehlern in zehn Minuten einen Fehler an den externen Monitor | ✅ |
| Rechtliche Seiten: Impressum, Datenschutzerklärung, versionierte Nutzungsbedingungen mit Zustimmung bei neuen Fassungen | ✅ |

## Technologie

- **Next.js 16.4** (App Router, Cache Components, Turbopack), **React 19.3**, **TypeScript** (strict)
- **Tailwind CSS 4** mit eigenen Design-Tokens, Icons von **lucide-react**
- **Prisma 7.10** mit **PostgreSQL** (Treiber-Adapter `@prisma/adapter-pg`)
- **Better Auth 1.7** (E-Mail/Passwort, Plugins `username` und `admin`), **nodemailer** für E-Mails
- **next-intl 4** für Internationalisierung
- **Zod 4** für Validierung
- **Vitest 5** (Unit) und **Playwright 1.64** (End-to-End)
- Paketmanager **pnpm 12**

Begründungen und Architekturentscheidungen: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Voraussetzungen

- Node.js **≥ 20.19** (getestet mit 24.22)
- pnpm **12** (`npm install -g pnpm`)
- **PostgreSQL** (getestet mit 18; unter Windows über den offiziellen Installer)

## Installation

Einmalig eine Rolle und eine Datenbank anlegen (fragt nach dem Passwort des Nutzers `postgres`; `CREATEDB` braucht Prisma lokal für eine Hilfsdatenbank beim Erzeugen von Migrationen):

```bash
psql -U postgres -h localhost \
  -c "CREATE ROLE omsi_mod_hub LOGIN CREATEDB PASSWORD 'EIGENES-PASSWORT';" \
  -c "CREATE DATABASE omsi_mod_hub OWNER omsi_mod_hub;"
```

Unter Windows liegt `psql` unter `C:\Program Files\PostgreSQL\<Version>\bin\psql.exe`.

```bash
pnpm install          # installiert Abhängigkeiten und erzeugt den Prisma-Client
cp .env.example .env  # Windows PowerShell: Copy-Item .env.example .env
                      # → DATABASE_URL (Passwort) und BETTER_AUTH_SECRET setzen
pnpm db:migrate       # wendet die Migrationen an
pnpm db:seed          # Kategorien, Tags und gekennzeichnete Beispieldaten
pnpm dev              # http://localhost:3000
```

pnpm 12 führt Build-Skripte von Abhängigkeiten nur nach Freigabe aus. Die benötigten Freigaben (`prisma`, `@prisma/engines`, `esbuild`) stehen bereits in `pnpm-workspace.yaml`; `better-sqlite3` kommt nur indirekt über Prisma Studio mit und wird nicht gebaut.

## Umgebungsvariablen

| Variable | Pflicht | Beschreibung |
| --- | --- | --- |
| `DATABASE_URL` | ja | PostgreSQL-Verbindung, z. B. `postgresql://omsi_mod_hub:PASSWORT@localhost:5432/omsi_mod_hub`. |
| `NEXT_PUBLIC_SITE_URL` | empfohlen | Öffentliche Basis-URL ohne abschließenden Slash; wird für Canonical-URLs, Sitemap und Open Graph verwendet. Standard: `http://localhost:3000`. |
| `BETTER_AUTH_SECRET` | ja | Zufälliges Secret (≥ 32 Zeichen) zum Signieren von Sessions und Tokens. Erzeugen: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `CAP_SECRET` | ja | Eigenes zufälliges Secret (≥ 32 Zeichen) für Cap, das selbst gehostete CAPTCHA. Signiert die Challenges; erzeugen wie `BETTER_AUTH_SECRET`. |
| `BETTER_AUTH_URL` | ja | Öffentliche URL der App. Links in E-Mails zeigen dorthin; muss zur aufgerufenen Adresse passen. |
| `MAIL_TRANSPORT` | ja in Produktion | `file` (Entwicklung: Mails als JSON in `./.dev-mail`), `console` (Entwicklung) oder `smtp`. Ohne Angabe gilt lokal `file`; in Produktion schlägt der Versand dann fehl. |
| `SMTP_URL`, `MAIL_FROM` | bei `smtp` | z. B. `smtps://user:pass@smtp.example.com:465` und `OMSI Mod Hub <no-reply@example.com>` |
| `MAIL_SEND_INTERVAL_MS` | nein | Pause zwischen zwei SMTP-Sendungen in Millisekunden (Standard 2000), schont die Limits des Mailanbieters. |
| `MAIL_HOURLY_LIMIT` | empfohlen bei `smtp` | Höchstzahl der SMTP-Sendeversuche pro Stunde (Limit des Mailanbieters, z. B. `90` bei 100/Stunde). Benachrichtigungen nutzen höchstens 80 %, der Rest bleibt für Codes und Kontomails; darüber warten Mails auf die nächste Stunde. Ohne Angabe kein Limit. |
| `PROJECT_REVIEW_REQUIRED` | nein | `true` (Standard): Einreichungen brauchen eine Admin-Freigabe. `false`: Einreichen veröffentlicht direkt. |
| `LINK_CHECK_ENABLED` | nein | Automatische Downloadlink-Prüfung. In Produktion standardmäßig an, lokal mit `true` aktivierbar. |
| `UPLOAD_DIR` | nein | Ablage hochgeladener Bilder, Standard `./storage/uploads` (nicht in `public/`, Auslieferung über `/media/…`). |
| `MEDIA_STORAGE` | nein | `local` (Standard) oder `s3` für einen privaten S3-kompatiblen Bucket. Einrichtung und Bildkopie stehen in [DEPLOYMENT.md](docs/DEPLOYMENT.md). |

Vorlage: [.env.example](.env.example). Echte Zugangsdaten gehören nie ins Repository.

## Konten und Rollen

- **Registrierung** erfordert eine bestätigte E-Mail-Adresse, bevor eine Anmeldung möglich ist. Nach der Registrierung öffnet sich `/confirm-email` für den 6-stelligen Code; wer sich unbestätigt anmeldet, landet dort ebenfalls und bekommt einen neuen Code. Lokal steht der Code im Betreff der neuesten Datei unter `.dev-mail/`.
- **Rollen:** `user` (Standard), `creator`, `admin`. Rollen lassen sich weder bei der Registrierung noch über die API ändern – nur serverseitig.
- **Erstes Admin-Konto:** Konto normal registrieren und bestätigen, dann lokal auf dem Server ausführen:
  ```bash
  pnpm user:set-role deine@adresse.example admin
  ```
  Die Änderung wird im Audit-Log protokolliert. Es gibt bewusst keine Web-Route und keinen Seed dafür.
- **Creator:** Jedes bestätigte Konto kann unter *Dashboard → Meine Projekte* selbst ein Creator-Profil anlegen und erhält damit die Rolle `creator` (protokolliert). Projekte durchlaufen: Entwurf → *Zur Prüfung einreichen* (Checkliste: Texte in der Originalsprache, Kategorie, Lizenz, mindestens eine Version mit Link) → Freigabe oder Zurückweisung mit Begründung unter `/admin/projects`. Veröffentlichte Projekte bleiben bearbeitbar; Änderungen sind sofort öffentlich. Das URL-Kürzel ist nach der ersten Veröffentlichung fest.
- **Geschützte Bereiche:** `/dashboard` (angemeldet) und `/admin` (Rolle `admin`; andere erhalten eine 404). Die Prüfung erfolgt serverseitig in jeder Seite und jeder Server Action; der Proxy leitet ohne Session-Cookie nur vorab zum Login.

## Datenbank

| Befehl | Zweck |
| --- | --- |
| `pnpm db:migrate` | Migration aus Schemaänderungen erzeugen und anwenden (Entwicklung) |
| `pnpm db:deploy` | Vorhandene Migrationen anwenden (Produktion/CI) |
| `pnpm db:seed` | Kategorien und Tags anlegen bzw. aktualisieren; Beispieldaten neu erzeugen |
| `SEED_SAMPLES=false pnpm db:seed` | Nur Stammdaten, keine Beispieldaten |
| `pnpm db:clear-samples` | Alle Beispieldaten (`isSample = true`) entfernen |
| `pnpm db:reset` | Datenbank zurücksetzen, alle Migrationen und den Seed neu ausführen (**löscht alle Daten**) |
| `pnpm db:studio` | Prisma Studio öffnen |
| `pnpm user:set-role <email> <user\|creator\|admin>` | Rolle eines bestätigten Kontos setzen (lokales CLI, mit Audit-Log). Admins müssen danach in den Einstellungen die Zwei-Faktor-Anmeldung einrichten. |
| `pnpm user:disable-2fa <email>` | Notfall: Zwei-Faktor-Anmeldung eines Kontos abschalten, wenn App und Backup-Codes verloren sind (meldet alle Geräte ab, mit Audit-Log) |
| `pnpm mail:test <email>` | SMTP-Konfiguration prüfen und eine Testmail senden |
| `pnpm cap:assets` | Dateien des Cap-Widgets aus `node_modules` nach `public/cap` kopieren (nach einem Update von `cap-widget` oder `@cap.js/wasm`) |
| `pnpm data:cleanup` | Löschfristen anwenden: alte Rate-Limit-Einträge, abgelaufene Sitzungen, Codes und CAPTCHA-Einträge, Moderationsentscheidungen ohne Widerspruch nach Fristablauf bzw. abgeschlossene Widersprüche nach 6 Monaten, nach 7 Tagen unbestätigte Konten, abgeschlossene Meldungen nach 6 und Protokolleinträge nach 12 Monaten (auf dem Server täglich per Timer) |

**Beispieldaten:** Alle Creator und Projekte aus dem Seed sind fiktiv, mit `isSample = true` markiert, in der Oberfläche als „Beispieldaten“ gekennzeichnet, per `noindex` von Suchmaschinen ausgeschlossen und verlinken nur auf `example.com`. Die Illustrationen unter `public/samples/` wurden eigens erstellt. Der Seed legt **keine Admin-Konten und keine Passwörter** an.

**Backups:** `pg_dump --format=custom "postgresql://…"`; auf dem Server übernimmt das `deploy/backup.sh` (siehe docs/DEPLOYMENT.md).

## Entwicklung, Tests und Build

Für Tests mit einer frischen lokalen PostgreSQL-Instanz und Beispieldaten:

```powershell
node scripts/test-local.mjs
node scripts/test-local.mjs --e2e tests/e2e/admin.spec.ts --grep "ohne Meldung"
```

Der erste Befehl erzeugt die Next.js-Routentypen, prüft TypeScript und ESLint und startet die Unit- und Integrationstests. Der zweite baut zusätzlich für Playwright. Ohne Dateifilter führt `--e2e` alle Browser-Tests aus. Der Testbuild nutzt Webpack und Systemschriften, damit er keine Google Fonts laden muss. Er liegt unter `.test-env/next`.

Die Testumgebung verwendet eine temporäre Datenbank mit eigenen Zugangsdaten sowie getrennte Upload- und Mail-Verzeichnisse. PostgreSQL bindet nur an die lokale Loopback-Adresse und wird nach dem Lauf beendet. E-Mails werden als Dateien abgelegt. Der S3-Integrationstest verwendet einen lokalen HTTP-Testserver. Voraussetzung sind Node.js, die installierten Projektabhängigkeiten und PostgreSQL-Programme (`initdb`, `pg_ctl`). Unter Windows ist `C:\Program Files\PostgreSQL\18\bin` der Standard. Einen anderen Pfad kannst du mit `OMSI_TEST_POSTGRES_BIN` angeben. Browser-Tests brauchen zusätzlich Chromium für Playwright.

| Befehl | Zweck |
| --- | --- |
| `pnpm dev` | Entwicklungsserver |
| `pnpm typecheck` | Routen-Typen erzeugen und TypeScript prüfen |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit-Tests (Vitest) |
| `pnpm check` | typecheck + lint + test |
| `pnpm build` / `pnpm start` | Produktionsbuild / -server |
| `pnpm test:e2e` | Playwright-Tests gegen den Produktionsbuild (vorher `pnpm build`, DB geseedet) |

Für die E2E-Tests einmalig den Browser installieren: `pnpm exec playwright install chromium`. Die Tests starten einen eigenen Server auf Port 3000 (muss zu `BETTER_AUTH_URL` passen; ein schon laufender Server, z. B. `pnpm dev`, wird nicht mitbenutzt – der Lauf bricht dann ab). Der Testserver schreibt Mails in einen eigenen Ordner `.e2e-mail/`, `.dev-mail/` bleibt unberührt. Läuft gerade `pnpm dev` auf Port 3000, auf einen anderen Port ausweichen: `E2E_PORT=3001 BETTER_AUTH_URL=http://localhost:3001 pnpm test:e2e`. Angelegte Testkonten (`@e2e.example.com`) samt Projekten, Meldungen, Protokolleinträgen und Test-Mails sowie Test-Kategorien/-Tags (`e2e-…`) werden danach automatisch entfernt, ebenso Gast-Meldungen aus Tests (Text beginnt mit „E2E“).

## Betrieb / Deployment

Die erste Beta läuft auf einem eigenen Linux-Server (Node.js mit systemd, Caddy als HTTPS-Reverse-Proxy, PostgreSQL auf demselben Server, Bilder auf der Festplatte). Die Schritt-für-Schritt-Anleitung steht in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), die Dateien dazu unter [deploy/](deploy/):

- `deploy.sh`: Deployment mit Release-Ordnern, Health-Check und automatischem Rollback
- `backup.sh`: tägliches Backup von Datenbank und Bildern, optional mit Kopie auf eine Hetzner Storage Box (`BACKUP_REMOTE`)
- `omsi-mod-hub-cleanup.timer`: tägliche Datenbereinigung nach den Löschfristen
- systemd-Units, `Caddyfile.example`, `env.production.example`

`GET /api/health` meldet, ob die App und die Datenbank erreichbar sind; der Endpunkt ist für das Monitoring gedacht.

## Projektstruktur

```
messages/              UI-Texte (de.json, en.json)
prisma/                Schema, Migrationen, Seed
public/cap/            Cap-Widget (kopiert aus node_modules, plus eigener Loader load.js)
public/samples/        eigene Illustrationen für Beispieldaten
src/
  app/
    [locale]/          lokalisierte Seiten (Start, mods, creators, search, legal,
                       login, register, confirm-email, forgot-/reset-password, verify-email, dashboard, admin)
    api/auth/[...all]/ Better-Auth-Endpunkte
    api/cap/[scope]/   Cap: Challenge ausgeben und Lösung gegen Einmal-Token einlösen
    go/[linkId]/       Weiterleitung zu externen Downloads (zählt Aufrufe)
    sitemap.ts, robots.ts, icon.svg
  components/
    layout/            Header, Footer, Navigation, Sprachumschaltung, Suche
    mods/              Projektkarten, Katalog, Detailansicht, Downloadlinks, Meldeformular
    creators/          Creator-Karten
    auth/, account/    Anmeldeformulare, Konto-Menü, Einstellungsformulare
    editor/, creator/  Projekteditor (Daten, Medien, Versionen, Status), Creator-Profil
    admin/             Navigation, Moderation, Meldungen, Sperren, Kategorie-/Tag-Formulare
    ui/                Basiskomponenten (Button, Badge, Formularfelder, Leer-/Lade-/Hinweiszustände)
  i18n/                next-intl: Routing, Navigation, Request-Konfiguration
  lib/                 auth.ts (Better-Auth-Konfiguration) und reine Hilfsfunktionen
  server/
    session.ts         Data Access Layer: aktueller Nutzer, requireUser/requireAdmin
    data/              Datenbankabfragen (nur serverseitig)
    actions/           Server Actions (Anmeldung, Konto, Projekte, Moderation, Meldungen, Konten, Kategorien/Tags)
    admin-action.ts    gemeinsame Prüfung für Admin-Actions (Rolle, Rate-Limit)
    emails.ts          lokalisierte E-Mail-Texte (Bestätigungscode, Passwort, E-Mail-Änderung, Moderationsentscheidungen)
    mail.ts            sendMailInBackground(): Mail in die Warteschlange legen
    mail-outbox.ts     Warteschlange (Versandlauf, Wiederholung), gestartet aus src/instrumentation.ts
    mail-transport.ts  eigentlicher Versand (file/console/smtp)
    images.ts, storage.ts  Bildprüfung/-neukodierung (sharp) und Ablage
  app/media/[key]/     Auslieferung hochgeladener Bilder
  proxy.ts             Spracherkennung, Vorab-Weiterleitung geschützter Bereiche
scripts/               set-role.ts (Rollen per CLI), send-test-mail.ts (SMTP-Test), cleanup-e2e.ts
deploy/                Server-Konfiguration und Skripte (siehe docs/DEPLOYMENT.md)
tests/
  unit/                Vitest
  e2e/                 Playwright
```

## Bekannte Einschränkungen

- **Moderation:** Admin-Rechte werden per CLI vergeben und entzogen. Admins können nicht gesperrt werden. Bei einer Kontosperre kann die Moderation Projekte mit ausblenden. Eine Freigabe prüft die Moderation separat. Grund, Dauer und Widerspruchslink stehen in der Sperrmail an das bestätigte Konto. Kategorien sind einstufig verwaltbar. Kürzel von Kategorien und Tags sind nach dem Anlegen fest.
- **Benachrichtigungen** werden ohne Warteschlange im Hintergrund versendet; schlägt der Versand fehl, wird das nur protokolliert (kein erneuter Versuch). An Beispielkonten wird nichts gesendet.
- **Bildspeicher:** Standardmäßig liegen Uploads im Dateisystem (`UPLOAD_DIR`). Alternativ unterstützt die App einen privaten S3-kompatiblen Bucket. Die Backup-Konfiguration muss zum aktiven Speicher passen.
- **Reihenfolge von Screenshots** lässt sich noch nicht ändern (Upload-Reihenfolge); Bildbeschreibungen nur beim Hochladen.
- **Mail-Warteschlange:** Der Versandlauf läuft im Serverprozess (eine Instanz; bei mehreren Instanzen verhindert die Reservierung doppelten Versand). Ein Fehlschlag ist erst nach dem nächsten Versuch sichtbar; Codes, deren Gültigkeit abläuft, werden nicht mehr verschickt.
- **SMTP-Versand:** Die E2E-Tests nutzen `MAIL_TRANSPORT=file`. Den SMTP-Zugang prüft `pnpm mail:test <adresse>` (auf der Beta mit einem echten SMTP-Anbieter im Einsatz).
- **IP-basierte Rate-Limits** lesen `X-Forwarded-For`. Das ist nur hinter einem Reverse Proxy belastbar, der diesen Header setzt bzw. überschreibt; direkt im Internet ließe sich das IP-Limit umgehen. Limits pro Konto/E-Mail bleiben wirksam.
- **Benutzernamen** sind nach der Registrierung unveränderlich (Teil der Profil-URL). Admins können ihr Konto nicht selbst löschen; die Rolle wird zuvor per CLI entzogen. Beim Löschen eines Kontos entstehen Protokolleinträge `user.self_delete` ohne Akteur; das E2E-Aufräumskript (`scripts/cleanup-e2e.ts`) entfernt sie bewusst nicht, weil sie sich nicht von echten unterscheiden lassen.
- **Zwischenspeicherung:** Öffentliche Daten sind gecacht (Details in ARCHITECTURE.md). Listen und Katalog zeigen nach einer Änderung für eine Anfrage noch den alten Stand; Aufrufzähler sind bis zu einige Minuten alt. Änderungen direkt in der Datenbank (Seed, Prisma Studio, CLI) erscheinen erst nach Ablauf der Cache-Dauer oder nach einem Neustart. Der Cache liegt im Arbeitsspeicher – für mehrere Server-Instanzen ist ein gemeinsamer Cache-Handler nötig. `pnpm build` braucht Zugriff auf die Datenbank.
- **404-Prüfung im Proxy:** Für Projekt-, Kategorie-, Creator- und Rechtsseiten fragt der Proxy pro Aufruf (auch für Prefetches) die Datenbank über eindeutige Indizes ab. Bei sehr viel Verkehr wäre ein kurzer Zwischenspeicher dafür sinnvoll.
- **Suche:** Teilwortsuche über eine normalisierte Spalte mit PostgreSQL-Trigrammindex (`pg_trgm`). Bei einer Suchanfrage steht standardmäßig Relevanz im Vordergrund. Exakte Titel und anschließend weitere Titeltreffer haben Vorrang. Datum, Aktualisierung und Beliebtheit sind als Sortierung wählbar.
- **Linkaufrufe** werden ohne Bot-Erkennung über die User-Agent-Heuristik hinaus gezählt und sind daher eine Näherung.
- **Sprachumschaltung:** Bis die Seite im Browser geladen ist (Hydration), führt der Sprachlink zur Startseite der anderen Sprache; danach auf dieselbe Seite samt Suchparametern. Der statische Seitenrahmen kennt den aktuellen Pfad nicht.
- **Nur Dark Mode**; ein helles Theme ist nicht geplant, solange es keinen Bedarf gibt.
- **Rechtstexte:** Das Impressum enthält die Angaben aus dem Impressums-Service (online-impressum.de). Die Datenschutzerklärung basiert auf dem Generator von WBS Legal, ist um die Angaben zu OMSI Mod Hub ergänzt (Konto, Cookies, E-Mail-Versand über checkdomain, Löschfristen u. a.) und liegt als `content/legal/privacy.de.md`, die englische Fassung als `privacy.en.md` (neue Fassung: Dateien ersetzen; fehlt eine Sprachfassung, zeigt die Seite den deutschen Text mit Hinweis). Die Nutzungsbedingungen liegen versioniert unter `content/legal/terms/<fassung>.de.md` (maßgeblich) und `.en.md` (Lesefassung); eine neue Fassung wird in `src/lib/legal.ts` eingetragen, angemeldete Nutzer müssen ihr dann per Popup zustimmen oder ihr Konto schließen. Die Bedingungen sind rechtlich geprüft. Registrierung ab 16 Jahren (Bestätigung per Checkbox).
- **CAPTCHA braucht JavaScript:** Registrierung, Anmeldung, „Passwort vergessen“ und Meldungen funktionieren nur mit JavaScript (Proof-of-Work im Browser); ohne JavaScript erscheint ein Hinweis und der Server lehnt ab. Alle anderen Formulare funktionieren weiter ohne JavaScript. Das Absenden dauert je nach Gerät ein bis wenige Sekunden. Cap läuft ohne die optionale Browser-Instrumentierung (Erkennung automatisierter Browser).
- **Content-Security-Policy ohne Nonces:** Nonces würden jede Seite dynamisch rendern und vertragen sich nicht mit Partial Prerendering. Inline-Skripte sind deshalb erlaubt; Skripte, Verbindungen, Frames, Plugins und Formularziele sind auf die eigene Herkunft beschränkt (`next.config.ts`).

## Nächste Schritte

1. **Skalierung:** Verwaltete Datenbank mit Point-in-Time-Recovery, gemeinsamer Cache-Handler bei mehreren Instanzen.

## Mitmachen

Feedback, Fehlerberichte und Vorschläge sind willkommen – am besten als Issue. Für größere Änderungen bitte vorher ein Issue eröffnen, damit wir die Richtung abstimmen können. Vor einem Pull Request `pnpm check` und `pnpm build && pnpm test:e2e` ausführen.

Sicherheitslücken bitte **nicht** als öffentliches Issue melden, sondern wie in [SECURITY.md](SECURITY.md) beschrieben.

## Lizenz

Copyright © 2026 SirTiegertosch

Dieses Projekt steht unter der **GNU Affero General Public License v3.0** ([LICENSE](LICENSE)). Wer den Code verändert und als Website betreibt, muss den Nutzern den geänderten Quellcode ebenfalls unter dieser Lizenz zugänglich machen.

Nicht von der Lizenz erfasst sind die Rechtstexte unter `content/legal/` (u. a. mit einem Generator erstellt) und die Impressumsangaben in `messages/*.json`: Sie beziehen sich auf den Betrieb von omsi-modhub.de und dürfen nicht für eigene Seiten übernommen werden.
