# F43 — Подтверждённый ответ managed/project режима переживает UI churn

Дата: 13.12.2026. ChatFlow остаётся **0.6.36 RC**; живая приёмка не пройдена.

## Причина

`completionLiveness()` после 180 секунд с видимым, но нестабильным ответом делал `halt(UI_UNSTABLE)`, если не проходила проверка `confirmedOrdinaryWork()`. Эта проверка намеренно ограничена обычным режимом и исключает `contextRun`/`independentRun`, поэтому технический UI churn снимал управляемую проектную задачу с цикла, несмотря на уже подтверждённую доставку.

## Исправление

Добавлен узкий предикат `confirmedPendingDelivery()`: фаза `waiting` или `handoff`, текущий pending отмечен `clicked` и `confirmed`, состояние не признано неопределённой доставкой. В `completionLiveness` и ожидающих timeout ветках такой запрос удерживается через `replyHold()`. Это не разрешает send и не ослабляет uncertain-delivery gate. После стабильного ответа существующий `projectGate()` и обычная проверка completion остаются обязательными.

## Доказательства

- До исправления regression с `contextRun` и меняющимся assistant transcript каждые 2 секунды более 181 секунды завершалась `paused/UI_UNSTABLE`.
- После исправления та же работа остаётся `waiting/armed`, `pending.confirmed=true`, число отправок остаётся 1 во время churn. После стабильного `CONTINUE` отправок становится 2 ровно; значит, исходный запрос не повторён.
- Отдельная terminal regression после того же удержания: `NEED_USER` даёт `paused` с `terminalStop=NEED_USER`, без дополнительной отправки.
- Целевой набор F41–F43: **6/6 PASS**. Независимая source/safety cross-check: **14/14 PASS**, отчёт `audit/agents/F43-REVIEW.md`.
- Полный Node suite после F43: **533/533 PASS**, TAP `audit/logs/node-full-0636-f43.tap`; simulation standalone — в `audit/logs/simulation-0636-f43.tap` после завершения прогона.
- Свежий RC ZIP: `dist/ChatFlow_0.6.36_RC_autorecovery.zip`, 18 файлов, SHA-256 `4d2133e4972da6990447763c54c515949ec2520d9ba274d2e2c5aa39515e07d4`.

## Ограничения

Deterministic VM DOM simulation, без реального ChatGPT/Chrome MV3. Не доказывает покрытие всех вариантов stream lifecycle, браузерного сна или скрытой/частично загруженной истории. Не заявляется как живая приёмка.
