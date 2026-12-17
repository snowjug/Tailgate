# Recorded story

Recorded 2026-12-17T08:24:55.906699+00:00 by `python -m tailgate.story`.

* The agents are the labelled scripted ones (`source: scripted`): no model request was spent.
* The memory is real: 12 Hindsight calls on the disposable bank `tg-test-story-d3c8269c`, deleted afterwards. Each `memory_op` event holds the measured latency of one call.
* The Verifier is the real deterministic Verifier; every lesson was stored only after it executed the failure.
* The app replays these two files as its recorded demo.
