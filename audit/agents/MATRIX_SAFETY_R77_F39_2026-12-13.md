# Независимая повторная проверка F39 / R77

Ревьюер: ранее запущенный MATRIX_SAFETY, read-only. Проверена актуальная логика `background.js` и финальный тест `independent_queue_0629.test.js`; файлы не редактировались.

- Целевой запуск: `node --test source/tests/independent_queue_0629.test.js` — **18/18 PASS**.
- First R77 test: заранее разрешённый sibling route того же проекта сохраняет очередь и получает точную задачу по claim.
- Second R77 test: после safety block первого sibling статусы становятся `['blocked','queued']`; claim заблокированного sibling отклоняется, следующий заранее одобренный sibling в том же проекте успешно получает точный prompt.
- Перекрёстная проверка кода: блокировка учитывается по chat ID; global-off, idle/unarmed, точный маршрут, уникальность и преднамеренная задача сохраняются. Очередь не формирует свободный prompt и не повторяет заблокированный чат.
- SHA-256 `background.js`: `6b9734b0e5a2fb241608f167dba8f3da64deafb2421d1095752747716b4313f3`.
- SHA-256 `independent_queue_0629.test.js`: `12f3b0e303210562de9674c747c92e372322d063063d6e568854db84d89ed8a9`.

Только Node VM/mock. Это не live Chrome, MV3 worker/storage или ChatGPT. R77 остаётся `NOT_RUN_AS_SPECIFIED` для полной приёмки.
