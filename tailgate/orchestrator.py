import time
from collections.abc import Callable

from tailgate.agents import nemesis, strategist, swarm
from tailgate.agents.historian import Historian
from tailgate.cases.context import recall_query
from tailgate.llm.base import LLM, ProviderError, QuotaPaused, RunTimeLimit, StepError
from tailgate.llm.providers import WAIT_REASONS
from tailgate.memory.base import Memory
from tailgate.memory.null import NullMemory
from tailgate.models import Decision, Event, Round, Run, Strategy, timestamp
from tailgate.store import Store
from tailgate.verifier.catalog import REQUIRED_FIXES, catalog
from tailgate.verifier.engine import TestResult, execute

BASELINE_PLAN = Strategy(
    plan_summary="Baseline: the decision as submitted, with no added countermeasures.",
    countermeasures=[],
    rationale="Tailgate attacks the decision as stated; the Strategist hardens it after failures.",
)
DEGRADED_PLAN = Strategy(
    plan_summary="Baseline: the current system, no countermeasures (the Strategist step failed).",
    countermeasures=[],
    rationale="No valid plan was produced; the run continues against the unmodified system.",
)


def discoveries(results: list[TestResult]) -> dict[str, TestResult]:
    """The first executed failure of each test, in discovery order."""
    found: dict[str, TestResult] = {}
    for result in results:
        if not result.passed:
            found.setdefault(result.test_id, result)
    return found


def with_carried(decision: Decision, record: Run, failures: list[TestResult]) -> list[TestResult]:
    """What the Strategist is shown: this round's failures and, with `carry_failures`, the ones
    the latest regression still fails, so a failure the Nemesis stopped re-attacking is not lost."""
    if "carry_failures" not in decision.live or not record.rounds:
        return failures
    shown = {failure.test_id for failure in failures}
    return failures + [
        result
        for result in record.rounds[-1].regression
        if not result.passed and result.test_id not in shown
    ]


def watch_waits(llm: LLM, hook: Callable[[float], None] | None) -> None:
    """Tell every model in the chain to report its free-tier waits (or stop reporting them)."""
    node: LLM | None = llm
    while node is not None:
        if hasattr(node, "on_wait"):
            node.on_wait = hook  # type: ignore[attr-defined]
        node = node.fallback


