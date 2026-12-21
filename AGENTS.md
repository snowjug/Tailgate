# Agent instructions for Tailgate

Tailgate is an adaptive adversarial decision-simulation platform built for Devnovate 4.0 on top of Hindsight memory.
Read `README.md` for the pitch and `docs/BUILD_PLAN.md` for the engineering plan. This file holds the rules that always apply.

## Hard rules

1. **Never fabricate results.** Every number shown in the UI, README or docs comes from a real run whose raw record is committed under `results/`. A value that was not measured is described in words (for example "not run yet"), never shown as a number and never invented.
2. **Never commit secrets.** Configuration comes from environment variables listed in `.env.example`. `.env` is git-ignored. If a secret is ever staged, unstage it and fix the leak before committing. A pre-commit hook blocks known key patterns; do not bypass it.
3. **Only verified results become memory.** A Hindsight `retain` is allowed only for outcomes the deterministic Verifier actually executed. Hypotheticals proposed by an LLM are never stored as verified.
4. **Branch discipline.** Work directly on `main`. Before every push run `git pull --rebase origin main`, then `git push origin main`. A teammate may also push to `main` (for example README edits): rebase onto their work and never discard it. Never force-push, rewrite history or delete branches. A pre-push hook enforces this; do not bypass it.
5. **Green before commit.** Run `make verify` (lint, tests, builds) before every commit. Do not commit red. Commit small and often with clear messages, then `git pull --rebase origin main && git push origin main`.
6. **Protected files.** Do not modify `Problem Statement.pdf`, `docs/assets/**` or `docs/video/**` (the hook blocks pushes that touch them). `README.md` is the owner's design: update it only to keep it true (features that now exist, real screenshots from `docs/screenshots/`, "Getting started", Roadmap checkboxes, and the benchmark blocks written by the benchmark tool). Never delete the owner's sections or styling without an equally clear replacement, never leave a stale claim after a change, and never state a number that is not in a committed raw record (describe a value that was not measured in words instead). Sections are separated by the animated `docs/assets/divider.svg` (`<img src="docs/assets/divider.svg" alt="" width="100%">`): keep those and put one before every new H2 section.
7. **Keep going.** Do not stop to ask questions. When something is blocked (for example a missing `GROQ_API_KEY`), record it in `docs/PROGRESS.md`, build around it, and continue with the next milestone.
8. **Honest tests.** Tests must be able to fail. A scripted (fake) LLM may be used to test orchestration logic, but results produced with it are always labelled `scripted` and are never presented as model output or as benchmark evidence.

## Environment

- Linux VM (Ubuntu 24.04), 16 vCPU, 64 GB RAM and a 128 GB disk (it was 8 vCPU and 32 GB until 2026-12-21, and 2 vCPU and 8 GB until 2026-12-18) that also hosts two other projects: be a good neighbour (`nice`, one heavy command at a time, never kill a process by name). Python 3.12 with a venv in `.venv`; Node 22 and npm.
- Secrets are exported into the environment before you start: `HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY` and possibly `GROQ_API_KEY`. Check with `[ -n "$GROQ_API_KEY" ]`; never print their values.
- Hindsight Cloud API: `https://api.hindsight.ai` (python package `hindsight-client`). Docs: https://hindsight.ai/oss
- Groq is OpenAI-compatible (`https://api.groq.com/openai/v1`). Preferred model `openai/gpt-oss-120b`, fallback `openai/gpt-oss-20b` (`qwen/qwen3-32b` does not exist for this key; models that return `model_not_found` are skipped). The free tier allows about 100 requests per day and 8,000 tokens per minute, so the client paces itself. The agent code must tolerate function-calling and JSON errors (validate, repair, retry, then fall back).
- Backend dev server on port 8000, frontend dev server on port 5173.
- The public site is deployed from `deploy/` (see `docs/DEPLOYMENT.md`): the API runs in public mode (`TAILGATE_PUBLIC=1`) as the systemd unit `tailgate-api` on port 8100, from the release checkout `~/tailgate-release`, behind nginx. Do not edit the live site by hand: change `deploy/`, test it (`deploy/nginx/local-test.sh`, `deploy/smoke.sh`), then `deploy/deploy.sh <commit>`. `deploy/nginx/install-edge.sh <host>` is the only way the public nginx file changes (it backs the old file up under `~/infra-stage/` and puts it back if any check fails); `deploy/install.sh` is the only way the systemd units change.

## Style

- Python: type hints, pydantic v2 models at boundaries, `ruff` clean, small modules, no global mutable state.
- TypeScript: strict mode, no `any`, components small and typed.
- Comments only where intent is not obvious. No dead code, no TODOs left behind.
- Brand palette: background `#0A1019`, cyan `#22D3EE`, rose `#F43F5E`, violet `#8B5CF6`, emerald `#10B981`, amber `#F59E0B` (reserved for "not measured yet"). Font: Inter.
