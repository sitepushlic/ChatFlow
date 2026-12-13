# R45–R52 storage/MV3 cross-check

Reviewer: independent read-only matrix_storage role. No files changed.

Target runs: delayed/prolonged state-put simulations 3/3 PASS; hung/transient lease tests 2/2; background handler mock 8/8; run checkpoint + durable preferences 30/30. These are unit/mock results, not native MV3.

- R45: transient state-get/state-put recovery partially covered; recovery-get and hung/rejected API paths absent.
- R46: mock storage cap rejects oversized state; real chrome.storage quota failure not induced.
- R47: stale document writes rejected in mock; delayed MV3 callback not tested.
- R48: simulated Web Lock timeout/cancel/retry passes; native Web Locks not tested.
- R49: reload/startup harness only; service-worker termination/restart not run.
- R50: backup/checkpoint survives session clear in mock; actual browser restart not run.
- R51: Stop before send/route hold/queued rollover exist; Stop during an unresolved state-put is not isolated.
- R52: TЗ does not uniquely assign its nine listed conditions to the eight IDs.

All R45–R52 remain NOT_RUN_AS_SPECIFIED.
