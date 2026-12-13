# R61–R68 network/watchdog cross-check

Reviewer: coordinator targeted test run; Node unit/simulation only.

Command: `node --test --test-name-pattern='network|offline|configured live refresh|progress resets clock|completed response discovered|initial completed history after 46|force rollover|quota .*wait|same project transient root' source/tests/core.test.js source/tests/watchdog.test.js source/tests/simulation.test.js` — **38/38 PASS**, exit 0. TAP: `audit/logs/R61-R68-network-targeted.tap`.

- R61 offline/online: watchdog tests defer while offline and prevent immediate reload after reconnect; simulation has temporary route/network holds. Synthetic.
- R62 server error: core classifier and watchdog network recovery cases pass; no live service error was induced.
- R63: isolated configured threshold edges now pass: refresh 9→10 minutes (hold→recover) and transfer priority 29→30 minutes (`ok`→`slow`, which defers reload), `audit/logs/r61-thresholds-0636.tap` 2/2. These are watchdog decision tests; watchdog does not create a chat or initiate transfer. Independent review: `audit/agents/R61-THRESHOLD-REVIEW.md`. The full combined network/stall sequence remains incomplete.
- R64 progress resets timer: watchdog acceptance test confirms progress timestamp reset without resetting recovery budget.
- R65 sleep/clock jump: simulation discovers a completed response after a synthetic 46-minute jump; no real machine sleep tested.
- R66 closed dialog: no exact isolated dialog-close sequence found.
- R67 UI timeout: no isolated `R67` sequence found in this target run; popup timeout has separate unit coverage but does not establish a full runtime recovery sequence.
- R68 manual forced transfer: synthetic force-rollover/manual-new-chat tests exist; no live UI was tested.

All R61–R68 remain NOT_RUN_AS_SPECIFIED because the group-level scenario sequences were not run as specified in a browser and exact ID mapping is incomplete.
