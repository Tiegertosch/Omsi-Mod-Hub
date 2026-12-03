# Deployment: öffentliche Beta auf einem eigenen Server

Diese Anleitung bringt OMSI Mod Hub auf einen eigenen Linux-Server (VPS). Die Seite ist **öffentlich** unter der Hauptdomain erreichbar; `www.` und die frühere Beta-Subdomain leiten dauerhaft dorthin um. Bis zum 05.11.2026 lag die Beta hinter HTTP Basic Auth und `noindex` (siehe Git-Historie von `deploy/Caddyfile.example`); der einmalige Umzug steht unter *Betrieb*.

Ausgangspunkt: ein frisch angelegter Server mit **Ubuntu 24.04 LTS**. Alle Befehle sind zum Kopieren gedacht; Platzhalter in `GROSSBUCHSTABEN` ersetzen. Zeitbedarf beim ersten Mal: etwa 1–2 Stunden.

## Überblick

```
Internet ─► Caddy :443  (HTTPS über Let's Encrypt, www → Hauptadresse)
              └─► Next.js 127.0.0.1:3000   (systemd-Dienst „omsi-mod-hub“, Nutzer „omsi“)
                    ├─ PostgreSQL 18 localhost:5432        Datenbank „omsi_mod_hub“
                    ├─ /var/lib/omsi-mod-hub/uploads/       hochgeladene Bilder
                    └─ /var/lib/omsi-mod-hub/backups/       tägliche Backups
/opt/omsi-mod-hub/releases/<zeit>/   ein Ordner pro Deployment (Code + Build)
/opt/omsi-mod-hub/current            Symlink auf die aktive Version
/etc/omsi-mod-hub/env                Konfiguration und Secrets (nicht im Repo)
```

**Warum kein Docker?** `next build` rendert die öffentlichen Seiten mit den echten Daten vor und braucht deshalb Zugriff auf die Produktionsdatenbank. Beim Bauen direkt auf dem Server ist das einfach gegeben. Außerdem wird das native Bildmodul (`sharp`) passend für den Server installiert.

## Was du vorher brauchst

| Was | Hinweis |
|---|---|
| VPS | z. B. Hetzner Cloud **CX22** oder das aktuelle vergleichbare Modell (mind. 2 vCPU, 4 GB RAM, 40 GB SSD), Standort Deutschland, Ubuntu 24.04. Beim Anlegen deinen **SSH-Schlüssel** hinterlegen und **Backups** aktivieren. |
| AV-Vertrag | In der Hetzner-Konsole den Vertrag zur Auftragsverarbeitung abschließen (der Server verarbeitet personenbezogene Daten der Nutzer). |
| Domain | `DEINE-DOMAIN.de` als Hauptadresse und `www.DEINE-DOMAIN.de`. Zugriff auf die DNS-Einstellungen der Domain. |
| E-Mail-Postfach | Ein Postfach für den Versand, z. B. `no-reply@DEINE-DOMAIN.de`, mit SMTP-Server, Port (465 oder 587), Benutzername und Passwort. |
| GitHub | Admin-Zugriff auf das Repo, um einen Deploy Key einzutragen. |

## 1. Server vorbereiten

Als `root` anmelden (IP aus der Hetzner-Konsole):

```bash
ssh root@SERVER-IP
apt update && apt -y full-upgrade
```

**Eigenen Admin-Nutzer anlegen** (statt dauerhaft als root zu arbeiten) und den SSH-Schlüssel übernehmen:

```bash
adduser --gecos "" ADMIN-NAME          # Passwort für sudo vergeben
usermod -aG sudo ADMIN-NAME
rsync --archive --chown=ADMIN-NAME:ADMIN-NAME ~/.ssh /home/ADMIN-NAME
```

In einem **zweiten Terminal** testen, bevor du weitermachst: `ssh ADMIN-NAME@SERVER-IP` und `sudo -v`. Erst wenn das klappt, Passwort-Login und Root-Login abschalten:

```bash
sudo tee /etc/ssh/sshd_config.d/99-hardening.conf >/dev/null <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
EOF
sudo systemctl restart ssh
```

Ab hier alles als `ADMIN-NAME`.

**Firewall, automatische Sicherheitsupdates, Swap:**

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443
sudo ufw --force enable

sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

# 2 GB Swap als Reserve für den Build
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 2. Software installieren

```bash
# Werkzeuge (Build-Tools nur als Fallback für native Module)
sudo apt install -y git curl build-essential python3 \
  debian-keyring debian-archive-keyring apt-transport-https gnupg

# PostgreSQL 18 aus dem offiziellen PostgreSQL-Repository (gleiche Version wie lokal)
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-18
sudo systemctl enable --now postgresql

# Node.js 24 LTS (NodeSource)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
sudo corepack enable            # stellt „pnpm“ in der Version aus package.json bereit
node --version                  # v24.x

# Caddy (offizielles Paket)
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy
```

## 3. Dienstnutzer und Verzeichnisse

