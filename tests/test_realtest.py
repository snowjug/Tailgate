"""The real-test driver: its arithmetic, its bookkeeping and a whole session on scripted agents.

Nothing here reaches a real provider: the one backend it starts runs scripted agents, Memory OFF."""

import json
from datetime import UTC, datetime

import httpx
import pytest

from tailgate import realtest
from tailgate.config import Settings
from tailgate.realtest import (
    DECISIONS,
    SEQUENCE,
    counted,
    follow,
    is_clean,
    latency,
    ledger_rows,
    models_that_answered,
    percentile,
    summarize,
)


def event(kind, **data):
    return {"sequence": 0, "kind": kind, "timestamp": "2026-12-17T18:00:00Z", "data": data}


def record(status="completed", errors=(), events=None):
    return {
        "id": "run-1",
        "status": status,
        "errors": list(errors),
        "source": "gemini",
        "request": {"domain": "ticketing", "memory": True},
        "rounds": [object(), object()],
        "retained": ["a", "b", "c"],
        "report": {"discovered_failures": ["X"], "unresolved": [], "untested": ["Y"]},
        "events": events
        if events is not None
        else [
            event("started", model="gemini-3.5-flash-lite"),
            event("memory_op", op="recall", latency_ms=1500, ok=True),
            event("strategy", source="baseline"),
            event("attack", model="gemini-3.5-flash-lite"),
            event("revision", model="gemini-3.1-flash-lite"),
            event("memory_op", op="retain", latency_ms=500, ok=True),
            event("attack", model="gemini-3.5-flash-lite"),
            event("strategy", model="degraded"),
        ],
    }


def test_percentiles_are_nearest_rank_and_say_nothing_when_there_is_nothing_to_say():
    ten = [float(n) for n in range(10, 0, -1)]
    assert percentile(ten, 0.50) == 5.0 and percentile(ten, 0.95) == 10.0
    twenty = [float(n) for n in range(1, 21)]
    assert percentile(twenty, 0.95) == 19.0 and percentile(twenty, 0.50) == 10.0
    assert percentile([7.5], 0.95) == 7.5 and percentile([], 0.5) is None
    summary = latency([3.0, 1.0, 2.0])
    assert (summary.n, summary.min, summary.p50, summary.p95, summary.max) == (
        3,
        1.0,
        2.0,
        3.0,
        3.0,
    )
    assert latency([]).model_dump() == {"n": 0, "min": None, "p50": None, "p95": None, "max": None}


def test_the_models_that_answered_are_listed_in_order_and_a_degraded_step_is_not_one():
    assert models_that_answered(record()) == ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]
    assert models_that_answered(record(events=[event("started", model="x")])) == []


def test_a_clean_run_completed_and_recorded_no_error():
    assert is_clean(record())
    assert not is_clean(record(errors=["Nemesis: something"]))
    assert not is_clean(record(status="failed"))
    assert not is_clean(record(status="interrupted"))


def test_the_ledger_lines_of_one_process_in_one_window_and_no_others(tmp_path):
    ledger = tmp_path / "gemini-quota.jsonl"
    assert ledger_rows(ledger, 1, 0, 1e12) == []

    def line(pid, moment, outcome=200):
        at = datetime.fromtimestamp(moment, UTC).isoformat(timespec="milliseconds")
        return json.dumps({"at": at, "model": "m", "outcome": outcome, "seconds": 1.5, "pid": pid})

    start = 1_800_000_000.0
    ledger.write_text(
        "\n".join(
            [
                line(7, start - 60),
                line(7, start + 5),
                line(9, start + 6),
                line(7, start + 10, 503),
                line(7, start + 600),
            ]
        )
        + "\n"
    )
    rows = ledger_rows(ledger, 7, start, start + 20)
    assert [row["outcome"] for row in rows] == [200, 503]


def test_the_counter_is_read_from_the_state_file_and_is_zero_before_there_is_one(tmp_path):
    state = tmp_path / "gemini-quota.json"
    assert counted(state) == 0
    state.write_text(json.dumps({"sent": [1.0], "total": 41}))
    assert counted(state) == 41
    state.write_text("{not json")
    assert counted(state) == 0


