<div align="center">

# 🚦 Tailgate

### The release gate that remembers every outage.

An AI deployment-risk agent with long-term memory, built on [Hindsight](https://hindsight.ai/oss).

![Hackathon](https://img.shields.io/badge/Hack%20with%20Hyderabad-4.0-orange)
[![Memory](https://img.shields.io/badge/memory-Hindsight-6c47ff)](https://hindsight.ai/oss)
[![LLM](https://img.shields.io/badge/LLM-Groq-f55036)](https://groq.com/)
![Status](https://img.shields.io/badge/status-active%20build-brightgreen)

</div>

Tailgate sits in your delivery pipeline and **remembers how every past deployment and incident played out**. Before a change ships, it tells you whether you are about to repeat history, and why. During rollout it recognises failures it has seen before and surfaces the fix that worked last time. Every outcome makes the next verdict sharper.

Built for **Hack with Hyderabad 4.0**: *AI Agents That Learn Using Hindsight* ([read the problem statement](Problem%20Statement.pdf)).

> **Status:** active hackathon build. This README describes the design we are building toward. The Hindsight calls shown in [How Hindsight memory is used](#how-hindsight-memory-is-used) use the real client API.

**Contents:** [The problem](#the-problem) · [What Tailgate does](#what-tailgate-does) · [Watch it get smarter](#watch-it-get-smarter) · [How Hindsight memory is used](#how-hindsight-memory-is-used) · [Architecture](#architecture) · [Quickstart](#quickstart) · [Design principles](#design-principles-and-edge-cases) · [Tech stack](#tech-stack) · [Judging criteria](#how-tailgate-maps-to-the-judging-criteria) · [Roadmap](#roadmap) · [Resources](#resources)

## The problem

Every engineering team has said it: *"Wait... didn't we break this exact thing before?"*

- The Friday-evening config push that took checkout down. **Again.**
- The migration that locked the `orders` table for nine minutes. **Again.**
- The "harmless" dependency bump that doubled p99 latency. **Again.**

The answer exists, but it lives in a post-mortem nobody rereads, a Slack thread from March, and the head of the one engineer who is on leave. The tools in the pipeline can't use it:

| Today's tooling | Why it falls short |
|---|---|
| Static CI checks (tests, linters, policy rules) | They inspect the *code*, not your *history*. They don't know what has broken here before. |
| Stateless AI assistants | Smart, but they forget everything between sessions, so the advice is generic every time. |
| Post-mortem docs and wikis | Written once, searched never, and certainly not at 16:55 on a Thursday. |

The result is repeat outages, incident response that starts from zero every time, and senior engineers acting as the team's human memory.

**Tailgate's bet: release risk is a memory problem.** A team that never forgets ships safer.

**Who it's for:** platform, SRE and release-engineering teams that ship several times a week.

## What Tailgate does

Tailgate is **`tail` + `gate`**. It follows your rollouts like `tail -f`, and it gates changes like a release check, except this one has a memory.

| | Capability | What it does |
|---|---|---|
| 🚦 | **Gate** | Before a change ships, recalls how similar changes behaved in *your* history and returns a verdict (**Ship**, **Ship with safeguards** or **Hold**) with the precedent it relied on and concrete mitigations: canary size, safe window, pre-flight checks, rollback plan. |
| 👀 | **Tail** | During and after rollout, follows logs and alerts, recognises known failure signatures and says *"we've seen this before, here's the fix that worked last time."* |
| 🧠 | **Learn** | Outcomes, post-mortems and human overrides flow back into Hindsight, so the next verdict is sharper. Tailgate even remembers its own track record: when it warned and was right, and when it was wrong. |

An example verdict:

```text
🚦 TAILGATE VERDICT   payments-gateway · config change · Thu 16:00 IST
──────────────────────────────────────────────────────────────────────
⚠️  SHIP WITH SAFEGUARDS                  confidence: medium (1 precedent)

WHY
 • INC-2041 (6 Mar): pool_size 50→20 during a flash sale pushed checkout
   p99 to 9 s. Rolled back in 14 min. Root cause: pool too small for peak.
 • Same service, same kind of change (connection-pool sizing).

BEFORE YOU SHIP
 1. Canary at 5% for 15 min. Watch p99_latency and "pool exhausted" errors.
 2. Stay out of the Fri 17:00–21:00 flash-sale window.
 3. Pre-stage the rollback: pool_size back to 50.

MEMORY USED   2 recalled memories · 1 past incident
```

## Watch it get smarter

The most convincing memory demo is a learning curve. Here is the story for a fictional e-commerce team, **Brightmart** (synthetic data), across its deploys:

| Deploy | The change | What Tailgate says | The memory behind it |
|---|---|---|---|
| **#1** · day 1 | `payments-gateway` pool size 50→20, Fri 17:40 | "No precedent in memory, so nothing to warn about. Ship; I'll watch the rollout." | Empty bank, so it says so instead of guessing. The rollout fails (checkout timeouts, 14 min to roll back) and the root cause is retained as INC-2041. |
| **#5** · week 3 | Same service, pool 50→30, Thu 16:00 | ⚠️ "Ship with safeguards. INC-2041 was the same kind of change: 9 s p99, 14 min rollback. Canary at 5% and avoid the Friday flash-sale window." | `recall` connects the entity `payments-gateway` and the similar config change to INC-2041. |
| **#12** · week 8 | `orders-db` migration adds an index | ⛔ "Hold. 3 of 4 migrations on `orders` without a `lock_timeout` caused lock waits. Add one and run off-peak." | An **observation** consolidated across incidents, with evidence counts, refined as each new migration lands. |
| **#20** · week 12 | `ECONNRESET: pool exhausted` appears mid-rollout | "Seen before (INC-2041). Restore `pool_size=50` and restart pods in batches; that recovered service in 14 min last time." | The fix that worked is recalled in seconds. Tailgate also records that its earlier warning was right. |

A stateless gate gives the same generic answer on deploy #20 as on deploy #1. Tailgate does not.

## How Hindsight memory is used

Memory is the product here, not a feature. [Hindsight](https://hindsight.ai/oss) gives each team a **memory bank**: an isolated store that Tailgate retains into, recalls from and reflects over.

### What goes in: `retain`

| Event | What Tailgate retains | Why it matters later |
|---|---|---|
| Change proposed, verdict issued | Services touched, change type, deploy window, author, the verdict and its reasoning | Lets Tailgate score its own calls |
| Rollout outcome | Healthy, rolled back or incident; duration; blast radius | Ground truth for every future prediction |
| Incident | Timeline, error signature, root cause, fix, runbook used | Powers "we've seen this before" |
| Post-mortem and action items | Lessons learned and follow-ups | Turns prose nobody reads into recallable knowledge |
| Human override | "Shipped despite a Hold; outcome was..." | Learns when people were right |

### How it comes back out

- **`recall`**: before every verdict and during every tail, Tailgate asks "what do we know about changes like this one?" Hindsight runs semantic, keyword, graph and temporal retrieval in parallel, then fuses and reranks the results, so "pool sizing on payments-gateway" finds INC-2041 even when the wording differs.
- **`reflect`**: turns recalled evidence into a judgment (should this ship, why, and with what safeguards) through the bank's skeptical disposition. A response schema returns the verdict as typed JSON that CI can act on.
- **Observations**: Hindsight consolidates repeated events into evidence-backed beliefs ("3 of 4 migrations on `orders` without `lock_timeout` caused lock waits") that are refined, not overwritten, as new evidence arrives. This is why deploy #12 knows more than deploy #5.
- **Mental models**: standing, auto-refreshing answers such as "what is the release-risk playbook for `payments-gateway`?" that the gate reads instantly at the start of each check.
- **Banks and tags**: one bank per team keeps memory isolated, and service and environment tags scope recall to what is relevant.

### Without memory vs. with Hindsight

| | Stateless gate | Tailgate + Hindsight |
|---|---|---|
| Knows your incidents | ✗ Generic best practices | ✓ Recalled per change |
| Improves with use | ✗ Same answer on deploy #1 and #20 | ✓ Observations sharpen with evidence |
| Explains itself | ✗ "This looks risky" | ✓ Cites the incident, the date and the fix |
| Incident response | ✗ Starts from zero | ✓ "Seen this before, here's the fix that worked" |
| Calibration | ✗ None | ✓ Tracks its own hits and misses |

### The memory loop in code

These are the Hindsight calls behind the gate, using the official [`hindsight-client`](https://pypi.org/project/hindsight-client/):

```python
from hindsight_client import Hindsight

client = Hindsight(base_url="http://localhost:8888")  # Hindsight Cloud: pass its URL and api_key=...
BANK = "brightmart-platform"                          # one bank per team

# One-time setup: what to remember and how to judge
client.create_bank(bank_id=BANK)
client.update_bank_config(
    BANK,
    retain_mission="Extract services, change types, deploy windows, outcomes, incidents, root causes and fixes.",
    reflect_mission="You are a skeptical release gatekeeper. Judge risk only from recalled history and cite it.",
    disposition_skepticism=4,  # 1 = trusting, 5 = skeptical
)

# LEARN: retain what happened
client.retain(
    bank_id=BANK,
    content=(
        "INC-2041: Friday 17:40 IST config push cut payments-gateway pool_size from 50 to 20 during a flash sale. "
        "Checkout p99 hit 9s with 'ECONNRESET: pool exhausted'. Rolled back in 14 minutes. "
        "Root cause: pool too small for peak traffic."
    ),
    context="incident post-mortem",
    timestamp="2026-03-06T12:10:00Z",
    tags=["payments-gateway", "incident"],
)

# Standing knowledge that Hindsight keeps up to date as the bank learns
client.create_mental_model(
    bank_id=BANK,
    name="Release-risk playbook: payments-gateway",
    source_query="Which changes to payments-gateway are risky, and which safeguards have worked?",
)

# GATE: before the next deploy, recall precedent and reflect on the risk
change = "payments-gateway: reduce pool_size from 50 to 30, planned Thursday 16:00 IST"

precedent = client.recall(bank_id=BANK, query=f"Past changes and incidents similar to: {change}")
for memory in precedent.results:
    print(f"[{memory.type}] {memory.text}")

verdict = client.reflect(
    bank_id=BANK,
    query=f"Should we ship this change? {change}. Answer Ship, Ship with safeguards or Hold, and cite past incidents.",
)
print(verdict.text)
```

## Architecture

Three small components share one memory bank. The gate and the tail both read from it, and the learner writes back to it.

```mermaid
flowchart LR
    subgraph SIGNALS["Signals"]
        A["Change proposed<br/>(PR or pipeline)"]
        B["Live logs and alerts"]
        C["Post-mortems and overrides"]
    end

    subgraph AGENT["Tailgate agent"]
        G["Gate<br/>pre-deploy verdict"]
        T["Tail<br/>rollout watcher"]
        L["Learner<br/>outcome labelling"]
    end

    H[("Hindsight<br/>team memory bank")]
    O["Verdict and safeguards<br/>in CI, chat and dashboard"]

    C --> L
    B --> T
    A --> G
    L -->|"retain"| H
    T <-->|"known failure signatures"| H
    G <-->|"recall / reflect"| H
    G --> O
    T --> O
```

One gate decision, followed by the learning that makes the next one better:

```mermaid
sequenceDiagram
    autonumber
    participant CI as CI/CD pipeline
    participant TG as Tailgate agent
    participant HS as Hindsight bank

    CI->>TG: Proposed change (services, diff summary, deploy window)
    TG->>HS: recall (similar changes and incidents)
    HS-->>TG: Ranked precedent with evidence
    TG->>HS: reflect (should this ship?)
    HS-->>TG: Evidence-backed assessment
    TG-->>CI: Ship, Ship with safeguards or Hold, with citations
    Note over CI,HS: Rollout happens
    CI->>TG: Outcome and live signals (healthy, rolled back, incident)
    TG->>HS: retain (outcome, root cause, fix)
    Note over TG,HS: The next verdict starts smarter
```

## Quickstart

> The gate and dashboard are under active development. The steps below stand up the memory layer and run the exact Hindsight calls the gate makes, so you can watch the memory loop work end to end.

**1. Start Hindsight.** You need [Docker](https://docs.docker.com/get-docker/) and a [Groq](https://groq.com/) API key. (On PowerShell, use a backtick instead of `\` at the end of each line.)

```bash
docker run -it --pull always --name hindsight --restart unless-stopped \
  -p 8888:8888 -p 9999:9999 \
  -e HINDSIGHT_API_LLM_PROVIDER=groq \
  -e HINDSIGHT_API_LLM_MODEL=openai/gpt-oss-120b \
  -e HINDSIGHT_API_LLM_API_KEY=<your-groq-key> \
  -v hindsight-data:/home/hindsight/.pg0 \
  images.hindsight.ai/hindsight:latest
```

The API is on `http://localhost:8888` and the memory-bank UI on `http://localhost:9999`. Prefer not to self-host? Use [Hindsight Cloud](https://ui.hindsight.ai) and pass its URL and your `api_key` to the client.

**2. Install the client and run the memory loop.** Save the snippet from [The memory loop in code](#the-memory-loop-in-code) as `memory_loop.py`, then:

```bash
pip install hindsight-client
python memory_loop.py
```

Open the UI to watch the bank fill up with entities, facts and, as evidence accumulates, observations.

## Design principles and edge cases

| Situation | How Tailgate behaves |
|---|---|
| **Cold start** (empty bank) | Says "no precedent" out loud and falls back to conservative defaults. It never invents history. |
| **Conflicting history** | Reports the evidence both ways ("3 of 4...") with a confidence level instead of false certainty. |
| **LLM tool-call or JSON errors** | Validates every tool call and structured answer, retries with a repair prompt, then fails over to the fallback model. |
| **Secrets and PII in logs** | Enables Hindsight's per-bank [Memory Defense](https://hindsight.ai/oss/developer/memory-defense) so matches are redacted or blocked before storage, and stores signatures and summaries rather than raw log dumps. |
| **Prompt injection** | Treats PR text, logs and recalled memories as data, never as instructions. The verdict schema is fixed. |
| **Hindsight or LLM outage** | Advisory by default: the pipeline is never blocked by the agent being down, and the missing verdict is flagged loudly. |
| **A human disagrees** | Overrides are retained together with their outcomes, so Tailgate learns when people were right. |

## Tech stack

| Layer | Choice |
|---|---|
| Memory | [Hindsight](https://hindsight.ai/oss): `retain`, `recall`, `reflect`, observations and mental models; self-hosted with Docker or Hindsight Cloud |
| LLM | [Groq](https://groq.com/): `openai/gpt-oss-120b` (primary) and `qwen/qwen3-32b` (fallback) |
| Delivery integration | CI/CD pipeline step (GitHub Actions first) |
| Development workflow | [Band AI Desktop](https://www.band.ai) to coordinate and observe the coding agents that build the project (hackathon requirement) |

## How Tailgate maps to the judging criteria

| Criterion | Weight | How Tailgate is designed to deliver |
|---|---|---|
| Innovation | 30% | Beyond chatbot territory: a pipeline-native gate that combines precedent recall, live rollout tailing and a self-calibrating track record. |
| Use of Hindsight memory | 25% | Memory is the product. Every verdict cites recalled incidents, observations and mental models consolidate patterns, and the demo shows a clear before and after. |
| Technical implementation | 20% | Small, well-bounded components (Gate, Tail, Learner), typed verdicts, resilient LLM calls, secret redaction and explicit cold-start handling. |
| User experience | 15% | A one-glance verdict card where engineers already look (CI), with the "why" and the "what to do". The story lands in 60 seconds. |
| Real-world impact | 10% | Prevents repeat outages for any team that ships often, and is adoptable as a single pipeline step. |

## Roadmap

**Hackathon MVP**

- Gate: pre-deploy verdict with cited precedent and safeguards
- Tail: live rollout watcher that recognises known failure signatures
- Learn: outcome labelling and post-mortem ingestion into Hindsight
- Demo dashboard seeded with realistic synthetic history (deploys, incidents, error logs)

**After the hackathon**

- Verdicts and approvals in Slack or Teams
- Incident-tool ingestion (PagerDuty, Opsgenie, Jira)
- Per-service release playbooks published automatically from mental models
- Org-level patterns across team banks, with strict isolation
- A calibration dashboard showing the verdict hit rate over time

## Resources

- Hindsight: [documentation](https://hindsight.ai/oss) · [retain](https://hindsight.ai/oss/developer/retain) · [recall](https://hindsight.ai/oss/developer/retrieval) · [reflect](https://hindsight.ai/oss/developer/reflect) · [observations](https://hindsight.ai/oss/developer/observations) · [mental models](https://hindsight.ai/oss/developer/mental-models) · [GitHub](https://github.com/vectorize-io/hindsight) · [Cloud](https://ui.hindsight.ai) · [paper](https://arxiv.org/abs/2512.12818)
- [Band AI](https://www.band.ai) · [Groq](https://groq.com/)

---

Built for **Hack with Hyderabad 4.0** by [@snowjug](https://github.com/snowjug).
