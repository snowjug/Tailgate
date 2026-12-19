"""The files under deploy/ and the local demo's bindings: facts about what is installed and where it
listens, checked as text, and the scripts themselves run against stand-ins, because the live site is
only ever changed through them."""

import http.server
import json
import os
import re
import shutil
import socket
import subprocess
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
DEPLOY = ROOT / "deploy"
CONF = (DEPLOY / "nginx" / "tailgate.conf").read_text()
UNIT = (DEPLOY / "tailgate-api.service").read_text()
SCRIPTS = [
    DEPLOY / "deploy.sh",
    DEPLOY / "install.sh",
    DEPLOY / "smoke.sh",
    DEPLOY / "status.sh",
    DEPLOY / "tailgate-health.sh",
    DEPLOY / "freeze-constraints.sh",
    DEPLOY / "nginx" / "install-edge.sh",
    DEPLOY / "nginx" / "local-test.sh",
    DEPLOY / "nginx" / "render.sh",
]

# Where the owner's local demo (make demo, make dev, npm run dev) starts a server. It fronts the
# owner-level API, which has no access control, so each must answer this machine only.
DEV_SERVERS = {
    "tailgate/demo.py": ("127.0.0.1", 2),
    "frontend/vite.config.ts": ("127.0.0.1", 2),
    "frontend/package.json": ("127.0.0.1", 1),
    "Makefile": ("127.0.0.1", 1),
}


@pytest.mark.parametrize("path", DEV_SERVERS)
def test_a_local_dev_server_listens_on_this_machine_only(path):
    text = (ROOT / path).read_text()
    assert "0.0.0.0" not in text, f"{path} would listen on every interface"
    assert "--host ::" not in text and '"::"' not in text, f"{path} would listen on every interface"
    address, count = DEV_SERVERS[path]
    assert text.count(address) >= count, f"{path} must name {address} for what it starts"


@pytest.mark.parametrize("script", SCRIPTS, ids=lambda path: path.name)
def test_every_script_is_valid_bash_and_executable(script):
    assert os.access(script, os.X_OK), f"{script.name} must be executable"
    assert subprocess.run(["bash", "-n", str(script)], capture_output=True).returncode == 0


# -- the nginx file -----------------------------------------------------------------------------


def locations():
    """Every `location` block of the site, as (the match, its body)."""
    return re.findall(r"^    location ([^{]+?)\s*\{(.*?)^    \}", CONF, re.M | re.S)


def server_level():
    """The server block without its locations."""
    server = CONF[CONF.index("server_name") :]
    return re.sub(r"^    location [^{]+\{.*?^    \}", "", server, flags=re.M | re.S)


def test_every_proxied_location_overwrites_the_forwarded_address():
    proxied = [(match, body) for match, body in locations() if "proxy_pass" in body]
    assert len(proxied) >= 5
    for match, body in proxied:
        # The application believes the last X-Forwarded-For value, but only from nginx: a location
        # that forgot this line would hand the visitor's own header on and the limits would be his.
        assert "proxy_set_header X-Forwarded-For $remote_addr;" in body, match


def test_the_event_stream_is_rate_limited_and_still_counts_in_the_connection_limit():
    (body,) = [body for match, body in locations() if match.endswith("/events$")]
    assert re.search(r"limit_req zone=tg_events burst=\d+ nodelay;", body)
    # nginx does not inherit a limit_conn into a location that sets its own: this one repeats it.
    assert "limit_conn tg_conn" in body and "limit_conn tg_stream" in body


def test_the_server_limits_connections_and_a_location_with_its_own_limit_repeats_it():
    assert re.search(r"^\s*limit_conn tg_conn \d+;", server_level(), re.M)
    for match, body in locations():
        if "limit_conn" in body:
            assert "limit_conn tg_conn" in body, match


def test_the_server_side_checksum_check_has_its_own_rate_limit():
    (body,) = [body for match, body in locations() if match.endswith("/verify$")]
    assert re.search(r"limit_req zone=tg_verify burst=\d+ nodelay;", body) and "proxy_pass" in body


def test_every_zone_a_limit_names_is_declared():
    declared = set(re.findall(r"limit_(?:req|conn)_zone\s+\S+\s+zone=(\w+):", CONF))
    used = set(re.findall(r"limit_req\s+zone=(\w+)", CONF))
    used |= set(re.findall(r"^\s+limit_conn (\w+) \d+;", CONF, re.M))
    assert used and used <= declared, used - declared


# -- the systemd unit and the pinned install ----------------------------------------------------