class Orchestrator:
    def __init__(
        self,
        llm: LLM,
        memory: Memory,
        store: Store | None = None,
        *,
        deadline: float | None = None,
        spent: Callable[[], int] | None = None,
    ) -> None:
        self.llm = llm
        self.memory = memory
        self.store = store
        # A `time.monotonic()` instant (public mode): no step starts after it, and the run fails
        # with what it proved so far saved. None is no limit.
        self.deadline = deadline
        # How many model requests this run has asked for, when the caller counts them (the API
        # does, for a real provider): the report says so. Benchmarks count nothing and their
        # reports stay exactly what they were.
        self.spent = spent

    def check_time(self) -> None:
        if self.deadline is not None and time.monotonic() > self.deadline:
            raise RunTimeLimit("The run reached its time limit; what it proved so far is saved.")

    def run(
        self,
        decision: Decision,
        run: Run | None = None,
        on_event: Callable[[Event], None] | None = None,
    ) -> Run:
        """Run up to `max_rounds` rounds; a partly recorded run resumes where it stopped."""
        record = run or Run(request=decision, source=self.llm.source, model=self.llm.model)
        case = record.case
        # What the visitor assumed, when it is a case of their own; the simulators' defaults if not.
        assumed = case.assumed if case else {}
        # A test run against the same plan gives the same result, so a run executes it once: the
        # regression of a round, the attack of the next and the final check often repeat it, and
        # at the largest load an execution is the most expensive thing a run does.
        executed: dict[tuple[str, tuple[str, ...]], TestResult] = {}

        def run_test(test_id: str, countermeasures: list[str]) -> TestResult:
            key = (test_id, tuple(sorted(countermeasures)))
            if key not in executed:
                executed[key] = execute(test_id, countermeasures, decision.seed, assumed)
            return executed[key]

        def run_tests(countermeasures: list[str], tests: list[str]) -> list[TestResult]:
            return [run_test(test_id, countermeasures) for test_id in dict.fromkeys(tests)]

        active_memory = self.memory if decision.memory else NullMemory()
        historian = Historian(active_memory)
        resumed = bool(record.events)

        def emit(kind: str, **data: object) -> None:
            event = Event(sequence=len(record.events), kind=kind, data=data)
            record.events.append(event)
            if self.store:
                self.store.save(record)
            if on_event:
                on_event(event)

        def error(stage: str, exc: Exception) -> None:
            # All carry messages written without response bodies, so they are safe to record.
            known = isinstance(exc, StepError | ProviderError | RunTimeLimit)
            detail = str(exc) if known else type(exc).__name__
            record.errors.append(f"{stage}: {detail}")
            emit("error", stage=stage, message=record.errors[-1])

        def flush(link: dict[str, object] | None = None) -> None:
            """Persist the memory calls the adapter itself recorded since the last flush."""
            for operation in active_memory.drain_operations():
                step = {"recall": "recalled", "reflect": "recalled", "create_bank": "setup"}
                emit(
                    "memory_op",
                    **operation.model_dump(),
                    link=link or {"step": step.get(operation.op, operation.op)},
                )

        record.status = "running"
        if resumed:
            emit("resumed", rounds_done=len(record.rounds))
        else:
            emit("started", source=record.source, model=record.model, request=decision.model_dump())
        watch_waits(
            self.llm,
            lambda seconds: emit(
                "waiting",
                seconds=round(seconds),
                reason=WAIT_REASONS.get(record.source, "provider limits"),
            ),
        )
        try:
            if decision.memory and not any(e.kind == "recalled" for e in record.events):
                try:
                    # A custom case asks Hindsight about the failure classes its analysis named
                    # (the lessons' own words), never with what the visitor wrote.
                    lessons, reflection = historian.lessons_for(
                        recall_query(case) if case else decision.decision,
                        decision.domain,
                        reflect=decision.reflect,
                    )
                    flush()
                    record.lessons = [lesson.model_dump() for lesson in lessons]
                    record.reflection = reflection
                    # `fixes`: what the Verifier proved fixes each recalled lesson's test, for the
                    # page ("this plan shares x with that lesson"). Never sent to a model.
                    fixes = {
                        str(lesson["id"]): sorted(REQUIRED_FIXES[str(lesson["test_id"])])
                        for lesson in record.lessons
                        if lesson.get("test_id") in REQUIRED_FIXES
                    }
                    emit("recalled", lessons=record.lessons, reflection=reflection, fixes=fixes)
                except Exception as exc:
                    flush()
                    error("memory recall", exc)
            history = [result for round_ in record.rounds for result in round_.results]
            seen = [test for round_ in record.rounds for test in round_.attack.test_ids]
            discovered = discoveries(history)
            planned = [event for event in record.events if event.kind == "strategy"]
            if record.rounds:
                current = record.rounds[-1].revised_strategy
            elif planned:
                current = Strategy.model_validate(planned[-1].data["plan"])
            elif decision.initial_plan == "baseline":
                current = BASELINE_PLAN
                emit("strategy", plan=current.model_dump(), source="baseline")
            else:
                notes: list[str] = []
                try:
                    current, model = strategist.plan(self.llm, decision, None, [], notes)
                except QuotaPaused:
                    raise
                except StepError as exc:
                    error("Strategist", exc)
                    current, model = DEGRADED_PLAN, "degraded"
                emit("strategy", plan=current.model_dump(), model=model, adjustments=notes)
            # A custom case attacks only the tests its analysis matched; any other run, all of them.
            supported = (
                set(case.test_ids) if case else {spec.id for spec in catalog(decision.domain)}
            )
            first = record.rounds[-1].number + 1 if record.rounds else 1
            for number in range(first, decision.max_rounds + 1):
                self.check_time()
                notes = []
                try:
                    proposal, model = nemesis.attack(
                        self.llm,
                        decision,
                        current,
                        history,
                        record.lessons,
                        record.reflection,
                        notes,
                        case,
                    )
                except QuotaPaused:
                    raise
                except StepError as exc:
                    error("Nemesis", exc)
                    continue
                emit(
                    "attack",
                    round=number,
                    attack=proposal.model_dump(),
                    model=model,
                    adjustments=notes,
                )
                results = [run_test(test, current.countermeasures) for test in proposal.test_ids]
                history.extend(results)
                seen.extend(proposal.test_ids)
                failures = [result for result in results if not result.passed]
                consequences = []
                for result in results:
                    emit("test_result", round=number, result=result.model_dump())
                for failure in failures:
                    discovered.setdefault(failure.test_id, failure)
                    if not decision.swarm:
                        continue
                    self.check_time()
                    try:
                        impact, model = swarm.consequences(self.llm, current, failure)
                        consequences.append(impact)
                        emit("swarm", round=number, impact=impact.model_dump(), model=model)
                    except QuotaPaused:
                        raise
                    except StepError as exc:
                        error("Swarm", exc)
                revised = current
                evidence = with_carried(decision, record, failures)
                if evidence:
                    self.check_time()
                    notes = []
                    try:
                        revised, model, repair = strategist.revise(
                            self.llm, decision, current, evidence, notes
                        )
                        emit(
                            "revision",
                            round=number,
                            plan=revised.model_dump(),
                            model=model,
                            adjustments=notes,
                            **({"repair": repair} if repair else {}),
                        )
                    except QuotaPaused:
                        raise
                    except StepError as exc:
                        error("Strategist revision", exc)
                regression = run_tests(revised.countermeasures, seen)
                record.rounds.append(
                    Round(
                        number=number,
                        strategy=current,
                        attack=proposal,
                        results=results,
                        revised_strategy=revised,
                        regression=regression,
                        consequences=consequences,
                    )
                )
                emit("regression", round=number, results=[r.model_dump() for r in regression])
                current = revised
                if supported <= set(seen) and all(r.passed for r in regression):
                    emit("converged", round=number, tests=len(supported))
                    break
            # Final coverage executes only selected tests. Unselected catalog tests remain unknown.
            record.final_strategy = current
            record.final_regression = run_tests(current.countermeasures, seen)
            if decision.memory and assumed:
                # A lesson is stored only from a failure the Verifier reproduces at its own
                # defaults (the memory boundary re-executes it), so a run with assumptions of the
                # visitor's recalls and stores nothing.
                emit("memory_readonly", discovered=len(discovered), reason="assumptions")
            elif decision.memory and getattr(active_memory, "writable", True):
                retain_verified(record, historian, discovered, emit, error, flush, self.check_time)
            elif decision.memory:
                # A visitor without a bank of their own: recall worked, nothing may be stored.
                emit("memory_readonly", discovered=len(discovered))
            unknown = [spec.id for spec in catalog(decision.domain) if spec.id not in seen]
            record.report = {
                "source": record.source,
                "discovered_failures": list(discovered),
                "unresolved": [r.test_id for r in record.final_regression if not r.passed],
                "untested": unknown,
                "countermeasures": current.countermeasures,
                "consequences_label": "hypothetical",
                "scope": "Synthetic deterministic system, not a production safety guarantee.",
            }
            record.status = "completed" if record.rounds else "failed"
        except QuotaPaused as exc:
            # Not a failure: everything so far is verified and saved, so the run can resume.
            watch_waits(self.llm, None)
            record.status = "interrupted"
            emit(
                "paused",
                reason="quota",
                wait_seconds=None if exc.wait_seconds is None else round(exc.wait_seconds),
                message=str(exc),
                rounds_done=len(record.rounds),
            )
            return record
        except Exception as exc:
            error("run", exc)
            record.status = "failed"
        watch_waits(self.llm, None)
        record.completed_at = timestamp()
        extra = {"requests": self.spent()} if self.spent else {}
        emit("completed", status=record.status, report=record.report, **extra)
        return record


def retain_verified(
    record: Run,
    historian: Historian,
    discovered: dict[str, TestResult],
    emit: Callable[..., None],
    error: Callable[[str, Exception], None],
    flush: Callable[[dict[str, object]], None],
    check_time: Callable[[], None] = lambda: None,
) -> None:
    """Store each executed failure with the verified resolution, when there is one."""
    for test_id, failure in discovered.items():
        check_time()
        resolution = next(
            (r for r in record.final_regression if r.test_id == test_id and r.passed), None
        )
        link: dict[str, object] = {"step": "retained", "test_id": test_id}
        try:
            identifier = historian.retain_verified(record.id, failure, resolution)
            flush({**link, "experience_id": identifier})
            if identifier not in record.retained:
                record.retained.append(identifier)
            emit("retained", experience_id=identifier, test_id=test_id)
        except Exception as exc:
            flush(link)
            error("memory retain", exc)
