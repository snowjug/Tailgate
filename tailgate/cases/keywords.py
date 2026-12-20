"""The keyword table: what answers when no model can, and what the scripted analyst is.

It reads a case the way a checklist does: for each failure class and each world, which of a few
plain signals the text contains. It is deterministic, authored here, and it can only name things of
the closed sets. Its sentences are written from its own labels, never copied from the text (apart
from the restatement, which is a cleaned excerpt of the visitor's own words), so nothing a visitor
writes can become a claim of the analysis. The page says when it answered: the analysis carries
`source: "fallback"` (a model could not) or `"scripted"` (the scripted agents were chosen).
"""

import re
from dataclasses import dataclass

from tailgate.cases.models import (
    CONFIDENCE_RANK,
    RESTATEMENT_LIMIT,
    CaseAnalysis,
    ClassHint,
    Question,
    WorldChoice,
)
from tailgate.cases.text import excerpt, plain
from tailgate.verifier.catalog import catalog

EXCERPT_LIMIT = 200
MOST_CLASSES = 4
MOST_QUESTIONS = 4
# What the restatement says when the visitor's own words cannot be shown as plain words.
AS_WRITTEN = "Your case, as you wrote it."


@dataclass(frozen=True)
class Signal:
    label: str
    pattern: re.Pattern[str]
    # Counts only beside a signal of the same set that is not supporting.
    supporting: bool = False


def signal(label: str, pattern: str, *, supporting: bool = False) -> Signal:
    return Signal(label, re.compile(pattern, re.IGNORECASE), supporting)


CLASS_SIGNALS: dict[str, tuple[Signal, ...]] = {
    "capacity-overload": (
        signal(
            "a spike in demand",
            r"\b(?:peak|spike|surge|burst|rush|stampede|flash sale|black friday|launch day|"
            r"viral|sudden (?:traffic|demand|load))\b",
        ),
        signal(
            "load or traffic",
            r"\b(?:traffic|load|throughput|concurrent users|users at once|"
            r"requests per (?:second|minute)|rps|qps|tps)\b",
        ),
        signal(
            "timeouts or slowness",
            r"\b(?:time ?outs?|timed out|latency|slow(?:ness)?|unresponsive|overload\w*|"
            r"overwhelm\w*|saturat\w*|bottleneck\w*)\b",
        ),
        signal(
            "limited capacity",
            r"\b(?:capacity|scal(?:e|es|ing|ability)|rate[- ]limit\w*|throttl\w*|backlog|"
            r"queue[sd]?|queuing)\b",
        ),
        signal(
            "a large number of customers or orders",
            r"\b\d[\d,.]{0,12}\s?(?:k|m|thousand|million|lakh)?\s+(?:\w+\s+)?"
            r"(?:users|customers|visitors|orders|requests|transactions|sessions|players|"
            r"shoppers)\b",
        ),
    ),
    "async-payment-after-reservation-expiry": (
        signal(
            "a hold or reservation that expires",
            r"\b(?:expir\w*|reservation (?:window|hold|timeout)|hold(?:s|ing)? (?:for|expire)|"
            r"lease|ttl|time[- ]limited hold|held for \d+)\b",
        ),
        signal(
            "a payment or confirmation that arrives late",
            r"\b(?:late (?:payment|confirmation|callback)|arrives? late|"
            r"confirm\w* (?:comes?|arrives?) (?:late|after)|"
            r"after (?:the )?(?:hold|reservation|session) (?:expir\w*|ends?)|"
            r"delayed (?:payment|confirmation))\b",
        ),
        signal(
            "a payment step that finishes later",
            r"\b(?:payment|pay|paid|checkout|3-?d secure|bank transfer|upi|async\w*|pending)\b",
            supporting=True,
        ),
    ),
    "duplicate-event": (
        signal(
            "duplicates or repeats",
            r"\b(?:duplicat\w*|twice|double[- ]charg\w*|charged (?:two|2) times|repeat(?:ed|s)?|"
            r"re-?deliver\w*|re-?send\w*|re-?play\w*)\b",
        ),
        signal(
            "retries",
            r"\b(?:retr(?:y|ies|ied|ying)|at[- ]least[- ]once|resubmit\w*)\b",
        ),
        signal(
            "callbacks or messages",
            r"\b(?:webhooks?|callbacks?|idempoten\w*|message (?:queue|broker)|kafka|sqs|"
            r"pub/?sub|event[- ]driven|notifications?)\b",
        ),
    ),
    "concurrent-allocation": (
        signal(
            "double booking",
            r"\b(?:double[- ]book\w*|overbook\w*|oversell\w*|oversold|over-?alloc\w*|"
            r"same (?:seat|bed|slot|room|table|item|unit|resource|appointment|driver|vehicle|"
            r"stock))\b",
        ),
        signal(
            "things happening at the same time",
            r"\b(?:simultaneous\w*|at the same (?:time|moment|instant)|at once|in parallel|"
            r"concurren\w*|contention|compet\w*)\b",
        ),
        signal(
            "claiming a scarce resource",
            r"\b(?:last (?:seat|item|unit|bed|slot|room|one)|limited (?:stock|seats|beds|slots|"
            r"inventory)|scarce|reserv\w*|allocat\w*|assign\w*|book(?:ing|ings|ed)?)\b",
            supporting=True,
        ),
    ),
    "payment-without-resource": (
        signal(
            "money taken but nothing delivered",
            r"\b(?:charged (?:but|and)|paid (?:but|and)|"
            r"payment (?:went through|succeeded|succeeds|is taken) (?:but|and)|"
            r"money (?:taken|deducted|debited)|deducted but|debited but|"
            r"no (?:ticket|seat|bed|booking|order|record|confirmation|item|delivery)|"
            r"not (?:delivered|recorded|created))\b",
        ),
        signal(
            "refunds or compensation",
            r"\b(?:refund\w*|compensat\w*|chargeback\w*|orphan\w*|reconcil\w*)\b",
        ),
        signal(
            "a partial failure",
            r"\b(?:partial(?:ly)? (?:fail\w*|success\w*)|half[- ]done|inconsistent|"
            r"(?:one|a) (?:step|service) fails?|fails? (?:halfway|midway|after))\b",
        ),
    ),
    "race": (
        signal(
            "a race between operations",
            r"\b(?:race conditions?|races?|interleav\w*|out[- ]of[- ]order|ordering|"
            r"order of events|lost updates?|overwrit\w*|stale (?:read|data|write|state)|"
            r"read-modify-write)\b",
        ),
        signal(
            "cancellations or rollbacks",
            r"\b(?:cancel\w*|roll ?back|rolled back|revert\w*|undo\w*|abort\w*)\b",
        ),
        signal(
            "conflicting updates",
            r"\b(?:conflict\w*|while (?:another|someone|the other)|at the same moment|dirty|"
            r"inconsisten\w*)\b",
            supporting=True,
        ),
    ),
}