```bash
sudo adduser --system --group --home /home/omsi --shell /bin/bash omsi

sudo mkdir -p /opt/omsi-mod-hub/releases /var/lib/omsi-mod-hub/{uploads,backups} /etc/omsi-mod-hub
sudo chown -R omsi:omsi /opt/omsi-mod-hub /var/lib/omsi-mod-hub
sudo chmod 750 /var/lib/omsi-mod-hub
sudo chown omsi:omsi /etc/omsi-mod-hub && sudo chmod 700 /etc/omsi-mod-hub

# „omsi“ darf nur den eigenen Dienst neu starten (für deploy.sh)
echo 'omsi ALL=(root) NOPASSWD: /usr/bin/systemctl restart omsi-mod-hub' | sudo tee /etc/sudoers.d/omsi-mod-hub
sudo chmod 440 /etc/sudoers.d/omsi-mod-hub && sudo visudo -c
```

**Datenbank anlegen.** PostgreSQL lauscht standardmäßig nur auf `localhost` und ist von außen nicht erreichbar (Port 5432 ist in der Firewall auch nicht freigegeben).

Die Suchindizes benötigen das mit PostgreSQL ausgelieferte Modul `pg_trgm`. Die Migration aktiviert es in der Anwendungsdatenbank. Die unten angelegte Rolle ist Eigentümerin der Datenbank und kann die Erweiterung dort anlegen.

```bash
DB_PASS="$(openssl rand -hex 24)"
sudo -u postgres psql -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE omsi_mod_hub LOGIN PASSWORD '$DB_PASS';" \
  -c "CREATE DATABASE omsi_mod_hub OWNER omsi_mod_hub;"
echo "DATABASE_URL=\"postgresql://omsi_mod_hub:$DB_PASS@localhost:5432/omsi_mod_hub\""
```

Die letzte Zeile gibt die fertige `DATABASE_URL` aus – kopieren, sie kommt in Schritt 5 in die Konfiguration. Das Passwort wird sonst nirgends gespeichert.

## 4. Zugriff auf das private Repo (Deploy Key)

```bash
sudo -iu omsi
mkdir -p ~/.ssh && chmod 700 ~/.ssh   # der Systemnutzer hat noch keinen .ssh-Ordner
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "omsi-mod-hub-server"
cat > ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/github_deploy
  IdentitiesOnly yes
EOF
cat ~/.ssh/github_deploy.pub
```

Der letzte Befehl gibt den öffentlichen Schlüssel im Terminal aus: eine Zeile, die mit `ssh-ed25519` beginnt und mit `omsi-mod-hub-server` endet. Die ganze Zeile kopieren (nur die `.pub`-Datei; der private Schlüssel `github_deploy` bleibt auf dem Server) und auf GitHub eintragen: Repo → **Settings → Deploy keys → Add deploy key**, Titel z. B. „Beta-Server“, **„Allow write access“ nicht anhaken**. Dann testen (Fingerprint mit `yes` bestätigen):

```bash
ssh -T git@github.com          # „Hi Tiegertosch/Omsi-Mod-Hub! You've successfully authenticated…“
```

Code einmalig holen, um die Konfigurationsdateien zu kopieren:

```bash
git clone --depth 1 git@github.com:Tiegertosch/Omsi-Mod-Hub.git /tmp/omsi-setup
cp /tmp/omsi-setup/deploy/deploy.sh /tmp/omsi-setup/deploy/backup.sh /opt/omsi-mod-hub/
chmod 750 /opt/omsi-mod-hub/*.sh
cp /tmp/omsi-setup/deploy/env.production.example /etc/omsi-mod-hub/env
chmod 600 /etc/omsi-mod-hub/env
exit                            # zurück zu ADMIN-NAME
```

## 5. Konfiguration

```bash
sudo -u omsi nano /etc/omsi-mod-hub/env
```

- `DATABASE_URL`: die Zeile aus Schritt 3 („Datenbank anlegen“)
- `NEXT_PUBLIC_SITE_URL` und `BETTER_AUTH_URL`: `https://DEINE-DOMAIN.de`
- `BETTER_AUTH_SECRET`: **neu** erzeugen (nicht das lokale wiederverwenden):
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
- `CAP_SECRET`: genauso, ein eigenes zweites Secret für das CAPTCHA. Fehlt es, schlagen Registrierung, Anmeldung, „Passwort vergessen“ und Meldungen fehl.
- `SMTP_URL`: Port 465 → `smtps://BENUTZER:PASSWORT@SMTP-SERVER:465`, Port 587 → `smtp://…:587`. Sonderzeichen in Benutzer und Passwort URL-kodieren (`@` → `%40`, `:` → `%3A`, `#` → `%23`, `%` → `%25`). Ist der Benutzer die E-Mail-Adresse, wird daraus z. B. `no-reply%40DEINE-DOMAIN.de`.
- `MAIL_FROM`: Absender mit derselben Adresse wie das Postfach.
- `MAIL_HOURLY_LIMIT`: Stundenlimit des Mailanbieters mit etwas Puffer, z. B. `90` bei checkdomain Mail M (100 Mails pro Stunde). Benachrichtigungen nutzen höchstens 80 % davon, der Rest bleibt für Codes und Kontomails. Testmails mit `pnpm mail:test` zählen beim Anbieter mit, aber nicht in diesem Zähler – daher der Puffer.

**SMTP testen** (mit dem Testcode aus Schritt 4):

