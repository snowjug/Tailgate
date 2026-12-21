#!/usr/bin/env bash
# Smoke test of a running Tailgate, read-only except for THREE scripted runs (no model, no memory:
# e-commerce, banking and logistics) and ONE reading of a visitor's own case by the keyword table
# (no model; the reading is kept an hour).
#
#   deploy/smoke.sh https://tailgate-live.centralindia.cloudapp.azure.com     # the public site
#   deploy/smoke.sh http://127.0.0.1:8100 --no-edge                           # the bare API unit
#   SMOKE_CURL_OPTS="--cacert /tmp/tailgate-nginx-test/cert.pem" deploy/smoke.sh https://localhost:8443
#
# Checks: health and what a visitor may do, the visitor cookie, the security headers and the built
# page (edge), one scripted run streamed over server-sent events, one scripted run of each of the
# banking and logistics worlds, a visitor's own case read and
# refused as it should be, a refused benchmark, a refused oversized body, the shape of every error,
# the memory and evidence reads, and the edge's own rate-limit message. Exit status 0 only when
# every check passed. It prints no secret.
set -uo pipefail

base="${1:-}"
[ -n "$base" ] || { echo "usage: $0 <base url> [--no-edge]" >&2; exit 2; }
base="${base%/}"
edge=1
[ "${2:-}" = "--no-edge" ] && edge=0
for tool in curl jq; do
  command -v "$tool" >/dev/null || { echo "$tool is required" >&2; exit 2; }
done
# shellcheck disable=SC2206
curl_opts=(-sS --max-time 90 ${SMOKE_CURL_OPTS:-})

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
jar="$work/cookies"
fails=0
checks=0

pass() { checks=$((checks + 1)); printf '  PASS  %s\n' "$1"; }
fail() { checks=$((checks + 1)); fails=$((fails + 1)); printf '  FAIL  %s\n' "$1"; [ -n "${2:-}" ] && printf '        %s\n' "$2"; }
expect() { # expect <description> <command...>: passes when the command succeeds
  local what="$1"; shift
  if "$@" >/dev/null 2>&1; then pass "$what"; else fail "$what"; fi
}
http() { curl "${curl_opts[@]}" -b "$jar" -c "$jar" "$@"; }
status_of() { sed -n '1s/^HTTP\/[0-9.]* \([0-9]*\).*/\1/p' "$1"; }
header_of() { grep -i "^$2:" "$1" | tail -1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'; }

echo "Smoke test of $base ($( [ $edge = 1 ] && echo 'through the edge' || echo 'API only' ))"

echo "Health"
http -D "$work/h.head" -o "$work/h.json" "$base/api/health"
code="$(status_of "$work/h.head")"
[ "$code" = "200" ] && pass "GET /api/health answers 200" || fail "GET /api/health answers 200" "got '$code'"
expect "health says ok" jq -e '.status == "ok"' "$work/h.json"
expect "the server is in public mode" jq -e '.public_mode == true' "$work/h.json"
expect "it reports the deployed commit" jq -e '.version | type == "string" and length >= 7' "$work/h.json"
expect "it reports its limits" jq -e '.limits.real_per_hour > 0 and .limits.real_per_day > 0 and .limits.scripted_per_hour > 0 and .limits.body_bytes > 0' "$work/h.json"
expect "memory mode is one of the three a visitor can have" jq -e '.memory_mode | IN("off", "curated-readonly", "per-visitor")' "$work/h.json"
expect "a visitor cannot run benchmarks or Groq or write the curated bank" jq -e '.can.benchmarks == false and .can.groq == false and .can.write_curated_bank == false' "$work/h.json"
expect "health prints no key" bash -c "! grep -Eq 'AIza[0-9A-Za-z_-]{10}|gsk_[0-9A-Za-z]{10}|hsk_|sk-[0-9A-Za-z]{16}|api_key' '$work/h.json'"
version="$(jq -r .version "$work/h.json")"
echo "        version $version, memory mode $(jq -r .memory_mode "$work/h.json"), real model $(jq -r '.real_provider // "none"' "$work/h.json")"

cookie="$(header_of "$work/h.head" set-cookie)"
case "$cookie" in
  tg_visitor=*HttpOnly*) ;;
  *) cookie="" ;;
