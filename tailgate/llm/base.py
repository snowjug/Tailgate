import json
from collections.abc import Callable, Mapping
from typing import Protocol

from pydantic import BaseModel, ValidationError

Message = dict[str, str]
MAX_REPAIRS = 2


class LLM(Protocol):
    model: str
    source: str
    fallback: "LLM | None"

    def complete(
        self, messages: list[Message], json_schema: dict[str, object] | None = None
    ) -> str: ...

    def close(self) -> None: ...


class Pacing(Protocol):
    """What a real-model client needs from whatever keeps it inside the provider's limits."""

    requests: int
    waited: float
    incidents: dict[str, int]
    max_wait: float | None

    @property
    def unusable(self) -> set[str]: ...

    def acquire(self, tokens: int, on_wait: Callable[[float], None] | None = None) -> None: ...

    def observe(
        self, headers: Mapping[str, str], *, status: int, default_delay: float = 60.0
    ) -> None: ...

    def incident(self, kind: str) -> None: ...

    def mark_unusable(self, model: str) -> None: ...

    def pending_wait(self, tokens: int = 1) -> float: ...

    def snapshot(self) -> dict[str, float | None] | None: ...


class StepError(Exception):
    pass


class ProviderError(Exception):
    """A provider failure described without response bodies, so it is safe to record."""


class CredentialsRejected(ProviderError):
    """The provider refused the API key itself, so no other model on the same key can work."""


class QuotaExhausted(ProviderError):
    """The quota needs longer to refill than this caller is willing to wait."""

    def __init__(self, message: str, wait_seconds: float | None = None) -> None:
        super().__init__(message)
        self.wait_seconds = wait_seconds


class QuotaPaused(StepError):
    """A live run stops here with its progress saved; it resumes once the quota has refilled."""

    def __init__(self, message: str, wait_seconds: float | None = None) -> None:
        super().__init__(message)
        self.wait_seconds = wait_seconds


class RunTimeLimit(Exception):
    """The run used up its wall-clock allowance (public mode); what it proved so far is saved."""


class ModelUnavailable(ProviderError):
    """The key cannot use this model (for example `model_not_found`); skip it."""


class InvalidCompletion(ValueError):
    """The provider answered, but not with a usable completion; its text may still be repairable."""

    def __init__(self, message: str, text: str = "") -> None:
        super().__init__(message)
        self.text = text


def json_candidate(text: str) -> str:
    """Tolerate code fences and function-call wrappers around the one JSON object."""
    start, end = text.find("{"), text.rfind("}")
    return text[start : end + 1] if 0 <= start < end else text


def ask[T: BaseModel](
    llm: LLM,
    role: str,
    payload: dict[str, object],
    response: type[T],
    validate: Callable[[T], None] | None = None,
    normalize: Callable[[dict[str, object]], list[str]] | None = None,
    notes: list[str] | None = None,
    guidance: str = "",
    *,
    max_repairs: int = MAX_REPAIRS,
    stop_on_invalid: bool = False,
) -> tuple[T, str]:
    """Run one role: validate, repair with the error, then fall back through the model chain.

    `normalize` applies deterministic clean-ups to the parsed JSON (and reports them in `notes`)
    so that a fixable slip costs no extra provider request. `max_repairs` is how many times a model
    is shown its validation error; `stop_on_invalid` ends the whole step when a model's answer is
    still invalid after them (the next model is tried only after a provider failure).
    """
    messages = [
        {
            "role": "system",
            "content": (
                f"You are Tailgate's {role}. Return only JSON matching the supplied schema. "
                "Propose hypotheses, not fabricated measurements. "
                "Catalog descriptions do not promise outcomes. "
                "Preserve useful existing countermeasures when revising a plan. "
                f"{guidance}"
            ).strip(),
        },
        {"role": "user", "content": json.dumps({"role": role, **payload}, separators=(",", ":"))},
    ]
    errors: list[str] = []
    providers: list[LLM] = []
    node: LLM | None = llm
    while node is not None:
        providers.append(node)
        node = node.fallback
    for provider in providers:
        conversation = list(messages)
        repairs: list[str] = []
        for _ in range(max_repairs + 1):
            text = "{}"
            try:
                text = provider.complete(conversation, response.model_json_schema())
                candidate = json_candidate(text)
                adjustments: list[str] = []
                if normalize:
                    parsed = json.loads(candidate)
                    if not isinstance(parsed, dict):
                        raise ValueError("Return one JSON object")
                    adjustments = normalize(parsed)
                    result = response.model_validate(parsed)
                else:
                    result = response.model_validate_json(candidate)
                if validate:
                    validate(result)
                if notes is not None:
                    notes.extend(adjustments)
                    if repairs:
                        notes.append(f"{len(repairs)} repair request(s) needed: {repairs[0][:120]}")
                return result, provider.model
            except InvalidCompletion as exc:
                text, detail = exc.text or text, str(exc)
            except ValidationError as exc:
                # A check written as a validator carries its own exception in `ctx`: print it.
                detail = json.dumps(exc.errors(include_input=False, include_url=False), default=str)
            except ValueError as exc:
                detail = str(exc)
            except QuotaExhausted as exc:
                errors.append(f"{provider.model}: {role} {exc}")
                raise QuotaPaused("; ".join(errors), exc.wait_seconds) from None
            except CredentialsRejected:
                raise
            except ProviderError as exc:
                errors.append(f"{provider.model}: {role} provider request failed ({exc})")
                break
            except Exception as exc:
                # Library exceptions can embed request details; record only the type.
                errors.append(
                    f"{provider.model}: {role} provider request failed ({type(exc).__name__})"
                )
                break
            errors.append(f"{provider.model}: invalid {role} output ({detail[:160]})")
            repairs.append(detail)
            conversation += [
                {"role": "assistant", "content": text},
                {"role": "user", "content": f"Repair the JSON. Validation error: {detail}"},
            ]
        else:
            if stop_on_invalid:
                break
    raise StepError("; ".join(errors))
