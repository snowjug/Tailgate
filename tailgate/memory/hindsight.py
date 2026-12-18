import asyncio
import json
import time
from collections.abc import Callable, Coroutine, Iterator
from contextlib import contextmanager
from typing import Any, get_args

from hindsight_client import Hindsight

from tailgate.config import Settings
from tailgate.memory.models import Experience, MemoryOperation, OperationName, VerifiedExperience
from tailgate.memory.overview import (
    MAX_DOCUMENTS,
    MAX_UNITS,
    BankOverview,
    build_overview,
    collect_pages,
)
from tailgate.verifier.catalog import Domain, catalog

BANK_CONFIG = {
    "reflect_mission": (
        "You are the Historian of an adversarial decision-simulation platform. Answer only from "
        "verified synthetic test evidence, cite test ids, and present every suggestion as a "
        "hypothesis to be tested, never as a measured outcome."
    ),
    "retain_mission": (
        "Extract the executed failure, the violated invariant, the verified countermeasures "
        "and the domain-neutral lesson. Keep test ids and domains."
    ),
    "enable_observations": True,
    "observations_mission": (
        "Consolidate recurring verified failure patterns across business domains into "
        "reusable, domain-neutral lessons."
    ),
    "disposition_skepticism": 5,
    "disposition_literalism": 5,
    "disposition_empathy": 1,
}
# Tests, benchmarks and the per-visitor banks of the public site are disposable; the curated bank
# (`HINDSIGHT_BANK`, "tailgate") is never deleted by this adapter.
DISPOSABLE_PREFIXES = ("tg-test-", "tg-bench-", "tg-visit-")
DIRECTIVE_NAME = "verified-only"
DIRECTIVE = (
    "Never present a countermeasure as effective unless the memory records that the verifier "
    "confirmed it. Treat every suggestion as a hypothesis to test, and cite test ids."
)
FACT_TYPES = ["world", "experience", "observation"]


