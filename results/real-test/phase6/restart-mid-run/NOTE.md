# A real Gemini run cut by a restart of the API unit, then resumed from the page

Label: **real model, single run, not a benchmark**. Driven by `frontend/scripts/live-check.mjs --agents real
--restart-after 4` in a real browser (Chromium, 1280 x 720) through nginx on port 8443 (the exact
`deploy/nginx/tailgate.conf`, a throwaway certificate) to the API unit `tailgate-api` in public mode.

What happened, in order (every fact below is in `run.json`, `ledger.jsonl` or `seen.json`):

1. The Home launched the run (Agents = Real model, Memory OFF); `POST /api/runs` answered 202.
2. Four seconds later the script ran `sudo systemctl restart tailgate-api`. The unit gave the run its 10 s
   stop window, then systemd killed it (the process ids in `ledger.jsonl` show two processes). The first
   process had made 1 request.
3. The page did not show an error: it kept asking for the stream every 2 s and opened a new one at the last
   sequence it had seen (three `GET /api/runs/{id}/events` in `seen.json`). Once the unit was back, the saved
   run was `interrupted`, and the page showed "The run was interrupted" with **Resume**.
4. The script clicked Resume (`POST /api/runs/{id}/resume` answered 202). The restarted process made the other
   5 requests (one answered 503, Gemini's "high demand", which the client retried) and the run completed in
   2 rounds. `run.json` is the record exactly as `GET /api/runs/{id}` returned it: a `resumed` event at
   sequence 5, `completed` at 16, and the one recorded error that says the server restarted.

`seen.json` lists two console errors; both are Chromium reporting the connection that the restart cut
(`net::ERR_HTTP2_PROTOCOL_ERROR`) and nginx's own 503 while the unit was down. Nothing else was logged.
`ledger.jsonl` is the Gemini request ledger between the run's creation and completion, every pid.