def test_the_unit_sets_public_mode_by_env_so_a_blank_line_in_the_secrets_file_cannot_undo_it():
    exec_start = re.search(r"^ExecStart=(.*)$", UNIT, re.M).group(1)
    assert exec_start.startswith("/usr/bin/env TAILGATE_PUBLIC=1 ")
    assert not re.search(r"^Environment=TAILGATE_PUBLIC", UNIT, re.M), (
        "an Environment= line is overridden by a blank line of the environment file"
    )


@pytest.mark.parametrize(
    "directive",
    [
        "UMask=0077",
        "PrivateDevices=yes",
        "ProtectProc=invisible",
        "ProcSubset=pid",
        "RestrictNamespaces=yes",
        "CapabilityBoundingSet=",
        "SystemCallFilter=@system-service",
        "NoNewPrivileges=yes",
        "ProtectSystem=strict",
    ],
)
def test_the_unit_is_sandboxed(directive):
    assert re.search(rf"^{re.escape(directive)}$", UNIT, re.M), directive


def pinned():
    lines = (DEPLOY / "constraints.txt").read_text().splitlines()
    return dict(line.split("==") for line in lines if line and not line.startswith("#"))


def test_every_runtime_dependency_is_pinned_exactly_in_the_constraints_file():
    project = (ROOT / "pyproject.toml").read_text()
    block = re.search(r"^dependencies = \[(.*?)\]", project, re.M | re.S).group(1)
    names = re.findall(r'"([A-Za-z0-9._-]+)', block)
    assert len(names) >= 6
    versions = {name.lower().replace("_", "-"): version for name, version in pinned().items()}
    for name in names:
        assert name.lower().replace("_", "-") in versions, f"{name} has no pin"
    assert all(re.fullmatch(r"[0-9][0-9A-Za-z.+!-]*", version) for version in pinned().values())


def test_a_deploy_installs_through_the_constraints_file():
    deploy = (DEPLOY / "deploy.sh").read_text()
    assert 'pins=(-c "$release/deploy/constraints.txt")' in deploy
    assert deploy.count("pip_install") >= 3, "defined once, used for the deploy and the rollback"
    bypass = "pip install --quiet --disable-pip-version-check -e"
    assert bypass not in deploy, "no install bypasses the pins"


# -- the health watchdog ------------------------------------------------------------------------


def free_port():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def serve(status, body=b'{"status":"ok"}'):
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def check(tmp_path, url, restart="true", failures=None):
    counter = tmp_path / "health-failures"
    if failures is not None:
        counter.write_text(f"{failures}\n")
    env = {
        **os.environ,
        "TAILGATE_HEALTH_URL": url,
        "TAILGATE_HEALTH_COUNTER": str(counter),
        "TAILGATE_HEALTH_RESTART": restart,
    }
    done = subprocess.run(
        ["bash", str(DEPLOY / "tailgate-health.sh")], env=env, capture_output=True, text=True
    )
    count = int(counter.read_text()) if counter.exists() else None
    return done, count


def test_three_failed_checks_in_a_row_restart_the_unit_and_fewer_do_not(tmp_path):
    marker = tmp_path / "restarted"
    gone = f"http://127.0.0.1:{free_port()}/api/health"
    restart = f"touch {marker}"
    for expected in (1, 2):
        done, count = check(tmp_path, gone, restart)
        assert done.returncode == 0 and count == expected and not marker.exists()
        assert f"health check failed ({expected} of 3)" in done.stdout
    done, count = check(tmp_path, gone, restart)
    assert marker.exists(), "the third failure in a row restarts the unit"
    assert count == 0, "and the count starts again"
    assert "3 health checks failed in a row" in done.stdout
    assert "restarting tailgate-api" in done.stdout and "tailgate-api restarted" in done.stdout


def test_a_healthy_check_never_restarts_anything_and_forgets_earlier_failures(tmp_path):
    marker = tmp_path / "restarted"
    server = serve(200)
    try:
        url = f"http://127.0.0.1:{server.server_port}/api/health"
        done, count = check(tmp_path, url, f"touch {marker}", failures=2)
        again, again_count = check(tmp_path, url, f"touch {marker}")
    finally:
        server.shutdown()
    assert done.returncode == 0 and count == 0 and not marker.exists()
    assert "healthy again after 2 failed checks" in done.stdout
    assert again.stdout == "" and again_count == 0, "a healthy check says nothing"


