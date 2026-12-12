# 0.6.11 RC — terminal status handling

- Recognizes explicit Russian/English status declarations with explanatory text, including when a file card follows. Conflicting terminal/continue declarations pause. Rechecks immediately before sending or transferring. The existing user-controlled resume mechanism is retained.
- Recognizes exact safety notices in the latest answer or supported UI alerts. Pauses without automatic retry or transfer. The fixed safe follow-up is displayed as a read-only text field for manual use; no automated message after a safety block.
- Existing storage keys and manifest permissions retained. Install over the existing extension directory without deleting the extension.

## Verification
- Reproduced the reported format against 0.6.10 core: null; 0.6.11: BLOCKED.
- Node.js: 359/359 (347 previous + 12 new).
- Local Chromium synthetic DOM: 7/7 new, 9/9 terminal regression, 7/7 persistent pause regression. No new failures in these runs.
- Actual authenticated ChatGPT, full browser regression and other previous known defects were not tested or addressed in this change. A new message already delivered cannot be recalled. Recognition depends on available text/markup.
- Logs: test-logs/0.6.11-*.log. Prior logs are historical, not evidence of this release.
