"""Scenarios of the devops domain: pipelines, environment lock leases, releases and artifacts.

Each scenario is the devops counterpart of one in another domain and keeps its failure class:
a repeated delivery, a completion after the hold expired, a concurrent claim, an effect without
its promised record, and a rollback racing a newer deploy. Simulators only observe what the
schedule did; the invariants judge it.
"""

import random

from tailgate.sim.events import Timeline
from tailgate.sim.lifecycle import DeliveryGuard
from tailgate.sim.observation import Observation

# A rolled-back release is final: a late completion can never reopen it.
LEGAL_MOVES: dict[str, frozenset[str]] = {
    "deploying": frozenset({"deployed", "rolled back"}),
    "deployed": frozenset({"rolled back"}),
    "rolled back": frozenset(),
}
ARTIFACTS = ("api image", "worker image", "helm chart")


class Release:
    """A release record; when legal transitions are enforced an illegal change is refused."""

    def __init__(self, state: str, checked: bool) -> None:
        self.state = state
        self.checked = checked

    def move(self, state: str) -> bool:
        if self.checked and state not in LEGAL_MOVES[self.state]:
            return False
        self.state = state
        return True


class EnvironmentRecord:
    """The shared record of one environment; every write names the version its author read.

    An atomic compare-and-set refuses a write whose read went stale; a plain write overwrites.
    """

    def __init__(self, atomic: bool, value: str = "") -> None:
        self.atomic = atomic
        self.value = value
        self.version = 0

    def write(self, read_version: int, value: str) -> bool:
        if self.atomic and read_version != self.version:
            return False
        self.value = value
        self.version += 1
        return True