esac
if [ -n "$cookie" ] && [[ "$cookie" == *Secure* || "$base" == http://* ]] && [[ "$cookie" == *SameSite=lax* || "$cookie" == *SameSite=Lax* ]]; then
  pass "the visitor cookie is opaque, HttpOnly and SameSite=Lax$([[ "$cookie" == *Secure* ]] && echo ', Secure')"
else
  fail "the visitor cookie is HttpOnly, SameSite=Lax and (over HTTPS) Secure" "got: ${cookie%%=*}"
fi

if [ $edge = 1 ]; then
  echo "Edge: headers and the built page"
  http -D "$work/i.head" -o "$work/index.html" "$base/"
  code="$(status_of "$work/i.head")"
  [ "$code" = "200" ] && pass "GET / answers 200" || fail "GET / answers 200" "got '$code'"
  expect "the page is HTML with a root element" grep -q '<div id="root"' "$work/index.html"
  expect "index.html is never cached" bash -c "header_of() { grep -i \"^\$2:\" \"\$1\" | tail -1; }; header_of '$work/i.head' cache-control | grep -qi 'no-cache'"
  for pair in "strict-transport-security:max-age=" "x-content-type-options:nosniff" "x-frame-options:DENY" \
              "referrer-policy:strict-origin" "permissions-policy:camera=()" "cross-origin-opener-policy:same-origin" \
              "content-security-policy:default-src 'self'"; do
    name="${pair%%:*}"; want="${pair#*:}"
    got="$(header_of "$work/i.head" "$name")"
    [[ "$got" == *"$want"* ]] && pass "header $name" || fail "header $name contains '$want'" "got '$got'"
  done
  got="$(header_of "$work/i.head" content-security-policy)"
  [[ "$got" == *"script-src 'self'"* && "$got" != *"script-src 'self' 'unsafe"* ]] \
    && pass "scripts are allowed from this origin only" || fail "script-src is 'self' only"
  asset="$(grep -oE '/assets/[A-Za-z0-9._-]+\.js' "$work/index.html" | head -1)"
  if [ -n "$asset" ]; then
    http -D "$work/a.head" -o /dev/null "$base$asset"
    [ "$(status_of "$work/a.head")" = "200" ] && pass "the built script $asset is served" || fail "the built script is served"
    header_of "$work/a.head" cache-control | grep -q 'max-age=31536000' && pass "hashed assets are cached for a year" || fail "hashed assets are cached for a year"
  else
    fail "index.html references a built script"
  fi
  expect "the page names its share image and favicon, with no placeholder left" bash -c "grep -q 'property=\"og:image\" content=\"https\\?://[^\"]*/og.png\"' '$work/index.html' && grep -q 'rel=\"icon\"' '$work/index.html' && ! grep -q '%SITE%' '$work/index.html'"
  for pair in "/favicon.svg:image/svg+xml" "/og.png:image/png" "/apple-touch-icon.png:image/png" "/manifest.json:application/json" "/robots.txt:text/plain"; do
    path="${pair%%:*}"; want="${pair#*:}"
    http -D "$work/s.head" -o "$work/s.body" "$base$path"
    got="$(header_of "$work/s.head" content-type)"
    if [ "$(status_of "$work/s.head")" = "200" ] && [[ "$got" == "$want"* ]]; then
      pass "$path is served as $want"
    else
      fail "$path is served as $want" "got status '$(status_of "$work/s.head")', type '$got'"
    fi
  done
  http -D "$work/s.head" -o "$work/s.body" "$base/og.png"
  signature="$(head -c 8 "$work/s.body" | od -An -tx1 | tr -d ' \n')"
  [ "$signature" = "89504e470d0a1a0a" ] && pass "/og.png is a PNG file" || fail "/og.png is a PNG file" "starts with $signature"
  http -D "$work/d.head" -o "$work/docs.body" "$base/openapi.json"
  if grep -q '"openapi"' "$work/docs.body"; then fail "/openapi.json is not served"; else pass "/openapi.json is not served"; fi
  http -D "$work/d.head" -o "$work/docs.body" "$base/docs"
  if grep -qi 'swagger' "$work/docs.body"; then fail "/docs is not served"; else pass "/docs is not served"; fi
fi

echo "A scripted run, streamed"
body='{"decision":"Smoke test: launch a flash sale with limited stock and a payment processor.","provider":"scripted","domain":"ecommerce","swarm":false}'
http -D "$work/r.head" -o "$work/run.json" -H 'Content-Type: application/json' -d "$body" "$base/api/runs"
code="$(status_of "$work/r.head")"
run_id="$(jq -r '.id // empty' "$work/run.json" 2>/dev/null)"
if [ "$code" = "202" ] && [[ "$run_id" =~ ^[0-9a-f]{32}$ ]]; then
  pass "POST /api/runs accepts a scripted run (202)"
  http -N -D "$work/e.head" -o "$work/events.txt" -H 'Accept: text/event-stream' "$base/api/runs/$run_id/events"
  [ "$(status_of "$work/e.head")" = "200" ] && pass "the event stream answers 200" || fail "the event stream answers 200"
  header_of "$work/e.head" content-type | grep -q 'text/event-stream' && pass "it is text/event-stream" || fail "it is text/event-stream"
  grep '^data: ' "$work/events.txt" | sed 's/^data: //' > "$work/events.jsonl"
  kinds="$(jq -r .kind "$work/events.jsonl" | paste -sd, -)"
  case "$kinds" in
    started,*completed) pass "the stream runs from 'started' to 'completed' ($(jq -r .kind "$work/events.jsonl" | wc -l) events)" ;;
    *) fail "the stream runs from started to completed" "kinds: $kinds" ;;
  esac
  expect "event ids are increasing" bash -c "grep '^id: ' '$work/events.txt' | sed 's/^id: //' | sort -n -c"
  http -o "$work/final.json" "$base/api/runs/$run_id"
  expect "the run completed, every final check passing" jq -e '.status == "completed" and (.final_regression | length > 0) and (.final_regression | all(.passed))' "$work/final.json"
  expect "it is labelled scripted" jq -e '.source == "scripted"' "$work/final.json"
