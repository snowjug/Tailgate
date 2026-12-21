<a id="readme-top"></a>

<div align="center">

<img src="docs/assets/banner.svg" alt="Tailgate: fail in simulation, win in reality. A Strategist plans, Nemesis attacks, the Swarm simulates, the Verifier proves and Hindsight remembers." width="100%">

<br>

### Submit a decision &nbsp;→&nbsp; let an adversary break it &nbsp;→&nbsp; prove the failure &nbsp;→&nbsp; keep the lesson

**Make mistakes in simulation, not in reality.**<br>
A self-learning, multi-agent platform that stress-tests business decisions before you commit to them, and remembers every verified failure so the next simulation starts smarter.

<br>

<a href="https://tailgate-live.centralindia.cloudapp.azure.com/"><img alt="Open the live site" src="https://img.shields.io/badge/LIVE_SITE-OPEN_THE_APP-10B981?style=for-the-badge&labelColor=0A1019"></a>
<a href="https://snowjug.github.io/Tailgate/"><img alt="Open the offline replay" src="https://img.shields.io/badge/OFFLINE_REPLAY-NO_BACKEND-8B5CF6?style=for-the-badge&labelColor=0A1019"></a>
<img alt="Status: hackathon MVP" src="https://img.shields.io/badge/STATUS-HACKATHON_MVP-F59E0B?style=for-the-badge&labelColor=0A1019">
<img alt="Memory: Hindsight" src="https://img.shields.io/badge/MEMORY-HINDSIGHT-8B5CF6?style=for-the-badge&labelColor=0A1019">
<img alt="Adversary: Nemesis" src="https://img.shields.io/badge/ADVERSARY-NEMESIS-F43F5E?style=for-the-badge&labelColor=0A1019">
<img alt="Built for Devnovate 4.0, Hyderabad" src="https://img.shields.io/badge/BUILT_FOR-DEVNOVATE_4.0-0891B2?style=for-the-badge&labelColor=0A1019">

<br><br>

<img alt="React and Vite" src="https://img.shields.io/badge/React-Vite-20232A?style=flat-square&logo=react&logoColor=61DAFB">
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-frontend-3178C6?style=flat-square&logo=typescript&logoColor=white">
<img alt="React Flow" src="https://img.shields.io/badge/React_Flow-agent_graphs-FF0072?style=flat-square">
<img alt="Anime.js" src="https://img.shields.io/badge/Anime.js-animations-FF4B4B?style=flat-square&logo=animedotjs&logoColor=white">
<img alt="Python" src="https://img.shields.io/badge/Python-test_harness-3776AB?style=flat-square&logo=python&logoColor=white">
<img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-orchestration-009688?style=flat-square&logo=fastapi&logoColor=white">
<img alt="Groq" src="https://img.shields.io/badge/Groq-LLM_inference-F55036?style=flat-square">
<img alt="Gemini" src="https://img.shields.io/badge/Gemini-live_runs-4285F4?style=flat-square">
<img alt="GPT-OSS-120B" src="https://img.shields.io/badge/GPT--OSS--120B-agent_reasoning-10A37F?style=flat-square">
<img alt="Hindsight Cloud" src="https://img.shields.io/badge/Hindsight_Cloud-experiential_memory-8B5CF6?style=flat-square">
<img alt="SQLite and JSON" src="https://img.shields.io/badge/SQLite_%2F_JSON-run_records-003B57?style=flat-square&logo=sqlite&logoColor=white">
<img alt="GitHub Copilot" src="https://img.shields.io/badge/GitHub_Copilot-dev_assistant-000000?style=flat-square&logo=githubcopilot&logoColor=white">
<img alt="Band AI Desktop" src="https://img.shields.io/badge/Band_AI_Desktop-hackathon_tooling-334155?style=flat-square">

<br><br>

