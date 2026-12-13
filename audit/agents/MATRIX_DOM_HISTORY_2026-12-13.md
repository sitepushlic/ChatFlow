# R13–R20 and R53–R60 DOM/history cross-check

Reviewer: independent read-only matrix_dom_history role. No files changed.

Command: `node --test source/tests/core.test.js source/tests/history_fragments.test.js` — 77/77 PASS. Attempts to run `context_card_0634.py`, `notice_provenance_audit.py`, `history_fragments_audit.py`, and `history_realistic_test.py` ended before the first case because the Chromium wrapper cannot find `/usr/lib/chromium/chromium`.

- R13 Russian native-looking context card: reconstructed fixture/archive log reports related PASS, not a live capture.
- R14 English card: English classifier/provenance fixture exists; current browser rerun blocked.
- R15 nested turn/DIL/assistant: reconstructed role/DIL fixtures exist; not live.
- R16 no role=alert: synthetic fixtures only; real alert provenance not established.
- R17 action before text: archived synthetic fixture only; rerun blocked.
- R18 hidden notice: archived hidden/hidden-action fixture only; rerun blocked.
- R19 quotes/help/negation: synthetic negative/help/provenance fixtures; no exact per-ID live signal.
- R20 stale/ambiguous signal: synthetic old/ambiguous fixtures; no isolated per-ID evidence.
- R53 virtual history: simulation tests confirm delivery/completion with virtualized transcript; synthetic.
- R54 node removal/remount: historical local HTML fixtures, not rerun here and not live ChatGPT.
- R55 duplicate IDs: duplicate stable ID cannot donate content in history_fragments test.
- R56 partial final fragments: split NEED_USER, duplicate fragments, legacy role mirror pass in Node fixtures.
- R57 no feedback: partial observed-replies tests; no exact isolated no-feedback scenario.
- R58 lazy-load old answers: historical lazy traversal fixtures; not rerun and not live.
- R59 fast reply: simulation fast-completion-between-polls test; synthetic.
- R60 reload during generation: simulation in-flight reload and endurance loops; not actual Chrome worker/page integration.

All R13–R20 and R53–R60 remain NOT_RUN_AS_SPECIFIED. Archived fixture logs lack direct R-ID mapping and do not establish live DOM behavior.