```bash
sudo -iu omsi
cd /tmp/omsi-setup && ln -s /etc/omsi-mod-hub/env .env
COREPACK_ENABLE_DOWNLOAD_PROMPT=0 pnpm install --frozen-lockfile
pnpm mail:test DEINE-EIGENE@ADRESSE.de
exit
```

Die Ausgabe nennt bei Fehlern die wahrscheinliche Ursache (Anmeldung, TLS/Port, Absender). Landet die Testmail im Spam, beim Mail-Anbieter SPF und DKIM für die Domain prüfen.

## 6. DNS, Caddy und Dienste

**DNS:** Bei deinem Domain-Anbieter für die Domain selbst (`@`) und für `www` je einen **A-Eintrag** → `SERVER-IP` anlegen (und, falls der Server IPv6 hat, je einen **AAAA-Eintrag**). MX-, SPF-, DKIM- und DMARC-Einträge des Mail-Anbieters bleiben unverändert. Prüfen, bis die IP erscheint:

```bash
getent hosts DEINE-DOMAIN.de www.DEINE-DOMAIN.de
```

**Caddy** (erst wenn der DNS-Eintrag wirkt, sonst schlägt das Zertifikat fehl):

```bash
sudo cp /tmp/omsi-setup/deploy/Caddyfile.example /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile  # E-Mail und Domain eintragen (ohne frühere Beta: beta.… weglassen)
sudo caddy fmt --overwrite /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
# Die Prüfung läuft als root und legt dabei die Log-Datei an – danach dem
# Caddy-Nutzer übergeben, sonst startet der Dienst mit „permission denied“.
sudo mkdir -p /var/log/caddy && sudo chown -R caddy:caddy /var/log/caddy
sudo systemctl restart caddy
sudo systemctl status caddy --no-pager   # „active (running)“
```

Bei einer späteren Änderung am Caddyfile genügt `sudo systemctl reload caddy`, sofern Caddy läuft.

**systemd-Dienste:**

```bash
sudo cp /tmp/omsi-setup/deploy/omsi-mod-hub.service \
        /tmp/omsi-setup/deploy/omsi-mod-hub-backup.service \
        /tmp/omsi-setup/deploy/omsi-mod-hub-backup.timer \
        /tmp/omsi-setup/deploy/omsi-mod-hub-cleanup.service \
        /tmp/omsi-setup/deploy/omsi-mod-hub-cleanup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable omsi-mod-hub
sudo systemctl enable --now omsi-mod-hub-backup.timer omsi-mod-hub-cleanup.timer
```

## 7. Erstes Deployment

```bash
sudo -iu omsi
INITIAL_SEED=1 /opt/omsi-mod-hub/deploy.sh
exit
```

`INITIAL_SEED=1` legt **nur beim ersten Mal** die Kategorien und Tags an (ohne Beispieldaten). Später nicht mehr verwenden, sonst werden im Adminbereich geänderte Namen und Icons überschrieben.

Prüfen:

```bash
curl -I https://DEINE-DOMAIN.de              # 307 (Weiterleitung auf /de oder /en)
curl -I https://www.DEINE-DOMAIN.de          # 308 → https://DEINE-DOMAIN.de/
curl https://DEINE-DOMAIN.de/api/health      # {"status":"ok"}
```

Aufräumen: `sudo rm -rf /tmp/omsi-setup`

## 8. Erstes Admin-Konto

1. Im Browser `https://DEINE-DOMAIN.de` öffnen, registrieren und die E-Mail bestätigen.
2. Auf dem Server die Rolle setzen:

```bash
sudo -iu omsi
cd /opt/omsi-mod-hub/current && pnpm user:set-role DEINE@ADRESSE.de admin
exit
```

3. Im Browser unter *Konto → Einstellungen* die Zwei-Faktor-Anmeldung mit einer Authenticator-App einrichten und die Backup-Codes sicher aufbewahren. Für Admins ist sie Pflicht; bis dahin leitet `/admin` zur Einrichtung.

Danach ist unter *Konto → Administration* der Adminbereich erreichbar.

**`BETTER_AUTH_SECRET` sicher aufbewahren:** Damit sind die Schlüssel der Authenticator-Apps und die Backup-Codes verschlüsselt. Geht er verloren oder wird er geändert, kommt kein Konto mit Zwei-Faktor-Anmeldung mehr herein (nur noch über das Skript unten). Die Env-Datei ist nicht Teil der Backups auf der Storage Box – den Wert zusätzlich im Passwortmanager ablegen.

**Notfall – App und Backup-Codes verloren:** Nach geprüfter Identität (Anfrage von der hinterlegten Adresse, Rückfrage) schaltet dieses Skript die Zwei-Faktor-Anmeldung ab und meldet alle Geräte ab:

```bash
sudo -iu omsi
cd /opt/omsi-mod-hub/current && pnpm user:disable-2fa ADRESSE@BEISPIEL.de
exit
```

## Betrieb

### Bestehenden OMSI Mod Hub aktualisieren

