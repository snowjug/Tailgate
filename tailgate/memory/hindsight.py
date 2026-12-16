import json

from hindsight_client import Hindsight

from tailgate.config import Settings
from tailgate.memory.models import Experience, VerifiedExperience
from tailgate.verifier.catalog import catalog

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
DIRECTIVE_NAME = "verified-only"
DIRECTIVE = (
    "Never present a countermeasure as effective unless the memory records that the verifier "
    "confirmed it. Treat every suggestion as a hypothesis to test, and cite test ids."
)
FACT_TYPES = ["world", "experience", "observation"]


class HindsightMemory:
    def __init__(self, bank_id: str, settings: Settings, client: Hindsight | None = None) -> None:
        if not settings.hindsight_api_key.get_secret_value() and client is None:
            raise ValueError("HINDSIGHT_API_KEY is required for Memory ON")
        self.bank_id = bank_id
        self.client = client or Hindsight(
            base_url=settings.hindsight_api_url,
            api_key=settings.hindsight_api_key.get_secret_value(),
            timeout=120,
            max_attempts=2,
        )

    def create_bank(self) -> None:
        """Create or update the bank; safe to call on every run."""
        self.client.create_bank(bank_id=self.bank_id, **BANK_CONFIG)
        existing = self.client.list_directives(bank_id=self.bank_id)
        if DIRECTIVE_NAME not in {item.name for item in existing.items}:
            self.client.create_directive(
                bank_id=self.bank_id,
                name=DIRECTIVE_NAME,
                content=DIRECTIVE,
                priority=10,
            )

    def delete_bank(self) -> None:
        if not self.bank_id.startswith(("tg-test-", "tg-bench-")):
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
        self.client.retain(
            bank_id=self.bank_id,
            document_id=proof.id,
            content=text,
            context="verified failure and countermeasure",
            tags=["verified", failure.domain, failure.failure_class],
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

    def recall(self, query: str, domain: str | None = None) -> list[Experience]:
        response = self.client.recall(
            bank_id=self.bank_id,
            query=query,
            tags=["verified"],
            tags_match="any_strict",
            types=["world", "experience"],
            max_tokens=4096,
        )
        known_classes = {spec.failure_class for spec in catalog()}
        admitted = {"verified", "ecommerce", "ticketing"} | known_classes
        experiences = []
        for result in response.results:
            tags = result.tags or []
            # Defense in depth: do not trust a backend accidentally omitting the tag filter, and
            # refuse anything that also carries a foreign tag (for example a consolidated fact
            # that merged verified and unverified sources).
            if "verified" not in tags or set(tags) - admitted:
                continue
            metadata = result.metadata or {}
            source_domain = metadata.get("domain") or next(
                (tag for tag in tags if tag in {"ecommerce", "ticketing"}), ""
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
        response = self.client.reflect(
            bank_id=self.bank_id,
            query=query,
            context="Only verified synthetic evidence; suggestions are hypotheses, not new facts.",
            tags=["verified"],
            tags_match="any_strict",
            fact_types=FACT_TYPES,
            apply_all_directives=True,
            exclude_mental_models=True,
            max_tokens=512,
        )
        return response.text

    def close(self) -> None:
        self.client.close()