def test_a_summary_counts_every_attempt_but_times_only_the_ones_that_answered():
    rows = [
        {"at": "t", "model": "a", "outcome": 503, "seconds": 0.5, "pid": 7},
        {"at": "t", "model": "a", "outcome": 200, "seconds": 4.0, "pid": 7},
        {"at": "t", "model": "b", "outcome": "ReadTimeout", "seconds": 30.0, "pid": 7},
        {"at": "t", "model": "b", "outcome": 200, "seconds": 2.0, "pid": 7},
    ]
    report = summarize("ticketing-on", record(), 123.46, rows, 4)
    assert report.attempts == {"200": 2, "503": 1, "ReadTimeout": 1}
    assert report.requests == 4 and len(report.ledger) == 4 and "pid" not in report.ledger[0]
    assert report.answer_seconds.n == 2 and report.answer_seconds.max == 4.0
    assert report.request_seconds.n == 4 and report.request_seconds.max == 30.0
    assert report.memory_calls == 2 and report.memory_seconds.max == 1.5
    assert (report.seconds, report.rounds, report.retained) == (123.5, 2, 3)
    assert report.clean and report.untested == ["Y"] and report.discovered == ["X"]
    assert report.models == ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]


def test_the_sequence_is_the_three_worlds_with_memory_on_then_one_run_with_memory_off():
    assert [(name, domain, memory) for name, domain, memory in SEQUENCE] == [
        ("ecommerce-on", "ecommerce", True),
        ("ticketing-on", "ticketing", True),
        ("devops-on", "devops", True),
        ("ecommerce-off", "ecommerce", False),
    ]
    assert set(DECISIONS) == {"ecommerce", "ticketing", "devops"}


def test_following_a_run_says_each_step_and_gives_up_when_the_run_never_ends(monkeypatch):
    answers = iter(
        [
            {"status": "queued", "events": []},
            {"status": "running", "events": [{"kind": "started"}]},
            {"status": "running", "events": [{"kind": "started"}]},
            {"status": "completed", "events": [{"kind": "started"}, {"kind": "completed"}]},
        ]
    )
    client = httpx.Client(
        base_url="http://stand-in.invalid",
        transport=httpx.MockTransport(lambda request: httpx.Response(200, json=next(answers))),
    )
    told = []
    monkeypatch.setattr(realtest.time, "sleep", lambda seconds: None)
    assert follow(client, "r", "run", 60, told.append)["status"] == "completed"
    assert [line.split(":", 1)[1].strip() for line in told] == [
        "queued, 0 events (last: queued)",
        "running, 1 events (last: started)",
        "completed, 2 events (last: completed)",
    ]
    endless = httpx.Client(
        base_url="http://stand-in.invalid",
        transport=httpx.MockTransport(
            lambda request: httpx.Response(200, json={"status": "running", "events": []})
        ),
    )
    with pytest.raises(TimeoutError, match="did not finish"):
        follow(endless, "r", "run", 0.0, told.append)


START = 1_800_000_000.0


def moment(offset):
    return datetime.fromtimestamp(START + offset, UTC)


def browser_session(tmp_path):
    """What a browser session leaves: one run's record and shots, and a ledger in which this
    backend (pid 7) made two requests in the run, one outside it, among another backend's."""

    def line(pid, offset, outcome, seconds):
        at = moment(offset).isoformat(timespec="milliseconds")
        return json.dumps(
            {"at": at, "model": "m", "outcome": outcome, "seconds": seconds, "pid": pid}
        )

    state = tmp_path / "shared" / "gemini-quota.json"
    state.parent.mkdir()
    state.with_suffix(".jsonl").write_text(
        "\n".join(
            [
                line(7, 5, 503, 0.5),
                line(7, 8, 200, 4.0),
                line(9, 9, 200, 1.0),  # another backend, in the same window
                line(7, 900, 200, 2.0),  # this backend, but in no run
            ]
        )
        + "\n"
    )
    records = tmp_path / "records"
    records.mkdir()
    run = record() | {
        "rounds": [{}, {}],
        "created_at": moment(0).isoformat(),
        "completed_at": moment(20).isoformat(),
    }
    (records / "ticketing-on-run.json").write_text(json.dumps(run))
    (records / "ticketing-on-1-studio.jpg").write_bytes(b"not really a picture")
    (records / "summary.json").write_text(
        json.dumps(
            [
                {
                    "label": "ticketing-on",
                    "seconds": 21,
                    "uiStatus": "Run complete · plan v3 passes 2 of 2 executed checks",
                    "consoleErrors": [],
                    "shots": ["ticketing-on-1-studio.jpg"],
                }
            ]
        )
    )
    settings = Settings(_env_file=None, gemini_api_key="placeholder", gemini_state_dir=state.parent)
    return settings, records, run


