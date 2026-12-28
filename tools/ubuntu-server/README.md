# CriticalTable on the Ubuntu server

Moves production and homolog from the Windows PC (C:) to the Ubuntu Server 24.04 machine `ctserver`. The same pieces,
Linux style:

| Windows PC | Ubuntu server |
|---|---|
| C:\CriticalTable, C:\CriticalTableHomolog | /srv/CriticalTable (main), /srv/CriticalTableHomolog (homolog) |
| pm2 `ct`, `ct-homolog` + startup task | systemd services `ct`, `ct-homolog` (start with the machine) |
| pm2 `caddy` + C:\CriticalTableServer\Caddyfile | systemd `caddy` + /etc/caddy/Caddyfile (copy of [Caddyfile](Caddyfile)) |
| MySQLCT service, port 3307 | systemd `mysql`, port 3307 (admin: `sudo bash db.sh prod`) |
| backup task 04:00 → H:\Backups | timers `ct-backup` 04:00, `ct-homolog-backup` 04:30 → /backup (the HDD) |
| UpdateProd.exe / UpdateHomolog.exe | `bash update.sh prod` / `bash update.sh homolog` |
| Rollback.exe | `bash rollback.sh prod` |
| RecoverDb.exe | `sudo bash restore-db.sh prod <file>` |
| cloudflared Windows service | cloudflared systemd service, same tunnel `criticaltable-home` |
| Logs in C:\CriticalTableServer\logs | `journalctl -u ct -f`, /var/log/caddy/, /var/log/criticaltable-backup.log |

Ports stay as they were: site 3100 / 3200, Caddy 8080 / 8081, MySQL 3307. So the `.env` files and the tunnel's
routes move over unchanged.

## Steps

Lines marked **(server)** are typed on the server, or in an SSH window to it. Lines marked **(Windows)** go in PowerShell
on the Windows PC.

**1. Network and SSH.** Plug in the cable; `ip a` shows the address next to `enp3s0` (e.g. 192.168.0.50). In the router,
reserve that address for MAC `40:16:7e:bb:89:1c` so it never changes. From then on, work from the Windows PC:

    (Windows)  ssh ctserver@192.168.0.50

**2. Get these scripts** (they come with the code; main must already have this folder):

    (server)  sudo install -d -o $USER -g $USER /srv/CriticalTable
    (server)  git clone https://github.com/Aoliabe/CriticalTableSrc.git /srv/CriticalTable
    (server)  cd /srv/CriticalTable/tools/ubuntu-server

**3. Base and programs** (each takes a few minutes):

    (server)  sudo bash 1-base.sh
    (server)  sudo reboot                    (only if it said a restart is needed; then ssh in again and cd back)
    (server)  sudo bash 2-hdd.sh check       (health of the HDD; all three counters should be 0)
    (server)  sudo bash 2-hdd.sh format      (only if the check was fine, and nothing on it is wanted)
    (server)  sudo bash 3-apps.sh

**4. Copy the four .env files** from Windows. They hold secrets: never commit them or send them anywhere else.

    (Windows)  ssh ctserver@192.168.0.50 "mkdir -p env && chmod 700 env"
    (Windows)  scp C:\CriticalTable\apps\server\.env ctserver@192.168.0.50:env/prod-server.env
    (Windows)  scp C:\CriticalTable\apps\web\.env ctserver@192.168.0.50:env/prod-web.env
    (Windows)  scp C:\CriticalTableHomolog\apps\server\.env ctserver@192.168.0.50:env/homolog-server.env
    (Windows)  scp C:\CriticalTableHomolog\apps\web\.env ctserver@192.168.0.50:env/homolog-web.env

**5. Homolog first** (a dress rehearsal; its database starts empty and the server builds it):

    (server)  sudo bash 4-site.sh homolog

It should end with `active (running)` and `HTTP 200`.

**6. Production, the move itself.** The site is down from step a) to step e), about 10–15 minutes.

a) Stop the Windows site and take a fresh backup:

    (Windows)  pm2 stop ct
    (Windows)  C:\CriticalTableDB\backup-db.ps1

b) Copy that backup (the newest file in H:\Backups\CriticalTable) to the server:

    (Windows)  scp H:\Backups\CriticalTable\criticaltable_<newest>.sql.zip ctserver@192.168.0.50:

