# R01–R12 lifecycle/counters cross-check

Reviewer: independent read-only matrix_lifecycle role. No files changed.

Target run: core/simulation/history/durable_preferences/watchdog/background — 28/28 PASS; threshold persistence while idle — 1/1 PASS. Unit/mock only.

Per-ID coverage:

- R01 two projects: mock background 5 tabs/3 projects and watchdog two-project route/budget test. No content scripts running concurrently in Chrome.
- R02 two chats in one project with distinct commands: durable preferences are scoped by exact chat, but no sequence sends two different stored commands from two same-project chats.
- R03 same chat in two tabs: no exact test; no shared native Web Lock proof.
- R04 concurrent transfers: no exact two-tab race test.
- R05 settings changed during transfer: durable preferences test proves a queued duplicate snapshot cannot undo a later edit; synthetic only.
- R06 manual switch: route-hold/navigation tests exist; exact switch away/back while preserving a run is absent.
- R07 thresholds: helper tests include 0/1/7/29/30, simulation includes thresholds 2 and 7 with prior counts 6/7/9. No full runtime sequence at 0/1/29/30 for configured 30.
- R08 counter disabled: rollover proof rejects disabled transfer counter; no full UI/dispatch sequence.
- R09 threshold change: idle persistence tested; no in-transfer full sequence.
- R10 fast reply: simulation includes completed reply between polls; synthetic.
- R11 DONE/NEED_USER at threshold: terminal response tests at threshold 1 pass; synthetic.
- R12 stale counter: history cache refuses lowering; no complete stale-count/UI route sequence.

None of R01–R12 has exact per-ID end-to-end execution evidence; preserve NOT_RUN_AS_SPECIFIED.
