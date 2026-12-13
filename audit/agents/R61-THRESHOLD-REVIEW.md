# Независимая проверка R61 watchdog threshold tests

Дата: 13.12.2026. Read-only cross-review; тесты Node unit/synthetic.

## Перепроверка

Команда `node --test --test-name-pattern='R61' source/tests/watchdog.test.js` — **2/2 PASS**.

- Refresh: `refreshMinutes=10`; при `stallElapsed=9 мин` результат `ok`, при `10 мин` — `recover`. Сценарий подтверждает решение watchdog на границе. Он не подтверждает, что MV3 worker реально выполнит reload в браузере.
- Transfer priority: `refreshMinutes=30`, `transferMinutes=30`; при `29 мин` результат `ok`, при `30 мин` — `slow`, `cause='transfer-priority'`. Это предотвращает reload, чтобы диспетчер мог обработать перенос. Watchdog не создаёт чат и не запускает transfer самостоятельно.

Оба случая вызывают чистую функцию `W.decision` на искусственном состоянии. Они не являются интеграционным, MV3 или live ChatGPT испытанием и не закрывают полный R61–R68 либо любой сценарий матрицы как приёмочный PASS.