else
  fail "POST /api/runs accepts a scripted run (202)" "status '$code', body: $(head -c 200 "$work/run.json")"
fi

echo "The banking and logistics worlds, one scripted run each"
for world in banking logistics; do
  prefix="$([ "$world" = banking ] && echo BK- || echo LG-)"
  world_body="{\"decision\":\"Smoke test: change how our $world platform works at the peak.\",\"provider\":\"scripted\",\"domain\":\"$world\",\"swarm\":false}"
  http -D "$work/w.head" -o "$work/w.json" -H 'Content-Type: application/json' -d "$world_body" "$base/api/runs"
  world_run="$(jq -r '.id // empty' "$work/w.json" 2>/dev/null)"
  if [ "$(status_of "$work/w.head")" = "202" ] && [[ "$world_run" =~ ^[0-9a-f]{32}$ ]]; then
    http -N -o /dev/null -H 'Accept: text/event-stream' "$base/api/runs/$world_run/events"
    http -o "$work/wf.json" "$base/api/runs/$world_run"
    expect "a $world run completes with its own tests ($prefix*), every final check passing" jq -e --arg world "$world" --arg prefix "$prefix" '.status == "completed" and .request.domain == $world and (.final_regression | length > 0) and (.final_regression | all(.passed and (.test_id | startswith($prefix))))' "$work/wf.json"
  else
    fail "POST /api/runs accepts a $world run (202)" "status '$(status_of "$work/w.head")', body: $(head -c 200 "$work/w.json")"
  fi
done

echo "Your own case, read by the keyword table (no model)"
expect "health says a case can be read, with its bounds and its hourly limit" jq -e '.cases.available == true and .cases.text_min == 40 and .cases.text_max == 4000 and .limits.case_per_hour > 0' "$work/h.json"
case_body='{"text":"A hospital bed reservation system where two nurses can assign the last free bed at the same moment, and a transfer can be cancelled while an admission is being confirmed.","provider":"scripted"}'
http -D "$work/c.head" -o "$work/case.json" -H 'Content-Type: application/json' -d "$case_body" "$base/api/cases/analyze"
code="$(status_of "$work/c.head")"
if [ "$code" = "200" ]; then
  pass "POST /api/cases/analyze reads a case (200)"
  expect "the reading has a 32-character id and says the keyword table read it" jq -e '(.id | test("^[0-9a-f]{32}$")) and .source == "scripted"' "$work/case.json"
  expect "it names one of the five worlds, and tests that will run" jq -e '(.plan.world | IN("ecommerce", "ticketing", "devops", "banking", "logistics")) and (.plan.tests | length >= 1)' "$work/case.json"
  expect "it asks at most five questions, each ending with Not sure" jq -e '(.questions | length <= 5) and (.questions | all(.suggestions[-1] == "Not sure"))' "$work/case.json"
  expect "it offers assumptions the visitor may change, each with a range and the tests it changes" jq -e '(.assumptions | length >= 1) and (.assumptions | all((.knob | type == "string") and (.minimum < .maximum) and (.applies_to | length >= 1)))' "$work/case.json"
  case_id="$(jq -r '.id' "$work/case.json")"
  jq -c '{answers: [], memory: false, assumptions: {(.assumptions[0].knob): (.assumptions[0].maximum + 1000000)}}' "$work/case.json" > "$work/assume.json"
  http -D "$work/c.head" -o "$work/case.json" -H 'Content-Type: application/json' --data-binary "@$work/assume.json" "$base/api/cases/$case_id/runs"
  [ "$(status_of "$work/c.head")" = "422" ] && pass "a run with a number outside its range is refused (422)" || fail "a run with a number outside its range is refused (422)" "got '$(status_of "$work/c.head")'"
  expect "in words that name the range and never repeat the number" jq -e '.code == "invalid_request" and (.detail | test(" to ")) and (.detail | contains("1000") | not)' "$work/case.json"
else
  fail "POST /api/cases/analyze reads a case (200)" "status '$code', body: $(head -c 200 "$work/case.json")"