WORLD_SIGNALS: dict[str, tuple[Signal, ...]] = {
    "ecommerce": (
        signal(
            "an online shop and its checkout",
            r"\b(?:e-?commerce|shop\w*|store|checkout|cart|retail\w*|merchant|catalog\w*|sku|"
            r"discount\w*|coupon\w*|promo\w*|sale)\b",
        ),
        signal(
            "orders, stock and customers",
            r"(?<!-)\b(?:order\w*|inventory|stock|product\w*|fulfil\w*|shipping|warehouse|"
            r"payment processor|customers?)\b",
        ),
    ),
    "ticketing": (
        signal(
            "tickets, seats or rooms to hold",
            r"\b(?:ticket\w*|seat\w*|venue|concert|festival|event|show|match|stadium|flight\w*|"
            r"hotel\w*|room\w*|table\w*)\b",
        ),
        signal(
            "bookings, appointments or slots",
            r"\b(?:book(?:ing|ings)?|reserv\w*|appointment\w*|bed\w*|hospital|clinic|slot\w*|"
            r"schedul\w*|rental|rent\w*|availability)\b",
        ),
    ),
    "devops": (
        signal(
            "deploys, pipelines or releases",
            r"\b(?:deploy\w*|pipeline\w*|release\w*|rollout|roll out|ci/?cd|canary|"
            r"blue[- ]green|build\w*|artifact\w*)\b",
        ),
        signal(
            "environments, clusters or infrastructure",
            r"\b(?:environment\w*|kubernetes|k8s|docker|infrastructure|terraform|cluster\w*|"
            r"server\w*|staging|production|helm|config\w*)\b",
        ),
    ),
    "banking": (
        signal(
            "a bank, accounts or a ledger",
            r"\b(?:bank\w*|ledger\w*|overdraft\w*|balances?|deposit\w*|withdraw\w*|savings|"
            r"mortgage\w*|loan\w*|iban|swift|credit union|brokerage|fintech)\b",
        ),
        signal(
            "transfers, settlement or card payments",
            r"\b(?:(?:bank|wire|money|account|funds) transfers?|transfers? (?:money|funds)|"
            r"settle\w*|clearing|payouts?|remittance\w*|ach|sepa|card (?:payments?|authori\w*)|"
            r"direct debit\w*|standing orders?|reconcil\w*)\b",
        ),
    ),
    "logistics": (
        signal(
            "warehouses, carriers or shipments",
            r"\b(?:warehouse\w*|carrier\w*|shipments?|freight|parcels?|courier\w*|logistic\w*|"
            r"pallet\w*|truck\w*|fleet\w*|depots?|supply chain|cargo|docks?|haulage|"
            r"last[- ]mile|distribution cent\w+)\b",
        ),
        signal(
            "stock, picking or dispatch",
            r"\b(?:dispatch\w*|stock (?:sync\w*|levels?|counts?|records?)|inventory|picking|"
            r"pick lists?|replenish\w*|barcode\w*|scanners?|deliver(?:y|ies) routes?|"
            r"proof of delivery|tracking numbers?)\b",
        ),
    ),
}