1. **Auf dem Entwicklungsrechner** im Repo auf `main` den Stand von GitHub abrufen. Bei der Vorbereitung lag der Monitoring-Commit bereits auf GitHub. Die dafür vorgemerkten Änderungen entsprachen dem Stand von GitHub. Der Abgleich unten zieht den lokalen Branch in diesem Fall vor, ohne Arbeitsdateien oder vorgemerkte Inhalte anzutasten. Wenn Git einen anderen Stand meldet, zuerst die Abweichung prüfen.

   ```powershell
   if ((git branch --show-current) -ne 'main') { throw "Bitte im lokalen Branch main starten." }
   git fetch origin
   if ($LASTEXITCODE -ne 0) { throw "GitHub konnte nicht abgerufen werden." }
   if ((git rev-parse HEAD) -ne (git rev-parse origin/main)) {
     git merge-base --is-ancestor HEAD origin/main
     if ($LASTEXITCODE -ne 0) { throw "Lokaler Branch und GitHub sind auseinandergelaufen." }
     git diff --cached --quiet origin/main
     if ($LASTEXITCODE -ne 0) { throw "Die vorgemerkten Änderungen weichen von GitHub ab." }
     git reset --soft origin/main
     if ($LASTEXITCODE -ne 0) { throw "Der lokale Branch konnte nicht vorgezogen werden." }
   }
   git status --short --branch
   ```

   Wenn alle angezeigten Änderungen zu diesem Release gehören, die Dateiliste nach `git add` kontrollieren und den Stand committen und veröffentlichen. Die vollständige SHA für Schritt 4 kopieren. Der Projektstand unter `docs/intern/` und die `.env` sind lokal.

   ```powershell
   git add -A -- .
   if ($LASTEXITCODE -ne 0) { throw "Dateien konnten nicht vorgemerkt werden." }
   git diff --cached --name-only
   git diff --cached --check
   if ($LASTEXITCODE -ne 0) { throw "Bitte die von Git gemeldeten Änderungen prüfen." }
   ```

   ```powershell
   git commit -m "Moderation, Suche und Markdown für den Rollout vorbereiten"
   if ($LASTEXITCODE -ne 0) { throw "Der Release-Commit wurde nicht erstellt." }
   git push origin main
   if ($LASTEXITCODE -ne 0) { throw "Der Release-Commit wurde nicht veröffentlicht." }
   git rev-parse HEAD
   ```
2. **Per SSH auf dem Server** zunächst den aktiven Commit festhalten, die tatsächlichen Laufzeitversionen prüfen und ein frisches Backup anstoßen. `pg_trgm` muss in PostgreSQL verfügbar sein. Die Migration aktiviert die Erweiterung in der Anwendungsdatenbank.

   ```bash
   readlink -f /opt/omsi-mod-hub/current
   sudo -iu omsi git -C /opt/omsi-mod-hub/current rev-parse HEAD
   /usr/bin/node --version
   sudo -iu omsi sh -c 'COREPACK_ENABLE_DOWNLOAD_PROMPT=0 pnpm --version'
   caddy version
   sudo -u postgres psql -d omsi_mod_hub -Atc "SELECT name, default_version FROM pg_available_extensions WHERE name = 'pg_trgm';"
   sudo systemctl start omsi-mod-hub-backup.service
   sudo journalctl -u omsi-mod-hub-backup.service -n 20 --no-pager
   ```

   Für die Projektskripte sind Node `24.23.0` und pnpm `12.15.0` in `package.json` eingetragen. Der laufende Dienst verwendet separat `/usr/bin/node`. Bei einer vorhandenen Node-24-LTS-Installation das App-Deployment und ein System-Node-Update zu unterschiedlichen Zeitpunkten durchführen, damit sich Startfehler zuordnen lassen. Erst nach erfolgreichem Backup und sichtbarer `pg_trgm`-Zeile fortfahren.
3. **Caddy vorbereiten.** In den bestehenden Block für die Hauptdomain die folgenden Zeilen aufnehmen. Der übrige Caddyfile enthält die servereigene Konfiguration. Bei Caddy vor 2.8 `skip_log` verwenden.

   ```caddyfile
   @private_appeal path /appeal /appeal/ /de/appeal /de/appeal/ /en/appeal /en/appeal/
   log_skip @private_appeal
   ```

   ```bash
   sudo cp -a /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.bak.$(date -u +%Y%m%d%H%M%S)"
   sudoedit /etc/caddy/Caddyfile
   sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && sudo systemctl reload caddy
   ```

4. **Das aktualisierte Deploy-Skript übernehmen und den geprüften Commit ausrollen.** `VOLLSTÄNDIGE_SHA` ersetzen. Die Befehle im inneren Block laufen als `omsi`. `EXPECTED_COMMIT` bricht vor Installation und Migration ab, falls `main` inzwischen auf einen anderen Stand zeigt.

   ```bash
   sudo -iu omsi
   (
     set -e
     export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
     export EXPECTED_COMMIT='VOLLSTÄNDIGE_SHA'
     deploy_source=$(mktemp -d)
     git clone --quiet --depth 1 --branch main git@github.com:Tiegertosch/Omsi-Mod-Hub.git "$deploy_source"
     cd "$deploy_source"
     test "$(git rev-parse HEAD)" = "$EXPECTED_COMMIT"
     version=$(pnpm --version)
     if [ "$version" != 12.15.0 ]; then
       echo "Erwartet: pnpm 12.15.0, gefunden: $version" >&2
       exit 1
     fi
     bash -n deploy/deploy.sh
     install -m 755 deploy/deploy.sh /opt/omsi-mod-hub/deploy.sh
     /opt/omsi-mod-hub/deploy.sh
   )
   exit
   ```

   Das Skript meldet den ausgecheckten Commit und den erfolgreichen Health-Check oder den Fehler. Es verwendet die vorhandene `.env` auf dem Server. Die Bilder laufen weiter über den lokalen Upload-Ordner, solange `MEDIA_STORAGE` fehlt oder `local` ist. Die automatische Downloadlink-Prüfung ist in Produktion standardmäßig aktiv. Wer sie erst später einschalten möchte, setzt vorher `LINK_CHECK_ENABLED="false"` in `/etc/omsi-mod-hub/env`.