fi
http -D "$work/c.head" -o "$work/case.json" -H 'Content-Type: application/json' -d '{"answers":[],"memory":false}' "$base/api/cases/00000000000000000000000000000000/runs"
[ "$(status_of "$work/c.head")" = "410" ] && pass "a run of an unknown reading is refused (410)" || fail "a run of an unknown reading is refused (410)" "got '$(status_of "$work/c.head")'"
expect "with the code case_gone and the stable shape" jq -e '.code == "case_gone" and has("detail") and has("retry_after")' "$work/case.json"
http -D "$work/c.head" -o "$work/case.json" -H 'Content-Type: application/json' -d '{"text":"short","provider":"scripted"}' "$base/api/cases/analyze"
[ "$(status_of "$work/c.head")" = "422" ] && pass "a case that is too short is a 422" || fail "a case that is too short is a 422" "got '$(status_of "$work/c.head")'"
expect "with the code invalid_request" jq -e '.code == "invalid_request"' "$work/case.json"

echo "Refusals"
http -D "$work/b.head" -o "$work/b.json" -H 'Content-Type: application/json' -d '{"provider":"scripted","repetitions":1}' "$base/api/benchmark"
[ "$(status_of "$work/b.head")" = "403" ] && pass "POST /api/benchmark is refused (403)" || fail "POST /api/benchmark is refused (403)" "got '$(status_of "$work/b.head")'"
expect "with the code benchmark_disabled" jq -e '.code == "benchmark_disabled"' "$work/b.json"
http -D "$work/b.head" -o "$work/b.json" "$base/api/benchmark/anything"
[ "$(status_of "$work/b.head")" = "403" ] && pass "GET /api/benchmark/{id} is refused (403)" || fail "GET /api/benchmark/{id} is refused (403)"

printf '{"decision":"%s"}' "$(head -c 70000 /dev/zero | tr '\0' 'x')" > "$work/big.json"
http -D "$work/o.head" -o "$work/o.json" -H 'Content-Type: application/json' --data-binary "@$work/big.json" "$base/api/runs"
[ "$(status_of "$work/o.head")" = "413" ] && pass "a 70 KB body is refused (413)" || fail "a 70 KB body is refused (413)" "got '$(status_of "$work/o.head")'"
expect "with the code body_too_large and the stable shape" jq -e '.code == "body_too_large" and has("detail") and has("retry_after")' "$work/o.json"

http -D "$work/n.head" -o "$work/n.json" "$base/api/runs/00000000000000000000000000000000"
[ "$(status_of "$work/n.head")" = "404" ] && pass "an unknown run is a 404" || fail "an unknown run is a 404"
expect "every error is {detail, code, retry_after}" jq -e 'has("detail") and has("code") and has("retry_after") and .code == "not_found"' "$work/n.json"
http -D "$work/g.head" -o "$work/g.json" -H 'Content-Type: application/json' -d '{"decision":"short"}' "$base/api/runs"
code="$(status_of "$work/g.head")"
if [ "$code" = "422" ] && jq -e '.code == "invalid_request"' "$work/g.json" >/dev/null; then
  pass "invalid input is a 422 with the code invalid_request"
else
  fail "invalid input is a 422 with the code invalid_request" "got '$code'"
fi

echo "Reads"
http -D "$work/v.head" -o "$work/evidence.json" "$base/api/evidence"
expect "the published benchmarks are listed" jq -e '.benchmarks | length >= 1' "$work/evidence.json"
http -D "$work/m.head" -o "$work/bank.json" "$base/api/memory/bank"
[ "$(status_of "$work/m.head")" = "200" ] && pass "the memory bank answers 200" || fail "the memory bank answers 200" "got '$(status_of "$work/m.head")'"
expect "and says whether it is available" jq -e '.available | type == "boolean"' "$work/bank.json"

if [ $edge = 1 ]; then
  echo "The edge's own rate limit"
  limited=""
  for _ in $(seq 1 40); do
    http -D "$work/l.head" -o "$work/l.json" -H 'Content-Type: application/json' -d '{}' "$base/api/runs"
    if [ "$(status_of "$work/l.head")" = "429" ]; then limited=1; break; fi
  done
  if [ -n "$limited" ]; then
    pass "a flood of requests is answered 429"
    expect "with a Retry-After header" bash -c "grep -qi '^retry-after: *[0-9]' '$work/l.head'"
    expect "and the same JSON as the application: a sentence, a code and retry_after" jq -e '.code == "rate_limited" and (.detail | length > 10) and (.retry_after | type == "number")' "$work/l.json"
  else
    fail "a flood of requests is answered 429" "40 requests in a row were all let through"
  fi
fi

echo
if [ "$fails" -eq 0 ]; then
  echo "All $checks checks passed."
else
  echo "$fails of $checks checks FAILED."
fi
[ "$fails" -eq 0 ]
