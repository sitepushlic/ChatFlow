# Local browser/MV3 attempt for merged 0.6.36

- 2026-12-13 UTC. `python3 source/tests/technical_holds_0636.py` reached Playwright launch and failed before the first case.
- Executable requested: `/usr/bin/chromium`. Its launcher exits 127 because `/usr/lib/chromium/chromium` is missing. No browser scenario ran.
- Cloud Chrome install attempt: navigating an `about:blank` tab to `chrome://extensions` was explicitly denied by browser policy because only `http:` and `https:` URLs are allowed. No alternate route or policy workaround was attempted.
- Therefore local Chromium fixtures, real MV3 service worker/storage, and ChatGPT UI remain NOT_RUN for this merged build.
