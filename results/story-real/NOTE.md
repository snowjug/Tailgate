# Recorded story

Recorded 2026-12-17T12:22:16.817024+00:00 by `python -m tailgate.story --provider groq`.

* The agents are a real language model (`openai/gpt-oss-120b` through Groq): 11 requests, 42 s waited for the free-tier limits. It is one run, not a benchmark: it says nothing about whether memory helps.
* The memory is real: 9 Hindsight calls on the disposable bank `tg-test-story-0194fcf3`, deleted afterwards. Each `memory_op` event holds the measured latency of one call.
* The Verifier is the real deterministic Verifier; every lesson was stored only after it executed the failure.
* The app replays these two files as its recorded real-model run.