def retried_job(
    fixes: set[str], seed: int, *, redeliveries: int | None = None
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    guard = DeliveryGuard(fixes)
    deployments: list[str] = []
    drawn = 1 + rng.randrange(3)
    redeliveries = drawn if redeliveries is None else redeliveries
    retries = 1 + rng.randrange(2)

    def deliver(message: str) -> None:
        # A pipeline retry is a new message, but it carries the same job.
        if guard.should_apply(message, "deploy-job"):
            deployments.append(message)

    clock = rng.random()
    timeline.at(
        clock, "scheduler dispatches the deploy job to a runner", lambda: deliver("message-0")
    )
    for index in range(redeliveries):
        clock += rng.random()
        timeline.at(
            clock,
            f"queue redelivers the identical job message ({index + 1})",
            lambda: deliver("message-0"),
        )
    for index in range(retries):
        clock += rng.random()
        timeline.at(
            clock,
            f"pipeline retry resubmits the job under a new attempt id ({index + 1})",
            lambda index=index: deliver(f"message-{index + 1}"),
        )
    timeline.run()
    return {"jobs": 1, "deployments": len(deployments)}, timeline.trace


def stale_lease(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    owners: list[str] = []
    lease = {"holder": ""}
    release = Release("deploying", checked="release_state_machine" in fixes)
    rolled_back = False
    interval = 0.5 + rng.random() / 2
    missed = 1 + rng.randrange(3)

    def acquire() -> None:
        lease["holder"] = "pipeline 1"
        owners.append("pipeline 1")

    def expire() -> None:
        lease["holder"] = ""
        owners.remove("pipeline 1")

    def take() -> None:
        lease["holder"] = "pipeline 2"
        owners.append("pipeline 2")

    def finish() -> None:
        nonlocal rolled_back
        # The deploy only finds out that its lease is gone when it tries to finish.
        stale = lease["holder"] != "pipeline 1"
        if not ("lease_validation" in fixes and stale):
            owners.append("pipeline 1")
        if stale and "deploy_reconciliation" in fixes:
            rolled_back = release.move("rolled back")

    def report() -> None:
        # The runner's success report is a separate, later message to the release record.
        release.move("deployed")

    timeline.at(0.0, "pipeline 1 acquires the environment lock lease and starts a deploy", acquire)
    for count in range(1, missed + 1):
        timeline.at(
            count * interval,
            f"the runner of pipeline 1 misses a lease renewal ({count})",
            lambda: None,
        )
    expiry = (missed + 1) * interval
    timeline.at(
        expiry,
        "the lock lease of pipeline 1 expires and the environment returns to the pool",
        expire,
    )
    taken = expiry + rng.random()
    timeline.at(taken, "pipeline 2 acquires the environment and deploys its own release", take)
    finished = taken + 0.5 + rng.random()
    timeline.at(finished, "the deploy of pipeline 1 finishes after its lock lease expired", finish)
    reported = finished + rng.random()
    timeline.at(reported, "the runner of pipeline 1 reports its release as deployed", report)
    timeline.run()
    return {
        "missed_renewals": missed,
        "environment_owners": len(owners),
        "stale_deploy_applied": "pipeline 1" in owners,
        "rolled_back": rolled_back,
        "release_state": release.state,
    }, timeline.trace


def environment_claim(
    fixes: set[str], seed: int, *, concurrency: int | None = None
) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    lock = EnvironmentRecord(atomic="atomic_environment_lock" in fixes)
    drawn = 2 + rng.randrange(3)
    pipelines = drawn if concurrency is None else concurrency
    reads: dict[int, int] = {}
    holders: list[int] = []

    def read(pipeline: int) -> None:
        reads[pipeline] = lock.version

    def claim(pipeline: int) -> None:
        # Without a compare-and-set every pipeline writes against the version it read as free.
        if lock.write(reads[pipeline], f"pipeline {pipeline}"):
            holders.append(pipeline)

    start = rng.random()
    if pipelines > 4:
        # More than a seed ever draws, so a stated number: one line for the reads, so that the
        # trace's sixteen lines still reach the claims.
        def read_all() -> None:
            for pipeline in range(1, pipelines + 1):
                read(pipeline)

        timeline.at(start, f"{pipelines} pipelines read the environment lock as free", read_all)
    else:
        for pipeline in range(1, pipelines + 1):
            timeline.at(
                start,
                f"pipeline {pipeline} reads the environment lock as free",
                lambda pipeline=pipeline: read(pipeline),
            )
    for pipeline in range(1, pipelines + 1):
        timeline.at(
            start + 1,
            f"pipeline {pipeline} tries to claim the environment",
            lambda pipeline=pipeline: claim(pipeline),
        )
    timeline.run()
    return {"pipelines": pipelines, "lock_holders": len(holders)}, timeline.trace


def unrecorded_artifact(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    count = 1 + rng.randrange(len(ARTIFACTS))
    # The ledger rejects the write for at least one artifact, never for none.
    rejected = set(rng.sample(range(count), 1 + rng.randrange(count)))
    published: list[int] = []
    registry: set[int] = set()
    ledger: set[int] = set()

    def publish(index: int) -> None:
        published.append(index)
        registry.add(index)

    def write_record(index: int) -> None:
        if index not in rejected:
            ledger.add(index)
        elif "compensating_unpublish" in fixes:
            registry.discard(index)

    clock = 0.0
    for index, name in enumerate(ARTIFACTS[:count]):
        clock += rng.random()
        timeline.at(
            clock,
            f"pipeline publishes the {name} to the registry",
            lambda index=index: publish(index),
        )
        clock += rng.random()
        outcome = (
            f"release record write for the {name} fails: the release ledger is unavailable"
            if index in rejected
            else f"release record for the {name} is written"
        )
        timeline.at(clock, outcome, lambda index=index: write_record(index))
    timeline.run()
    return {
        "published": len(published),
        "recorded": len(ledger),
        "unpublished": len(published) - len(registry),
    }, timeline.trace


def rollback_race(fixes: set[str], seed: int) -> tuple[Observation, list[str]]:
    rng = random.Random(seed)
    timeline = Timeline()
    environment = EnvironmentRecord(atomic="atomic_environment_lock" in fixes, value="release 2")
    faulty = Release("deployed", checked="release_state_machine" in fixes)
    newer = [f"release {3 + index}" for index in range(1 + rng.randrange(2))]
    reads: dict[str, int] = {}
    confirmed: list[str] = []

    def read(actor: str) -> None:
        reads[actor] = environment.version

    def rollback() -> None:
        if environment.write(reads["rollback"], "release 1"):
            faulty.move("rolled back")

    def deploy(release: str) -> None:
        if environment.write(reads[release], release):
            confirmed.append(release)

    def delayed_rollback_write() -> None:
        # The rollback's own write, retried after a timeout, still based on its first read.
        environment.write(reads["rollback"], "release 1")

    def late_completion() -> None:
        faulty.move("deployed")

    clock = rng.random()
    timeline.at(
        clock, "rollback of release 2 reads the environment record", lambda: read("rollback")
    )
    clock += 1
    timeline.at(clock, "rollback commits: release 2 is rolled back, release 1 restored", rollback)
    for release in newer:
        clock += 1
        timeline.at(
            clock,
            f"deploy of {release} reads the environment record",
            lambda release=release: read(release),
        )
        clock += 1
        timeline.at(clock, f"deploy of {release} commits", lambda release=release: deploy(release))
    clock += 1
    timeline.at(clock, "the delayed rollback write arrives", delayed_rollback_write)
    clock += 1
    timeline.at(clock, "the late completion event for release 2 arrives", late_completion)
    timeline.run()
    return {
        "live_release": environment.value,
        "latest_deployed": confirmed[-1],
        "faulty_release_state": faulty.state,
    }, timeline.trace