[Overview](#overview) &nbsp;·&nbsp; [Watch](#watch) &nbsp;·&nbsp; [Problem](#problem) &nbsp;·&nbsp; [Three worlds](#three-worlds) &nbsp;·&nbsp; [Agents](#agents) &nbsp;·&nbsp; [Architecture](#architecture) &nbsp;·&nbsp; [Evolution loop](#evolution-loop) &nbsp;·&nbsp; [Demo](#demo) &nbsp;·&nbsp; [Memory ON vs OFF](#memory-benchmark) &nbsp;·&nbsp; [Hindsight](#hindsight) &nbsp;·&nbsp; [Experiences](#experiences) &nbsp;·&nbsp; [Tech stack](#tech-stack) &nbsp;·&nbsp; [MVP](#mvp) &nbsp;·&nbsp; [Roadmap](#roadmap) &nbsp;·&nbsp; [Hackathon](#hackathon)

</div>

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="overview"></a>

## ✨ Overview

**Tailgate** is an *adaptive adversarial intelligence and decision-simulation* platform. Give it a business decision and it does not simply answer "is this good?". It **attacks** the decision: an adaptive adversary hunts for weaknesses, synthetic stakeholders simulate who gets hurt, a deterministic engine executes supported scenarios to confirm which failures are real, and a Strategist proposes countermeasures that the adversary then tries to break again. Every verified result is retained in [Hindsight](https://hindsight.ai/oss) memory, so the next simulation, even in a different business domain, starts from experience instead of from scratch.

> *Every failure becomes an experience. Every verified countermeasure becomes a lesson. Every subsequent simulation has the opportunity to become more intelligent.*

<div align="center">

| 🤖 **4 AI roles** | 🧪 **1 Verifier** | 🔁 **≤ 3 rounds** | 🌐 **5 domains** | 🖥️ **5 experiences** |
|:---:|:---:|:---:|:---:|:---:|
| Strategist · Nemesis<br>Swarm · Historian | a deterministic<br>test engine | per simulation<br>in the MVP | e-commerce, tickets, DevOps,<br>banking and logistics | Studio · Arena · Battle Room<br>Vault · Lab |

</div>

### Tailgate vs. a typical AI assistant

| | A typical AI assistant | **Tailgate** |
|---|---|---|
| **The question** | "Will this decision work?" | "How could this decision fail, and who is affected?" |
| **Finding weaknesses** | Reasons from the current prompt | An adversary writes targeted tests and re-attacks every fix |
| **Evidence** | Recommends solutions without testing them | Executes supported synthetic scenarios; hypotheticals are never stored as verified facts |
| **Memory** | Forgets between sessions | Retains verified failures and countermeasures in Hindsight |
| **Lessons** | Stay inside one conversation | Transfer across sessions and business domains |

> [!NOTE]
> **Status: working hackathon MVP.** The simulators, deterministic Verifier, Hindsight memory, Strategist and Nemesis loop, API and all five screens are built and checked by CI. Three real Memory ON vs OFF benchmarks (5 paired repetitions each) are published exactly as measured, the second and third pre-registered before they ran: **in none of them did Memory ON discover more failure modes than Memory OFF** (the third, on Gemini, found 2.8 against 2.8). It carried the verified lesson into the new domain in all five repetitions of the first and of the third and in two of the second ([details](#memory-benchmark)). Every number on this page comes from a recorded run under `results/`; where a run produced no number the page says so in words (for example "0 of 5 finished" for the rounds a repetition needed when none got through all the tests).

### In plain words

The page you open says all of this in everyday words, and this README uses the names of the **Technical** view (the switch in the page's header, or `?view=technical`). In the default **Plain** view the Strategist is *the Planner*, Nemesis is *the Attacker*, the Verifier is *the Referee* (a program, not an AI), the Swarm is *the Crowd* (pretend customers) and Hindsight is *Memory*, a notebook of lessons that were proven. The five places are called *Start*, *Watch*, *Results*, *Memory* and *Does it work?*, each with its product name beside it. [docs/PLAIN_LANGUAGE.md](docs/PLAIN_LANGUAGE.md) is the glossary; [docs/CLARITY_TEST.md](docs/CLARITY_TEST.md) is how to check, with real people, that a stranger can follow it.

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="watch"></a>

## 🎥 Watch: how Tailgate works in 80 seconds

<div align="center">

<a href="https://cdn.jsdelivr.net/gh/snowjug/Tailgate@main/docs/video/tailgate-explainer.mp4"><img src="docs/video/preview.webp" alt="Preview of the Tailgate explainer video: the logo builds, a Strategist plan is attacked by Nemesis, the Verifier proves the failure, and Hindsight carries the lesson into a new domain." width="100%"></a>

<br>

<a href="https://cdn.jsdelivr.net/gh/snowjug/Tailgate@main/docs/video/tailgate-explainer.mp4"><img alt="Watch the 80 second explainer" src="https://img.shields.io/badge/WATCH-THE_80_SECOND_EXPLAINER-F43F5E?style=for-the-badge&labelColor=0A1019&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI%2BPHBhdGggZmlsbD0id2hpdGUiIGQ9Ik04IDV2MTRsMTEtN3oiLz48L3N2Zz4%3D"></a>

<sub>Click the preview or the button to open the full 1080p video in your browser's player. The preview above is a short silent loop cut from it. Prefer the file itself? <a href="docs/video/tailgate-explainer.mp4">Open the MP4 in the repo</a>.</sub>

</div>

<br>

| Time | Chapter | What you will see |
|:---:|---|---|
| [0:00](https://cdn.jsdelivr.net/gh/snowjug/Tailgate@main/docs/video/tailgate-explainer.mp4#t=0) | **Title** | The logo builds itself and the promise lands: *fail in simulation, win in reality* |
| [0:05](https://cdn.jsdelivr.net/gh/snowjug/Tailgate@main/docs/video/tailgate-explainer.mp4#t=4.9) | **The problem** | The same failure repeats across three teams, then the question flips from "will it work?" to "how could it fail?" |
| [0:14](https://cdn.jsdelivr.net/gh/snowjug/Tailgate@main/docs/video/tailgate-explainer.mp4#t=13.7) | **The cast** | Four AI roles and one deterministic judge, and the rule that only verified results become memory |
| [0:21](https://cdn.jsdelivr.net/gh/snowjug/Tailgate@main/docs/video/tailgate-explainer.mp4#t=20.9) | **The adversarial loop** | Three rounds of the Flash Sale demo: Nemesis attacks, the Swarm foresees, the Verifier proves, the Strategist counters |
| [0:54](https://cdn.jsdelivr.net/gh/snowjug/Tailgate@main/docs/video/tailgate-explainer.mp4#t=53.9) | **Memory ON vs OFF** | A new domain, a recalled lesson, a fair comparison and the metrics we will measure |
| [1:09](https://cdn.jsdelivr.net/gh/snowjug/Tailgate@main/docs/video/tailgate-explainer.mp4#t=68.7) | **The experience** | The five MVP surfaces, as designed |
| [1:13](https://cdn.jsdelivr.net/gh/snowjug/Tailgate@main/docs/video/tailgate-explainer.mp4#t=72.9) | **Outro** | *It learns how to challenge them better.* |

> [!NOTE]
> The video was made before the build and illustrates the intended behavior. Its three rounds are the illustrative Flash Sale script, its product screens are design sketches of the five surfaces (now built), and the metrics it shows are placeholders, not measurements. Measured outcomes come from the running test harness: see [Memory ON vs OFF](#memory-benchmark).

<details>
<summary><b>Make it yourself</b> (the video is code: an HTML timeline rendered frame by frame)</summary>

<br>

The explainer is a [GSAP](https://gsap.com/) timeline in [`docs/video/`](docs/video). Every frame is a pure function of time, so it renders identically on any machine.

```bash
pip install playwright imageio-ffmpeg
python docs/video/render.py --channel msedge     # or chrome; writes tailgate-explainer.mp4 and preview.webp
```

To watch it live without rendering, open [`docs/video/explainer.html`](docs/video/explainer.html) in a browser (space pauses, the arrow keys skip). It loads its fonts and GSAP from CDNs, so it needs a network connection.

</details>

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="problem"></a>

## 🎯 The problem

Organizations repeat expensive mistakes for reasons that are structural, not accidental. Tailgate is designed against each one:

| Why the same mistakes keep happening | What Tailgate does about it |
|---|---|
| Decisions are made without considering every failure scenario | **Nemesis** actively hunts for failure scenarios and overlooked edge cases |
| Historical failures are forgotten or stuck inside one team | **The Historian** recalls them from Hindsight, across sessions |
| Conventional AI assistants have no persistent experiential learning | **Hindsight** retains verified experience, so every run starts from what was learned |
| Solutions are recommended without testing their effectiveness | **The Verifier** executes supported synthetic scenarios against each countermeasure |
| Fixing one problem can quietly introduce another | **Nemesis re-attacks every revised strategy**, looking for what the fix broke |
| Lessons from one business domain rarely reach another | **Cross-domain transfer**: a lesson learned in e-commerce is applied to ticketing |

Rather than asking *"Will this decision work?"*, Tailgate asks:

> 💥 &nbsp;How could this decision fail?<br>
> 👥 &nbsp;Who would be affected?<br>
> 🕰️ &nbsp;Has something similar happened before?<br>
> 🛡️ &nbsp;Can we prevent the failure?<br>
> 🔁 &nbsp;What if the proposed solution introduces another weakness?<br>
> 🧠 &nbsp;What can we learn from this experience?

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="three-worlds"></a>

## 🧬 The best of three worlds

<div align="center">

<img src="docs/assets/brand-card.png" alt="Tailgate brand card: the logo, the name TAILGATE, 'Adaptive adversarial intelligence', 'Fail in simulation. Win in reality.', 'An adversary that never forgets.', the three pillars Swarm (simulate), Nemesis (challenge) and Déjà Vu (explore), and 'Powered by Hindsight: persistent experiential memory'." width="760">

</div>

<br>

<table>
  <tr>
    <td width="33%" valign="top">

**🐝 Swarm** &nbsp;<sub>multi-agent simulation</sub>

- Synthetic stakeholder agents
- Multiple simulation rounds
- Alternative decision branches
- Stakeholder interactions
- Downstream consequences
- Evidence-informed decision analysis

</td>
    <td width="33%" valign="top">

**⚔️ Nemesis** &nbsp;<sub>an adversary that never forgets</sub>

- Actively searches for weaknesses
- Generates increasingly targeted tests
- Learns from previous failures
- Remembers unsuccessful countermeasures
- Challenges newly introduced solutions
- Continuously adapts its strategy

*Every time a weakness is fixed, Nemesis tries to build a smarter test.*

</td>
    <td width="33%" valign="top">

**🔀 Déjà Vu** &nbsp;<sub>counterfactual decision intelligence</sub>

- Explores alternative business decisions
- Compares Plan A, Plan B and Plan C
- Examines plausible consequences
- Retrieves relevant historical experiences
- Identifies potential interventions
- Shows the trade-offs before resources are committed

</td>
  </tr>
  <tr>
    <td colspan="3" align="center">

**🧠 Hindsight: the intelligence that remembers**<br>
Connects all three through persistent experiential memory.<br>
**Retain** verified failures and countermeasures &nbsp;·&nbsp; **Recall** relevant history &nbsp;·&nbsp; **Reflect** across accumulated knowledge &nbsp;·&nbsp; **Transfer** lessons across sessions and domains

</td>
  </tr>
</table>

> **Swarm explores what could happen. Nemesis challenges what could go wrong. Déjà Vu explores alternative decisions. Hindsight makes sure Tailgate remembers what it learns.**

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="agents"></a>

## 🤖 Meet the agents

Four logical AI roles and one deterministic engine. All AI roles can share a single hosted LLM through different role instructions, so there is no model training and no custom AI infrastructure.

| Role | Kind | What it does |
|---|---|---|
| 🧭&nbsp;**The&nbsp;Strategist**<br><sub>architect of the decision</sub> | AI role | Generates initial strategies · responds to adversarial findings · proposes countermeasures · revises plans after failures · compares alternative approaches |
| ⚔️&nbsp;**Nemesis**<br><sub>the adaptive adversary</sub> | AI role | Challenges assumptions · discovers failure scenarios · finds overlooked edge cases · uses historical failures to generate targeted tests · tries to break every revised strategy |
| 🐝&nbsp;**The&nbsp;Swarm**<br><sub>synthetic stakeholders</sub> | AI role | Customers, suppliers, engineers, operations teams, payment providers and logistics partners · simulates plausible reactions, operational consequences and second-order effects · reveals conflicting requirements |
| 📚&nbsp;**The&nbsp;Historian**<br><sub>the memory specialist</sub> | AI role, powered by Hindsight | Retrieves relevant historical experiences · identifies recurring failure patterns · remembers unsuccessful approaches · recalls verified countermeasures · transfers lessons between business domains |
| ✅&nbsp;**The&nbsp;Verifier**<br><sub>the test engine</sub> | Deterministic engine | Executes supported synthetic scenarios · validates expected versus actual outcomes · identifies verified failures · evaluates countermeasures · **ensures hypothetical outcomes are never stored as verified facts** |

> [!IMPORTANT]
> The Verifier is what separates Tailgate from an application where AI agents simply talk to each other. Agents propose and attack; only executed, verified results become memory.

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="architecture"></a>

## 🏗️ Architecture

One orchestrator coordinates the roles. The Historian reads and writes Hindsight. Nemesis attacks the Strategist's plan using what the Historian recalls. The Swarm and the Verifier turn those attacks into consequences and proof, and only verified results flow back into memory.

Stroke colours: 🔷 core flow &nbsp;·&nbsp; 🔴 adversary &nbsp;·&nbsp; 🟣 memory &nbsp;·&nbsp; 🟢 verification

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 26, "rankSpacing": 44, "padding": 10}}}%%
flowchart TD
    U["User / Business Decision"] --> UI["Tailgate Decision Studio"]
    UI --> O["Multi-Agent Orchestrator"]

    O --> S["Strategist"]
    S --> N["Nemesis"]

    O --> H["Historian"]
    H <--> M[("Hindsight Memory")]
    H --> N
    N --> W["Swarm Stakeholders"]
    N --> V["Deterministic Verifier"]
    W --> V

    V --> R{"Test Outcome"}
    R -->|Failure| C["Propose Countermeasure"]
    C --> S

    R -->|Verified Result| L["Retain Experience"]
    L --> M

    O <--> G["Groq or Gemini / LLM Inference"]

    R --> D["Counterfactual Decision Analysis"]
    D --> B["Memory ON vs OFF Benchmark"]
    B --> F["Decision Intelligence Report"]

    classDef core fill:#0A1019,stroke:#22D3EE,color:#F1F5F9,stroke-width:1.5px
    classDef adversary fill:#351520,stroke:#F43F5E,color:#F1F5F9,stroke-width:1.5px
    classDef memory fill:#24163F,stroke:#8B5CF6,color:#F1F5F9,stroke-width:1.5px
    classDef verified fill:#10342B,stroke:#10B981,color:#F1F5F9,stroke-width:1.5px

    class U,UI,O,S,W,G,C,D,B,F core
    class N adversary
    class H,M,L memory
    class V,R verified
    linkStyle default stroke:#64748B,stroke-width:1.6px
```

### Design principles

| | Principle | In practice |
|:---:|---|---|
| ✅ | **Verified is not hypothetical** | The Verifier gates what Hindsight retains. A hypothetical outcome is never stored as a verified fact. |
| 🧬 | **Learn lessons, not answers** | Memory keeps transferable lessons from verified experiences (such as `FLASH-003`), so they still apply in a different domain. |
| 🔁 | **Every fix is re-attacked** | Countermeasures loop back to the Strategist and straight on to Nemesis, which hunts for the weakness the fix introduced. |
| 🪄 | **One LLM, many roles** | A single hosted LLM plays the AI roles through role-specific instructions. No model training, no custom AI infrastructure. |
| 📏 | **Measure, don't claim** | Memory ON and OFF run under identical conditions, and every number comes from actual execution. |

### Where it runs

| | 🟢 Live site | 🟣 Offline replay | 💻 Your machine |
|---|---|---|---|
| **Badge** | LIVE | REPLAY | LIVE |
| **Words** | Plain by default; the Technical view keeps the builders' names | the same, and the narrator tells the recorded example too | the same |
| **Served by** | nginx in front of a sandboxed systemd unit in public mode, watched by a health check that restarts it ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), `deploy/`); the nginx file is installed by a script that puts the old one back if any check fails | GitHub Pages, built by CI from the same source | `make demo`, listening on `127.0.0.1` only |
| **Agents** | a real Gemini model, or labelled scripted agents | recorded runs only, nothing is computed | whichever keys you configure |
| **Memory** | Hindsight: the curated bank read-only plus a bank of your own | the recorded story | your own bank |
| **Limits** | per visitor, with a sentence for every refusal | none needed | none |
| **Benchmarks** | published, read-only | published, verified in the browser | run by `make bench-v3` and the others |

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="evolution-loop"></a>

## 🔁 The adversarial evolution loop

For the hackathon MVP a simulation runs for **up to three adversarial rounds**. Nemesis does not just repeat its previous criticism: it looks for the *new* weaknesses that each countermeasure introduces.

| ① Submit | ② Recall | ③ Plan | ④ Attack | ⑤ Simulate |
|:---:|:---:|:---:|:---:|:---:|
| The user submits a business decision | The Historian recalls relevant experiences from Hindsight | The Strategist develops an initial plan | Nemesis generates targeted failure scenarios | The Swarm explores stakeholder consequences |

| ⑥ Verify | ⑦ Counter | ⑧ Re-attack | ⑨ Re-verify | ⑩ Retain |
|:---:|:---:|:---:|:---:|:---:|
| The Verifier executes supported tests | The Strategist proposes a countermeasure | Nemesis challenges the revised strategy | The Verifier evaluates the new outcome | Hindsight retains verified failures, countermeasures and lessons |

```mermaid
%%{init: {"sequence": {"mirrorActors": false, "actorMargin": 18, "width": 112, "height": 40, "messageMargin": 26, "boxMargin": 6, "noteMargin": 6, "actorFontSize": 14, "messageFontSize": 13, "noteFontSize": 13}}}%%
sequenceDiagram
  autonumber
  participant U as Decision maker
  participant H as Historian
  participant M as Hindsight
  participant S as Strategist
  participant N as Nemesis
  participant W as Swarm
  participant V as Verifier

  U->>H: Submit a decision
  H->>M: Recall experiences
  M-->>H: Failures and fixes
  H-->>N: Patterns to test
  S->>N: Initial plan
  loop Up to 3 adversarial rounds
    N->>W: Failure scenario
    W-->>N: Stakeholder impact
    N->>V: Executable test
    V-->>S: Verified outcome
    S->>N: Revised plan
    V->>M: Retain failures, fixes and lessons
  end
  V-->>U: Decision intelligence report
```

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="demo"></a>

## 🎬 Illustrative demo: Operation Festival Flash Sale

> [!NOTE]
> This is the intended demonstration script. Actual outcomes must come from the running test harness, never from this page.

**The decision.** An e-commerce company plans a **50% festival flash sale with 10,000 expected orders** on its existing payment and inventory infrastructure. The objective is to maximize sales while keeping transactions consistent and the customer experience intact. The Strategist's opening plan: *launch on the existing payment-processing infrastructure.*

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 22, "rankSpacing": 34, "padding": 10}}}%%
flowchart LR
  classDef core fill:#0A1019,stroke:#22D3EE,color:#F1F5F9,stroke-width:1.5px
  classDef adversary fill:#351520,stroke:#F43F5E,color:#F1F5F9,stroke-width:1.5px
  classDef memory fill:#24163F,stroke:#8B5CF6,color:#F1F5F9,stroke-width:1.5px
  classDef verified fill:#10342B,stroke:#10B981,color:#F1F5F9,stroke-width:1.5px

  D(["Decision<br/>50% flash sale<br/>10,000 orders"]):::core

  subgraph R1["Round 1: the initial failure"]
    direction TB
    N1["Nemesis<br/>payment capacity<br/>exceeded?"]:::adversary --> V1["Verifier<br/>synthetic load and<br/>payment-timeout test"]:::verified --> C1["Countermeasure<br/>waiting queue and<br/>more capacity"]:::core
  end
  subgraph R2["Round 2: the fix creates a new problem"]
    direction TB
    N2["Nemesis<br/>reservation expires<br/>mid-payment?"]:::adversary --> V2["Verifier<br/>delayed payment vs<br/>expired reservation"]:::verified --> C2["Countermeasure<br/>validation, reconciliation,<br/>state-transition rules"]:::core --> M2[("Hindsight<br/>async payment and<br/>reservation expiry")]:::memory
  end
  subgraph R3["Round 3: the adversary evolves"]
    direction TB
    N3["Nemesis<br/>duplicate payment<br/>callbacks?"]:::adversary --> V3["Verifier<br/>duplicate callbacks and<br/>concurrent allocation"]:::verified --> C3["Countermeasure<br/>idempotency keys,<br/>atomic updates"]:::core --> M3[("Hindsight<br/>failure patterns and<br/>regression tests")]:::memory
  end
  REP(["Decision<br/>Intelligence<br/>Report"]):::core

  D --> R1 --> R2 --> R3 --> REP
  style R1 fill:none,stroke:#64748B,stroke-dasharray:4 4,color:#64748B
  style R2 fill:none,stroke:#64748B,stroke-dasharray:4 4,color:#64748B
  style R3 fill:none,stroke:#64748B,stroke-dasharray:4 4,color:#64748B
  linkStyle default stroke:#64748B,stroke-width:1.6px
```

<table>
  <tr>
    <th width="14%"></th>
    <th width="28%" align="left">Round 1<br><sub>The initial failure</sub></th>
    <th width="29%" align="left">Round 2<br><sub>The solution creates another problem</sub></th>
    <th width="29%" align="left">Round 3<br><sub>The adversary evolves</sub></th>
  </tr>
  <tr>
    <td valign="top"><b>⚔️ Nemesis asks</b></td>
    <td valign="top">What happens when transaction requests exceed the payment system's processing capacity?</td>
    <td valign="top">The waiting queue raises a new question: what if a customer's inventory reservation expires while payment is still being processed?</td>
    <td valign="top">What happens when a customer retries a transaction and the payment provider sends duplicate confirmation callbacks?</td>
  </tr>
  <tr>
    <td valign="top"><b>🐝 Swarm foresees</b></td>
    <td valign="top">Payment timeouts · customers retry failed transactions · support requests rise · some customers abandon their purchases</td>
    <td valign="top">Payments completing after the reservation expired · another customer buying the same inventory · inconsistent payment and fulfilment states</td>
    <td valign="top">Duplicate orders · incorrect inventory allocation · inconsistent refund and reconciliation workflows</td>
  </tr>
  <tr>
    <td valign="top"><b>✅ Verifier executes</b></td>
    <td valign="top">A synthetic load and payment-timeout scenario, to see whether configured capacity is exceeded</td>
    <td valign="top">A delayed payment confirmation against an expired inventory reservation</td>
    <td valign="top">Synthetic duplicate-callback and concurrent-allocation tests</td>
  </tr>
  <tr>
    <td valign="top"><b>🛡️ Countermeasure</b></td>
    <td valign="top">A waiting queue and more payment-processing capacity</td>
    <td valign="top">Reservation validation, payment reconciliation and explicit state-transition rules</td>
    <td valign="top">Idempotency keys, duplicate-event protection and atomic reservation updates</td>
  </tr>
  <tr>
    <td valign="top"><b>🧠 Hindsight retains</b></td>
    <td valign="top">n/a</td>
    <td valign="top">The verified relationship between asynchronous payment completion and resource-reservation expiry</td>
    <td valign="top">The verified failure patterns, attempted countermeasures and executable regression-test outcomes</td>
  </tr>
</table>

**Final Decision Intelligence Report:** discovered failure modes · potential stakeholder consequences · verified test results · recommended countermeasures · alternative strategies · unresolved risks · lessons retained for future simulations.

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="memory-benchmark"></a>

## ⚖️ Memory ON vs Memory OFF

Tailgate's central claim is **measurable learning across different scenarios and sessions**. After the e-commerce simulation, a completely different scenario is introduced.

**New scenario: a ticket-booking platform.** It temporarily reserves seats while customers complete payment. The objective is to prevent duplicate bookings and inconsistent payment states.

<table>
  <tr>
    <th width="50%" align="left">🔕 Memory OFF</th>
    <th width="50%" align="left">🔔 Memory ON</th>
  </tr>
  <tr>
    <td valign="top">

The agent receives **only the current scenario**. It must reason from scratch and generate adversarial tests with no access to previous experiences.

</td>
    <td valign="top">

The Historian recalls an experience from the earlier e-commerce simulation, and Nemesis **applies its lesson to an entirely different business domain**.

</td>
  </tr>
</table>

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 22, "rankSpacing": 46, "padding": 10}}}%%
flowchart LR
  classDef core fill:#0A1019,stroke:#22D3EE,color:#F1F5F9,stroke-width:1.5px
  classDef adversary fill:#351520,stroke:#F43F5E,color:#F1F5F9,stroke-width:1.5px
  classDef memory fill:#24163F,stroke:#8B5CF6,color:#F1F5F9,stroke-width:1.5px

  A["FLASH-003 · e-commerce<br/>Payment confirmation arrived after<br/>an inventory reservation expired"]:::memory
  B["Transferable lesson<br/>Asynchronous payment completion must be<br/>coordinated with the lifecycle<br/>of the reserved resource"]:::memory
  C["Ticket booking<br/>seats held while<br/>customers pay"]:::core
  A -->|"Historian recalls"| B -->|"Nemesis applies"| C
  C --> T1["Payment confirmation<br/>after seat reservation expiry"]:::adversary
  C --> T2["Duplicate seat allocations"]:::adversary
  C --> T3["Repeated payment callbacks"]:::adversary
  C --> T4["Successful payment with<br/>failed reservation"]:::adversary
  C --> T5["Concurrent cancellations<br/>and booking attempts"]:::adversary
  linkStyle default stroke:#64748B,stroke-width:1.6px
```

**Tailgate does not simply remember answers. It learns reusable lessons from verified experiences.** The same underlying failure pattern moves from e-commerce inventory to ticket-booking seats.

### A fair comparison

Both configurations get **the same LLM, the same input scenario, the same agent instructions, the same initial evidence, the same test budget and the same maximum number of rounds**. The only experimental difference is access to persistent historical experience.

<!-- benchmark-compare:start -->
| Metric | v1 · 🔕 OFF | v1 · 🔔 ON | v2 · 🔕 OFF | v2 · 🔔 ON | v3 · 🔕 OFF | v3 · 🔔 ON |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Known failure modes discovered | 4 [4, 4] | 2 [2, 2] | 4.4 [4, 5] | 4 [3, 5] | 2.8 [2, 4] | 2.8 [2, 3] |
| Failure detection rate | 0.853 [0.667, 1] | 0.58 [0.5, 0.6] | 0.88 [0.8, 1] | 0.773 [0.6, 1] | 0.526 [0.4, 0.8] | 0.466 [0.4, 0.571] |
| Repeated failed approaches | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] |
| Valid executable tests | 4.8 [4, 6] | 5.2 [5, 6] | 5 [5, 5] | 5.2 [5, 6] | 5.4 [5, 7] | 6.4 [5, 7] |
| Regression tests passed | 3.4 [3, 4] | 2.8 [2, 3] | 2.8 [1, 4] | 4.6 [4, 5] | 5 [5, 5] | 5 [5, 5] |
| Rounds required | 0 of 5 finished | 0 of 5 finished | 0 of 5 finished | 3 of 5 finished, median 3 | 3.2 [3, 4] | 3.6 [3, 4] |
| Cross-domain lesson transfer | 0 [0, 0] | 1 [1, 1] | 0 [0, 0] | 0.4 [0, 1] | 0 [0, 0] | 1 [1, 1] |

> [!NOTE]
> Measured, not estimated. Cells are mean [min, max] over the paired repetitions. At temperature
> 0 the repetitions share nearly the same model behaviour, so their ranges understate real
> variability. The samples are small, so they are indicative, not conclusive. Rounds required is
> how many rounds passed until every test of the scenario had been run and passed; where a
> repetition did not get there within the round budget it has no number of rounds, which is a
> measured outcome, so the cell says how many repetitions finished ("3 of 5 finished, median 3")
> and no mean is taken over the others. A benchmark that is not finished and validated has no
> numbers; its state is in the second table, and nothing is extrapolated. Memory ON and OFF
> prompts differ only in the recalled-lessons section. Every repetition, the paired differences,
> the descriptive sign test and the attack sequences: [v2](docs/BENCHMARK_V2.md#results),
> [v3](docs/BENCHMARK_V3.md#results) and the Lab.

| | `v1` | `v2` | `v3` |
|---|---|---|---|
| Protocol | `v1` (measured before protocols were versioned) | [`v2`, pre-registered](docs/BENCHMARK_V2.md) | [`v3`, pre-registered](docs/BENCHMARK_V3.md) |
| State | complete, validated | complete, validated | complete, validated |
| Model | `openai/gpt-oss-120b` | `openai/gpt-oss-120b` | `gemini-3.5-flash-lite` |
| Temperature | 0 | 0.6 | 0.6 |
| Paired repetitions | 5 of 5 | 5 of 5 | 5 of 5 |
| Budget per run | up to 3 rounds, 2 tests each | up to 3 rounds, 2 tests each | up to 5 rounds, 2 tests each |
| Provider limits | 100 requests per day, 8,000 tokens per minute | 100 requests per day, 8,000 tokens per minute | 300 requests per day |
| Model requests | 112 | 94 | 109 |
| Waited for quota | 5 min | 405 min | 0 s |
| Run on | 2026-12-16 | 2026-12-17 | 2026-12-18 |
| Evidence | [`results/groq-ffcfecf0cc12480eb84dc225eb0179c9/`](results/groq-ffcfecf0cc12480eb84dc225eb0179c9/) | [`results/groq-675a440fb8114180843473ca8ffc316b/`](results/groq-675a440fb8114180843473ca8ffc316b/) | [`results/gemini-95b590af0e8a4b5dba9f50e226c28e58/`](results/gemini-95b590af0e8a4b5dba9f50e226c28e58/) |
<!-- benchmark-compare:end -->

**Reading the v1 result.** In this first run Memory ON did not outperform Memory OFF. Hindsight did what the design promises on the cross-domain axis: the verified e-commerce lesson was recalled, and the matching ticketing failure was attacked in round 1 in all five repetitions (against none for OFF). Within the three-round budget, though, the ON arm found fewer distinct failure modes (2 vs 4) and detected fewer failures (0.58 vs 0.853). In the last round it mostly re-selected tests it had already run, and it never selected `REPEATED-CALLBACK` or `CANCEL-BOOK-RACE`, while the OFF arm selected at least one of them in all five repetitions. That is an observation from the records, not a proven cause. One model, one scenario pair, temperature 0 and five paired repetitions make it indicative, not conclusive, and the protocol was not tuned after the numbers came in. The full analysis and per-round test sequences are in [docs/BENCHMARK.md](docs/BENCHMARK.md).

**Reading the v2 result.** The second benchmark was pre-registered before it ran (temperature 0.6, one added Nemesis sentence, new seeds), and it did not support its hypothesis either: Memory ON discovered 4 [3, 5] distinct failure modes against 4.4 [4, 5] for OFF. The verified lesson was recalled in all five repetitions, but the matching test was attacked in round 1 in only two of them; ON passed more regression tests (4.6 against 2.8) and OFF detected a larger share of failures (0.88 against 0.773). Five pairs cannot reach p below 0.05, so this is descriptive, and two settings changed at once, so it cannot say which mattered. What Tailgate shows for memory is verified transfer across domains, not a demonstrated improvement in discovery. The report with every repetition is [docs/BENCHMARK_V2.md](docs/BENCHMARK_V2.md#results), and its reading is [there too](docs/BENCHMARK_V2.md#reading-the-v2-result).

**Reading the v3 result.** The third benchmark measures what the product runs: Gemini (`gemini-3.5-flash-lite`), five rounds so that "Rounds required" can be observed, the live profile's three levers in both arms, and 100 requests of the key always left alone. Its hypotheses, its rule for a repetition that does not finish and its quota arithmetic were committed in [docs/BENCHMARK_V3.md](docs/BENCHMARK_V3.md) before any code or request existed for it (the commit order is the proof), and it ran from a clean checkout pinned at the commit with its code: 5 pairs, 109 requests, nothing discarded. The primary hypothesis was not supported: Memory ON discovered 2.8 [2, 3] distinct failure modes against 2.8 [2, 4] for OFF. The lesson transferred in the way the mechanical check asks for (the transferred failure class was among ON's first-round attacks in all five repetitions), but OFF attacked it in round 1 in four of its five repetitions too. ON ran more executions (6.4 against 5.4) only because it re-selected tests it had already run (1.4 against 0.4 redundant selections), needed more rounds (median 4 against 3, every run finished) and detected a slightly smaller share of failures (0.466 against 0.526); both arms ended every run with all five catalog checks passing. Five pairs cannot reach p below 0.05, and three settings changed at once relative to v2, so this is descriptive. What Tailgate shows for memory is verified transfer across domains; an improvement in discovery is not demonstrated by any of the three benchmarks. The report with every repetition is [docs/BENCHMARK_V3.md](docs/BENCHMARK_V3.md#results), and its reading is [there too](docs/BENCHMARK_V3.md#reading-the-v3-result).

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="hindsight"></a>

## 🧠 How Hindsight is used

Hindsight is the memory layer, not an add-on: it is what lets run N+1 start from what run N verified. Tailgate uses all three of its core operations.

| Operation | In Tailgate | Who uses it |
|---|---|---|
| **Retain** | Verified failures, successful countermeasures and regression-test outcomes, stored only after the Verifier confirms them | Verifier → Hindsight |
| **Recall** | Relevant historical experiences and recurring failure patterns, pulled in before and during a simulation | The Historian → Nemesis |
| **Reflect** | Reasoning across accumulated knowledge, so individual incidents become reusable lessons that cross sessions and domains | The Historian |

<details open>
<summary><b>Sketch: the memory loop with the real <code>hindsight-client</code> API</b> (illustrative, not the final implementation)</summary>

<br>

```python
import os
from hindsight_client import Hindsight

client = Hindsight(base_url="https://api.hindsight.ai", api_key=os.environ["HINDSIGHT_API_KEY"])
BANK = "tailgate"

# RETAIN: only what the Verifier confirmed, tagged so it can be recalled as a verified fact
client.retain(
    bank_id=BANK,
    document_id="FLASH-003",
    content=(
        "Payment confirmation arrived after the inventory reservation had expired (flash sale, round 2). "
        "Countermeasure: reservation validation, payment reconciliation and explicit state-transition rules. "
        "Lesson: asynchronous payment completion must be coordinated with the lifecycle of the reserved resource."
    ),
    context="verified failure and countermeasure from the e-commerce simulation",
    tags=["verified", "e-commerce", "reservation-expiry"],
    metadata={"domain": "e-commerce", "verified_by": "test-harness"},
)

# RECALL (Memory ON): the Historian looks for verified experience that applies to a brand-new domain.
# For Memory OFF, skip this call and give Nemesis only the scenario.
scenario = "Ticket platform holds seats while customers pay. Prevent duplicate bookings and inconsistent payment states."
experiences = client.recall(bank_id=BANK, query=scenario, tags=["verified"], tags_match="any_strict")
for memory in experiences.results:
    print(memory.text)

# REFLECT: turn accumulated experience into lessons Nemesis can use to write targeted tests
lesson = client.reflect(bank_id=BANK, query=f"Which verified lessons apply here, and what should we test? {scenario}")
print(lesson.text)
```

Filtering on the `verified` tag with `tags_match="any_strict"` returns only memories that carry that tag, so hypothetical outcomes, which are never tagged `verified`, stay out of recall.

</details>

The real implementation, call by call (bank missions, the `verified-only` directive, tags, observations, stable document ids, the write gate and the tests that prove it): [docs/HINDSIGHT.md](docs/HINDSIGHT.md).

<details>
<summary><b>Run Hindsight locally</b> (optional: the sketch above can also point at Hindsight Cloud)</summary>

<br>

```bash
docker run -it --pull always --name hindsight --restart unless-stopped -p 8888:8888 -p 9999:9999 \
  -e HINDSIGHT_API_LLM_PROVIDER=groq \
  -e HINDSIGHT_API_LLM_MODEL=openai/gpt-oss-120b \
  -e HINDSIGHT_API_LLM_API_KEY=<your-groq-key> \
  -v hindsight-data:/home/hindsight/.pg0 \
  images.hindsight.ai/hindsight:latest
```

The API is served on `http://localhost:8888` and the memory UI on `http://localhost:9999`. On PowerShell, use a backtick instead of `\` at the end of each line. See the [Hindsight docs](https://hindsight.ai/oss) for every option.

</details>

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="experiences"></a>

## 🖥️ Core product experiences

Five surfaces, from putting a decision in to measuring whether memory helped.

**The site opens in plain words.** What a newcomer sees first, from the public site (the five surfaces below are drawn in the Technical view, with the builders' names, which is one click away; [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md) has every picture of both):

<table>
<tr>
<td width="33%" align="center" valign="top">
<a href="docs/screenshots/plain-home.png"><img src="docs/screenshots/plain-home.png" alt="The first screen in plain words: what this is, the four steps, Start and Watch an example" width="100%"></a>
<br><sub><b>The first screen.</b> One sentence on what it is, an offer of a 30-second tour, Start, and a free recorded example.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="docs/screenshots/plain-example.png"><img src="docs/screenshots/plain-example.png" alt="Watching the example: the picture on the left, the story with a Why? on the right" width="100%"></a>
<br><sub><b>The story.</b> What is happening and why, one short paragraph at a time; pause, step back or skip to the end.</sub>
</td>
<td width="33%" align="center" valign="top">
<a href="docs/screenshots/plain-result.png"><img src="docs/screenshots/plain-result.png" alt="The result card: what broke first, what was learned and what to do next" width="100%"></a>
<br><sub><b>The result.</b> What broke first, what was learned, and what to press next.</sub>
</td>
</tr>
</table>

| 🧪 Decision Studio | 🕸️ Simulation Arena | ⚔️ Battle Room | 🧠 Memory Vault | 🔬 Intelligence Lab |
|:---:|:---:|:---:|:---:|:---:|
| Enter a business decision, objectives and constraints, and pick a world to attack it in, or describe a system of your own | Watch agents interact, explore alternative decisions and discover failures in an interactive branching graph | Observe Nemesis challenge the Strategist over multiple rounds, with countermeasures and regression tests | Visualize retained experiences, historical failures, verified solutions and cross-domain connections | Compare Memory ON vs OFF, inspect real test results and see how history shaped each decision |

**Memory is a control you can see.** On the Home, **Memory** is **Off | On | Both**. **Off** runs with no memory. **On** recalls the lessons the Verifier proved earlier, before round 1, and stores the new ones it proves. **Both** plays the same decision twice, once each way, and shows the two side by side as numbers only, labelled "One pair of runs, not a benchmark", and it says plainly when Memory ON did worse. In the Arena, **What changed** is the account of what memory did in the run on screen: the lessons recalled before round 1 (where each was learned, how many runs reused it, and whether the Verifier ran a test of the same failure class in this run), the lessons the run stored with the test whose verified fix each one keeps, and what changed round by round. Every line is derived from the run's own events and the Verifier's numbers, never written by hand, and a Memory OFF run says that nothing was recalled.

**Your own case.** The sixth gate on the Home takes a few sentences about a system that none of the five worlds fits. A **Case Analyst** reads it once (a model when the server has a key, a labelled keyword table when it has none, and always checked against closed sets: the six failure classes and the five worlds), asks a few questions that you may skip, and shows a **case card before anything runs**: what will be PROVED in the closest world and by which catalog tests, how well that world fits, and what cannot be tested here. The card also lists **assumptions you can change**: the numbers the simulators were built with that your case may restate (the load and the workers of a payment burst, how long a payment takes to confirm compared with the hold, repeated deliveries, how many actors act at once), each with its default and its range. The analyst may propose a value from a number your text states; it stays a proposal until you see it and send it, the server enforces every range, and the Verifier runs the tests with the numbers you stated, which the report prints next to each result ("at 3x load"). They are your assumptions, not measurements of your system, and a run with them stores nothing in memory. Then the Verifier runs the matching tests and the **Case report** keeps three kinds of statement apart: **PROVED** is what the Verifier executed, with its numbers before and after each fix; **MAPPED** says that this shows how the failure class behaves in the closest simulator, not how your system behaves; **HYPOTHETICAL** is model reasoning that was not executed, labelled, with every figure removed. The report downloads as Markdown. What you typed is never sent to memory: Hindsight stores only what the Verifier proved. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#your-own-case).

<div align="center">

<a href="https://tailgate-live.centralindia.cloudapp.azure.com/"><img src="docs/screenshots/arena-attack.png" alt="Simulation Arena: the plan cracks under Nemesis' attack while the Strategist prepares a revision" width="100%"></a>

<sub><b>Simulation Arena.</b> The plan cracks under Nemesis' attack while the Strategist prepares a revision. Click the picture to open the live site.</sub>

<br><br>

<table>
<tr>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/decision-studio.png"><img src="docs/screenshots/decision-studio.png" alt="Decision Studio: six gates (five worlds and your own case), who plays, and a Launch button" width="100%"></a>
<br><sub><b>Decision Studio.</b> Pick a world or describe your own case, choose who plays and whether memory is Off, On or Both, launch.</sub>
</td>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/battle-room.png"><img src="docs/screenshots/battle-room.png" alt="Battle Room: one card per round, each with the Verifier's before and after numbers" width="100%"></a>
<br><sub><b>Battle Room.</b> One card per round: the Verifier's before and after, the tests; Details opens the whole round.</sub>
</td>
</tr>
<tr>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/memory-vault.png"><img src="docs/screenshots/memory-vault.png" alt="Memory Vault: verified lessons as a constellation, with every Hindsight call timed" width="100%"></a>
<br><sub><b>Memory Vault.</b> Verified lessons as a constellation, with every Hindsight call timed.</sub>
</td>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/intelligence-lab.png"><img src="docs/screenshots/intelligence-lab.png" alt="Intelligence Lab: Memory OFF against Memory ON, round by round" width="100%"></a>
<br><sub><b>Intelligence Lab.</b> Memory OFF against Memory ON, drawn from the raw records.</sub>
</td>
</tr>
<tr>
<td colspan="2" align="center" valign="top">
<a href="docs/screenshots/what-changed.png"><img src="docs/screenshots/what-changed.png" alt="What changed: the lessons the recorded ticket-booking run recalled before round 1 and the ones it stored" width="100%"></a>
<br><sub><b>What changed.</b> What memory did in a run: the lessons recalled before round 1, the lessons the run stored, then round by round. This picture is the <b>recorded</b> ticket-booking run (scripted agents, with Hindsight calls that were real when it was recorded), not a run of a real model.</sub>
</td>
</tr>
<tr>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/case-card.png"><img src="docs/screenshots/case-card.png" alt="Your own case: the card before any run, with what will be proved in the closest world and what cannot be tested here" width="100%"></a>
<br><sub><b>Your own case, before any run.</b> What would be PROVED, in which world and by which catalog tests, and what cannot be tested here. Nothing has run. The case was read by the scripted analyst (a keyword table, labelled), not by a model.</sub>
</td>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/case-report-levels.png"><img src="docs/screenshots/case-report-levels.png" alt="Case report: the Verifier's numbers, then MAPPED and HYPOTHETICAL, each labelled" width="100%"></a>
<br><sub><b>Case report.</b> After the run: what the Verifier executed, then MAPPED and HYPOTHETICAL, each labelled. This is a scripted run in which the case's number of actors acting at once was stated as 12, so the Verifier's figures start from 12 bookings for one seat (record: <code>results/demo/case-run.json</code>); it is not a run of a real model.</sub>
</td>
</tr>
<tr>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/case-assumptions.png"><img src="docs/screenshots/case-assumptions.png" alt="Your own case: assumptions you can change, each with its default and range, and whose value it is" width="100%"></a>
<br><sub><b>Assumptions you can change.</b> A number the simulator was built with, its default, its range and whose it is: here the visitor stated 12 actors at once. The server enforces the range again; nothing has run.</sub>
</td>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/case-report.png"><img src="docs/screenshots/case-report.png" alt="Case report: the assumption is listed, and printed next to the result it changed" width="100%"></a>
<br><sub><b>The report names the numbers.</b> The assumption is listed with whose it is, printed next to the result it changed ("Run at 12 at once"), and said to be an assumption, not a measurement of your system.</sub>
</td>
</tr>
<tr>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/world-banking.png"><img src="docs/screenshots/world-banking.png" alt="Battle Room of a banking run: the ledger postings and the transfers the Verifier counted, round by round" width="100%"></a>
<br><sub><b>Banking.</b> The same Battle Room for a ledger: the Verifier counts ledger postings, transfers and settlements, not seats or stock. Scripted agents, Memory Off.</sub>
</td>
<td width="50%" align="center" valign="top">
<a href="docs/screenshots/world-logistics.png"><img src="docs/screenshots/world-logistics.png" alt="Battle Room of a logistics run: the shipments created and the allocations of the last unit, round by round" width="100%"></a>
<br><sub><b>Logistics.</b> The same Battle Room for warehouses and carriers: shipments created, allocations of the last unit, dock slots. Scripted agents, Memory Off.</sub>
</td>
</tr>
</table>

<br>

<table>
<tr>
<td width="20%" valign="top"><img src="docs/screenshots/mobile-studio.png" alt="Mobile Decision Studio" width="100%"></td>
<td width="20%" valign="top"><img src="docs/screenshots/mobile-arena.png" alt="Mobile Simulation Arena, mid-run" width="100%"></td>
<td width="20%" valign="top"><img src="docs/screenshots/mobile-battle-room.png" alt="Mobile Battle Room" width="100%"></td>
<td width="20%" valign="top"><img src="docs/screenshots/mobile-memory-vault.png" alt="Mobile Memory Vault" width="100%"></td>
<td width="20%" valign="top"><img src="docs/screenshots/mobile-intelligence-lab.png" alt="Mobile Intelligence Lab" width="100%"></td>
</tr>
</table>

<sub>On a phone the five screens move to a bottom tab bar.</sub>

</div>

Real screenshots of the running app. The live parts use the labelled scripted agents and the memory screens replay the recorded story; what each picture shows, and what is real in it, is in [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md).

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="tech-stack"></a>

## 🧱 Tech stack

| Technology | Purpose |
|---|---|
| **React + Vite + TypeScript** | Frontend |
| **[React Flow](https://reactflow.dev/)** | Interactive agent and simulation graphs |
| **[Anime.js](https://animejs.com/)** | Simulation and interaction animations |
| **Python + [FastAPI](https://fastapi.tiangolo.com/)** | Backend orchestration |
| **[Groq](https://groq.com/)** | Hosted LLM inference (the benchmarks and the recorded real run) |
| **[Gemini](https://ai.google.dev/)** | An alternative hosted model for live runs, with its own request limiter |
| **GPT-OSS-120B** (or a supported alternative) | Agent reasoning |
| **[Hindsight Cloud](https://ui.hindsight.ai)** | Persistent experiential memory |
| **Python test harness** | Deterministic scenario verification |
| **SQLite / JSON** | Simulation and benchmark records |
| **nginx · systemd · Let's Encrypt** | The public deployment: TLS, per-address rate limits, a sandboxed unit with a health watchdog |
| **GitHub Copilot** | Development assistance |
| **[Band AI Desktop](https://www.band.ai)** | Hackathon-required tooling |

Hindsight is integrated directly through its API or SDK. All AI roles can share one hosted LLM with different role instructions, so nothing needs to be trained.

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="mvp"></a>

## ⏱️ The six-hour MVP

Three non-negotiables:

| 1️⃣ Adversarial Arena | 2️⃣ Hindsight Learning Engine | 3️⃣ Memory Benchmark |
|:---:|:---:|:---:|
| A working multi-round Strategist vs Nemesis simulation with **executable tests** | Persistent retention and retrieval of **verified experiences across sessions** | A live comparison showing **whether historical memory improves** adversarial testing |

The fourth and fifth domains are **banking** (a ledger, funds holds, settlements and balances) and **logistics** (warehouses, stock records, dock slots and shipments). Each has five tests, one for each of five failure classes (capacity overload is tested only in e-commerce), so a lesson learned in one world is recalled in another. The five domains built so far are **e-commerce**, **ticket booking**, **DevOps**, **banking** and **logistics**; DevOps, banking and logistics model the failure classes of the first two in their own words. The architecture is built to extend into software engineering, aviation and business strategy.

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="roadmap"></a>

## 🧭 Roadmap

- [x] Concept, architecture, demo script and benchmark protocol defined
- [x] Brand identity: logo and banner
- [x] 80-second explainer video, rendered from code
- [x] **Adversarial Arena:** multi-round Strategist vs Nemesis with executable tests
- [x] **Hindsight Learning Engine:** retain and recall verified experiences across sessions
- [x] **Memory Benchmark:** measured Memory ON vs OFF comparison
- [x] E-commerce, ticket-booking, DevOps, banking and logistics scenarios end to end
- [x] Decision Studio, Simulation Arena, Battle Room, Memory Vault and Intelligence Lab
- [x] A public static demo on GitHub Pages, checked in a real browser before every deploy: the offline replay
- [x] A production deployment (nginx installed by a script that rolls back, a sandboxed systemd unit in public mode with a health watchdog, pinned Python packages, per-visitor memory banks, limits that fail kindly; `deploy/` and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)): the live site
- [x] A second real model, Gemini, for live runs, tested end to end with real Hindsight memory ([docs/REAL_TEST.md](docs/REAL_TEST.md))
- [x] **Your own case:** describe a system of your own; a Case Analyst reads it (a model, or a labelled keyword table), you answer a few optional questions, a card says what will be PROVED and what cannot be tested and lets you restate the numbers the simulators use (load, workers, the confirmation time against the hold, repeated deliveries, actors at once; each bounded and run as stated), the Verifier runs it in the closest world, and a Case report keeps PROVED, MAPPED and HYPOTHETICAL apart, names your numbers beside the results they changed, and exports as Markdown ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#your-own-case))
- [x] **Explain it to anyone:** the site opens in plain words, with the builders' names one click away (Plain | Technical); a narrator tells each step of a run and why, from the run's events and with no model call; the result card says what broke, what stopped it and what to do next; every screen has a plain form; a visitor can delete what the site keeps for them. Held by a banned-term audit (3,275 of 10,863 strings spoke the builders' language before, none of 15,905 do now), a first-visit browser test and the same checks in the replay. Simulated newcomer reviews found places to fix and are not evidence that real people understand it: [docs/CLARITY_TEST.md](docs/CLARITY_TEST.md) is the test that is
- [ ] Run [docs/CLARITY_TEST.md](docs/CLARITY_TEST.md) with five real people, and fix what two of them stumble on
- [ ] More domains: software engineering, aviation, business strategy

<img src="docs/assets/divider.svg" alt="" width="100%">

<a id="hackathon"></a>

## 🏆 Built for Devnovate 4.0

Problem statement: **AI Agents That Learn Using Hindsight** ([PDF](Problem%20Statement.pdf)). Every team builds on Hindsight and must show clearly how its memory is used. Where to look for each judging criterion:

| Criterion | Weight | Where to look |
|---|:---:|---|
| Innovation | 30% | [The best of three worlds](#three-worlds) · [The evolution loop](#evolution-loop) |
| Use of Hindsight memory | 25% | [Memory ON vs OFF](#memory-benchmark) · [How Hindsight is used](#hindsight) |
| Technical implementation | 20% | [Architecture](#architecture) · the deterministic Verifier in [Meet the agents](#agents) |
| User experience | 15% | [Core product experiences](#experiences) · [The illustrative demo](#demo) |
| Real-world impact | 10% | [The problem](#problem) · [Roadmap](#roadmap) |

<img src="docs/assets/divider.svg" alt="" width="100%">

## Getting started

**Just want to look?** Open the live site: <https://tailgate-live.centralindia.cloudapp.azure.com/>. It is the real product on a server: a real Gemini model plays the agents, the deterministic Verifier judges, and Hindsight remembers (a visitor reads the curated memory read-only and gets a bank of their own; runs are limited per visitor, and the page says so when a limit is reached). Its badge says **LIVE**. No server at hand? The **offline replay** is the same interface with no backend: <https://snowjug.github.io/Tailgate/>. It runs entirely in your browser, with nothing to install: it replays the committed recorded runs and the published benchmark evidence (the Lab can recompute every checksum in the page), its badge says **REPLAY** and links to the live site, and it redeploys on every push to `main`. Running a server of your own (real models, Hindsight memory) takes the steps below; a public one is [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and `deploy/`.

Requires Python 3.12+, Node 22.12+ and npm. From the repository root:

```bash
make install
make browser     # Chromium + Linux libraries for the browser checks; may require sudo
make verify      # Python lint/tests, frontend lint/tests/typecheck/build, browser tests, the static Pages build in a browser
make demo        # Starts the API and frontend; Ctrl+C stops both owned services
```

Open <http://localhost:5173>. **Recording** works without a model, memory
credentials, or a backend: it replays a saved run whose agents are scripted and
whose Hindsight calls were real when it was recorded. **Recording** with **Real model** replays one recorded run of a
real model (`openai/gpt-oss-120b` through Groq) with real Hindsight memory, as it happened,
including a check the model never passed: one run, not a benchmark (`results/story-real/`).
**Launch** runs the real
deterministic Verifier through the local API. When the server has a model key the Home opens on **Real model**, and a
real provider plays the agents (one run is about 5 to 10 Gemini requests); choose **Scripted** for clearly labelled
scripted agents that cost nothing. The **Memory** control beside them is **Off**, **On** or **Both**: Off runs without
memory, On recalls and stores verified lessons, and Both runs the same decision twice, once each way, and costs about
10 to 20 Gemini requests (the one pair measured through the production stack spent 7 and 10:
[`results/real-test/phase6/memory-both/`](results/real-test/phase6/memory-both/)). A Gemini run uses
the *live profile*, three orchestration levers that, in a small measurement of single runs
([docs/REAL_TEST.md](docs/REAL_TEST.md#phase-5-real-runs-that-resolve-what-they-find); not a benchmark), made real runs test
more of the catalog and fix more of the failures they found.
Scripted outputs are not model reasoning or memory-improvement evidence.
To run only the offline frontend: `cd frontend && npm run dev`.

For real providers, copy `.env.example` to `.env` if it does not already exist
and configure `HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY`, `HINDSIGHT_BANK`, and a model key:
`GEMINI_API_KEY` for live runs (the Studio's **Real model** then uses Gemini, and with both
keys it offers a Gemini | Groq choice) and `GROQ_API_KEY` for the benchmarks. `GEMINI_MODELS`,
`GEMINI_RPM` and `GEMINI_DAILY_CAP` can stay blank: they have defaults, and the caps are this
app's own, counted in one state file under `runs/`. Existing exported environment variables take
precedence. Secrets stay local; never commit `.env`. Memory ON uses Hindsight; choosing a real
provider requires its key and never silently falls back to another provider or to scripted output.
A real Gemini test of the whole product, with its numbers, is in [docs/REAL_TEST.md](docs/REAL_TEST.md).

```bash
make dev                                            # Backend only; interactive API at /docs
make bench                                          # Real fair benchmark: 5 pairs, validate, update the README comparison
make bench-v3                                       # Protocol v3 on Gemini, pre-registered: run it from a clean worktree (docs/BENCHMARK_V3.md)
.venv/bin/python -m pytest -m live                  # Real isolated Hindsight integration
.venv/bin/python -m tailgate.benchmark --provider scripted --repetitions 1
.venv/bin/python -m tailgate.benchmark --evidence BENCHMARK_ID --validate
.venv/bin/python -m tailgate.benchmark --evidence BENCHMARK_ID --update-readme
.venv/bin/python -m tailgate.report --write         # README, docs/BENCHMARK.md, BENCHMARK_V2.md and BENCHMARK_V3.md from every validated benchmark
```

`make bench` needs both service credentials and stops with a clear message, without
creating any file, when one is missing. It writes raw evidence and SHA-256 checksums under
`results/`, uses disposable banks, retries only infrastructure-invalid pairs (every discard is
recorded in the manifest), re-validates the evidence, and only then publishes mean/range
results. Mock-transport or scripted output is refused at that last step. Without a provider key
the README and Lab show no numbers for that benchmark and say it was not run.

The local demo is the owner-level API on your own machine: it listens on `127.0.0.1` only, has no access code and no
per-visitor limits, and a Memory ON launch writes the lessons the Verifier proves into the bank you configured. The
public site runs the same code in public mode (`TAILGATE_PUBLIC=1`): per-visitor limits with a sentence for every
refusal, the curated memory bank read-only plus a bank of the visitor's own, and benchmarks, Groq and writes to the
curated bank only with the owner's access code ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

See [progress and blockers](docs/PROGRESS.md), [benchmark results and analysis](docs/BENCHMARK.md),
[the real Gemini test](docs/REAL_TEST.md), [how Hindsight is used](docs/HINDSIGHT.md),
[a three-minute demo script](docs/DEMO_SCRIPT.md), [API](docs/API.md), [architecture](docs/ARCHITECTURE.md),
and [actual UI screenshots](docs/SCREENSHOTS.md).

<img src="docs/assets/divider.svg" alt="" width="100%">

## 💬 The pitch

> **Every organization has experienced employees. But organizations themselves often have terrible memories.**
>
> They repeat the same expensive mistakes, failed deployments and operational failures. What if businesses could experience the consequences of their decisions before making them? What if an AI adversary could discover their weaknesses, challenge their solutions and remember what actually worked?
>
> Introducing **Tailgate**: a self-learning decision-simulation platform where AI agents challenge strategies, explore alternative futures, execute adversarial tests and retain verified experiences. Tailgate does not merely simulate decisions. **It learns how to challenge them better.**

<img src="docs/assets/divider.svg" alt="" width="100%">

<div align="center">

<img src="docs/assets/logo.svg" alt="Tailgate logo" width="72">

**Fail in simulation. Win in reality.**

<sub>An adversary that never forgets · Powered by Hindsight · Devnovate 4.0, Hyderabad</sub>

<br>

<a href="#readme-top">⬆&nbsp;Back to top</a>

</div>