5. **Nach dem Deploy prüfen.** Die ersten drei Abfragen sollen HTTP 200 liefern. Für die Header-Prüfung genügt die Seite ohne privates Token.

   ```bash
   curl -fsS https://omsi-modhub.de/api/health
   curl -fsS https://omsi-modhub.de/api/health/application
   curl -fsS https://omsi-modhub.de/api/health/mail
   curl -fsSI https://omsi-modhub.de/de/appeal | grep -i '^referrer-policy:'
   sudo journalctl -u omsi-mod-hub -n 60 --no-pager
   ```

   Erwartet wird `Referrer-Policy: no-referrer`. Im Browser ein vorhandenes Projektbild, die Katalogsuche, einen formatierten Changelog und im Adminbereich die Downloadlinks und Widersprüche prüfen. Den bestehenden Better-Stack-Monitor für den Anwendungs-Health-Check kontrollieren. Für einen vollständigen Moderationstest ein separates Testkonto und Testinhalte verwenden.

**Bei einem Startfehler oder fehlgeschlagenen Health-Check** versucht das Skript, den vorherigen Release wieder zu starten, und prüft dessen Erreichbarkeit. Die Datenbankmigrationen bleiben angewendet. Ältere Releases erwarten bei manchen Moderationsentscheidungen und Meldungen ein zugehöriges Projekt. Sobald Widerspruchsentscheidungen für Konten oder eigenständige Meldungen rechtswidriger Inhalte gespeichert wurden, kann ein älterer Release beim Lesen dieser Einträge im Adminbereich fehlschlagen. Bei Fehlern nach der Freigabe den Fehler auf Basis des neuen Releases beheben. Eine Datenbankwiederherstellung aus dem Backup würde spätere Änderungen verlieren.

**Update auf den neuesten Stand von `main`:**

```bash
sudo -iu omsi /opt/omsi-mod-hub/deploy.sh
```

Das Skript baut in einem neuen Ordner, die laufende Version bleibt bis zum Umschalten aktiv. Schlägt der Health-Check nach dem Neustart fehl, stellt es automatisch auf die vorherige Version zurück. Ändert sich `deploy/deploy.sh` oder `deploy/backup.sh` im Repo, die Kopie unter `/opt/omsi-mod-hub/` von Hand aktualisieren: `cp /opt/omsi-mod-hub/current/deploy/*.sh /opt/omsi-mod-hub/`.

**Manuelles Zurückstellen** auf eine ältere Version (Migrationen werden dabei nicht zurückgedreht):

```bash
sudo -iu omsi
ls /opt/omsi-mod-hub/releases
ln -sfn /opt/omsi-mod-hub/releases/ZEITSTEMPEL /opt/omsi-mod-hub/current
sudo systemctl restart omsi-mod-hub
```

**Logs:**

```bash
journalctl -u omsi-mod-hub -f            # App
sudo tail -f /var/log/caddy/omsi-mod-hub.log
systemctl list-timers 'omsi-mod-hub-*'
journalctl -u omsi-mod-hub-cleanup        # Ergebnis der Datenbereinigung
```

**Löschfristen:** Der Timer `omsi-mod-hub-cleanup` löscht täglich um 04:15 Uhr alte Rate-Limit-Einträge (enthalten IP-Adressen, nach 24 Stunden), abgelaufene Sitzungen, Codes und Links Konten, die nach 7 Tagen noch nicht bestätigt sind, abgeschlossene Meldungen 6 Monate nach dem Abschluss und Protokolleinträge nach 12 Monaten (`src/lib/retention.ts`). Caddy bewahrt Zugriffslogs höchstens 14 Tage auf (`roll_keep_for` im Caddyfile). Manuell: `sudo systemctl start omsi-mod-hub-cleanup`.

**Löschfristen auf einer bestehenden Beta nachrüsten** (einmalig, nach dem Deploy dieser Version):