def test_a_browser_session_is_summarized_from_its_records_and_only_its_own_backends_requests(
    tmp_path,
):
    settings, records, run = browser_session(tmp_path)
    out = tmp_path / "out"
    told = []
    reports = realtest.summarize_browser_session(
        settings, records, 7, "tg-test-real-abc", out, say=told.append
    )
    (report,) = reports
    assert report.requests == 2 and report.attempts == {"200": 1, "503": 1}
    assert report.seconds == 21.0 and report.ui["status_line"].startswith("Run complete")
    assert json.loads((out / "ticketing-on.json").read_text())["id"] == "run-1"
    assert (out / "screens" / "ticketing-on-1-studio.jpg").read_bytes() == b"not really a picture"
    meta = json.loads((out / "meta.json").read_text())
    assert meta["label"] == "real model, single run, not a benchmark"
    assert meta["driver"].startswith("a real browser") and meta["provider"] == "gemini"
    assert meta["requests"] == 2 and meta["requests_outside_runs"] == 1
    assert meta["date"] == run["created_at"] and meta["bank_deleted"] is None
    assert meta["throwaway_bank"] == "tg-test-real-abc" and "persistent_bank" not in meta
    assert meta["runs"][0]["ui"]["screenshots"] == ["ticketing-on-1-studio.jpg"]
    assert "screens/" in (out / "NOTE.md").read_text() and told


def test_the_demos_own_bank_is_recorded_as_kept_and_is_never_checked_for_deletion(tmp_path):
    settings, records, _ = browser_session(tmp_path)
    out = tmp_path / "out"
    realtest.summarize_browser_session(settings, records, 7, "tailgate", out, say=lambda line: None)
    meta = json.loads((out / "meta.json").read_text())
    assert meta["persistent_bank"] == "tailgate"
    assert "throwaway_bank" not in meta and "bank_deleted" not in meta
    assert "persistent Hindsight bank" in (out / "NOTE.md").read_text()


def test_the_report_is_computed_from_the_saved_sessions_and_the_ledger(tmp_path):
    settings, records, _ = browser_session(tmp_path)
    root = tmp_path / "real-test"
    realtest.summarize_browser_session(
        settings, records, 7, "tg-test-real-abc", root / "a", say=lambda line: None
    )
    # The fixture's ledger holds four requests; only two of them are this session's.
    (root / "ledger.jsonl").write_text(settings.gemini_state_path.with_suffix(".jsonl").read_text())
    text = realtest.report(root)
    assert "| browser 08:00 (`a`) | browser | 2027-01-15 08:00 |" in text
    assert "| throwaway, none to delete |" in text
    assert "| browser 08:00 | ticketing-on | ON | completed | 2 | 21.0 | 2 | 1 / 1 / 0 |" in text
    assert "| **all saved sessions** | 2 | 1 | 1 | 0 | 0.5 | 4 | 4 | 4 | 4 | 4 |" in text
    assert "| `m` | 2 | 1 | 1 | 0 | 0.5 | 4 | 4 | 4 | 4 | 4 |" in text
    assert "| `recall` | 1 | 0 | 1.5 | 1.5 | 1.5 |" in text
    assert "| the same model | 1 | 0 |" in text and "| the next model | 0 | 0 |" in text
    assert "lists 4 requests" in text and "the other 2 were sent outside them" in text
    # The fixture's ledger lines carry a process id, so the two outside the session are "later".
    assert "| outside the sessions: probes and live tests | 0 | 0 | 0 | 0 |" in text
    assert "| outside the sessions: later checks | 2 | 2 | 0 | 0 |" in text
    assert "| all | 4 | 3 | 1 | 0 |" in text and "200 x3, 503 x1" in text