c) Set up production and load the data:

    (server)  sudo bash 4-site.sh prod
    (server)  sudo bash restore-db.sh prod ~/criticaltable_<newest>.sql.zip

d) Switch the tunnel. Stop the Windows connector first: two connectors on one tunnel would split visitors between two
databases.

    (Windows, as administrator)  Stop-Service cloudflared; Set-Service cloudflared -StartupType Disabled

In Cloudflare: Zero Trust → Networks → Tunnels → `criticaltable-home` → Configure → copy the install command's token
(the long text after `install`). Then:

    (server)  sudo cloudflared service install <token>

e) Open https://criticaltable.com.br and log in. Also https://homolog.criticaltable.com.br.

f) Tidy the Windows PC: `pm2 stop all; pm2 save`, and disable the tasks "CriticalTable server" and "CriticalTable DB
backup". Keep C:\CriticalTable* and the MySQLCT data for a couple of weeks, in case we need to go back.

**Going back** (if something is badly wrong on the server): on the server `sudo systemctl stop cloudflared`; on Windows
`Set-Service cloudflared -StartupType Automatic; Start-Service cloudflared; pm2 start ct`. Changes made on the server
in between stay there.

**7. An encrypted copy away from home**, in a OneDrive. The HDD protects against a dying SSD, not theft or fire.
Connect with the tunnel, so the Microsoft sign-in opens in the Windows browser:

    (Windows)  ssh -L 53682:localhost:53682 ctserver@192.168.0.50
    (server)   sudo bash 5-offsite.sh

It shows a key **once**: save it in a password manager and on paper. The server doesn't keep it, so whoever takes the
machine or gets into the OneDrive can't read the copies, and **without it neither can you**. Then it sends a first copy,
brings it back and opens it. From then on every night's production backup goes there with the two .env files, and 30 days
stay. It retries four times if the internet is down, and `update.sh prod` warns when no copy has gone for two days.

The server can also delete files in that OneDrive, so now and then keep one copy somewhere else (a USB stick, say).

To get one back:

    (server)  sudo bash offsite-open.sh                  opens the newest one, asks for the key, prints the restore line
    (server)  sudo bash offsite-open.sh ~/<file>.tar.age the same for a file you downloaded (a new server, say)

On Windows, with age.exe (github.com/FiloSottile/age) and the key in key.txt (delete it after):

    (Windows)  .\age.exe -d -i key.txt -o copy.tar <file>.tar.age
    (Windows)  tar -xf copy.tar

## Every day

    (server)  bash update.sh prod            publish main (asks the password once; never with sudo)
    (server)  bash update.sh homolog         publish homolog
    (server)  bash rollback.sh prod          back to the previous version
    (server)  sudo bash db.sh prod           MySQL prompt;  sudo bash db.sh prod <file.sql> runs a migration
    (server)  sudo bash backup-db.sh prod    a backup now
    (server)  sudo bash offsite-backup.sh    sends the newest backup to the cloud now
    (server)  tail /var/log/criticaltable-backup.log   did last night's backup and its copy work?
    (server)  systemctl status ct            is it running?   journalctl -u ct -f   its log, live
    (server)  sudo systemctl restart ct      restart it

`update.sh` lists the new migrations an update brought, with the line to run each.

## Later

- **SSH with keys** instead of the password, then turn password login off.
- **Public docs** (`CriticalTableFiles`): update.sh mirrors docs/ there when /srv/CriticalTableFiles exists with push
  access (a deploy key with write access). Until then UpdateProd on Windows, or nothing.
- **TURN**: Claro uses CGNAT here (checked 2026-12-14), so no coturn at home. Use Cloudflare's TURN: Dashboard →
  Realtime → TURN Server → create a key, then put `CF_TURN_KEY_ID` and `CF_TURN_KEY_TOKEN` in the server's .env and
  restart. (Old note, only if a public IPv4 ever comes:)
- **coturn** (TURN server): first check the internet connection is not CGNAT (the router's WAN address must match
  https://ifconfig.me). Then `apt install coturn`, router forwards for UDP/TCP 3478, 5349 and the relay range, and
  TURN_URLS / TURN_SECRET in the server's .env.
