PYTHON := .venv/bin/python

.PHONY: install verify lint test dev frontend-check static-check browser demo bench bench-v2 bench-v3 deploy smoke status
install:
	python3 -m venv .venv
	$(PYTHON) -m pip install -e '.[dev]'
	@if [ -f frontend/package.json ]; then cd frontend && npm ci; fi

lint:
	.venv/bin/ruff check tailgate tests
	.venv/bin/ruff format --check tailgate tests

test:
	$(PYTHON) -m pytest -m "not live"

frontend-check:
	@if [ -f frontend/package.json ]; then cd frontend && npm run verify; fi

# The GitHub Pages page: export the published evidence, build with VITE_STATIC=1 under /Tailgate/
# and drive it in a real browser (no /api requests, no console errors, every screen, Verify in browser).
static-check:
	@if [ -f frontend/package.json ]; then \
		$(PYTHON) -m tailgate.evidence --export-static frontend/public/evidence && \
		cd frontend && npm run static; \
	fi

verify: lint test frontend-check static-check

dev:
	$(PYTHON) -m uvicorn tailgate.api:app --host 127.0.0.1 --port 8000 --reload

browser:
	cd frontend && npx playwright install --with-deps chromium

demo:
	$(PYTHON) -m tailgate.demo

bench:
	$(PYTHON) -m tailgate.benchmark --provider groq --repetitions 5 --update-readme

# Protocol v2 is pre-registered (docs/BENCHMARK_V2.md). Run it from a clean worktree pinned at its commit.
bench-v2:
	$(PYTHON) -m tailgate.benchmark --provider groq --protocol v2

# Protocol v3 (Gemini, five rounds) is pre-registered in docs/BENCHMARK_V3.md. Run it from a clean
# worktree pinned at the commit that holds its code; it waits for the request limiter and resumes.
bench-v3:
	$(PYTHON) -m tailgate.benchmark --provider gemini --protocol v3

# The public site (docs/DEPLOYMENT.md). `make deploy` builds COMMIT into the release checkout, switches
# the site to it, smoke-tests it and rolls back if that fails; `make smoke` checks a running site
# (add SMOKE_FLAGS=--no-edge to check the bare API unit instead of the nginx edge).
COMMIT ?= HEAD
URL ?= https://tailgate-live.centralindia.cloudapp.azure.com
deploy:
	deploy/deploy.sh $(COMMIT)

smoke:
	deploy/smoke.sh $(URL) $(SMOKE_FLAGS)

# One screen for the operator: services, version, limits, the Gemini window, nginx, the certificate,
# disk, memory and the last warnings. Read-only.
status:
	deploy/status.sh