class HindsightMemory:
    def __init__(
        self,
        bank_id: str,
        settings: Settings,
        client: Hindsight | None = None,
        clock: Callable[[], float] = time.perf_counter,
    ) -> None:
        if not settings.hindsight_api_key.get_secret_value() and client is None:
            raise ValueError("HINDSIGHT_API_KEY is required for Memory ON")
        self.bank_id = bank_id
        self.clock = clock
        self.operations: list[MemoryOperation] = []
        self.client = client or Hindsight(
            base_url=settings.hindsight_api_url,
            api_key=settings.hindsight_api_key.get_secret_value(),
            timeout=120,
            max_attempts=2,
        )

    @contextmanager
    def recorded(
        self, op: OperationName, *, tags: list[str] | None = None, query: str = ""
    ) -> Iterator[dict[str, Any]]:
        """Time one backend call and keep what it did; the body fills `facts` as it learns."""
        facts: dict[str, Any] = {}
        started = self.clock()

        def keep(error: str | None) -> None:
            self.operations.append(
                MemoryOperation(
                    op=op,
                    source="hindsight",
                    bank=self.bank_id,
                    tags=tags or [],
                    latency_ms=round((self.clock() - started) * 1000),
                    ok=error is None,
                    error=error,
                    query=query[:200],
                    **facts,
                )
            )

        try:
            yield facts
        except Exception as exc:
            # Only the type and HTTP status: SDK messages can embed request details.
            status = getattr(exc, "status", None)
            keep(f"{type(exc).__name__}{f' (HTTP {status})' if status else ''}")
            raise
        keep(None)

    def drain_operations(self) -> list[MemoryOperation]:
        drained, self.operations = self.operations, []
        return drained

    def create_bank(self) -> None:
        """Create or update the bank; safe to call on every run."""
        with self.recorded("create_bank") as facts:
            self.client.create_bank(bank_id=self.bank_id, **BANK_CONFIG)
            existing = self.client.list_directives(bank_id=self.bank_id)
            created = DIRECTIVE_NAME not in {item.name for item in existing.items}
            if created:
                self.client.create_directive(
                    bank_id=self.bank_id,
                    name=DIRECTIVE_NAME,
                    content=DIRECTIVE,
                    priority=10,
                )
            facts["detail"] = (
                "missions, dispositions and observations configured; "
                f"`{DIRECTIVE_NAME}` directive {'created' if created else 'already present'}"
            )

    def delete_bank(self) -> None:
        if not self.bank_id.startswith(DISPOSABLE_PREFIXES):
            raise ValueError("Only disposable Tailgate banks may be deleted by this adapter")
        self.client.delete_bank(self.bank_id)

    def reset_bank(self) -> None:
        """Start from a clean disposable bank; a killed earlier process may have left one."""
        try:
            self.delete_bank()
        except Exception as exc:
            if getattr(exc, "status", None) != 404:
                raise
        self.create_bank()

    def retain(self, experience: VerifiedExperience) -> None:
        # Revalidate even objects constructed via model_copy/model_construct.
        proof = VerifiedExperience.model_validate(experience.model_dump())
        failure = proof.failure
        resolution = proof.resolution
        fixed = (
            ", ".join(sorted(set(resolution.countermeasures) - set(failure.countermeasures)))
            if resolution
            else "unresolved; no countermeasure is claimed to work"
        )
        text = (
            f"Synthetic verified {failure.domain} failure {failure.test_id}: "
            f"{failure.invariant}; observed {json.dumps(failure.evidence, sort_keys=True)}. "
            f"Verifier executed seed {failure.seed} in run {proof.run_id}. "
            f"Countermeasure verification: {fixed}. "
            f"Domain-neutral lesson: {proof.lesson}"
        )
        tags = ["verified", failure.domain, failure.failure_class]
        with self.recorded("retain", tags=tags) as facts:
            self.client.retain(
                bank_id=self.bank_id,
                document_id=proof.id,
                content=text,
                context="verified failure and countermeasure",
                tags=tags,
                metadata={
                    "test_id": failure.test_id,
                    "seed": str(failure.seed),
                    "run_id": proof.run_id,
                    "domain": failure.domain,
                    "failure_class": failure.failure_class,
                    "lesson": proof.lesson,
                },
                retain_async=False,
            )
            facts["document_ids"] = [proof.id]
            facts["detail"] = (
                f"verified {failure.test_id} failure, seed {failure.seed}; synchronous retain, "
                "stable document id so a repeat replaces the document"
            )

    def recall(self, query: str, domain: str | None = None) -> list[Experience]:
        with self.recorded("recall", tags=["verified"], query=query) as facts:
            response = self.client.recall(
                bank_id=self.bank_id,
                query=query,
                tags=["verified"],
                tags_match="any_strict",
                types=["world", "experience"],
                max_tokens=4096,
            )
            experiences = self.admit(response.results, domain)
            facts["document_ids"] = list(dict.fromkeys(item.id for item in experiences))
            facts["results"] = len(experiences)
            facts["detail"] = (
                "tags_match=any_strict, types=world+experience; "
                f"{len(response.results)} returned, {len(experiences)} admitted by the "
                "verified-tag allowlist"
            )
        return experiences

    def admit(self, results: list[Any], domain: str | None) -> list[Experience]:
        known_classes = {spec.failure_class for spec in catalog()}
        domains = set(get_args(Domain))
        admitted = {"verified", *domains} | known_classes
        experiences = []
        for result in results:
            tags = result.tags or []
            # Defense in depth: do not trust a backend accidentally omitting the tag filter, and
            # refuse anything that also carries a foreign tag (for example a consolidated fact
            # that merged verified and unverified sources).
            if "verified" not in tags or set(tags) - admitted:
                continue
            metadata = result.metadata or {}
            source_domain = metadata.get("domain") or next(
                (tag for tag in tags if tag in domains), ""
            )
            if domain and source_domain != domain:
                continue
            experiences.append(
                Experience(
                    id=result.document_id or result.id,
                    domain=source_domain,
                    failure_class=metadata.get("failure_class")
                    or next((tag for tag in tags if tag in known_classes), ""),
                    lesson=metadata.get("lesson", result.text),
                    text=result.text,
                    run_id=metadata.get("run_id", ""),
                    test_id=metadata.get("test_id", ""),
                )
            )
        return experiences

    def reflect(self, query: str) -> str:
        with self.recorded("reflect", tags=["verified"], query=query) as facts:
            response = self.client.reflect(
                bank_id=self.bank_id,
                query=query,
                context=(
                    "Only verified synthetic evidence; suggestions are hypotheses, not new facts."
                ),
                tags=["verified"],
                tags_match="any_strict",
                fact_types=FACT_TYPES,
                apply_all_directives=True,
                exclude_mental_models=True,
                max_tokens=512,
            )
            facts["detail"] = (
                "tags_match=any_strict, fact_types=world+experience+observation; "
                f"all directives applied, including `{DIRECTIVE_NAME}`"
            )
        return response.text

    def close(self) -> None:
        self.client.close()

    # -- Read-only inspection for the Memory Vault. Nothing below writes to the bank. --

    def overview(self) -> BankOverview:
        """Read the bank as it is: configuration, directives, documents and memory units.

        Every call is recorded as an `overview` operation with its measured latency. A bank that
        does not exist yet is reported as such; any other failure propagates.
        """
        first = len(self.operations)
        try:
            with self.recorded("overview") as facts:
                config = self.client.get_bank_config(bank_id=self.bank_id)
                facts["detail"] = "read bank configuration: missions and settings"
            with self.recorded("overview") as facts:
                directives = list(self.client.list_directives(bank_id=self.bank_id).items)
                facts["results"] = len(directives)
                facts["detail"] = "listed directives"
            with self.recorded("overview") as facts:
                documents, document_total = collect_pages(
                    lambda limit, offset: _run_on_sdk_loop(
                        self.client.documents.list_documents(
                            bank_id=self.bank_id, limit=limit, offset=offset
                        )
                    ),
                    MAX_DOCUMENTS,
                )
                facts["results"] = len(documents)
                facts["detail"] = f"listed documents: {len(documents)} of {document_total}"
            with self.recorded("overview") as facts:
                units, unit_total = collect_pages(
                    lambda limit, offset: self.client.list_memories(
                        bank_id=self.bank_id, limit=limit, offset=offset
                    ),
                    MAX_UNITS,
                )
                facts["results"] = len(units)
                facts["detail"] = f"listed memory units: {len(units)} of {unit_total}"
        except Exception as exc:
            if getattr(exc, "status", None) == 404:
                return BankOverview.missing(self.bank_id, self.operations[first:])
            raise
        return build_overview(
            self.bank_id,
            config,
            directives,
            documents,
            units,
            document_total=document_total,
            truncated=document_total > len(documents) or unit_total > len(units),
            operations=self.operations[first:],
        )


def _run_on_sdk_loop(coroutine: Coroutine[Any, Any, Any]) -> Any:
    """Run an async-only SDK accessor on the loop the SDK's own sync wrappers use.

    The SDK keeps one HTTP session per client, bound to the thread's event loop, so a second
    loop (for example `asyncio.run`) would break every later call on the same client.
    """
    try:
        loop = asyncio.get_event_loop()
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
    return loop.run_until_complete(coroutine)
