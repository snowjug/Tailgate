"""A typed, read-only picture of a memory bank, for the Memory Vault.

Only documents and observations whose tags pass the verified allowlist are returned as lessons.
Everything else is counted and never shown, so a foreign or missing tag cannot reach the screen.
"""

from collections.abc import Callable
from typing import Any

from pydantic import BaseModel, Field

from tailgate.memory.models import MemoryOperation
from tailgate.verifier.catalog import catalog

PAGE_SIZE = 100
MAX_DOCUMENTS = 500
MAX_UNITS = 1000
FACT_TYPES = {"world", "experience"}


class BankMissions(BaseModel):
    reflect: str | None = None
    retain: str | None = None
    observations: str | None = None


class BankSettings(BaseModel):
    observations_enabled: bool | None = None
    skepticism: int | None = None
    literalism: int | None = None
    empathy: int | None = None


class BankDirective(BaseModel):
    id: str
    name: str
    content: str
    priority: int
    is_active: bool
    tags: list[str] = Field(default_factory=list)


class LessonFact(BaseModel):
    """One fact Hindsight extracted from a retained document."""

    id: str
    type: str
    text: str


class VerifiedLesson(BaseModel):
    """A retained verified experience: one Hindsight document, as stored."""

    document_id: str
    tags: list[str]
    domain: str
    failure_class: str
    test_id: str
    run_id: str
    seed: int | None
    lesson: str
    created_at: str | None
    updated_at: str | None
    facts: list[LessonFact]
    observation_ids: list[str]


class BankObservation(BaseModel):
    """A lesson Hindsight consolidated from verified facts; written by Hindsight, not Tailgate."""

    id: str
    text: str
    tags: list[str]
    proof_count: int
    source_document_ids: list[str]
    source_facts: int
    updated_at: str | None


class BankCounts(BaseModel):
    documents: int
    verified_lessons: int
    unverified_in_bank: int
    facts: int
    observations: int
    verified_observations: int
    unverified_observations: int


class BankOverview(BaseModel):
    bank: str
    bank_exists: bool
    missions: BankMissions = Field(default_factory=BankMissions)
    settings: BankSettings = Field(default_factory=BankSettings)
    directives: list[BankDirective] = Field(default_factory=list)
    lessons: list[VerifiedLesson] = Field(default_factory=list)
    observations: list[BankObservation] = Field(default_factory=list)
    counts: BankCounts
    truncated: bool = False
    operations: list[MemoryOperation] = Field(default_factory=list)

    @classmethod
    def missing(cls, bank: str, operations: list[MemoryOperation]) -> "BankOverview":
        counts = BankCounts(
            documents=0,
            verified_lessons=0,
            unverified_in_bank=0,
            facts=0,
            observations=0,
            verified_observations=0,
            unverified_observations=0,
        )
        return cls(bank=bank, bank_exists=False, counts=counts, operations=operations)


def allowed_tags() -> set[str]:
    """Tags a verified memory may carry: the marker, a domain and a failure class of the catalog."""
    specs = catalog()
    return {"verified"} | {spec.domain for spec in specs} | {spec.failure_class for spec in specs}


def is_verified(tags: list[str] | None) -> bool:
    given = set(tags or [])
    return "verified" in given and not given - allowed_tags()


def collect_pages(fetch: Callable[[int, int], Any], cap: int) -> tuple[list[Any], int]:
    """Read pages of `fetch(limit, offset)` until the listing is complete or `cap` items are in."""
    items: list[Any] = []
    total = 0
    while len(items) < cap:
        page = fetch(PAGE_SIZE, len(items))
        total = page.total
        items.extend(page.items)
        if not page.items or len(items) >= total:
            break
    return items[:cap], total