def test_an_error_answer_is_a_failed_check_and_a_good_one_ends_the_run_of_failures(tmp_path):
    marker = tmp_path / "restarted"
    broken, healthy = serve(500, b'{"detail":"x"}'), serve(200)
    try:
        bad = f"http://127.0.0.1:{broken.server_port}/api/health"
        good = f"http://127.0.0.1:{healthy.server_port}/api/health"
        check(tmp_path, bad, f"touch {marker}")
        check(tmp_path, bad, f"touch {marker}")
        check(tmp_path, good, f"touch {marker}")  # a success in between: the run of failures ends
        _, count = check(tmp_path, bad, f"touch {marker}")
    finally:
        broken.shutdown()
        healthy.shutdown()
    assert count == 1 and not marker.exists()


def test_a_restart_that_fails_is_reported(tmp_path):
    gone = f"http://127.0.0.1:{free_port()}/api/health"
    done, count = check(tmp_path, gone, "false", failures=2)
    assert done.returncode == 1 and "the restart of tailgate-api failed" in done.stdout
    assert count == 0


# -- the edge installer, on stand-ins -----------------------------------------------------------


@pytest.fixture
def edge(tmp_path):
    """install-edge.sh with every outside thing replaced: the file, nginx -t, the reload, curl and
    the smoke test each decide by what the installed file says (SYNTAX_ERROR, BREAK_SITE,
    SMOKE_FAIL)."""
    if not shutil.which("jq"):
        pytest.skip("jq is not installed")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    conf = tmp_path / "10-site.conf"
    conf.write_text("the old file\n")

    def script(path, text):
        path.write_text("#!/usr/bin/env bash\n" + text)
        path.chmod(0o755)

    script(tmp_path / "render", 'cat "$EDGE_NEW"\n')
    script(
        tmp_path / "nginx-test",
        'if grep -q SYNTAX_ERROR "$EDGE_CONF"; then echo "nginx: [emerg] bad" >&2; exit 1; fi\n'
        'echo "nginx: configuration file /x/nginx.conf test is successful" >&2\n',
    )
    script(tmp_path / "nginx-reload", 'echo reload >> "$EDGE_LOG"\n')
    script(
        bin_dir / "curl",
        'if grep -q BREAK_SITE "$EDGE_CONF"; then echo "curl: (22) 500" >&2; exit 22; fi\n'
        "for last; do :; done\n"
        'case "$last" in */api/health) echo \'{"status":"ok"}\' ;; '
        "*) echo '<div id=\"root\"></div>' ;; esac\n",
    )
    script(
        tmp_path / "smoke",
        'if grep -q SMOKE_FAIL "$EDGE_CONF"; then echo "  FAIL  the stream";'
        ' echo "1 of 45 checks FAILED."; exit 1; fi\n'
        'echo "All 45 checks passed."\n',
    )

    def run(new_text, host="example.test"):
        (tmp_path / "new").write_text(new_text)
        env = {
            **os.environ,
            "PATH": f"{bin_dir}:{os.environ['PATH']}",
            "EDGE_CONF": str(conf),
            "EDGE_BACKUPS": str(tmp_path / "backups"),
            "EDGE_SUDO": "",
            "EDGE_RENDER": str(tmp_path / "render"),
            "EDGE_NEW": str(tmp_path / "new"),
            "EDGE_NGINX_TEST": str(tmp_path / "nginx-test"),
            "EDGE_NGINX_RELOAD": str(tmp_path / "nginx-reload"),
            "EDGE_SMOKE": str(tmp_path / "smoke"),
            "EDGE_LOG": str(tmp_path / "reloads"),
        }
        done = subprocess.run(
            ["bash", str(DEPLOY / "nginx" / "install-edge.sh"), host],
            env=env,
            capture_output=True,
            text=True,
        )
        log = tmp_path / "reloads"
        reloads = log.read_text().split() if log.exists() else []
        saved = tmp_path / "backups"
        backups = sorted(saved.glob("10-site.*.conf")) if saved.exists() else []
        return done, conf.read_text() if conf.exists() else None, reloads, backups

    return run


def test_a_good_file_is_installed_after_a_timestamped_backup_and_checked_through_the_host(edge):
    done, installed, reloads, backups = edge("the new file\n")
    assert done.returncode == 0, done.stderr
    assert installed == "the new file\n" and reloads == ["reload"]
    assert [backup.read_text() for backup in backups] == ["the old file\n"]
    assert re.fullmatch(r"10-site\.\d{8}T\d{6}Z\.conf", backups[0].name)
    assert "GET / answers with the page" in done.stdout and "All 45 checks passed." in done.stdout