```bash
sudo cp /opt/omsi-mod-hub/current/deploy/omsi-mod-hub-cleanup.service \
        /opt/omsi-mod-hub/current/deploy/omsi-mod-hub-cleanup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now omsi-mod-hub-cleanup.timer
sudo systemctl start omsi-mod-hub-cleanup && journalctl -u omsi-mod-hub-cleanup -n 5 --no-pager
# Im Caddyfile im log-Block die Zeile `roll_keep_for 336h` ergänzen (siehe deploy/Caddyfile.example):
sudo nano /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

### Optionaler S3-Speicher für Bilder

Im Standardbetrieb liegt der Bildspeicher in `UPLOAD_DIR`. Für S3 einen privaten Test-Bucket erstellen und die `MEDIA_S3_*`-Variablen aus `.env.example` setzen. Der Endpunkt muss Pfadstil-Anfragen und bedingte PutObject-Uploads (`If-None-Match: *`) unterstützen. Die Zugangsdaten brauchen Lese-, Schreib- und Löschrechte für Objekte. Bei AWS ermöglicht zusätzlich `s3:ListBucket` auf dem Test-Bucket, fehlende Objekte als 404 zu erkennen.

**Lokal testen:** `MEDIA_STORAGE="s3"` setzen, `pnpm dev` neu starten und in einem Testprojekt ein Titelbild oder einen Screenshot hochladen. Im Browser die `/media/...`-Adresse abrufen, das Bild im Editor löschen und die Adresse erneut ohne Browser-Cache abrufen. Sie soll dann 404 liefern. Für einen reinen Upload-Test eignet sich ein leeres Projekt, weil der Test-Bucket vorhandene Bilder erst nach dem Kopieren enthält.

**Vorhandene Bilder kopieren:** Den Dienst während der abschließenden Kopie und der Umschaltung anhalten, damit keine Bilder parallel geändert werden. Mit `DATABASE_URL`, `UPLOAD_DIR` und `MEDIA_S3_*` für die beabsichtigte Umgebung aus dem Projektordner ausführen:

```bash
pnpm exec tsx scripts/copy-media-to-s3.ts
```

Das Skript kopiert die in der Datenbank referenzierten Titelbilder und Screenshots unter ihren bisherigen Schlüsseln. Es prüft jede Kopie bytegenau und kann nach einer Unterbrechung erneut ausgeführt werden. Abweichende Zielobjekte werden nicht überschrieben. Nach einem fehlerfreien Lauf `MEDIA_STORAGE="s3"` setzen, den Dienst starten und vorhandene Bilder sowie einen neuen Upload prüfen. Die lokale Quelle bleibt als Ausgangskopie erhalten. Nach neuen Uploads mit S3 müssen diese für eine Rückkehr zum lokalen Betrieb ebenfalls kopiert werden.

Vor einer produktiven Umstellung die Sicherung und Wiederherstellung des Buckets separat einrichten und testen. `backup.sh` sichert nur PostgreSQL und das lokale Upload-Verzeichnis.

### Backups

**Backups:** täglich um 03:30 Uhr nach `/var/lib/omsi-mod-hub/backups` (14 Tage). Manuell: `sudo -iu omsi /opt/omsi-mod-hub/backup.sh`. Wiederherstellen steht im Kopf von `deploy/backup.sh`.

Diese Backups liegen auf demselben Server. Für den Fall, dass er ausfällt, gelöscht oder übernommen wird, kopiert `backup.sh` sie zusätzlich auf eine **Hetzner Storage Box**, sobald `BACKUP_REMOTE` gesetzt ist. Die Kopie spiegelt den lokalen Stand (14 Tage); gegen Löschen vom Server aus schützen die Snapshots der Storage Box, an die der Server nicht herankommt.

**Storage Box einrichten** (einmalig; Angaben in der Hetzner Console beim Einrichten prüfen):

1. Storage Box bestellen (kleinste Stufe reicht), Standort möglichst ein anderes Rechenzentrum als der Server, aber in Deutschland.
2. Einstellungen: **SSH-Support an**; SMB- und WebDAV-Support aus. „Externe Erreichbarkeit“ zunächst aus lassen (nur aus dem Hetzner-Netz erreichbar); bricht der Verbindungstest in Schritt 5 mit einem Timeout ab, einschalten.
3. **Snapshots:** automatische Snapshots täglich, z. B. 05:00 Uhr (nach dem Backup um 03:30), höchstens 10 behalten.
4. Auf dem Server einen eigenen Schlüssel ohne Passphrase für den Backup-Nutzer anlegen und hochladen (die Storage Box hat keine Shell, deshalb `-s` für den Upload per SFTP):
   ```bash
   sudo -iu omsi
   ssh-keygen -t ed25519 -N "" -f ~/.ssh/storagebox_ed25519 -C "omsi-mod-hub-backup"
   ssh-copy-id -p 23 -s -i ~/.ssh/storagebox_ed25519 uXXXXX@uXXXXX.your-storagebox.de   # fragt einmal das Storage-Box-Passwort
   ```
5. Verbindung testen und dabei den Host-Schlüssel bestätigen (der nächtliche Lauf läuft ohne Terminal und weist unbekannte Host-Schlüssel ab):
   ```bash
   ssh -p 23 -i ~/.ssh/storagebox_ed25519 uXXXXX@uXXXXX.your-storagebox.de ls   # Fingerprint mit der Hetzner Console abgleichen, „yes“
   ssh -p 23 -i ~/.ssh/storagebox_ed25519 uXXXXX@uXXXXX.your-storagebox.de mkdir omsi-mod-hub
   exit
   ```
6. In `/etc/omsi-mod-hub/env` eintragen (Vorlage: `deploy/env.production.example`):
   ```bash
   BACKUP_REMOTE="uXXXXX@uXXXXX.your-storagebox.de:omsi-mod-hub/"
   BACKUP_SSH_KEY="/home/omsi/.ssh/storagebox_ed25519"
   ```
7. Das neue `backup.sh` übernehmen, einmal von Hand ausführen und den Lauf prüfen (`rsync` ist bei Ubuntu meist installiert, sonst `sudo apt install rsync`):
   ```bash
   sudo -iu omsi cp /opt/omsi-mod-hub/current/deploy/backup.sh /opt/omsi-mod-hub/
   sudo systemctl start omsi-mod-hub-backup
   systemctl status omsi-mod-hub-backup --no-pager     # „… nach uXXXXX@… kopiert“, kein Fehler
   ```

Ein fehlgeschlagener Kopierschritt lässt das lokale Backup bestehen, der Dienst endet dann aber mit Fehler (sichtbar in `systemctl --failed`).

**Wiederherstellung testen:** Einmal eine Datei von der Storage Box zurückholen und prüfen, auch aus einem Snapshot (liegen im Verzeichnis `.zfs/snapshot/` der Storage Box; Hetzner-Doku prüfen):

```bash
sudo -iu omsi
mkdir -p /tmp/restore-test && cd /tmp/restore-test
# Platzhalter im entfernten Pfad erweitert rsync nicht; deshalb filtern statt omsi-*.dump im Pfad
rsync -av -e 'ssh -p 23 -i ~/.ssh/storagebox_ed25519' --include='omsi-*.dump' --exclude='*' 'uXXXXX@uXXXXX.your-storagebox.de:omsi-mod-hub/' .
pg_restore --list "$(ls -t omsi-*.dump | head -1)" | head    # Inhaltsverzeichnis des Dumps
rm -rf /tmp/restore-test
```

Die vollständige Wiederherstellung (Dienst stoppen, `pg_restore`, Bilder entpacken) steht im Kopf von `deploy/backup.sh`.

**Monitoring (Better Stack):** Der Dienst läuft außerhalb des Servers und warnt per Mail oder App. Er bekommt nur die Statusantworten der Health-Checks und den Backup-Heartbeat.

1. Konto auf [betterstack.com](https://betterstack.com) anlegen (Bereich *Uptime*), in den Einstellungen die Benachrichtigung per E-Mail und optional die App einrichten.
2. **Website:** *Monitors → Create monitor*
   - URL: `https://DEINE-DOMAIN.de/api/health`
   - Alarm, wenn die URL nicht erreichbar ist bzw. nicht mit 200 antwortet; prüfen alle 3 Minuten
   - Optional: Schlüsselwort `"status":"ok"` verlangen und die Warnung vor ablaufendem TLS-Zertifikat einschalten
