import json

from hindsight_client import Hindsight

from tailgate.config import Settings
from tailgate.memory.models import Experience, VerifiedExperience
from tailgate.verifier.catalog import catalog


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
        self.client.create_bank(
            bank_id=self.bank_id,
            name="Tailgate verified simulations",
            mission="Recall only executed synthetic failure evidence and transferable lessons.",
        )

    def delete_bank(self) -> None:
        if not self.bank_id.startswith(("tg-test-", "tg-bench-")):
            raise ValueError("Only disposable Tailgate banks may be deleted by this adapter")
        self.client.delete_bank(self.bank_id)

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
        experiences = []
        for result in response.results:
            tags = result.tags or []
            # Defense in depth: do not trust a backend accidentally omitting the tag filter.
            if "verified" not in tags:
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
            fact_types=["world", "experience"],
            exclude_mental_models=True,
            max_tokens=512,
        )
        return response.text

    def close(self) -> None:
        self.client.close()
