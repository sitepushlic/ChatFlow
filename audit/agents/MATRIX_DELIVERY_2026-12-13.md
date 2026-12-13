# R21–R28 delivery/editor cross-check

Reviewer: independent read-only matrix_delivery role. No files changed.

Target command across simulation and preflight tests: 18/18 PASS. Includes disabled/duplicate/unknown send buttons, button variants, button outside form, preflight checks, and uncertain click no-repeat tests. This is VM/simulation evidence.

Coverage gaps:
- The TЗ names eight IDs but lists at least nine conditions: absent/disabled/duplicate/late Send; remount before/after fill; focus loss; pre-click failure; post-click uncertain delivery. It does not specify which subcase maps to which ID.
- No exact test for late appearance of the Send button. Existing “late” browser fixture concerns lazy history, not Send.
- Composer hide/return tests do not prove DOM-node replacement/remount before and after fill.
- No isolated focus-loss sequence was found.
- Chromium script `captured_layout_test.py` did not start because `/usr/lib/chromium/chromium` is absent.

Keep R21–R28 as NOT_RUN_AS_SPECIFIED; do not infer per-ID PASS from the grouped synthetic tests.
