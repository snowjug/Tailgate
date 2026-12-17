"""The real Gemini endpoint accepts the request this client builds. Deselected by default.

Each test spends at most six real requests, counted by the shared limiter under runs/ like every
other request. Nothing here is a benchmark, and no key is ever printed or asserted on."""

import json

import httpx
import pytest

from tailgate.config import Settings
from tailgate.llm.base import CredentialsRejected, ModelUnavailable, ProviderError, ask
from tailgate.llm.gemini import GeminiLLM
from tailgate.llm.limiter import RequestLimiter
from tailgate.models import Attack, Strategy

pytestmark = pytest.mark.live

PAYLOAD = {
    "role": "Strategist",
    "decision": "Launch a festival flash sale on our existing payment and inventory systems.",
    "domain": "ecommerce",
    "objectives": "Keep payments and resource allocations consistent.",
    "constraints": "Use existing infrastructure where possible.",
    "countermeasure_catalog": ["waiting_queue", "capacity_increase", "idempotency_keys"],
    "current_plan": None,
    "failures": [],
}


def real_settings() -> Settings:
    settings = Settings()
    if not settings.gemini_api_key.get_secret_value():
        pytest.skip("GEMINI_API_KEY is absent")
    return settings


def only_the_primary(settings: Settings) -> GeminiLLM:
    """One model, no fallback: a failure here is about this request, not about a chain."""
    return GeminiLLM(settings, models=settings.gemini_chain[:1])


def skip_when_overloaded(call):
    try:
        return call()
    except ProviderError as exc:
        if "retries exhausted" in str(exc):
            pytest.skip(f"Gemini is overloaded right now ({exc})")
        raise


def test_a_real_role_round_trips_through_the_real_endpoint():
    settings = real_settings()
    llm = only_the_primary(settings)
    try:
        strategy, model = skip_when_overloaded(
            lambda: ask(
                llm, "Strategist", {k: v for k, v in PAYLOAD.items() if k != "role"}, Strategy
            )
        )
    finally:
        llm.close()
    assert model == settings.gemini_chain[0] and strategy.plan_summary and strategy.rationale
    lines = [json.loads(line) for line in llm.limiter.ledger_path.read_text().splitlines()]
    assert lines[-1]["outcome"] == 200 and lines[-1]["model"] == model
    assert 0 < lines[-1]["seconds"] < 90, "latency is measured, not invented"


def test_a_repair_conversation_is_accepted_and_still_answers_in_the_schema():
    settings = real_settings()
    llm = only_the_primary(settings)
    messages = [
        {"role": "system", "content": "You are Tailgate's Nemesis. Return only JSON."},
        {"role": "user", "content": json.dumps({"role": "Nemesis", "test_budget": 1})},
        {"role": "assistant", "content": '{"test_ids": "not a list"}'},
        {
            "role": "user",
            "content": "Repair the JSON. Validation error: test_ids must be a list of one id "
            'from ["EC-LOAD-TIMEOUT", "EC-DUPLICATE-CALLBACK"], with hypothesis and rationale',
        },
    ]
    try:
        text = skip_when_overloaded(lambda: llm.complete(messages, Attack.model_json_schema()))
    finally:
        llm.close()
    answer = Attack.model_validate_json(text[text.find("{") : text.rfind("}") + 1])
    assert len(answer.test_ids) == 1


def test_an_unknown_model_and_a_wrong_key_are_told_apart_from_an_overload():
    settings = real_settings()
    unknown = GeminiLLM(settings, models=["gemini-9.9-does-not-exist"])
    try:
        with pytest.raises(ModelUnavailable, match="not available to this key"):
            unknown.complete([{"role": "user", "content": "{}"}])
    finally:
        unknown.close()
    assert "gemini-9.9-does-not-exist" in unknown.limiter.unusable
    wrong = Settings(
        gemini_api_key="not-the-key-this-test-sends-on-purpose", runs_dir=settings.runs_dir
    )
    impostor = GeminiLLM(wrong, models=settings.gemini_chain[:1])
    try:
        with pytest.raises(CredentialsRejected, match="GEMINI_API_KEY") as caught:
            impostor.complete([{"role": "user", "content": "{}"}])
    finally:
        impostor.close()
    assert "not-the-key" not in str(caught.value)


def test_the_endpoint_still_refuses_seed_and_wraps_its_errors_in_an_array():
    """If this fails, Google changed the endpoint: revisit the notes in tailgate/llm/gemini.py."""
    settings = real_settings()
    limiter = RequestLimiter(
        rpm=settings.gemini_rpm,
        daily_cap=settings.gemini_daily_cap,
        state_path=settings.runs_dir / "gemini-quota.json",
    )
    limiter.acquire(1)
    answer = httpx.post(
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        headers={"Authorization": f"Bearer {settings.gemini_api_key.get_secret_value()}"},
        json={
            "model": settings.gemini_chain[0],
            "messages": [{"role": "user", "content": "Reply with {}"}],
            "seed": 42,
            "max_completion_tokens": 16,
        },
        timeout=60,
    )
    limiter.log(settings.gemini_chain[0], answer.status_code, 0.0)
    if answer.status_code in {503, 429}:
        pytest.skip(f"Gemini answered {answer.status_code} right now")
    assert answer.status_code == 400
    error = answer.json()[0]["error"]
    assert error["status"] == "INVALID_ARGUMENT" and "seed" in error["message"]
