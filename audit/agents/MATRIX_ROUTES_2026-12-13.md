# R29–R44 routing/transfer cross-check

Reviewer: independent read-only matrix_routes role. No files changed.

Commands: `node --test source/tests/durable_preferences.test.js` — 24/24 PASS; route/rollover targeted-name run in `simulation.test.js` — 166/166 PASS (the name pattern selected the whole file, not an isolated group). Browser scripts `route_restart_0635.py` and `rollover_recovery_test.py` both exited before first case because `/usr/lib/chromium/chromium` is missing.

- R29 actual incident routes: related synthetic regression exists; exact 11:17:45/11:31:59 live route replay not run.
- R30 same-project alias/slug: durable preference alias and exact-chat tests pass; live browser twin not run.
- R31 unknown URL: helper rejects unrelated origins/settings; live unknown URL sequence not run.
- R32 return to origin: synthetic confirmed request survives temporary root and returns without duplicate.
- R33 foreign project: synthetic cross-project route guards pass; no live ChatGPT evidence.
- R34 different chat: synthetic same-project different-chat navigation stops before send; browser case not run.
- R35 stale sender.url: mock stale-document/root sender guards exist; no live SPA sender URL.
- R36 root/standalone SPA: synthetic root/reload and foreign-chat guards; no real SPA route proof.
- R37 manual new chat/root: simulation manual rollover/new project chat passes; browser root cases not run.
- R38 automatic transfer: context/threshold simulation exists; browser rollover not run.
- R39 confirmed new tab: durable target binding/mock state only; no actual new-tab content identity.
- R40 ambiguous new tab: no exact test; related foreign chat/project guards only.
- R41 destination profile: confirmed transfer copies settings in storage mock; no browser transfer.
- R42 F5: synthetic content-script reload endurance; not actual browser F5.
- R43 extension update: no installed-extension update test.
- R44 full restart/new tabIds: mock isolation/session tests only; actual Chrome restart not tested.

All R29–R44 remain NOT_RUN_AS_SPECIFIED.