def test_a_session_on_the_scripted_agents_writes_the_records_and_an_honest_meta(tmp_path):
    settings = Settings(_env_file=None, runs_dir=tmp_path / "runs")
    out = tmp_path / "out"
    reports = realtest.run_session(
        settings,
        "scripted",
        out,
        sequence=[("ecommerce-off", "ecommerce", False)],
        say=lambda line: None,
    )
    assert [report.name for report in reports] == ["ecommerce-off"]
    assert reports[0].clean and reports[0].provider == "scripted" and reports[0].requests == 0
    stored = json.loads((out / "ecommerce-off.json").read_text())
    assert stored["id"] == reports[0].run_id and stored["source"] == "scripted"
    meta = json.loads((out / "meta.json").read_text())
    assert meta["label"] == "real model, single run, not a benchmark"
    assert meta["provider"] == "scripted" and meta["model_chain"] == [] and meta["stopped"] is None
    assert meta["runs"][0]["status"] == "completed" and meta["code"]["git_revision"]
    assert meta["requests"] == 0 and meta["counter_before"] == meta["counter_after"] == 0
    assert "tg-test-real-" in meta["throwaway_bank"] and meta["bank_deleted"] is None
    note = (out / "NOTE.md").read_text()
    assert "real model, single run, not a benchmark" in note and "not a benchmark" in note


def test_a_session_stops_instead_of_exceeding_the_request_budget(tmp_path):
    """Nothing is posted: with the counter at the budget, the first run never starts."""
    state = tmp_path / "shared" / "gemini-quota.json"
    state.parent.mkdir()
    state.write_text(json.dumps({"sent": [], "total": 248}))
    settings = Settings(
        _env_file=None,
        runs_dir=tmp_path / "runs",
        gemini_api_key="placeholder",
        gemini_state_dir=state.parent,
    )
    messages = []
    reports = realtest.run_session(
        settings, "gemini", tmp_path / "out", stop_at=250, say=messages.append
    )
    assert reports == []
    assert any("stopping before ecommerce-on" in line for line in messages)
    meta = json.loads((tmp_path / "out" / "meta.json").read_text())
    assert meta["stopped"] == "budget: 248 of 250 requests counted"
    assert meta["runs"] == [] and meta["requests"] == 0 and meta["counter_after"] == 248
    assert not list((tmp_path / "out").glob("*-on.json"))


def test_a_real_provider_without_a_key_is_refused_before_anything_starts(tmp_path):
    settings = Settings(_env_file=None, runs_dir=tmp_path / "runs")
    with pytest.raises(SystemExit, match="GEMINI_API_KEY is not set"):
        realtest.run_session(settings, "gemini", tmp_path / "out", say=lambda line: None)
    assert not (tmp_path / "out").exists()


def test_the_command_rejects_a_run_name_it_does_not_know(capsys):
    assert realtest.main(["run", "--out", "unused", "--only", "nonsense"]) == 2
    assert "no such run" in capsys.readouterr().err


def plan(*names):
    return {"plan_summary": "p", "countermeasures": list(names), "rationale": "r"}


def handmade_live_record():
    """Round 1: two tests, an empty first revision that a repair fills. Round 2: a re-selected
    test and a revision that adds nothing. B is still failing at the end and C was never run."""
    rounds = [
        {"number": 1, "strategy": plan(), "attack": {"test_ids": ["A", "B"]}},
        {"number": 2, "strategy": plan("x"), "attack": {"test_ids": ["A"]}},
    ]
    repair = {"not_yet_chosen": ["x", "y"], "added": ["x"]}
    return {
        "status": "completed",
        "rounds": rounds,
        "events": [
            event("waiting", seconds=30, reason="Gemini request limits"),
            event("revision", round=1, plan=plan("x"), repair=repair),
            event("waiting", seconds=12, reason="Gemini request limits"),
            event("revision", round=2, plan=plan("x")),
            event("converged", round=2),
        ],
        "final_regression": [{"test_id": "A", "passed": True}, {"test_id": "B", "passed": False}],
        "report": {"discovered_failures": ["A", "B"], "unresolved": ["B"], "untested": ["C"]},
    }


def test_a_live_run_is_read_from_its_record_never_from_a_claim():
    assert realtest.live_metrics(handmade_live_record()) == {
        "status": "completed",
        "rounds": 2,
        "executed": 2,
        "found": 2,
        "fixed": 1,
        "unresolved": ["B"],
        "untested": ["C"],
        "redundant": 1,
        "empty_revisions": 2,
        "repairs": 1,
        "repair_added": 1,
        "converged": True,
        "waited": 42,
    }


