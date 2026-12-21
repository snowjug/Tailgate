# Deployment: the public site

Tailgate runs publicly at **<https://tailgate-live.centralindia.cloudapp.azure.com/>**: the real model
(Gemini), the real memory (Hindsight) and the deterministic Verifier, no replay. This page says how that is
built, what it stores, and how to operate it. The offline replay on GitHub Pages is a separate build with no
backend ([README](../README.md)).

## The picture

```
 browser ──HTTPS (HTTP/2)──▶ nginx :443 ──────────────▶ /var/www/tailgate  (the built frontend, static)
                               │   deploy/nginx/tailgate.conf
                               │
                               └─ /api/ ──HTTP, X-Forwarded-For $remote_addr──▶ uvicorn 127.0.0.1:8100
                                                                                 tailgate-api.service
                                                                                 (one worker, public mode)
                                                                                   │
                       ┌──────────────────────────┬────────────────────────────────┼───────────────────────┐
                       ▼                          ▼                                ▼                       ▼
        /var/lib/tailgate/runs        /var/lib/tailgate/state          Google Gemini API        Hindsight Cloud
        tailgate.sqlite3              gemini-quota.{json,jsonl}        (the one real model)     curated bank (read-only
        (runs, limits, bank registry) log-salt                                                   for visitors) + one bank
                                                                                                 per visitor
```