CLASS_QUESTIONS: dict[str, Question] = {
    "capacity-overload": Question(
        question="How much busier than a normal day do you expect the peak to be?",
        suggestions=["About 2 times", "About 5 times", "10 times or more"],
    ),
    "async-payment-after-reservation-expiry": Question(
        question="How long is something held while the customer pays?",
        suggestions=["Under 5 minutes", "5 to 15 minutes", "Longer than that"],
    ),
    "duplicate-event": Question(
        question="Can the same payment or message arrive more than once?",
        suggestions=["Yes, retries happen", "Only rarely", "No, it is deduplicated"],
    ),
    "concurrent-allocation": Question(
        question="How many people could claim the same item at the same moment?",
        suggestions=["Two", "A handful", "Hundreds"],
    ),
    "payment-without-resource": Question(
        question="What happens today when a payment succeeds but the booking fails?",
        suggestions=["A refund is issued", "Someone fixes it by hand", "Nothing"],
    ),
    "race": Question(
        question="Can a cancellation and a new booking happen at nearly the same moment?",
        suggestions=["Yes", "Rarely", "No"],
    ),
}
GENERAL_QUESTION = Question(
    question="What would hurt most if this went wrong?",
    suggestions=["Lost money", "Wrong data", "Unhappy customers", "Downtime"],
)

UNKNOWNS = [
    "How your real traffic, data volumes and limits compare with the simulator's.",
    "How your providers and services behave under stress.",
    "What your team already does by hand that the text does not say.",
]
CANNOT_TEST = [
    "Your actual code, configuration and dependencies.",
    "Speed on your real hardware and network.",
    "People, process and security: only failure classes of the catalog are tested.",
]


def hits(signals: tuple[Signal, ...], text: str) -> list[str]:
    """The labels of the signals the text contains; a supporting one counts only beside another."""
    found = [(s.label, s.supporting) for s in signals if s.pattern.search(text)]
    if not any(not supporting for _, supporting in found):
        return []
    return [label for label, _ in found]


def listed(labels: list[str]) -> str:
    return ", ".join(labels[:-1]) + f" and {labels[-1]}" if len(labels) > 1 else labels[0]


def confidence_of(count: int) -> str:
    return "high" if count >= 3 else "medium" if count == 2 else "low"


def class_hints(text: str) -> list[ClassHint]:
    scored = {name: hits(signals, text) for name, signals in CLASS_SIGNALS.items()}
    found = [
        ClassHint(
            failure_class=name,  # type: ignore[arg-type]
            reason=f"The text mentions {listed(labels)}.",
            confidence=confidence_of(len(labels)),  # type: ignore[arg-type]
        )
        for name, labels in scored.items()
        if labels
    ]
    found.sort(key=lambda hint: -CONFIDENCE_RANK[hint.confidence])
    return found[:MOST_CLASSES]


def closest_world(text: str, classes: list[ClassHint]) -> tuple[str, list[str]]:
    """The world the text points at most; with no signal, the one that can test the most classes."""
    names = list(WORLD_SIGNALS)

    def key(index: int) -> tuple[int, int, int, int]:
        world = names[index]
        testable = {spec.failure_class for spec in catalog(world)}  # type: ignore[arg-type]
        return (
            len(hits(WORLD_SIGNALS[world], text)),
            sum(hint.failure_class in testable for hint in classes),
            len(testable),
            -index,
        )

    best = max(range(len(names)), key=key)
    return names[best], hits(WORLD_SIGNALS[names[best]], text)


def questions_for(classes: list[ClassHint]) -> list[Question]:
    asked = [CLASS_QUESTIONS[hint.failure_class] for hint in classes[: MOST_QUESTIONS - 1]]
    return [*asked, GENERAL_QUESTION][:MOST_QUESTIONS]


def restatement_of(text: str) -> str:
    """'In your words:' and the start of the text, as plain words. The table is the last resort of
    an analysis, so it must never raise: when the excerpt cannot be said as plain words, the
    restatement says only that it is the visitor's own."""
    line = f"In your words: {excerpt(text, EXCERPT_LIMIT)}".strip()
    try:
        return plain(line, RESTATEMENT_LIMIT)
    except ValueError:
        return AS_WRITTEN


def keyword_analysis(text: str) -> CaseAnalysis:
    """The analysis of a cleaned case from the table alone."""
    classes = class_hints(text)
    world, labels = closest_world(text, classes)
    if labels:
        reason = f"The text mentions {listed(labels)}, the terms of this world."
    else:
        reason = "Nothing in the text points at one world, so the one with most tests is offered."
    fit = "strong" if len(labels) >= 2 and classes else "partial" if labels or classes else "weak"
    return CaseAnalysis(
        restatement=restatement_of(text),
        questions=questions_for(classes),
        classes=classes,
        world=WorldChoice(world=world, reason=reason, fit=fit),  # type: ignore[arg-type]
        unknowns=UNKNOWNS,
        cannot_test=CANNOT_TEST,
    )