3. **Mailversand:** zweiter Monitor auf `https://DEINE-DOMAIN.de/api/health/mail`, prüfen alle 10 Minuten. Antwortet mit 503, wenn eine Mail dreimal nicht zugestellt werden konnte oder in den letzten 24 Stunden endgültig gescheitert ist (SMTP-Zugang, Limit des Anbieters). Bewusst getrennt von `/api/health`, damit ein Ausfall des Mailservers beim Deployment keinen Rollback auslöst. Ursache im Log: `journalctl -u omsi-mod-hub | grep '\[mail\]'` (nur Fehlercodes, keine Adressen).
4. **Backup:** *Heartbeats → Create heartbeat*, Intervall **1 Tag**, Kulanzzeit **2 Stunden** (das Backup läuft um 03:30 Uhr). Die angezeigte URL kopieren.
5. Auf dem Server in `/etc/omsi-mod-hub/env` eintragen (ohne Schrägstrich am Ende):

   ```bash
   BACKUP_HEARTBEAT_URL="https://uptime.betterstack.com/api/v1/heartbeat/…"
   ```

6. Aktuelles Skript kopieren und einmal von Hand laufen lassen – danach steht der Heartbeat in Better Stack auf „Up“:

   ```bash
   sudo -iu omsi
   cp /opt/omsi-mod-hub/current/deploy/backup.sh /opt/omsi-mod-hub/
   /opt/omsi-mod-hub/backup.sh
   exit
   ```

`backup.sh` meldet Erfolg erst nach der Kopie auf die Storage Box. Scheitert ein Schritt, ruft es sofort `<URL>/fail` auf; läuft es gar nicht (Timer, Server aus), warnt Better Stack nach Ablauf der Kulanzzeit. Die Heartbeat-URL ist ein Geheimnis (wer sie kennt, kann "alles in Ordnung" melden) und erscheint deshalb in keiner Ausgabe des Skripts.

**Anwendungsfehler:** Nach dem Deployment einen eigenen HTTP-Monitor für `https://DEINE-DOMAIN.de/api/health/application` anlegen. Alle 3 Minuten prüfen und bei einer Antwort außerhalb von HTTP 200 alarmieren. Ab fünf unerwarteten Serverfehlern in zehn Minuten antwortet der Endpunkt mit 503 und nach Ablauf des Fehlerfensters wieder mit 200. Einsehbar sind Bereich und Kategorie der erfassten Fehler mit `journalctl -u omsi-mod-hub --since "10 minutes ago" | grep '\[application-health\]'`.

**Umzug von der Beta-Subdomain auf die Hauptdomain (einmalig):**

