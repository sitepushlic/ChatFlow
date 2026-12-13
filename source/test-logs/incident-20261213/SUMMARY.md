# Local results — narrow root-hold candidate
Actual local commands, not a live-account test.
- Baseline 0.6.35: python tests/unknown_root_0635.py: FAIL active_root_returns; FAIL waiting_root_returns; FAIL root_stop; FAIL root_then_foreign; FAIL root_stays. RESULT 0/5.
- Candidate: same test: PASS active_root_returns; PASS waiting_root_returns; PASS root_stop; PASS root_then_foreign; PASS root_stays. RESULT 5/5.
- node --test tests/*.test.js: tests 446, pass 446, fail 0, skipped 0.
- python tests/route_restart_0635.py: RESULT 11/11, all original targeted scenarios passed.
- Full browser suite, real MV3 integration and live ChatGPT: NOT_RUN. This is a result summary, not raw stdout.
