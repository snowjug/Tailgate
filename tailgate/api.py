import asyncio
import json
import re
import secrets
import time
from collections.abc import AsyncIterator, Callable
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel

from tailgate import logs
from tailgate.agents.analyst import WAS_SLOW, Outcome, analyse
from tailgate.benchmark import BenchmarkRequest, run_benchmark
from tailgate.cases.context import compose_decision
from tailgate.cases.intake import (
    GONE,
    CaseStart,
    CaseText,
    answers_for,
    assumptions_for,
    context_of,
    decision_for,
    view_of,
)
from tailgate.cases.keywords import keyword_analysis
from tailgate.cases.models import (
    ANSWER_LIMIT,
    QUESTIONS_MAX,
    AnalysisView,
    CaseContext,
)
from tailgate.cases.store import TTL_SECONDS, AnalysisStore, StoredAnalysis, new_id
from tailgate.cases.text import CASE_MAX, CASE_MIN, clean
from tailgate.config import Settings
from tailgate.edge import SCOPE_KEY, Edge, install_error_shape
from tailgate.evidence import EvidenceIndex, running_benchmark, verify
from tailgate.forget import ForgetLimiter, forget_visitor, refusal_for
from tailgate.janitor import Janitor
from tailgate.live import LIVE_DEFAULT
from tailgate.llm.base import LLM, Pacing, ProviderError
from tailgate.llm.gemini import GeminiLLM
from tailgate.llm.groq import GroqLLM
from tailgate.llm.limiter import RequestLimiter
from tailgate.llm.pacer import Pacer, describe_wait
from tailgate.llm.providers import KEY_VARIABLES, NAMES, REAL_PROVIDERS
from tailgate.llm.scripted import ScriptedLLM
from tailgate.logs import log_event
from tailgate.memory.base import Memory
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.null import NullMemory
from tailgate.memory.overview import BankOverview
from tailgate.memory.reuse import compute_reuse, runs_on_bank
from tailgate.memory.visitors import VisitorBank, VisitorBanks, VisitorMemory
from tailgate.models import Decision, Event, Run, timestamp
from tailgate.orchestrator import Orchestrator
from tailgate.protocol import PROTOCOLS
from tailgate.public import (
    INTAKE_REQUESTS,
    MEMORY_QUERY_LENGTH,
    REAL_RUN_REQUESTS,
    BodyLimit,
    Client,
    Gate,
    GuessLimiter,
    Ledger,
    QueryBudget,
    Refusal,
    RunKind,
    TTLCache,
    fingerprint,
    identify,
    normalise_query,
    waiting,
)
from tailgate.store import Store
from tailgate.version import deployed_version

RUN_ID = re.compile(r"[0-9a-f]{32}")
ANALYSIS_ID = RUN_ID
# The API's round budget; protocol v3's benchmark alone runs five (tailgate/protocol.py).
MAX_API_ROUNDS = 3
JOB_ID = re.compile(r"[a-z0-9_-]{1,80}")
EVIDENCE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,119}")
LOCAL = Client(ip="local", visitor="", owner=True)
DEFAULT_MEMORY_QUERY = "Verified failures, countermeasures, and transferable lessons."
# The answers kept for the default search and the bank view; every other search shares a small LRU.
FIXED_ANSWERS = 4
OTHER_SEARCHES_KEPT = 64
# Whose bank the memory view shows: the shared one, or the caller's own (public mode, a visitor).
BankScope = Literal["curated", "own"]


class Pair(BaseModel):
    """Two runs of one decision, Memory OFF and Memory ON, that share a `pair_id`."""

    pair_id: str
    off: Run
    on: Run


