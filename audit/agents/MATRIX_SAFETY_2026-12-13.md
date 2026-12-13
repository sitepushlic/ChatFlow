# R69–R84 safety/independence/UX cross-check

Reviewer: independent read-only matrix_safety role. No files changed.

Target command across `simulation.test.js`, `independent_queue_0629.test.js`, `attention.test.js`, `studio.test.js`, and `managed.test.js`: 297/297 PASS. The attempted browser regression `real_log_regression_0627.py` exited before scenarios because Chromium binary is absent.

- R69 draft not overwritten: synthetic PASS.
- R70 attachments block send/rollover: synthetic PASS.
- R71 selected plugin race: no passing synthetic test found; browser fixture not run.
- R72 manual Stop prevents sending and further commands: synthetic PASS.
- R73 NEED_USER holds across reload, no automatic re-run: synthetic PASS.
- R74 DONE prevents additional sends at threshold: synthetic PASS.
- R75 BLOCKED prevents repeat: synthetic PASS.
- R76 quota/safety signals: partial synthetic; no real refusal/quota was induced.
- R77 independent queue in same project: no matching passing test found; fixtures use another project.
- R78 queue in another project: synthetic PASS; not MV3.
- R79 uncertain independence: static guards reject route/prompt/origin mismatches; no semantic proof of independence. Only pre-approved queue is accepted.
- R80 blocked independent task is excluded while next approved task remains available: synthetic PASS.
- R81 session-state recovery mock tests pass; actual MV3 worker restart/new tab IDs untested.
- R82 Studio cards/managed task bindings pass VM tests; not live UI.
- R83 Chrome notifications mocked; actual Windows toast and sound not checked.
- R84 Start stays available with simulated hung lease/block and displays reason; synthetic DOM only.

TЗ lists eight IDs R69–R76 but seven major conditions, and eight IDs R77–R84 but seven major conditions. Keep all as NOT_RUN_AS_SPECIFIED pending explicit mapping and required live proof.
