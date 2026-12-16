import json
from collections.abc import Callable
from typing import Protocol

from pydantic import BaseModel, ValidationError

Message = dict[str, str]


class LLM(Protocol):
    model: str
    source: str
    fallback: "LLM | None"

    def complete(
        self, messages: list[Message], json_schema: dict[str, object] | None = None
    ) -> str: ...

    def close(self) -> None: ...


class StepError(Exception):
    pass


def ask[T: BaseModel](
    llm: LLM,
    role: str,
    payload: dict[str, object],
    response: type[T],
    validate: Callable[[T], None] | None = None,
) -> tuple[T, str]:
    messages = [
        {
            "role": "system",
            "content": (
                f"You are Tailgate's {role}. Return only JSON matching the supplied schema. "
                "Propose hypotheses, not fabricated measurements. "
                "Catalog descriptions do not promise outcomes. "
                "Preserve useful existing countermeasures when revising a plan."
            ),
        },
        {"role": "user", "content": json.dumps({"role": role, **payload})},
    ]
    errors: list[str] = []
    providers = [llm] + ([llm.fallback] if llm.fallback else [])
    for provider in providers:
        conversation = list(messages)
        for _ in range(2):
            try:
                text = provider.complete(conversation, response.model_json_schema())
                result = response.model_validate_json(text)
                if validate:
                    validate(result)
                return result, provider.model
            except (ValidationError, ValueError) as exc:
                detail = (
                    json.dumps(exc.errors(include_input=False, include_url=False))
                    if isinstance(exc, ValidationError)
                    else str(exc)
                )
                errors.append(f"{provider.model}: invalid {role} JSON")
                conversation += [
                    {"role": "assistant", "content": text if "text" in locals() else "{}"},
                    {"role": "user", "content": f"Repair the JSON. Validation error: {detail}"},
                ]
            except Exception:
                # Provider bodies can contain credentials; retain only a bounded safe diagnosis.
                errors.append(f"{provider.model}: {role} provider request failed")
                break
    raise StepError("; ".join(errors))