class Counted:
    """The shared limiter, counting what one run asked of it: the requests it spent.

    An analysis of a visitor's own case also sets a `limit` (the requests it may spend, however
    often the client below retries or moves down the model chain) and a `deadline`: a request past
    the limit, or a wait that would end after the deadline, is refused before anything is spent
    or slept, as a provider error that the analysis answers with its keyword table."""

    def __init__(
        self,
        shared: Pacing,
        limit: int | None = None,
        deadline: float | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.shared = shared
        self.spent = 0
        self.limit = limit
        self.deadline = deadline
        self.clock = clock

    def acquire(self, tokens: int, on_wait: Callable[[float], None] | None = None) -> None:
        if self.limit is not None and self.spent >= self.limit:
            raise ProviderError("this analysis has spent the requests it may")
        if self.deadline is not None and self.clock() > self.deadline:
            raise ProviderError("this analysis has run out of time")

        def waiting(seconds: float) -> None:
            if self.deadline is not None and self.clock() + seconds > self.deadline:
                raise ProviderError("this analysis would run out of time waiting")
            if on_wait:
                on_wait(seconds)

        self.shared.acquire(tokens, waiting)
        self.spent += 1

    def __getattr__(self, name: str) -> object:
        return getattr(self.shared, name)


def no_requests() -> int:
    return 0


def kind_of(provider: str) -> RunKind:
    return "real" if provider in REAL_PROVIDERS else "scripted"


def load_salt(config: Settings) -> str:
    """The salt of the client hashes in the logs: the configured one, or one kept in the state
    folder so the same client hashes the same way after a restart."""
    configured = config.tailgate_log_salt.get_secret_value()
    if configured:
        return configured
    path = config.gemini_state_path.with_name("log-salt")
    try:
        return path.read_text().strip()
    except OSError:
        salt = secrets.token_hex(16)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(salt)
        path.chmod(0o600)
        return salt


def create_app(
    settings: Settings | None = None,
    llm_factory: Callable[[Run], LLM] | None = None,
    pacer: Pacer | None = None,
    limiter: RequestLimiter | None = None,
) -> FastAPI:
    """`llm_factory`, `pacer` and `limiter` put labelled stand-ins in place of a provider."""
    config = settings or Settings()
    public = config.tailgate_public
    store = Store(config.runs_dir / "tailgate.sqlite3")
    evidence = EvidenceIndex([config.results_dir, *config.extra_evidence_dirs])
    # Interactive runs share the quota file with a running benchmark. They sleep through a short
    # wait (the 60 s token window) and pause, resumably, when the daily quota needs longer.
    pacer = pacer or Pacer(max_wait=90.0, state_path=config.runs_dir / "groq-quota.json")
    # Gemini sends no limit headers: the app counts its own requests (a per-minute rate and a daily
    # cap) in a file shared with every other process, and pauses a run, resumably, at the cap.
    limiter = limiter or RequestLimiter(
        rpm=config.gemini_rpm,
        daily_cap=config.gemini_daily_cap,
        max_wait=90.0,
        state_path=config.gemini_state_path,
    )
    pacing: dict[str, Pacing] = {"groq": pacer, "gemini": limiter}
    ledger = Ledger(store.connect)
    banks = VisitorBanks(store.connect)
    analyses = AnalysisStore(store.connect)
    salt = load_salt(config) if public else ""
    cache_seconds = config.tailgate_memory_cache_seconds if public else 0
    # The default search and the bank view are kept apart from the other searches, so that no flood
    # of different searches can push them out; the others share a small least-recently-used cache.
    memory_cache = TTLCache(cache_seconds, max_entries=FIXED_ANSWERS)
    search_cache = TTLCache(cache_seconds, max_entries=OTHER_SEARCHES_KEPT)
    # Visitors' own banks have a cache of their own: a crowd of visitors cannot push the curated
    # bank's answer out of the one above.
    own_cache = TTLCache(cache_seconds, max_entries=OTHER_SEARCHES_KEPT)
    guesses = GuessLimiter()
    forgetting = ForgetLimiter()
    searches = QueryBudget(config.tailgate_memory_queries_per_hour, config.tailgate_ip_factor)
    default_search = normalise_query(DEFAULT_MEMORY_QUERY)
    version = deployed_version(config.tailgate_version)
    counters: dict[str, Counted] = {}
    access_code = config.tailgate_access_code.get_secret_value()

    def budget(need: int) -> tuple[int, float]:
        room = getattr(limiter, "room", None)
        if room is None:
            snapshot = limiter.snapshot() or {}
            return int(snapshot.get("remaining") or 0), 0.0
        return room(need)

    gate = Gate(
        ledger=ledger,
        real_per_hour=config.tailgate_real_per_hour,
        real_per_day=config.tailgate_real_per_day,
        scripted_per_hour=config.tailgate_scripted_per_hour,
        ip_factor=config.tailgate_ip_factor,
        real_running=config.tailgate_real_running,
        real_waiting=config.tailgate_real_waiting,
        scripted_queue=config.tailgate_scripted_queue,
        reserve=config.tailgate_public_reserve,
        budget=budget,
        case_per_hour=config.tailgate_case_per_hour,
        case_running=config.tailgate_case_running,
    )
    janitor = Janitor(
        store=store,
        ledger=ledger,
        banks=banks,
        analyses=analyses,
        bank_idle_hours=config.tailgate_visitor_bank_hours,
        retention_days=config.tailgate_prune_days,
        open_bank=lambda bank: HindsightMemory(bank, config),
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        store.interrupt_pending()
        with ThreadPoolExecutor(
            max_workers=config.tailgate_real_running if public else 2,
            thread_name_prefix="tailgate",
        ) as real_pool:
            if public:
                scripted_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="tailgate-s")
                janitor.start()
            else:
                scripted_pool = real_pool
            app.state.pools = {"real": real_pool, "scripted": scripted_pool}
            app.state.executor = real_pool
            try:
                yield
            finally:
                if public:
                    janitor.stop()
                    scripted_pool.shutdown(wait=True, cancel_futures=True)

    app = FastAPI(
        title="Tailgate",
        version="0.1.0",
        lifespan=lifespan,
        # The interactive docs are for people who run the server; a public one serves none.
        docs_url=None if public else "/docs",
        redoc_url=None if public else "/redoc",
        openapi_url=None if public else "/openapi.json",
    )
    install_error_shape(app)
    app.state.store = store
    app.state.gate = gate
    app.state.janitor = janitor
    app.state.analyses = analyses
    app.state.visitor_banks = banks
    app.state.search_cache = search_cache
    if public:
        logs.configure()
        app.add_middleware(BodyLimit, limit=config.tailgate_body_bytes)
        app.add_middleware(
            Edge,
            identify=lambda request: identify(request, access_code, guesses),
            salt=salt,
        )
    else:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
            allow_methods=["GET", "POST"],
            allow_headers=["Content-Type", "Last-Event-ID"],
        )

    def who(request: Request) -> Client:
        """Who is asking. Locally everybody is the owner. In public mode an address that has used up
        its guesses at the access code is refused here, before anything of its request is done."""
        if not public:
            return LOCAL
        client: Client | None = request.scope.get(SCOPE_KEY)
        if client is None:
            client = identify(request, access_code, guesses)
        if client.locked_for:
            raise Refusal(
                429,
                "too_many_attempts",
                "Too many access codes were tried from this network. Try again in "
                f"{waiting(client.locked_for)}.",
                client.locked_for,
            )
        return client

    Who = Annotated[Client, Depends(who)]

    def visible_providers(client: Client) -> list[str]:
        """The public sees Gemini; Groq is the owner's."""
        return [p for p in REAL_PROVIDERS if client.owner or not public or p == "gemini"]

    def memory_mode(client: Client) -> str:
        """What Memory ON means for this client right now."""
        if not config.hindsight_api_key.get_secret_value():
            return "off"
        if not public or client.owner:
            return "curated-write"
        cap = config.tailgate_visitor_banks_max
        if cap and (banks.get(client.visitor) or banks.count() < cap):
            return "per-visitor"
        return "curated-readonly"

    def validate_provider(provider: str, memory: bool, client: Client) -> None:
        if provider not in visible_providers(client) and provider in REAL_PROVIDERS:
            raise Refusal(
                403,
                "provider_disabled",
                "This site runs Gemini and the scripted agents. Groq is reserved for its owner.",
            )
        if provider in REAL_PROVIDERS and not config.configured(provider):
            raise Refusal(
                503,
                "provider_unconfigured",
                f"{KEY_VARIABLES[provider]} is absent; choose the labelled scripted provider.",
            )
        if memory and not config.hindsight_api_key.get_secret_value():
            raise Refusal(
                503, "memory_unconfigured", "HINDSIGHT_API_KEY is absent; Memory ON is unavailable."
            )

    def build_llm(record: Run) -> LLM:
        temperature = PROTOCOLS[record.request.protocol].temperature
        if record.source == "groq":
            counted = counters[record.id] = Counted(pacer)
            return GroqLLM(config, seed=record.request.seed, temperature=temperature, pacer=counted)  # type: ignore[arg-type]
        if record.source == "gemini":
            counted = counters[record.id] = Counted(limiter)
            return GeminiLLM(config, temperature=temperature, pacer=counted)  # type: ignore[arg-type]
        return ScriptedLLM()

    make_llm = llm_factory or build_llm

    def build_memory(record: Run, client: Client) -> Memory:
        """Memory OFF is nothing. Memory ON writes to the configured bank for its owner; for a
        visitor it reads the curated bank and writes to the visitor's own."""
        if not record.request.memory:
            return NullMemory()
        curated = HindsightMemory(config.hindsight_bank, config)
        if not public or client.owner:
            curated.create_bank()
            return curated
        bank, created = banks.claim(client.visitor, config.tailgate_visitor_banks_max)
        own: HindsightMemory | None = None
        if bank:
            own = HindsightMemory(bank, config)
            if created:
                try:
                    own.create_bank()
                except Exception:
                    # No bank of their own after all: read-only, and nothing is left registered.
                    banks.forget(client.visitor, bank)
                    own.close()
                    own = None
        return VisitorMemory(curated, own)

    def execute_run(record: Run, client: Client, kind: RunKind) -> None:
        llm = None
        memory = None
        started = time.monotonic()
        log_event(
            "run_started",
            run_id=record.id,
            provider=record.source,
            memory=record.request.memory,
            custom=True if record.case is not None else None,
            mode=memory_mode(client) if record.request.memory else None,
            client=fingerprint(salt, client.ip),
        )
        try:
            llm = make_llm(record)
            memory = build_memory(record, client)
            deadline = started + config.tailgate_run_seconds if public else None
            counter = counters.get(record.id)
            Orchestrator(
                llm,
                memory,
                store,
                deadline=deadline,
                spent=None if counter is None else (lambda: counter.spent),
            ).run(record.request, record)
        except Exception as exc:
            record.status = "failed"
            record.completed_at = timestamp()
            record.errors.append(f"Run setup failed ({type(exc).__name__}).")
            record.events.append(
                Event(
                    sequence=len(record.events),
                    kind="completed",
                    data={"status": "failed", "error": record.errors[-1]},
                )
            )
            store.save(record)
        finally:
            if isinstance(memory, VisitorMemory) and memory.own is not None:
                banks.add_lessons(client.visitor, record.retained)
            if memory:
                memory.close()
            if llm:
                llm.close()
            if public:
                gate.release(kind)
            spent = counters.pop(record.id, None)
            log_event(
                "run_finished",
                run_id=record.id,
                provider=record.source,
                memory=record.request.memory,
                outcome=record.status,
                seconds=round(time.monotonic() - started, 1),
                rounds=len(record.rounds),
                requests=None if spent is None else spent.spent,
            )

    def quota_of(provider: str) -> dict[str, object] | None:
        """What a provider's pacing knows about its limits, labelled with the provider."""
        snapshot = pacing[provider].snapshot()
        return None if snapshot is None else {**snapshot, "provider": provider}

    def limits_of() -> dict[str, object]:
        return {
            "real_per_hour": config.tailgate_real_per_hour,
            "real_per_day": config.tailgate_real_per_day,
            "scripted_per_hour": config.tailgate_scripted_per_hour,
            "real_running": config.tailgate_real_running,
            "real_waiting": config.tailgate_real_waiting,
            "run_seconds": config.tailgate_run_seconds,
            "body_bytes": config.tailgate_body_bytes,
            "real_run_requests": REAL_RUN_REQUESTS,
            "real_reserve_requests": config.tailgate_public_reserve,
            "memory_queries_per_hour": config.tailgate_memory_queries_per_hour,
            "retention_days": config.tailgate_prune_days,
            "visitor_bank_idle_hours": config.tailgate_visitor_bank_hours,
            "case_per_hour": config.tailgate_case_per_hour,
            "case_running": config.tailgate_case_running,
            "case_seconds": config.tailgate_case_seconds,
        }

    def cases_of(client: Client) -> dict[str, object]:
        """Whether a visitor's own case can be analysed here, and the shape it must have."""
        return {
            "available": not public or client.owner or config.tailgate_case_per_hour > 0,
            "text_min": CASE_MIN,
            "text_max": CASE_MAX,
            "questions_max": QUESTIONS_MAX,
            "answer_max": ANSWER_LIMIT,
            "expires_minutes": round(TTL_SECONDS / 60),
        }

    @app.get("/api/health")
    def health(client: Who) -> dict[str, object]:
        visible = visible_providers(client)
        providers = {
            name: {
                "configured": config.configured(name) and name in visible,
                "models": config.models_for(name) if name in visible else [],
                "quota": quota_of(name) if config.configured(name) and name in visible else None,
            }
            for name in REAL_PROVIDERS
        }
        real = next((name for name in visible if config.configured(name)), None)
        mode = memory_mode(client)
        return {
            "status": "ok",
            # Any real provider; `models` and `quota` are those of the default "Real model".
            "real_model_configured": real is not None,
            "real_provider": real,
            "models": providers[real]["models"] if real else [],
            "quota": providers[real]["quota"] if real else None,
            "providers": providers,
            "memory_configured": bool(config.hindsight_api_key.get_secret_value()),
            "default_provider": "scripted",
            # What a real-model run uses when it does not name its own levers (tailgate/live.py).
            "live_levers": list(LIVE_DEFAULT),
            "public_mode": public,
            "version": version,
            # Off: no memory service. curated-readonly and per-visitor: a public visitor reads the
            # curated bank (per-visitor adds a bank of their own); curated-write: the owner's.
            "memory_mode": mode,
            "limits": limits_of() if public else None,
            "cases": cases_of(client),
            "access": {"enabled": bool(access_code), "valid": client.owner and public},
            "visitor": gate.usage(client) if public else None,
            "can": {
                "real_runs": real is not None,
                "scripted_runs": True,
                "benchmarks": client.owner,
                "groq": "groq" in visible and config.configured("groq"),
                "write_curated_bank": mode == "curated-write",
            },
        }

    def new_run(
        decision: Decision, pair_id: str | None = None, case: CaseContext | None = None
    ) -> Run:
        if decision.max_rounds > MAX_API_ROUNDS:
            raise HTTPException(
                422, f"max_rounds is at most {MAX_API_ROUNDS}; five-round runs are benchmark-only."
            )
        if decision.provider == "gemini" and "live" not in decision.model_fields_set:
            decision = decision.model_copy(update={"live": list(LIVE_DEFAULT)})
        return Run(
            request=decision,
            source=decision.provider,
            model=config.models_for(decision.provider)[0]
            if decision.provider in REAL_PROVIDERS
            else "scripted",
            pair_id=pair_id,
            case=case,
        )

    def begin_run(
        decision: Decision, request: Request, client: Client, case: CaseContext | None = None
    ) -> Run:
        validate_provider(decision.provider, decision.memory, client)
        record = new_run(decision, case=case)
        kind = kind_of(decision.provider)
        if public:
            gate.admit(client, kind, [record.id])
        store.save(record)
        request.app.state.pools[kind].submit(
            execute_run, record.model_copy(deep=True), client, kind
        )
        return record

    def begin_pair(
        decision: Decision, request: Request, client: Client, case: CaseContext | None = None
    ) -> Pair:
        validate_provider(decision.provider, True, client)
        pair_id = uuid4().hex
        off = new_run(decision.model_copy(update={"memory": False}), pair_id, case)
        on = new_run(decision.model_copy(update={"memory": True}), pair_id, case)
        kind = kind_of(decision.provider)
        if public:
            gate.admit(client, kind, [off.id, on.id])
        for record in (off, on):
            store.save(record)
            request.app.state.pools[kind].submit(
                execute_run, record.model_copy(deep=True), client, kind
            )
        return Pair(pair_id=pair_id, off=off, on=on)

    @app.post("/api/runs", status_code=202, response_model=Run)
    def create_run(decision: Decision, request: Request, client: Who) -> Run:
        return begin_run(decision, request, client)

    @app.post("/api/pairs", status_code=202, response_model=Pair)
    def create_pair(decision: Decision, request: Request, client: Who) -> Pair:
        """The same decision twice, Memory OFF and Memory ON, started together ("Both" on the
        Home). One admission for both, so the pair is refused whole or runs whole."""
        return begin_pair(decision, request, client)

    def analysis_llm(provider: str, deadline: float) -> tuple[LLM, Callable[[], int]]:
        """The model that reads one case, and how many requests it has asked of the shared limiter
        (a labelled stand-in or the scripted agents ask none). It may ask for at most
        `INTAKE_REQUESTS`, however the client below retries, and no wait may end after the
        deadline."""
        probe = new_run(Decision(decision="Analyse a visitor's own case", provider=provider))  # type: ignore[arg-type]
        llm = make_llm(probe)
        counter = counters.pop(probe.id, None)
        if counter is not None:
            counter.limit = INTAKE_REQUESTS
            counter.deadline = deadline
        return llm, (lambda: 0 if counter is None else counter.spent)

    @app.post("/api/cases/analyze", response_model=AnalysisView)
    def analyze_case(body: CaseText, client: Who) -> AnalysisView:
        """Read a visitor's own case once: restate it, ask what would change the answer, name the
        failure classes and the closest world, and say what cannot be tested here. The analysis
        is stored for an hour, for this visitor only, and a run is started from it."""
        text = clean(body.text)
        if not CASE_MIN <= len(text) <= CASE_MAX:
            raise HTTPException(
                422,
                f"A case is {CASE_MIN} to {CASE_MAX} characters once control and hidden "
                "characters are removed.",
            )
        validate_provider(body.provider, False, client)
        if public:
            gate.admit_analysis(client, kind_of(body.provider))
        started = time.monotonic()
        deadline = started + config.tailgate_case_seconds
        spent: Callable[[], int] = no_requests
        llm: LLM | None = None
        try:
            try:
                llm, spent = analysis_llm(body.provider, deadline)
                outcome = analyse(llm, text, deadline=deadline)
            except Exception as exc:
                # A case is never left without an answer: the keyword table gives one, labelled.
                log_event("case_failed", code=type(exc).__name__)
                outcome = Outcome(keyword_analysis(text), "fallback", "keyword table", WAS_SLOW)
        finally:
            # The place among the readers goes back whatever closing the connection does.
            try:
                if llm:
                    llm.close()
            except Exception as exc:
                log_event("case_failed", code=type(exc).__name__)
            finally:
                if public:
                    gate.release_analysis()
        expires = analyses.expiry()
        view = view_of(
            outcome,
            analysis_id=new_id(),
            expires_at=expires,
            provider=body.provider,
            requests=spent(),
        )
        analyses.save(client.visitor, StoredAnalysis(view=view, text=text), expires)
        log_event(
            "case_analyzed",
            client=fingerprint(salt, client.ip),
            case=fingerprint(salt, "case", text),
            chars=len(text),
            provider=body.provider,
            source=outcome.source,
            requests=view.requests,
            seconds=round(time.monotonic() - started, 1),
        )
        return view

    def case_of(analysis_id: str, client: Client) -> StoredAnalysis:
        """The analysis a run starts from: this visitor's, within its hour. An id that is unknown,
        expired or somebody else's is the same refusal, so none of them can be told from another."""
        found = None
        if ANALYSIS_ID.fullmatch(analysis_id):
            found = analyses.get(analysis_id, client.visitor)
        if found is None:
            raise Refusal(410, "case_gone", GONE)
        return found

    def case_decision(
        analysis_id: str, body: CaseStart, client: Client, *, memory: bool
    ) -> tuple[Decision, CaseContext]:
        stored = case_of(analysis_id, client)
        try:
            answers = answers_for(stored.view, body.answers)
            assumptions = assumptions_for(stored.view, body.assumptions)
        except ValueError as exc:
            # A KnobError is a ValueError: its words name the assumption and its range, never the
            # value that was sent.
            raise HTTPException(422, str(exc)) from None
        return (
            decision_for(stored, compose_decision(stored.text, answers), memory=memory),
            context_of(stored.view, answers, assumptions),
        )

    @app.post("/api/cases/{analysis_id}/runs", status_code=202, response_model=Run)
    def create_case_run(analysis_id: str, body: CaseStart, request: Request, client: Who) -> Run:
        """One run of an analysed case, in the closest world, attacking the tests its analysis
        matched. The world, the tests and the provider come from the stored analysis."""
        decision, context = case_decision(analysis_id, body, client, memory=body.memory)
        return begin_run(decision, request, client, context)

    @app.post("/api/cases/{analysis_id}/pairs", status_code=202, response_model=Pair)
    def create_case_pair(analysis_id: str, body: CaseStart, request: Request, client: Who) -> Pair:
        """The same case twice after one analysis, Memory OFF and Memory ON, started together."""
        decision, context = case_decision(analysis_id, body, client, memory=True)
        return begin_pair(decision, request, client, context)

    def charge_forget(client: Client) -> None:
        """One turn of the hour for a call that is about to delete a notebook, or the refusal."""
        wait = forgetting.spend(client)
        if wait:
            raise refusal_for(wait)

    @app.delete("/api/visitor/data")
    def forget_my_data(client: Who) -> dict[str, object]:
        """Delete what this public site keeps for the visitor who asks: their own notebook, the
        runs they started and the cases they wrote. Whose data that is comes from the cookie of
        this request and from nothing the request says, so no visitor can name another's. It
        never touches the shared bank, another visitor's data, the recordings or the evidence."""
        if not public or client.owner:
            raise Refusal(
                422,
                "not_a_visitor",
                "There is nothing to delete here: this is not a visitor of a public site.",
            )
        forgotten = forget_visitor(
            client.visitor,
            banks=banks,
            open_bank=lambda bank: HindsightMemory(bank, config),
            store=store,
            ledger=ledger,
            analyses=analyses,
            admit=lambda: charge_forget(client),
        )
        # The memory views may list what was just deleted (a run's id, a visitor's own lessons).
        for cache in (memory_cache, search_cache, own_cache):
            cache.clear()
        return forgotten.body()

    def load_run(run_id: str) -> Run:
        record = store.get(run_id) if RUN_ID.fullmatch(run_id) else None
        if record is None:
            raise HTTPException(404, "Run not found")
        return record

    def get_run(run_id: str, client: Who) -> Run:
        """A run's record. In public mode its id is not a secret (the memory overview lists the
        ids of every visitor's runs), so only the visitor who started it, or the owner, can read
        it; anybody else gets the answer an unknown id gets."""
        record = load_run(run_id)
        if public and not client.owner and ledger.owner_of(run_id) != client.visitor:
            raise HTTPException(404, "Run not found")
        return record

    app.get("/api/runs/{run_id}", response_model=Run)(get_run)

    @app.post("/api/runs/{run_id}/resume", status_code=202, response_model=Run)
    def resume_run(run_id: str, request: Request, client: Who) -> Run:
        """Continue an interrupted run from its saved record: a quota pause or a restart."""
        record = load_run(run_id)
        if record.status != "interrupted":
            raise HTTPException(409, "Only an interrupted run can be resumed.")
        if public and not client.owner and ledger.owner_of(run_id) != client.visitor:
            raise Refusal(403, "not_your_run", "Only the visitor who started a run can resume it.")
        validate_provider(record.source, record.request.memory, client)
        keeper = pacing.get(record.source)
        wait = keeper.pending_wait() if keeper else 0.0
        if keeper and keeper.max_wait is not None and wait > keeper.max_wait:
            limits = "free tier" if record.source == "groq" else "request limit"
            raise Refusal(
                429,
                "provider_paused",
                f"The {NAMES[record.source]} {limits} needs about {describe_wait(wait)} before "
                "the next request. Nothing was lost: resume then.",
                wait,
            )
        kind = kind_of(record.source)
        # Several resumes of one run can arrive together (a double click, a script): the store lets
        # exactly one of them change `interrupted` to `queued`, and the others are told it is taken.
        if not store.transition(run_id, "interrupted", "queued"):
            raise HTTPException(409, "Only an interrupted run can be resumed.")
        if public:
            try:
                gate.take_slot(client, kind)
            except Refusal:
                store.transition(run_id, "queued", "interrupted")
                raise
        record = load_run(run_id)
        request.app.state.pools[kind].submit(
            execute_run, record.model_copy(deep=True), client, kind
        )
        return record

    @app.get("/api/runs/{run_id}/events")
    def events(
        run_id: str,
        request: Request,
        client: Who,
        after: int = Query(default=-1, ge=-1),
        last_event_id: str | None = Header(default=None),
    ) -> StreamingResponse:
        get_run(run_id, client)
        try:
            cursor = max(after, int(last_event_id)) if last_event_id else after
        except ValueError:
            raise HTTPException(400, "Last-Event-ID must be an integer") from None

        async def stream() -> AsyncIterator[str]:
            nonlocal cursor
            while not await request.is_disconnected():
                record = await asyncio.to_thread(store.get, run_id)
                if record is None:
                    return
                for event in record.events:
                    if event.sequence > cursor:
                        yield f"id: {event.sequence}\ndata: {event.model_dump_json()}\n\n"
                        cursor = event.sequence
                if record.status in {"completed", "failed", "interrupted"}:
                    return
                yield ": keepalive\n\n"
                await asyncio.sleep(0.2)

        return StreamingResponse(
            stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @app.get("/api/memory")
    def get_memory(
        client: Who,
        query: str = Query(
            default=DEFAULT_MEMORY_QUERY, min_length=1, max_length=MEMORY_QUERY_LENGTH
        ),
    ) -> dict[str, object]:
        asked = normalise_query(query)
        if asked is None:
            raise HTTPException(
                422,
                f"A memory search is plain text of at most {MEMORY_QUERY_LENGTH} characters "
                "(letters, digits and punctuation).",
            )
        if not config.hindsight_api_key.get_secret_value():
            return {"available": False, "experiences": [], "reason": "HINDSIGHT_API_KEY is absent."}
        is_default = asked == default_search
        # Every search but the default one is a Hindsight recall somebody pays for.
        if public and not client.owner and not is_default:
            if refusal := searches.spend(client, asked):
                raise refusal

        def read() -> dict[str, object]:
            memory = HindsightMemory(config.hindsight_bank, config)
            bank = {"bank": config.hindsight_bank, "source": "hindsight"}
            try:
                lessons = memory.recall(DEFAULT_MEMORY_QUERY if is_default else asked)
                return {"available": True, **bank, "experiences": [x.model_dump() for x in lessons]}
            except Exception as exc:
                if getattr(exc, "status", None) == 404:
                    # The persistent bank is created by the first Memory ON run.
                    return {"available": True, **bank, "experiences": [], "bank_exists": False}
                raise HTTPException(
                    503, "Hindsight recall unavailable; no experiences were invented."
                ) from None
            finally:
                memory.close()

        cache = memory_cache if is_default else search_cache
        result: dict[str, object] = cache.get(("recall", asked), read)
        return result

    def read_bank(bank_id: str, own: bool) -> dict[str, object]:
        """One bank as it is, with provenance, and which stored runs reused each lesson. A visitor's
        own bank counts only the runs that made a call on it."""
        memory = HindsightMemory(bank_id, config)
        started = time.perf_counter()
        try:
            overview = memory.overview()
        except Exception:
            raise HTTPException(503, "Hindsight bank unavailable; nothing was invented.") from None
        finally:
            memory.close()
        fetched_ms = round((time.perf_counter() - started) * 1000)
        runs = store.memory_runs()
        reuse = compute_reuse(
            runs_on_bank(runs, overview.bank) if own else runs, overview.lessons, overview.bank
        )
        return {
            "available": True,
            "source": "hindsight",
            **overview.model_dump(),
            "reuse": reuse.model_dump(),
            "fetched_ms": fetched_ms,
        }

    def visitor_of(client: Client, mine: VisitorBank | None) -> dict[str, object]:
        """What a visitor has of their own, said beside either bank."""
        return {
            "mode": memory_mode(client),
            "has_bank": mine is not None,
            "lessons": len(mine.lessons) if mine else 0,
            "idle_hours": config.tailgate_visitor_bank_hours,
        }

    def own_bank(client: Client) -> dict[str, object]:
        """The caller's own bank. Which bank that is comes from the registry row of the caller's
        own cookie and from nothing the request says, so no visitor can name another's. Nothing
        is written: not the bank, not the registry (a read does not even count as a use)."""
        if not public or client.owner:
            raise HTTPException(
                422,
                "scope=own is for a visitor of a public site: here every run reads and writes "
                "the one shared bank.",
            )
        mine = banks.get(client.visitor)
        if mine is None:
            answer: dict[str, object] = {
                "available": True,
                "source": "hindsight",
                **BankOverview.missing("", []).model_dump(),
                "reuse": compute_reuse([], [], "").model_dump(),
                "fetched_ms": 0,
            }
        else:
            # The registry row changes whenever a run of theirs starts or stores a lesson, so the
            # key follows it and a lesson just proved is not hidden behind an older answer.
            key = ("own", mine.bank, mine.last_used_at)
            answer = own_cache.get(key, lambda: read_bank(mine.bank, own=True))
        return {**answer, "scope": "own", "visitor": visitor_of(client, mine)}

    @app.get("/api/memory/bank")
    def get_memory_bank(client: Who, scope: BankScope = "curated") -> dict[str, object]:
        """The live bank with provenance, and which stored runs reused each lesson. `scope=own`
        is the caller's own bank in the same shape (public mode, a visitor)."""
        if not config.hindsight_api_key.get_secret_value():
            return {"available": False, "reason": "HINDSIGHT_API_KEY is absent."}
        if scope == "own":
            return own_bank(client)
        shown: dict[str, object] = memory_cache.get(
            ("bank",), lambda: read_bank(config.hindsight_bank, own=False)
        )
        if not public:
            return shown
        # The curated bank is the same for everyone; what is the visitor's own is added to it.
        return {
            **shown,
            "scope": "curated" if not client.owner else "owner",
            "visitor": visitor_of(client, banks.get(client.visitor)),
        }

    @app.get("/api/evidence")
    def get_evidence() -> dict[str, object]:
        """Every benchmark with its analysis, the newest complete manifest, and any running one."""
        entries = evidence.entries()
        complete = [entry for entry in entries if entry.state == "complete" and entry.manifest]
        newest = max(
            complete, key=lambda entry: str((entry.manifest or {})["created_at"]), default=None
        )
        running = running_benchmark(evidence.folders)
        shown = [entry.model_dump(mode="json") for entry in entries]
        if newest is None:
            return {
                "available": False,
                "reason": "No validated real-model benchmark is published under results/.",
                "running": running,
                "benchmarks": shown,
            }
        return {
            "available": True,
            "benchmark": newest.manifest,
            "benchmarks": shown,
            "running": running,
        }

    def served_folder(identifier: str) -> Path:
        entry = (
            next((e for e in evidence.entries() if e.id == identifier), None)
            if EVIDENCE_NAME.fullmatch(identifier)
            else None
        )
        folder = evidence.folder_of(identifier) if entry else None
        if entry is None or entry.state == "invalid" or folder is None:
            raise HTTPException(404, "Benchmark evidence not found")
        return folder

    @app.get("/api/evidence/{identifier}/files/{name}")
    def get_evidence_file(identifier: str, name: str) -> FileResponse:
        """A raw record, so a browser can recompute its SHA-256 itself."""
        folder = served_folder(identifier)
        manifest = json.loads((folder / "manifest.json").read_text())
        listed = name == "manifest.json" or name in manifest.get("files", {})
        if not EVIDENCE_NAME.fullmatch(name) or not listed:
            raise HTTPException(404, "Record not found")
        return FileResponse(folder / name, media_type="application/json")

    @app.get("/api/evidence/{identifier}/verify")
    def verify_evidence(identifier: str) -> dict[str, object]:
        """Recompute every checksum on the server and re-run the whole evidence gate."""
        return verify(served_folder(identifier)).model_dump(mode="json")

    def execute_benchmark(job_id: str, benchmark: BenchmarkRequest) -> None:
        store.save_benchmark(job_id, {"id": job_id, "status": "running"})
        try:
            result = run_benchmark(benchmark, config, benchmark_id=job_id)
            store.save_benchmark(job_id, result)
        except Exception as exc:
            store.save_benchmark(
                job_id,
                {
                    "id": job_id,
                    "status": "failed",
                    "error": f"Benchmark failed ({type(exc).__name__}); no real metrics claimed.",
                },
            )

    def benchmarks_closed(client: Client) -> None:
        if public and not client.owner:
            raise Refusal(
                403,
                "benchmark_disabled",
                "Benchmarks run only for the owner of this site. The published benchmarks are in "
                "the Lab.",
            )

    @app.post("/api/benchmark", status_code=202)
    def create_benchmark(
        benchmark: BenchmarkRequest, request: Request, client: Who
    ) -> dict[str, object]:
        benchmarks_closed(client)
        if benchmark.provider == "gemini":
            raise HTTPException(
                422, "Gemini benchmarks run from the command line (make bench-v3), not the API."
            )
        validate_provider(benchmark.provider, benchmark.provider == "groq", client)
        if benchmark.provider == "groq" and benchmark.repetitions < 5:
            raise HTTPException(422, "Real benchmarks require at least five repetitions per arm.")
        job_id = f"{benchmark.provider}-{uuid4().hex}"
        record: dict[str, object] = {"id": job_id, "status": "queued"}
        store.save_benchmark(job_id, record)
        request.app.state.pools["real"].submit(execute_benchmark, job_id, benchmark)
        return record

    @app.get("/api/benchmark/{job_id}")
    def get_benchmark(job_id: str, client: Who) -> dict[str, object]:
        benchmarks_closed(client)
        if not JOB_ID.fullmatch(job_id):
            raise HTTPException(404, "Benchmark not found")
        if record := store.get_benchmark(job_id):
            return record
        # Published evidence remains available after moving a checkout or resetting local runs.
        path = config.results_dir / job_id / "manifest.json"
        if path.is_file():
            return json.loads(path.read_text())
        raise HTTPException(404, "Benchmark not found")

    return app


app = create_app()
