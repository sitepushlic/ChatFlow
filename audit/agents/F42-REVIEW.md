# Независимая перекрёстная проверка F42 и source-order защиты terminal gate

Дата: 13.12.2026. Только локальный VM DOM harness; Chrome, ChatGPT и MV3 не запускались.

Проверяющий прочитал финальные изменения F41/F42 и запустил:

```text
node --test --test-name-pattern='audit F41|audit F42|manual stop prevents submission|attack: unconfirmed click' source/tests/simulation.test.js
```

Итог: **7/7 PASS**. Проверены: 240s assistant-only wait и одна отправка после возврата user nodes; terminal `NEED_USER`, `BLOCKED`, `DONE`, safety notice после ранее закреплённого tail; пустая история 65s остаётся `active/armed`, после восстановления — одна отправка; manual Stop и uncertain click не обходятся при restart/reload.

Reviewer подтвердил, что `projectGate()` вызывается в ранней ветке `!tailAvailable` перед ожиданием assistant-only DOM. В проверенных случаях риска не обнаружено. Полный suite этим reviewer-run не повторялся; live integration отсутствует.
