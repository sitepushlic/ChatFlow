# Независимая повторная проверка F40

Ревьюер: ранее запущенный MATRIX_LIFECYCLE, read-only.

- Целевой запуск: `node --test --test-name-pattern='audit: editor timeout|audit: long open dialog' source/tests/simulation.test.js` — **2/2 PASS**.
- Защитный запуск по Stop, safety, NEED_USER, uncertain click, reload и off-state — **9/9 PASS** (pattern выбрал девять доступных matching cases).
- Подтверждено: editor absence >120 simulated seconds keeps phase active/armed and sends zero; UI recovery triggers one send. Open dialog >120 seconds with confirmed answer keeps waiting/armed and does not duplicate the first send; closing dialog allows the next single send.
- Code review: safetyGate исполняется до wait-ветки; Stop(manual) disarms; unknown clicked delivery остаётся protected от retry.

Ограничение: synthetic Node/DOM, не Chrome/MV3/live ChatGPT. Не тестировалась комбинация dialog + unresolved clicked delivery. В modal wait обновляется `pending.at`, поэтому timeout/escalation ожидания откладывается до закрытия диалога; доставка всё равно не повторяется.
