import asyncio
import json
import time
from collections.abc import AsyncIterator, Callable
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse

from tailgate.benchmark import BenchmarkRequest, run_benchmark
from tailgate.config import Settings
from tailgate.evidence import EvidenceIndex, running_benchmark, verify
from tailgate.live import LIVE_DEFAULT
from tailgate.llm.base import LLM, Pacing
from tailgate.llm.gemini import GeminiLLM
from tailgate.llm.groq import GroqLLM
from tailgate.llm.limiter import RequestLimiter
from tailgate.llm.pacer import Pacer, describe_wait
from tailgate.llm.providers import KEY_VARIABLES, NAMES, REAL_PROVIDERS
from tailgate.llm.scripted import ScriptedLLM
from tailgate.memory.hindsight import HindsightMemory
from tailgate.memory.null import NullMemory
from tailgate.memory.reuse import compute_reuse
from tailgate.models import Decision, Event, Run, timestamp
from tailgate.orchestrator import Orchestrator
from tailgate.protocol import PROTOCOLS
from tailgate.store import Store


def create_app(
    settings: Settings | None = None,
    llm_factory: Callable[[Run], LLM] | None = None,
    pacer: Pacer | None = None,
    limiter: RequestLimiter | None = None,
) -> FastAPI:
    """`llm_factory`, `pacer` and `limiter` put labelled stand-ins in place of a provider."""
    config = settings or Settings()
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

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        store.interrupt_pending()
        with ThreadPoolExecutor(max_workers=2, thread_name_prefix="tailgate") as executor:
            app.state.executor = executor
            yield

    app = FastAPI(title="Tailgate", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Last-Event-ID"],
    )
    app.state.store = store

    def validate_provider(provider: str, memory: bool = False) -> None:
        if provider in REAL_PROVIDERS and not config.configured(provider):
            raise HTTPException(
                503, f"{KEY_VARIABLES[provider]} is absent; choose the labelled scripted provider."
            )
        if memory and not config.hindsight_api_key.get_secret_value():
            raise HTTPException(503, "HINDSIGHT_API_KEY is absent; Memory ON is unavailable.")

    def build_llm(record: Run) -> LLM:
        temperature = PROTOCOLS[record.request.protocol].temperature
        if record.source == "groq":
            return GroqLLM(config, seed=record.request.seed, temperature=temperature, pacer=pacer)
        if record.source == "gemini":
            return GeminiLLM(config, temperature=temperature, pacer=limiter)
        return ScriptedLLM()

    make_llm = llm_factory or build_llm

    def execute_run(record: Run) -> None:
        llm = None
        memory = None
        try:
            llm = make_llm(record)
            if record.request.memory:
                memory = HindsightMemory(config.hindsight_bank, config)
                memory.create_bank()
            else:
                memory = NullMemory()
            Orchestrator(llm, memory, store).run(record.request, record)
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
            if memory:
                memory.close()
            if llm:
                llm.close()

    def quota_of(provider: str) -> dict[str, object] | None:
        """What a provider's pacing knows about its limits, labelled with the provider."""
        snapshot = pacing[provider].snapshot()
        return None if snapshot is None else {**snapshot, "provider": provider}

    @app.get("/api/health")
    def health() -> dict[str, object]:
        providers = {
            name: {
                "configured": config.configured(name),
                "models": config.models_for(name),
                "quota": quota_of(name) if config.configured(name) else None,
            }
            for name in REAL_PROVIDERS
        }
        real = config.real_provider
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
        }

    @app.post("/api/runs", status_code=202, response_model=Run)
    def create_run(decision: Decision, request: Request) -> Run:
        validate_provider(decision.provider, decision.memory)
        if decision.provider in REAL_PROVIDERS and "live" not in decision.model_fields_set:
            decision = decision.model_copy(update={"live": list(LIVE_DEFAULT)})
        record = Run(
            request=decision,
            source=decision.provider,
            model=config.models_for(decision.provider)[0]
            if decision.provider in REAL_PROVIDERS
            else "scripted",
        )
        store.save(record)
        request.app.state.executor.submit(execute_run, record.model_copy(deep=True))
        return record

    @app.get("/api/runs/{run_id}", response_model=Run)
    def get_run(run_id: str) -> Run:
        record = store.get(run_id)
        if record is None:
            raise HTTPException(404, "Run not found")
        return record

    @app.post("/api/runs/{run_id}/resume", status_code=202, response_model=Run)
    def resume_run(run_id: str, request: Request) -> Run:
        """Continue an interrupted run from its saved record: a quota pause or a restart."""
        record = get_run(run_id)
        if record.status != "interrupted":
            raise HTTPException(409, "Only an interrupted run can be resumed.")
        validate_provider(record.source, record.request.memory)
        keeper = pacing.get(record.source)
        wait = keeper.pending_wait() if keeper else 0.0
        if keeper and keeper.max_wait is not None and wait > keeper.max_wait:
            limits = "free tier" if record.source == "groq" else "request limit"
            raise HTTPException(
                429,
                f"The {NAMES[record.source]} {limits} needs about {describe_wait(wait)} before "
                "the next request. Nothing was lost: resume then.",
                headers={"Retry-After": str(round(wait))},
            )
        record.status = "queued"
        store.save(record)
        request.app.state.executor.submit(execute_run, record.model_copy(deep=True))
        return record

    @app.get("/api/runs/{run_id}/events")
    def events(
        run_id: str,
        request: Request,
        after: int = Query(default=-1, ge=-1),
        last_event_id: str | None = Header(default=None),
    ) -> StreamingResponse:
        get_run(run_id)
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
        query: str = Query(
            default="Verified failures, countermeasures, and transferable lessons.",
            min_length=1,
            max_length=2000,
        ),
    ) -> dict[str, object]:
        if not config.hindsight_api_key.get_secret_value():
            return {"available": False, "experiences": [], "reason": "HINDSIGHT_API_KEY is absent."}
        memory = HindsightMemory(config.hindsight_bank, config)
        bank = {"bank": config.hindsight_bank, "source": "hindsight"}
        try:
            lessons = memory.recall(query)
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

    @app.get("/api/memory/bank")
    def get_memory_bank() -> dict[str, object]:
        """The live bank with provenance, and which stored runs reused each lesson."""
        if not config.hindsight_api_key.get_secret_value():
            return {"available": False, "reason": "HINDSIGHT_API_KEY is absent."}
        memory = HindsightMemory(config.hindsight_bank, config)
        started = time.perf_counter()
        try:
            overview = memory.overview()
        except Exception:
            raise HTTPException(503, "Hindsight bank unavailable; nothing was invented.") from None
        finally:
            memory.close()
        fetched_ms = round((time.perf_counter() - started) * 1000)
        reuse = compute_reuse(store.memory_runs(), overview.lessons, overview.bank)
        return {
            "available": True,
            "source": "hindsight",
            **overview.model_dump(),
            "reuse": reuse.model_dump(),
            "fetched_ms": fetched_ms,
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
        entry = next((e for e in evidence.entries() if e.id == identifier), None)
        folder = evidence.folder_of(identifier) if entry else None
        if entry is None or entry.state == "invalid" or folder is None:
            raise HTTPException(404, "Benchmark evidence not found")
        return folder

    @app.get("/api/evidence/{identifier}/files/{name}")
    def get_evidence_file(identifier: str, name: str) -> FileResponse:
        """A raw record, so a browser can recompute its SHA-256 itself."""
        folder = served_folder(identifier)
        manifest = json.loads((folder / "manifest.json").read_text())
        if name != "manifest.json" and name not in manifest.get("files", {}):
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

    @app.post("/api/benchmark", status_code=202)
    def create_benchmark(benchmark: BenchmarkRequest, request: Request) -> dict[str, object]:
        validate_provider(benchmark.provider, memory=benchmark.provider == "groq")
        if benchmark.provider == "groq" and benchmark.repetitions < 5:
            raise HTTPException(422, "Real benchmarks require at least five repetitions per arm.")
        job_id = f"{benchmark.provider}-{uuid4().hex}"
        record: dict[str, object] = {"id": job_id, "status": "queued"}
        store.save_benchmark(job_id, record)
        request.app.state.executor.submit(execute_benchmark, job_id, benchmark)
        return record

    @app.get("/api/benchmark/{job_id}")
    def get_benchmark(job_id: str) -> dict[str, object]:
        if record := store.get_benchmark(job_id):
            return record
        # Published evidence remains available after moving a checkout or resetting local runs.
        if not job_id or any(c not in "abcdefghijklmnopqrstuvwxyz0123456789-_" for c in job_id):
            raise HTTPException(404, "Benchmark not found")
        path = config.results_dir / job_id / "manifest.json"
        if path.is_file():
            return json.loads(path.read_text())
        raise HTTPException(404, "Benchmark not found")

    return app


app = create_app()
