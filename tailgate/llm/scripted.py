import json

from tailgate.cases.keywords import keyword_analysis
from tailgate.llm.base import Message
from tailgate.verifier.catalog import catalog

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
    "DO-RETRIED-JOB": ["idempotency_keys", "dedupe_events"],
    "DO-STALE-LEASE": ["lease_validation", "deploy_reconciliation", "release_state_machine"],
    "DO-ENV-CLAIM": ["atomic_environment_lock"],
    "DO-ARTIFACT-NO-RECORD": ["compensating_unpublish"],
    "DO-ROLLBACK-RACE": ["atomic_environment_lock", "release_state_machine"],
}

# The hypothetical consequence the scripted Swarm narrates: payments, except for devops.
SCRIPTED_STAKEHOLDER = {
    "stakeholder": "Customer",
    "consequence": "May need support for inconsistent payments.",
}
SCRIPTED_DEVOPS_STAKEHOLDER = {
    "stakeholder": "On-call engineer",
    "consequence": "May be paged for an environment left in an inconsistent release state.",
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
                failed = data.get("executed_evidence", {}).get("test_id")
                devops = failed in {spec.id for spec in catalog("devops")}
                return json.dumps(
                    {
                        "stakeholders": [
                            SCRIPTED_DEVOPS_STAKEHOLDER if devops else SCRIPTED_STAKEHOLDER
                        ],
                        "label": "hypothetical",
                    }
                )
            case "Analyst":
                # The keyword table, labelled scripted: no model reads the case.
                return keyword_analysis(data["case"]).model_dump_json()
            case _:
                raise ValueError("Unknown scripted role")

    def close(self) -> None:
        pass