def missions_of(config: dict[str, Any]) -> tuple[BankMissions, BankSettings]:
    values = config.get("config") or {}
    return (
        BankMissions(
            reflect=values.get("reflect_mission"),
            retain=values.get("retain_mission"),
            observations=values.get("observations_mission"),
        ),
        BankSettings(
            observations_enabled=values.get("enable_observations"),
            skepticism=values.get("disposition_skepticism"),
            literalism=values.get("disposition_literalism"),
            empathy=values.get("disposition_empathy"),
        ),
    )


def directive_of(item: Any) -> BankDirective:
    return BankDirective(
        id=item.id,
        name=item.name,
        content=item.content,
        priority=item.priority or 0,
        is_active=item.is_active is not False,
        tags=list(item.tags or []),
    )


def seed_of(value: object) -> int | None:
    try:
        return int(str(value))
    except ValueError:
        return None


def lesson_of(item: Any, facts: list[LessonFact]) -> VerifiedLesson:
    tags = list(item.tags or [])
    metadata = item.document_metadata or {}
    specs = catalog()
    domains = {spec.domain for spec in specs}
    classes = {spec.failure_class for spec in specs}
    return VerifiedLesson(
        document_id=item.id,
        tags=tags,
        domain=str(metadata.get("domain") or next((t for t in tags if t in domains), "")),
        failure_class=str(
            metadata.get("failure_class") or next((t for t in tags if t in classes), "")
        ),
        test_id=str(metadata.get("test_id") or ""),
        run_id=str(metadata.get("run_id") or ""),
        seed=seed_of(metadata.get("seed")),
        lesson=str(metadata.get("lesson") or ""),
        created_at=item.created_at or None,
        updated_at=item.updated_at or None,
        facts=facts,
        observation_ids=[],
    )


def build_overview(
    bank: str,
    config: dict[str, Any],
    directives: list[Any],
    documents: list[Any],
    units: list[Any],
    *,
    document_total: int,
    truncated: bool,
    operations: list[MemoryOperation],
) -> BankOverview:
    missions, settings = missions_of(config)
    valid = [unit for unit in units if (getattr(unit, "state", None) or "valid") == "valid"]
    facts: dict[str, list[LessonFact]] = {}
    for unit in valid:
        if unit.fact_type in FACT_TYPES and unit.document_id and is_verified(unit.tags):
            fact = LessonFact(id=unit.id, type=unit.fact_type, text=unit.text or "")
            facts.setdefault(unit.document_id, []).append(fact)
    lessons = [
        lesson_of(item, facts.get(item.id, [])) for item in documents if is_verified(item.tags)
    ]
    document_of = {unit.id: unit.document_id for unit in valid if unit.document_id}
    observations: list[BankObservation] = []
    hidden = 0
    for unit in valid:
        if unit.fact_type != "observation":
            continue
        if not is_verified(unit.tags):
            hidden += 1
            continue
        sources = list(unit.source_memory_ids or [])
        sourced = list(dict.fromkeys(document_of[s] for s in sources if s in document_of))
        observations.append(
            BankObservation(
                id=unit.id,
                text=unit.text or "",
                tags=list(unit.tags or []),
                proof_count=unit.proof_count or 1,
                source_document_ids=sourced,
                source_facts=len(sources),
                updated_at=unit.updated_at or None,
            )
        )
    for lesson in lessons:
        lesson.observation_ids = [
            o.id for o in observations if lesson.document_id in o.source_document_ids
        ]
    counts = BankCounts(
        documents=document_total,
        verified_lessons=len(lessons),
        unverified_in_bank=len(documents) - len(lessons),
        facts=sum(1 for unit in valid if unit.fact_type in FACT_TYPES),
        observations=len(observations) + hidden,
        verified_observations=len(observations),
        unverified_observations=hidden,
    )
    return BankOverview(
        bank=bank,
        bank_exists=True,
        missions=missions,
        settings=settings,
        directives=[directive_of(item) for item in directives],
        lessons=lessons,
        observations=observations,
        counts=counts,
        truncated=truncated,
        operations=operations,
    )