* **nginx** (port 443, plus the owner's port-80 block that redirects and answers certbot) terminates TLS, serves
  the static build, proxies only `/api/`, sets the security headers and rate-limits as a first line of defence.
  `/docs` and `/openapi.json` are not proxied (and the API itself serves none in public mode).
* **The API unit** is `uvicorn tailgate.api:app` with `TAILGATE_PUBLIC=1`, one worker (SQLite and the in-process
  executor are single-process by design), `Restart=always`, enabled at boot, so the site survives a reboot with no tmux.
* **Production runs from a release checkout**, `~/tailgate-release` (a clone at a chosen commit, its own `.venv` and
  `frontend/node_modules`), never from the working tree anyone is editing.
* **The dev demo** (`make demo`: API on 8000, Vite on 5173, tmux window `app`) is the owner's workbench, not public. Both
  listen on 127.0.0.1 only (a tunnel to `localhost`, `ssh -L 5173:localhost:5173 -L 18000:localhost:8000`, reaches them).
  It counts Gemini requests in the same place as the unit (`GEMINI_STATE_DIR=/var/lib/tailgate/state` in `.env`).

| Port | What | Public |
|---|---|---|
| 80, 443 | nginx | yes |
| 8100 | the API unit (127.0.0.1) | no |
| 8000, 5173 | the dev demo | no |
| 8443, 8480 | a private nginx test instance (`deploy/nginx/local-test.sh`) | no |

## Files

| Where | What | Owner |
|---|---|---|
| `deploy/tailgate-api.service` → `/etc/systemd/system/` | the unit (sandboxed, see "The unit") | `deploy/install.sh` |
| `deploy/tailgate-health.service`, `.timer` → `/etc/systemd/system/` | the health watchdog, every minute | `deploy/install.sh` |
| `deploy/nginx/tailgate.conf` → `/etc/nginx/conf.d/10-site.conf` | the zones, the catch-all and the site | **only** `deploy/nginx/install-edge.sh <host>` |
| `~/infra-stage/` | timestamped backups of every nginx file and unit file that was replaced | the two installers |
| `deploy/constraints.txt` | the exact Python packages (`pip freeze` of the release venv) every deploy installs | `deploy/freeze-constraints.sh` |
| `/etc/nginx/conf.d/00-edge-80.conf` | port 80: ACME challenge, redirect to HTTPS | the owner's assistant |
| `/etc/letsencrypt/live/<host>/` | the certificate; renewed by certbot's timer | certbot (not this repository) |
| `~/.tailgate/secrets.env` | `HINDSIGHT_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `TAILGATE_ACCESS_CODE`; mode 600, never committed | the owner |
| `~/tailgate-release/` | the release checkout (`.deploy-current`, `.deploy-previous` hold the commits) | `deploy/deploy.sh` |
| `/var/www/tailgate` → `/var/www/tailgate-releases/current` → `<commit>-<time>/` | the built site; the last three builds are kept | `deploy/deploy.sh` |
| `/var/lib/tailgate/runs/tailgate.sqlite3` | saved runs, the limits ledger, the visitor-bank registry | the unit |
| `/var/lib/tailgate/state/` | `gemini-quota.json` (the budget), `gemini-quota.jsonl` (the request ledger), `log-salt` | the unit |
| `/var/lib/tailgate/health-failures` | the watchdog's count of failed checks in a row | `deploy/tailgate-health.sh` |

## Environment

The unit loads `~/.tailgate/secrets.env`, then the `Environment=` lines of the unit file. To change one without
editing the file: `sudo systemctl edit tailgate-api` and add `[Service]` / `Environment=NAME=value`, then
`sudo systemctl restart tailgate-api`. Every name is listed, with its default, in [`.env.example`](../.env.example).

| Variable | Default | What |
|---|---|---|
| `TAILGATE_PUBLIC` | off | `1` turns on everything on this page; off, the API is the trusted local one |
| `TAILGATE_ACCESS_CODE` | none | the owner's code (header `X-Tailgate-Access`); a secret; a public server refuses to start with one shorter than 24 characters (none turns the owner's features off) |
| `TAILGATE_REAL_PER_HOUR`, `_PER_DAY` | 3, 8 | real-model runs per visitor; `_PER_DAY` is also the most analyses of a visitor's own case a real model may read for a visitor in 24 hours |
| `TAILGATE_SCRIPTED_PER_HOUR` | 30 | scripted runs per visitor |
| `TAILGATE_IP_FACTOR` | 3 | a whole network gets this many times the visitor limits |
| `TAILGATE_REAL_RUNNING`, `_WAITING` | 2, 4 | real runs executing, and waiting behind them |
| `TAILGATE_SCRIPTED_QUEUE` | 8 | scripted runs in the queue |
| `TAILGATE_RUN_SECONDS` | 900 | wall-clock cap of one run |
| `TAILGATE_BODY_BYTES` | 65536 | request body cap (nginx has the same 64 KB) |
| `TAILGATE_PUBLIC_RESERVE` | 100 | Gemini requests of the daily cap only the access code may spend |
| `TAILGATE_MEMORY_CACHE_SECONDS` | 60 | how long `GET /api/memory*` answers are reused (the default search and the bank view; the other searches share a cache of 64 keys) |
| `TAILGATE_MEMORY_QUERIES_PER_HOUR` | 5 | different memory searches (not the default one) a visitor may make an hour; a network gets `TAILGATE_IP_FACTOR` times that |
| `TAILGATE_VISITOR_BANKS_MAX`, `_BANK_HOURS` | 200, 24 | per-visitor banks: how many, idle hours before deletion (`0` banks: read-only recall) |
| `TAILGATE_PRUNE_DAYS` | 14 | saved runs older than this are deleted |
| `TAILGATE_CASE_PER_HOUR` | 10 | analyses of a visitor's own case per visitor and hour (`0` closes it to visitors; a network gets `TAILGATE_IP_FACTOR` times that) |
| `TAILGATE_CASE_RUNNING`, `_SECONDS` | 4, 45 | analyses being read at once, and the seconds one may take before the keyword table answers instead |
| *(code constants)* `MAX_EVENTS`, `MAX_SECONDS` in `tailgate/sim/events.py` | 250,000, 20 | the steps and seconds one simulation may spend; the assumptions a visitor may state keep the largest case (five times the load) at about 100,000 steps and well under the time, and a simulation that passed either would end the run in an error, never in a result |
| `TAILGATE_LOG_SALT`, `TAILGATE_VERSION` | random, git | the log hash salt; the commit `/api/health` reports |
| `GEMINI_RPM`, `GEMINI_DAILY_CAP` | 20, 400 | the app's own caps on the key (a rolling 24 hours) |
| `RUNS_DIR`, `GEMINI_STATE_DIR`, `RESULTS_DIR` | set by the unit | data and the published evidence |

## Limits and what a visitor sees

A **client** is the opaque random cookie `tg_visitor` (HttpOnly, Secure, SameSite=Lax; only a hash of it is stored)
and the address nginx saw (`X-Forwarded-For`, believed only from 127.0.0.1; nginx overwrites it). The cookie gets
the numbers above; the address gets three times as many, so a campus network works and clearing cookies is no free
pass. A real run is also admitted only when 10 Gemini requests (the most any of the 29 recorded real runs spent)
plus the reserve are free in the shared 24-hour window, counting the runs admitted and the analyses of a visitor's
own case being read at their full price (an analysis may spend two requests and no more, however its model client
retries). The owner's access code lifts the per-client limits and the
reserve, allows Groq, benchmarks and writes to the curated bank, and never lifts the shared cap.

Every refusal is `{"detail", "code", "retry_after"}` with 429 or 503 and `Retry-After`; the page words each `code`
itself (`frontend/src/lib/errors.ts`, with a test that fails for a code it has no words for). nginx answers its own
refusals (a flood: 429, a big body: 413, the unit down: 503) in the same shape. The page also keeps asking for a
run's event stream for about a minute when the server restarts, so a deploy is not an error.

**Memory.** A visitor with Memory ON recalls from the **curated bank, read-only** (`HINDSIGHT_BANK`, which feeds the
Vault and the README; nothing a visitor does can change it) and from a **disposable bank of their own**
(`tg-visit-<random>`), where only lessons their own runs *proved* are stored, so a second run really learns from the
first. Measured on the real service (`results/real-test/phase6/visitor-bank-probe/`): create 3.5 to 4.9 s, retain 3.6
to 5.0 s each, recall 0.5 to 2.3 s, delete 1.8 to 2.7 s, no failure in 24 calls. Banks idle for 24 hours are deleted
(a sweep every half hour); at most 200 exist; past that, or with `TAILGATE_VISITOR_BANKS_MAX=0`, a visitor still
recalls and nothing is stored, and the run says so (`memory_readonly`).

## Deploy, check, roll back

```
deploy/install.sh                       # data folders, web root, the units; again after a deploy that changed one
deploy/deploy.sh <commit>               # or: make deploy COMMIT=<commit>
deploy/smoke.sh https://<host>          # or: make smoke   (66 checks through the edge, 41 on the bare unit; three scripted runs, one for e-commerce, banking and logistics, and one reading by the keyword table, nothing else is written)
deploy/deploy.sh --rollback             # the release that was live before the last deploy
deploy/nginx/install-edge.sh <host>     # the public nginx file: the ONLY way it changes
make status                             # one screen: services, version, limits, Gemini window, nginx, certificate
sudo systemctl status tailgate-api      sudo journalctl -u tailgate-api -f
```

`deploy.sh` fetches the commit into `~/tailgate-release`, installs the package into its `.venv` pinned by that
commit's `deploy/constraints.txt` (`pip install -c`, so a deploy cannot pull in a newer release of anything; `npm ci`
is locked by `package-lock.json`), builds the
frontend (`npm ci` only when the lock file changed, then `npm run build`, no `VITE_STATIC`), copies the build to a new
folder and swaps the `current` link atomically, restarts the unit, waits until `/api/health` reports that commit and
runs `deploy/smoke.sh` against the unit. If the unit does not come up or the smoke test fails, the previous release is
put back and the script exits 1. A run that is still going when the unit stops gets 10 s, then it is cut off; the next
start saves it as `interrupted` and the page offers **Resume** (its rounds so far are kept and never repeated). It says
so when a unit file of the commit differs from the installed one: run `deploy/install.sh` from that checkout.

**Do not roll back past the commit that added assumptions (`d7be3c1`) while a run of a visitor's own numbers is
interrupted.** The older code does not know the `assumptions` of a stored run (it ignores the key), so **Resume** would
continue that run at the simulators' defaults without saying so. Let such runs finish, or let their visitors start
again, before rolling back that far; as far as assumptions go, a roll-back to any later release is safe.

**A roll-back removes the stored runs the older release cannot read.** The commit of Part 3 (`8fa8640`, the banking and logistics
worlds) widened what a stored run may hold: the older code does not know those two values of `domain`, so a run or an
analysis that holds one cannot be read by it. It reads every queued or running run when it starts (one banking run in
flight would keep the unit from starting) and every Memory ON run when the memory page opens (that page would answer 500).
So `deploy/deploy.sh --rollback`, and the roll-back that follows a failed deploy, stop the unit, run
`deploy/purge_unreadable_runs.py` with the older release's own Python, and start it: the script removes only the records
that release fails to validate, prints how many and never what they held, and touches nothing when the release's package
cannot be imported (`TAILGATE_RUNS_DIR` names the folder of `tailgate.sqlite3`, `/var/lib/tailgate/runs` by default). The
visitors who made them find their run gone (a run page answers 404 instead of 500). A roll-back by hand needs the same
step with the unit stopped: `~/tailgate-release/.venv/bin/python deploy/purge_unreadable_runs.py
/var/lib/tailgate/runs/tailgate.sqlite3`. From this release on the server itself skips a stored run it cannot read
(logging how many) instead of failing, so a later roll-back to it is safe too.

**The unit** (`deploy/tailgate-api.service`) runs as the login user with `ExecStart=/usr/bin/env TAILGATE_PUBLIC=1 ...`,
so that no line of `secrets.env` can switch public mode off (an environment file overrides an `Environment=` line of the
unit, and a blank `TAILGATE_PUBLIC=` reads as "off"; the app also refuses to start when the variable is set and blank).
It is sandboxed: `ProtectSystem=strict`, `ProtectHome=read-only`, `PrivateTmp`, `PrivateDevices`, `ProtectProc=invisible`,
`ProcSubset=pid`, `NoNewPrivileges`, `RestrictNamespaces`, `RestrictAddressFamilies`, `CapabilityBoundingSet=` (none),
`SystemCallFilter=@system-service` (a blocked call fails with EPERM, it does not kill the unit), `UMask=0077` (the
database, the quota counter and the log salt are for the unit's user alone), `MemoryMax=2G`. `deploy/install.sh`
installs a unit file that changed after copying the old one to `~/infra-stage/`, restarts the unit and waits a minute for
`/api/health`; if it does not answer it puts the old file back and restarts again, so a directive the machine refuses
cannot keep the site down.

**The edge.** `deploy/nginx/install-edge.sh <host>` renders `deploy/nginx/tailgate.conf` into a temporary file, copies
the installed `/etc/nginx/conf.d/10-site.conf` to `~/infra-stage/10-site.<UTC time>.conf`, installs the new file, runs
`sudo nginx -t`, reloads, checks `GET /` and `GET /api/health` through the real host name with
`curl --resolve <host>:443:127.0.0.1` (so the check goes through the certificate and the virtual host) and runs
`deploy/smoke.sh` the same way. **If any step fails it puts the backup back, reloads nginx again and prints why**
(exit 1). To go back by hand to any earlier file: `sudo install -m 644 ~/infra-stage/10-site.<time>.conf
/etc/nginx/conf.d/10-site.conf && sudo nginx -t && sudo systemctl reload nginx`. Nothing else under `/etc/nginx` is
touched, and nothing under `/etc/letsencrypt`. Try a change first on the stand-in: `deploy/nginx/local-test.sh start`
runs the exact `tailgate.conf` on a private nginx (port 8443, a throwaway certificate, no sudo) in front of the unit and
prints the four binding lines (port, two certificate paths, web root) that differ from the template;
`SMOKE_CURL_OPTS="--cacert /tmp/tailgate-nginx-test/cert.pem" deploy/smoke.sh https://localhost:8443` runs the same
66 checks on it (its throwaway certificate is good for three days: when every check fails with "certificate has expired",
stop the instance, delete `cert.pem` and `key.pem` in `/tmp/tailgate-nginx-test` and start it again); `deploy/nginx/local-test.sh install` runs the installer on it, and
`TAILGATE_NGINX_TEST_BREAK=syntax` (or `site`) makes the file bad on purpose, to see the installer put the old one back.
`frontend/scripts/live-check.mjs --base https://localhost:8443 --insecure` drives the Home to a finished run in a real
browser and records every console message and CSP violation. The edge's own limits, per address, in front of the
application's: static files 60 a second, the API 20 a second, run starts 20 a minute, memory reads 30 a minute, event
streams 120 a minute (and 8 open at once), the server-side checksum check 12 a minute, and 100 requests in flight.

**The watchdog.** `deploy/tailgate-health.timer` runs `deploy/tailgate-health.service` every minute (from two minutes
after boot): `GET http://127.0.0.1:8100/api/health` with a 5 s timeout. A success does nothing to the unit and only
forgets earlier failures; the third failure in a row restarts `tailgate-api` and writes a line to the journal
(`journalctl -u tailgate-health`); the count is one number in `/var/lib/tailgate/health-failures`.

**Reboot checklist.** The VM must come back with no one at the keyboard. Each of these must say `enabled`, and
`make status` flags any that does not:

```
systemctl is-enabled nginx tailgate-api tailgate-health.timer certbot.timer
```

| Unit | What it needs at boot |
|---|---|
| `nginx` | `/etc/nginx/conf.d/10-site.conf` (this repository's file, by `install-edge.sh`), `/etc/nginx/conf.d/00-edge-80.conf`, the certificate under `/etc/letsencrypt/live/<host>/`, and `/var/www/tailgate` → `/var/www/tailgate-releases/current` |
| `tailgate-api` | `~/.tailgate/secrets.env`, the release checkout `~/tailgate-release` with its `.venv`, `/var/lib/tailgate` (created by `deploy/install.sh`), nginx in front (the unit listens on 127.0.0.1:8100 only) |
| `tailgate-health.timer` | the release checkout's `deploy/tailgate-health.sh` and `sudo -n systemctl` for the login user |
| `certbot.timer` | the owner's certbot setup; it renews and reloads nginx through its deploy hook |

The VM was not rebooted to prove this (two other projects live on it); the checks above are what can be proven without.

**Closing the real model** (for example when the key's budget must be saved): `sudo systemctl edit tailgate-api`,
`Environment=TAILGATE_REAL_PER_HOUR=0`, restart. Visitors keep the scripted agents and the recordings.

## Certificates, keys, the access code

* **Certificate renewal** is certbot's timer (`systemctl list-timers certbot.timer`); it reloads nginx through its
  deploy hook. The check that needs no privilege: `make status` reads the expiry date of the certificate nginx is
  serving for the host (`openssl s_client` against 127.0.0.1:443) and flags it under 21 days; `sudo certbot renew
  --dry-run` is the owner's own test of the renewal itself. The files under `/etc/letsencrypt` are not touched by
  anything in this repository.
* **Rotating a key** (Gemini, Hindsight, Groq): edit `~/.tailgate/secrets.env`, `sudo systemctl restart tailgate-api`.
  Gemini's budget is counted by the app, not by the key, so a new key keeps the same counter (`gemini-quota.json`);
  delete nothing there unless the new key really has a new budget. Hindsight: the curated bank and the visitors' banks
  live in one account, so a key for another account would orphan them (they are swept after 24 hours idle either way).
* **Rotating the access code:** change `TAILGATE_ACCESS_CODE` in the same file and restart; the Customize field keeps a
  code in the browser's `localStorage` only. Ten wrong guesses an hour from one address are allowed, counted in memory;
  after that the address is refused (429 `too_many_attempts`) before any code is compared, the right one included,
  until the oldest guess is an hour old. A blank `TAILGATE_PUBLIC=` in an environment file is refused at start (it
  would read as "off"), and the code must be 24 characters or more.
* The only way to use the owner's powers from a script: `curl -H "X-Tailgate-Access: $TAILGATE_ACCESS_CODE" ...`.

## What is logged

One JSON line per request and per run event on stdout (journald: `journalctl -u tailgate-api`), never a key and never
the text of a decision (the fields are an allowlist in `tailgate/logs.py`):
`{"ts","event":"request","client","visitor","method","route","status","ms"}` with `route` the template
(`/api/runs/{run_id}`), and `run_started` / `run_finished` with `run_id, provider, memory, mode, outcome, seconds,
rounds, requests` (the Gemini requests that run spent; `run_started` adds `custom` for a run of a visitor's own case).
A case analysis leaves `case_analyzed` with `client`, `case` (a 12-character salted hash of the cleaned text),
`chars` (its length), `provider`, `source`, `requests` and `seconds`, and a failure that was turned into the keyword
table leaves `case_failed` with the exception's type only. `client` and `visitor` are 12-character salted hashes of
the address and of the cookie; the salt is `TAILGATE_LOG_SALT`, or a random one kept in `/var/lib/tailgate/state/log-salt`.
uvicorn's own access log is off (it would print addresses). **nginx's access log** (`/var/log/nginx/access.log`) does
hold addresses, paths and status codes, as any web server's does; it is rotated daily and kept 14 days.

## What is stored

| What | Where | How long |
|---|---|---|
| A run: the decision text, every event, the lessons recalled and stored | SQLite `runs` | 14 days, then deleted |
| Who started which run or analysis, and when (a hash of the visitor's cookie and the network address nginx saw, which the limits need) and the counters of the limits | SQLite `admissions` | 2 days |
| Which visitor owns which memory bank (a hash, the bank name, the lessons stored) | SQLite `visitor_banks` | until the bank is swept (24 h idle) |
| A visitor's Hindsight bank: only lessons the Verifier proved, in the Verifier's own words, never the decision text | Hindsight | deleted after 24 h idle |
| A visitor's own case, as analysed: the cleaned text and the analysis, bound to the visit | SQLite `analyses` | 1 hour, then deleted (the janitor sweeps every half hour; an expired one is refused at once) |
| Gemini requests: time, model, status, latency, never a body or a key | `gemini-quota.jsonl` | kept (it is the ledger of the budget) |
| The text of a decision | sent to Google Gemini (a real run) and to Hindsight as the recall query (Memory ON) | the providers' own terms |
| The text of a visitor's own case | sent to Google Gemini (to read it and to plan the run); never to Hindsight, which is asked in the authored words of the failure classes' lessons | the provider's own terms; on this server as part of the run's decision for 14 days |

The page says so next to Launch ("Your text is sent to Google Gemini and kept 14 days.") and next to **Analyze my
case** ("The case is sent to Google Gemini and kept 14 days, and Hindsight stores only verified lessons, never the
text."), by what is about to run. A case is logged only as a salted hash and its length.
Nothing in the committed recordings or `results/` is ever pruned.

**Forget my data.** The line next to Launch ends with a **Forget my data** button (public mode, a visitor; the owner
never sees it). It asks for confirmation, saying what goes (the visitor's own bank, the runs they started, the cases
they wrote) and what stays, and then calls `DELETE /api/visitor/data` ([API.md](API.md#public-mode)). It deletes only
what the cookie of the request owns: never the curated bank, another visitor's data, a recording or any evidence. What
stays, because the limits and the operator need it: the counters of the limits (when a run was started, and from which
address, for 2 days, with their link to the run cut), the request log (salted hashes of the address and of the cookie,
never the text) and nginx's own access log (addresses, kept 14 days). The route is limited to 3 notebook deletions per
visitor and 10 per address an hour (a call that has nothing to delete at Hindsight costs no turn), so that nobody can
use it to hammer the memory service. The cookie itself is not cleared.
