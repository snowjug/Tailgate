# Phase 7: the edge file, proven on the nginx stand-in before it was installed

Everything here was run on 2026-12-19 on this machine, against the stand-in (`deploy/nginx/local-test.sh start`: the exact
`deploy/nginx/tailgate.conf`, rendered for `localhost`, on port 8443 with a throwaway certificate; only the port, the two
certificate paths and the web root differ from the template) in front of the real API unit on 127.0.0.1:8100.
Nothing here is a benchmark and no model request was made: the only run is the smoke test's scripted one.

| File | What it shows |
|---|---|
| `standin-smoke.txt` | `deploy/smoke.sh https://localhost:8443`, the exact checks the live site is held to: **45 of 45** pass with the new file |
| `standin-limits.txt` | the three new limits at work: 16 calls to `GET /api/evidence/<id>/verify` in a row (7 answered, then 429 in the edge's own JSON), 60 calls to an event-stream URL (41 let through, then 429), and the `limit_conn` lines of the file nginx was running |
| `standin-install-ok.txt` | `deploy/nginx/install-edge.sh` on the stand-in with the good file: backup, install, `nginx -t`, reload, `GET /` and `GET /api/health` through the host name, the smoke test (45 of 45), exit 0 |
| `standin-rollback-syntax.txt` | a deliberately bad file that **nginx -t rejects** (`limit_req zone=no_such_zone`): the installer puts the backup back, reloads, checks that the stand-in answers, exit 1; the installed file is byte-identical to the one before |
| `standin-rollback-site.txt` | a deliberately bad file that **nginx accepts but that breaks the site** (`location /` returns 500): the installer sees `GET /` fail after the reload, puts the backup back, reloads, checks that the stand-in answers again, exit 1 |

The third way a file can fail (the smoke test fails after the page and the health check pass) is covered by
`tests/test_deploy.py::test_a_file_that_fails_any_step_is_taken_out_again_and_nginx_reloaded`, which runs the same script
against stub commands. The connection limit of 100 per address was not exercised by holding a hundred requests open
(that would be an unkind test of a machine other projects share); its presence, and that a location with its own
`limit_conn` repeats it (nginx does not inherit one into such a location), is what `tests/test_deploy.py` checks in the
file text, and the `limit_conn` lines are listed in `standin-limits.txt`.

The live install and its checks are recorded in `docs/PROGRESS.md` (Phase 7) and in `results/demo/phase6-check/live-public/`.
