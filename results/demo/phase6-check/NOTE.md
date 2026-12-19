# Phase 6: the two sites driven in a real browser

Label: **a check of the interface and the deployment, not a benchmark.** Each folder holds what the script saw (`seen.json`: every console
error or warning, every page error, every failed request, the document's security headers where there is a server to ask, the status the
page announced, the Lab's verdicts, whether the retired placeholder text was on any screen it visited) and the screens it took. No Gemini
request was spent: the agents are scripted wherever a run is started.

| Folder | What was driven | Script | What it found |
|---|---|---|---|
| `pages/` | The published replay, <https://snowjug.github.io/Tailgate/>, after the Pages workflow deployed `3b0596d` (the bundle it serves is `assets/index-BxcQ_G1b.js`, the one `make verify`'s static build produced). Chromium, 1280 x 720, the scripted recording. | `frontend/scripts/pages-check.mjs` | Clean. The badge reads REPLAY and links to the live address (`target="_blank"`, `rel="noopener noreferrer"`); the Home says it is an offline replay and offers "Recorded real model"; the recorded ticket-booking run completes ("plan v3 passes 5 of 5 executed checks", "Recorded with Memory ON, recalled 3, stored 4"); the What changed sheet, Battle Room, Vault and the three Lab chips open (verdicts "not better on 5 of 7", "4 of 7" and "5 of 7" metrics for v3, v2 and v1); "Verify in browser" says "All 15 records match the manifest" for v3; 0 console messages, 0 page errors, 0 failed requests, 0 `/api` requests, no sideways scroll and the lamps wholly on screen on all nine screens it visited, the placeholder on none. |
| `pages-360-real/` | The same published site on a phone, 360 x 740, playing the recorded **real-model** run (`--width 360 --height 740 --agents real`): the state in which the rail held the REPLAY badge, two provenance badges and the lamps. | `frontend/scripts/pages-check.mjs` | Clean, with the same findings for this run ("plan v3 passes 2 of 2 executed checks", "Recorded with Memory ON, recalled 2, stored 2"), and the lamps wholly on screen on all nine screens. |
| `live-local-nginx/` | **This machine's production stack**, not the public address: the exact `deploy/nginx/tailgate.conf` on port 8443 (a throwaway certificate) in front of the `tailgate-api` unit on 8100 in public mode, at `3b0596d`. Home, Run, E-commerce, Scripted, Memory OFF, to the end over server-sent events, then the What changed sheet and the Lab. 1280 x 720. | `frontend/scripts/live-check.mjs` | Clean. The badge reads LIVE ("This server runs the agents now. Real model: Gemini, gemini-3.5-flash-lite. Memory: Hindsight is ready: the curated bank (read-only) and your own."); `/api/health` says `public_mode: true`, `memory_mode: "per-visitor"` and `version` `3b0596df5491ac34866262dd677e3886281f539e`; the run completes ("plan v4 passes 3 of 3 executed checks", "Memory OFF, nothing recalled"); the Lab lists v3, v2 and v1 with the same verdicts as the replay; the Content-Security-Policy, HSTS and HTTP/2 are in the document's headers; 0 console messages, 0 page errors, 0 CSP violations, 0 failed requests, the placeholder on no screen. `smoke.txt` is `deploy/smoke.sh` through the same nginx: **all 45 checks passed**. |
| `live-local-nginx-390/` | The same stack at 390 x 844, Ticket booking. | `frontend/scripts/live-check.mjs` | Clean, with the same findings ("plan v3 passes 5 of 5 executed checks"). |
| `live-local-nginx-360/` | The same stack at 360 x 740, DevOps. | `frontend/scripts/live-check.mjs` | Clean, with the same findings ("plan v3 passes 5 of 5 executed checks"). |

Not here: the public address. <https://tailgate-live.centralindia.cloudapp.azure.com/> still showed the owner's "coming online" page when these
were taken (the owner's assistant switches it, and `~/PUBLIC_READY` holds `3b0596df5491ac34866262dd677e3886281f539e`), so the three "live" folders are the
same stack on this machine and say so. When the address is switched, the same command drives it:

```bash
cd frontend
node scripts/live-check.mjs --base https://tailgate-live.centralindia.cloudapp.azure.com --agents scripted --memory off --out ../results/demo/phase6-check/live-public
../deploy/smoke.sh https://tailgate-live.centralindia.cloudapp.azure.com
```