@pytest.mark.parametrize(
    "marker,why",
    [
        ("SYNTAX_ERROR", "nginx -t rejected the new file"),
        ("BREAK_SITE", "failed"),
        ("SMOKE_FAIL", "the smoke test failed"),
    ],
    ids=["nginx -t rejects it", "the site stops answering", "the smoke test fails"],
)
def test_a_file_that_fails_any_step_is_taken_out_again_and_nginx_reloaded(edge, marker, why):
    done, installed, reloads, backups = edge(f"{marker}\n")
    assert done.returncode == 1
    assert installed == "the old file\n", "the previous file is back"
    assert why in done.stderr and "putting the previous file back" in done.stdout
    assert reloads[-1] == "reload", "nginx was told to load the restored file"
    assert [backup.read_text() for backup in backups] == ["the old file\n"]
    assert "the previous file is serving again" in done.stdout


def test_nothing_is_changed_without_a_file_to_back_up_or_with_a_bad_host(edge, tmp_path):
    (tmp_path / "10-site.conf").unlink()
    done, *_ = edge("the new file\n")
    assert done.returncode == 2 and "nothing was changed" in done.stderr
    assert not (tmp_path / "10-site.conf").exists()
    (tmp_path / "10-site.conf").write_text("the old file\n")
    done, installed, *_ = edge("the new file\n", host="bad host; rm")
    assert done.returncode == 2 and installed == "the old file\n"


# -- the operator's screen -----------------------------------------------------------------------

HEALTH = {
    "status": "ok",
    "version": "abcdef1234567890",
    "public_mode": True,
    "memory_mode": "per-visitor",
    "real_provider": "gemini",
    "quota": {"limit": 400, "used": 173, "remaining": 227, "wait_seconds": 0},
    "limits": {
        "real_per_hour": 3,
        "real_per_day": 8,
        "scripted_per_hour": 30,
        "real_running": 2,
        "real_waiting": 4,
        "real_reserve_requests": 100,
        "run_seconds": 900,
        "memory_queries_per_hour": 5,
    },
    "access": {"enabled": True, "valid": False},
}
OWNER_CODE = "a-made-up-code-for-the-status-test"


def status(tmp_path, api):
    env = {
        **os.environ,
        "TAILGATE_API": api,
        "TAILGATE_HOST": "localhost",
        "TAILGATE_STATE": str(tmp_path),
        "TAILGATE_ACCESS_CODE": OWNER_CODE,
        "GEMINI_API_KEY": "a-made-up-gemini-value",
    }
    return subprocess.run(
        ["bash", str(DEPLOY / "status.sh")], env=env, capture_output=True, text=True, timeout=120
    )


def test_the_status_screen_reports_the_unit_the_window_and_the_limits_and_prints_no_secret(
    tmp_path,
):
    if not shutil.which("jq"):
        pytest.skip("jq is not installed")
    (tmp_path / "health-failures").write_text("2\n")
    server = serve(200, json.dumps(HEALTH).encode())
    try:
        done = status(tmp_path, f"http://127.0.0.1:{server.server_port}")
    finally:
        server.shutdown()
    out = done.stdout
    assert re.search(r"version\s+abcdef123456\b", out)
    assert re.search(r"public mode\s+on", out)
    assert "173 of 400 used in the last 24 h, 227 left" in out
    assert "real runs 3/h and 8/day per visitor" in out and "memory searches 5/h" in out
    assert re.search(r"owner code\s+set \(the owner features are on\)", out)
    assert "2 failed checks in a row" in out
    for secret in (OWNER_CODE, "a-made-up-gemini-value"):
        assert secret not in out and secret not in done.stderr


def test_the_status_screen_says_so_and_exits_non_zero_when_the_unit_does_not_answer(tmp_path):
    done = status(tmp_path, f"http://127.0.0.1:{free_port()}")
    assert done.returncode == 1
    assert re.search(r"health\s+!! http://127.0.0.1:\d+/api/health does not answer", done.stdout)
    assert "need attention" in done.stdout


def test_the_status_screen_flags_a_public_server_that_is_not_in_public_mode(tmp_path):
    if not shutil.which("jq"):
        pytest.skip("jq is not installed")
    server = serve(200, json.dumps({**HEALTH, "public_mode": False}).encode())
    try:
        done = status(tmp_path, f"http://127.0.0.1:{server.server_port}")
    finally:
        server.shutdown()
    assert re.search(r"public mode\s+!! OFF", done.stdout) and done.returncode == 1
