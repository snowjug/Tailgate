import json

from tailgate.llm.base import Message

# These are authored fixtures, not reasoning or benchmark evidence.
SCRIPTED_FIXES = {
    "EC-LOAD-TIMEOUT": ["waiting_queue", "capacity_increase"],
    "EC-RESERVATION-EXPIRY": [
        "reservation_validation",
        "payment_reconciliation",
        "state_transition_rules",
    ],
    "EC-DUPLICATE-CALLBACK": [
        "idempotency_keys",
        "dedupe_events",
        "atomic_reservation_updates",
    ],
    "TK-PAY-AFTER-EXPIRY": [
        "reservation_validation",
        "payment_reconciliation",
        "state_transition_rules",
    ],
    "TK-DUP-ALLOCATION": ["atomic_seat_updates"],
    "TK-REPEATED-CALLBACK": ["idempotency_keys", "dedupe_events"],
    "TK-PAID-NO-SEAT": ["compensating_refund"],
    "TK-CANCEL-BOOK-RACE": ["atomic_seat_updates", "state_transition_rules"],
}


class ScriptedLLM:
    source = "scripted"
    model = "scripted"
    fallback = None

    def complete(
        self, messages: list[Message], json_schema: dict[str, object] | None = None
    ) -> str:
        data = json.loads(messages[1]["content"])
        match data["role"]:
            case "Strategist":
                fixes = set((data.get("current_plan") or {}).get("countermeasures", []))
                for failure in data.get("failures", []):
                    fixes.update(SCRIPTED_FIXES[failure["test_id"]])
                return json.dumps(
                    {
                        "plan_summary": "Scripted plan; verifier determines outcomes.",
                        "countermeasures": sorted(fixes),
                        "rationale": "Authored fixture adds protections after executed failures.",
                    }
                )
            case "Nemesis":
                seen = {result["test_id"] for result in data["history"]}
                candidates = [s["id"] for s in data["catalog"] if s["id"] not in seen]
                count = 1 if data["domain"] == "ecommerce" else data["test_budget"]
                return json.dumps(
                    {
                        "test_ids": candidates[:count] or [data["catalog"][0]["id"]],
                        "hypothesis": "Scripted event schedule may violate the invariant.",
                        "rationale": "Authored deterministic demonstration, not model reasoning.",
                    }
                )
            case "Swarm":
                return json.dumps(
                    {
                        "stakeholders": [
                            {
                                "stakeholder": "Customer",
                                "consequence": "May need support for inconsistent payments.",
                            }
                        ],
                        "label": "hypothetical",
                    }
                )
            case _:
                raise ValueError("Unknown scripted role")

    def close(self) -> None:
        pass