1. **DNS:** A-Einträge (und ggf. AAAA) für `@` und `www` auf die Server-IP setzen. Einen bestehenden A-Eintrag des Domain-Anbieters (Webspace, Parkseite) ersetzen; MX, SPF, DKIM und DMARC nicht anfassen. Warten, bis `getent hosts DEINE-DOMAIN.de www.DEINE-DOMAIN.de` die Server-IP zeigt.
2. **Caddy:** Das neue `deploy/Caddyfile.example` übernehmen (Hauptadresse ohne Basic Auth und `noindex`, Umleitung von `www.` und `beta.`), dann `sudo caddy validate --config /etc/caddy/Caddyfile` und `sudo systemctl reload caddy`. Caddy holt die neuen Zertifikate beim ersten Aufruf.
3. **Konfiguration:** In `/etc/omsi-mod-hub/env` `NEXT_PUBLIC_SITE_URL` und `BETTER_AUTH_URL` auf `https://DEINE-DOMAIN.de` setzen und neu deployen (`NEXT_PUBLIC_SITE_URL` wird beim Build eingebaut).
4. **Monitoring:** In Better Stack die Monitor-URL auf `https://DEINE-DOMAIN.de/api/health` ändern.

Alle bestehenden Anmeldungen enden dabei (Cookies gelten je Domain). Links aus früheren Mails funktionieren weiter, weil `beta.` mit Pfad und Query umleitet.

**Beispieldaten:** Auf dem Server nie `pnpm db:seed` ohne `SEED_SAMPLES=false` ausführen – das legt fiktive Creator und Projekte an.

## Umstieg einer bestehenden SQLite-Beta auf PostgreSQL (einmalig)

Gilt nur für Server, die vor dem Umstieg auf PostgreSQL (Oktober 2026) eingerichtet wurden. Die Beta startet dabei **mit leerer Datenbank neu**: Konten, Projekte und Meldungen aus SQLite werden nicht übernommen, sondern nur archiviert.

**1. Dienst stoppen, PostgreSQL installieren, Datenbank anlegen**

```bash
sudo systemctl stop omsi-mod-hub
```

Dann aus Abschnitt 2 den Block „PostgreSQL 18“ und aus Abschnitt 3 „Datenbank anlegen“ ausführen und die ausgegebene `DATABASE_URL` notieren.

**2. Alte Daten archivieren, Konfiguration und Skripte aktualisieren**

```bash
sudo -iu omsi
mkdir -p /var/lib/omsi-mod-hub/backups/sqlite-archiv
mv /var/lib/omsi-mod-hub/db /var/lib/omsi-mod-hub/uploads /var/lib/omsi-mod-hub/backups/sqlite-archiv/
mkdir /var/lib/omsi-mod-hub/uploads
nano /etc/omsi-mod-hub/env      # DATABASE_URL durch die neue PostgreSQL-Zeile ersetzen
git clone --depth 1 git@github.com:Tiegertosch/Omsi-Mod-Hub.git /tmp/omsi-pg
cp /tmp/omsi-pg/deploy/deploy.sh /tmp/omsi-pg/deploy/backup.sh /opt/omsi-mod-hub/
exit

sudo cp /tmp/omsi-pg/deploy/omsi-mod-hub.service /tmp/omsi-pg/deploy/omsi-mod-hub-backup.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo rm -rf /tmp/omsi-pg
```

**3. Neu deployen – mit Stammdaten (Kategorien und Tags), wie beim allerersten Mal**

```bash
sudo -iu omsi
INITIAL_SEED=1 /opt/omsi-mod-hub/deploy.sh
exit
```

Danach wie in Abschnitt 8 neu registrieren und die Admin-Rolle setzen, dann ein Backup testen: `sudo -iu omsi /opt/omsi-mod-hub/backup.sh` muss eine Datei `omsi-….dump` erzeugen. Wenn alles läuft, können das Archiv `/var/lib/omsi-mod-hub/backups/sqlite-archiv` gelöscht und das Paket `sqlite3` entfernt werden (`sudo apt remove sqlite3`).

## Vor dem öffentlichen Start

- [x] Nutzungsbedingungen rechtlich geprüft, Entwurfshinweis entfernt
- [x] Datenschutzerklärung um E-Mail-Versand (checkdomain), Cookies und Löschfristen ergänzt
- [x] Impressum geprüft und das Postfach `kontakt@omsi-modhub.de` eingerichtet
- [x] Basic Auth und `X-Robots-Tag` im Caddyfile entfernt, Umzug auf die Hauptdomain; `robots.txt` und Sitemap geprüft
- [x] Content-Security-Policy ergänzen
- [x] Zustellbarkeit der E-Mails mit mehreren Anbietern geprüft (05.11.2026): SPF, DKIM und DMARC bestehen; Gmail, Outlook und GMX im Posteingang. GMX sortierte anfangs in den Spam – behoben mit eigenem SMTP-Namen (EHLO) und einheitlichem Absendernamen „OMSI Mod Hub“ in `MAIL_FROM`
- [x] Backup außerhalb des Servers eingerichtet (Hetzner Storage Box mit Snapshots) und Wiederherstellung getestet
- [ ] Bei Wachstum: Objektspeicher für Bilder, gemeinsamer Cache-Handler, ggf. verwaltete Datenbank (siehe ARCHITECTURE.md)