def test_a_live_arm_names_its_levers_and_each_run_carries_them(tmp_path):
    settings = Settings(_env_file=None, runs_dir=tmp_path / "runs")
    out = tmp_path / "phase5" / "arm"
    levers = ["fresh_tests", "revision_repair"]
    reports = realtest.run_session(
        settings,
        "scripted",
        out,
        sequence=[("ticketing-a", "ticketing", False)],
        make_decision=realtest.live_decision("scripted", levers),
        facts={"arm": "lever12", "levers": levers},
        say=lambda line: None,
    )
    stored = json.loads((out / "ticketing-a.json").read_text())
    assert stored["request"]["live"] == levers and stored["request"]["memory"] is False
    assert stored["request"]["decision"] == realtest.LIVE_CASES["ticketing-a"][1]
    meta = json.loads((out / "meta.json").read_text())
    assert meta["arm"] == "lever12" and meta["levers"] == levers and reports[0].clean
    assert "Live-profile arm `lever12`" in (out / "NOTE.md").read_text()
    text = realtest.live_report(tmp_path / "phase5")
    assert "| lever12 | `fresh_tests`, `revision_repair` | `arm` |" in text
    assert "| lever12 | ticketing-a | completed | 3 | 0 |" in text
    assert "| lever12 | 1 | 1 | 1 | 0 | 4 of 4 | 5.0 |" in text


def test_a_run_the_demo_already_made_is_adopted_with_only_its_own_requests(tmp_path):
    import sqlite3

    record = {**handmade_live_record(), "id": "r1", "errors": [], "source": "gemini"}
    record |= {"request": {"domain": "ticketing", "memory": False}, "retained": []}
    record |= {
        "created_at": "2026-12-18T04:00:10+00:00",
        "completed_at": "2026-12-18T04:00:30+00:00",
    }
    database = tmp_path / "tailgate.sqlite3"
    connection = sqlite3.connect(database)
    connection.execute("create table runs (id text primary key, record text)")
    connection.execute("insert into runs values (?, ?)", ("r1", json.dumps(record)))
    connection.commit()
    connection.close()
    state = tmp_path / "runs" / "gemini-quota.json"
    state.parent.mkdir()
    lines = [
        {"at": "2026-12-18T04:00:12+00:00", "model": "m", "outcome": 200, "seconds": 2.0, "pid": 7},
        {"at": "2026-12-18T04:00:20+00:00", "model": "m", "outcome": 503, "seconds": 1.0, "pid": 7},
        {"at": "2026-12-18T04:00:21+00:00", "model": "m", "outcome": 200, "seconds": 1.0, "pid": 8},
        {"at": "2026-12-18T04:05:00+00:00", "model": "m", "outcome": 200, "seconds": 1.0, "pid": 7},
    ]
    state.with_suffix(".jsonl").write_text("\n".join(json.dumps(line) for line in lines) + "\n")
    settings = Settings(_env_file=None, runs_dir=tmp_path / "runs")
    out = tmp_path / "phase5" / "baseline"
    reports = realtest.adopt(
        settings, database, {"ticketing-a": "r1"}, 7, out, arm="baseline", revision="a" * 40
    )
    assert reports[0].requests == 2 and reports[0].attempts == {"200": 1, "503": 1}
    meta = json.loads((out / "meta.json").read_text())
    assert meta["arm"] == "baseline" and meta["levers"] == [] and meta["adopted"] is True
    assert meta["code"]["git_revision"] == "a" * 40 and meta["date"] == "2026-12-18T04:00:10"
    assert json.loads((out / "ticketing-a.json").read_text()) == record
    assert "before any live lever existed" in (out / "NOTE.md").read_text()
    assert "via" not in meta, "the Phase 5 baseline names no driver"

    again = tmp_path / "phase6" / "through-the-edge"
    realtest.adopt(
        settings,
        database,
        {"ticketing-a": "r1"},
        7,
        again,
        arm="phase6-gate",
        revision="b" * 40,
        note="# A run through the public stack\n",
        via="nginx on 8443, then the API unit on 8100",
    )
    second = json.loads((again / "meta.json").read_text())
    assert second["via"] == "nginx on 8443, then the API unit on 8100"
    assert second["arm"] == "phase6-gate" and second["code"]["git_revision"] == "b" * 40
    assert (again / "NOTE.md").read_text() == "# A run through the public stack\n"


def test_the_live_command_refuses_an_unknown_case_or_lever_before_spending_anything(capsys):
    assert realtest.main(["live", "--out", "unused", "--arm", "a", "--cases", "nonsense"]) == 2
    assert "no such case" in capsys.readouterr().err
    bad = ["live", "--out", "unused", "--arm", "a", "--cases", "devops-a", "--levers", "nonsense"]
    assert realtest.main(bad) == 2
    assert "cannot build the decisions" in capsys.readouterr().err
