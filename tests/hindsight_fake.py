"""An in-memory stand-in for the Hindsight SDK client, for plumbing tests only.

Whatever it returns is authored by the test, never evidence of how Hindsight behaves; the live
tests (tests/test_memory_live.py) cover the real service.
"""

from types import SimpleNamespace
from typing import Any


class NotFound(Exception):
    status = 404


class Unavailable(Exception):
    status = 503


class FakeDocuments:
    def __init__(self, bank: "FakeHindsight") -> None:
        self.bank = bank

    async def list_documents(self, bank_id: str, limit: int = 100, offset: int = 0, **_: Any):
        self.bank.read("list_documents")
        items = list(self.bank.stored.values())
        return SimpleNamespace(
            items=items[offset : offset + limit], total=len(items), limit=limit, offset=offset
        )


class FakeHindsight:
    """Keeps documents and memory units like a bank would; reads fail until the bank exists."""

    def __init__(self, exists: bool = False) -> None:
        self.exists = exists
        self.calls: list[str] = []
        self.failures: dict[str, Exception] = {}
        self.config: dict[str, Any] = {}
        self.directives: list[SimpleNamespace] = []
        self.stored: dict[str, SimpleNamespace] = {}
        self.units: list[SimpleNamespace] = []
        self.documents = FakeDocuments(self)
        self.clock = 0

    def stamp(self) -> str:
        self.clock += 1
        return f"2026-12-17T05:{self.clock // 60:02d}:{self.clock % 60:02d}+00:00"

    def read(self, name: str) -> None:
        self.calls.append(name)
        if name in self.failures:
            raise self.failures[name]
        if not self.exists:
            raise NotFound(name)

    # -- writes the application makes --

    def create_bank(self, bank_id: str, **config: Any) -> None:
        self.calls.append("create_bank")
        self.exists = True
        self.config = config

    def create_directive(self, bank_id: str, name: str, content: str, priority: int, **_: Any):
        self.calls.append("create_directive")
        self.directives.append(
            SimpleNamespace(
                id=f"directive-{len(self.directives) + 1}",
                name=name,
                content=content,
                priority=priority,
                is_active=True,
                tags=[],
            )
        )

    def retain(
        self,
        bank_id: str,
        document_id: str,
        content: str,
        tags: list[str],
        metadata: dict[str, str],
        **_: Any,
    ) -> None:
        self.calls.append("retain")
        self.add_document(document_id, tags, metadata, facts=[content, metadata.get("lesson", "")])

    def delete_bank(self, bank_id: str) -> None:
        self.calls.append("delete_bank")
        self.exists = False

    # -- reads --

    def get_bank_config(self, bank_id: str) -> dict[str, Any]:
        self.read("get_bank_config")
        return {"bank_id": bank_id, "config": self.config, "overrides": {}}

    def list_directives(self, bank_id: str, **_: Any) -> SimpleNamespace:
        self.read("list_directives")
        return SimpleNamespace(items=list(self.directives), total=len(self.directives))

    def list_memories(self, bank_id: str, limit: int = 100, offset: int = 0, **_: Any):
        self.read("list_memories")
        return SimpleNamespace(
            items=self.units[offset : offset + limit],
            total=len(self.units),
            limit=limit,
            offset=offset,
        )

    def recall(self, bank_id: str, query: str, tags: list[str], types: list[str], **_: Any):
        self.read("recall")
        found = [
            SimpleNamespace(
                id=unit.id,
                document_id=unit.document_id,
                text=unit.text,
                tags=unit.tags,
                metadata=unit.metadata,
            )
            for unit in self.units
            if unit.fact_type in types and set(tags) <= set(unit.tags or [])
        ]
        return SimpleNamespace(results=found)

    def reflect(self, bank_id: str, query: str, **_: Any) -> SimpleNamespace:
        self.read("reflect")
        return SimpleNamespace(text="A hypothesis grounded in the verified evidence.")

    def close(self) -> None:
        pass

    # -- test helpers: stand in for what the service itself would do --

    def add_document(
        self,
        document_id: str,
        tags: list[str] | None,
        metadata: dict[str, str] | None = None,
        facts: list[str] | None = None,
    ) -> None:
        self.exists = True
        self.units = [unit for unit in self.units if unit.document_id != document_id]
        stamp = self.stamp()
        self.stored[document_id] = SimpleNamespace(
            id=document_id,
            tags=tags,
            document_metadata=metadata,
            created_at=stamp,
            updated_at=stamp,
            memory_unit_count=len(facts or []),
        )
        for index, text in enumerate(facts or []):
            self.units.append(
                SimpleNamespace(
                    id=f"{document_id}-fact-{index}",
                    document_id=document_id,
                    fact_type="world" if index else "experience",
                    text=text,
                    tags=tags,
                    metadata=metadata,
                    state="valid",
                    source_memory_ids=[],
                    proof_count=1,
                    updated_at=stamp,
                )
            )

    def add_observation(
        self, unit_id: str, text: str, tags: list[str] | None, sources: list[str]
    ) -> None:
        self.units.append(
            SimpleNamespace(
                id=unit_id,
                document_id=None,
                fact_type="observation",
                text=text,
                tags=tags,
                metadata={},
                state="valid",
                source_memory_ids=sources,
                proof_count=len(sources),
                updated_at=self.stamp(),
            )
        )
