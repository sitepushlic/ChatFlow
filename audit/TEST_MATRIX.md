# Повторный аудит 0.6.36 RC после интеграции — 13.12.2026

| Набор | Результат | Тип доказательства |
|---|---:|---|
| Полный Node suite объединённой версии | 527/527 PASS, exit 0 | Локальные unit/VM/simulation; актуальный прогон `logs/node-full-0636-f40.tap` |
| Simulation | 168/168 PASS | Synthetic DOM/storage; includes state-write retry, safety holds, F40 waits |
| State-write outage | PASS после более чем 3 неудачных попыток | Synthetic storage fault; подтверждённое сообщение не дублируется |
| Pairwise chaos | 30/30 PASS | Synthetic fault combinations |
| Endurance | 100 ответов, 10 переносов, 20 reloads | Content script reload only; no worker restart |
| Изоляция фоновых состояний в 5 mock-вкладках / 3 mock-проектах | 1/1 PASS (в составе 8 тестов background) | Node mock `background.test.js`; это не настоящий MV3 worker и не live UI |
| Полные R01–R84 | NOT_RUN_AS_SPECIFIED | Все 84 строки сохранены в `TRACEABILITY.tsv`; per-ID full steps не исполнены |
| 10 фиксированных recovery seed | 10/10 PASS | Deterministic simulation; `logs/seeded-chaos-0636.tap`, не live/MV3 |
| 3 проекта / 5 вкладок в реальном браузере | NOT_RUN | Нет совместного MV3-погона; mock-покрытие отмечено отдельно выше |
| 0.6.36 Playwright DOM | NOT_RUN | Chromium launcher завершился с кодом 127; binary отсутствует |
| Chrome MV3 / live ChatGPT | NOT_RUN | `chrome://extensions` отклонён cloud-browser URL policy |

## Дополнение после F39 — same-project independent queue

В `cleanIndependentTasks()` удалён ошибочный запрет для заранее разрешённого sibling-чата того же проекта. Добавлены два regressions: sibling dispatch разрешён; если конкретный sibling затем получает safety block, он исключается, а следующая заранее разрешённая задача того же проекта остаётся доступна. Target suite: 18/18 PASS. Повторный полный Node suite: 525/525 PASS, TAP `logs/node-full-0636-r77.tap`. Результат synthetic/mock; R77 остаётся `NOT_RUN_AS_SPECIFIED` до точного per-ID и реального MV3/ChatGPT прогона.

## Дополнение после F40 — временные UI-блокеры

Долгий таймаут отсутствующего редактора или открытого диалога теперь оставляет цикл активным/armed. Вкладка ждёт без отправки и продолжает после восстановления UI. Две regressions (отсутствие редактора >2 минут; диалог >2 минут и закрытие) прошли в simulation; suite 168/168. Полный Node suite 527/527 PASS: `logs/node-full-0636-f40.tap`. Synthetic, не live UI.

Сценарии и нагрузки Node являются синтетическими. Полное независимое заключение остаётся **FAIL / RC only**.

# Ограниченный аудит ChatFlow 0.6.35 RC — исторические результаты

Исходная база `a69854a421b62dd4aeab254463374c71f13eeed4`. Рабочая ветка `audit/codex-20261213`.

| Проверка | База | Кандидат |
|---|---:|---:|
| F25 временный неизвестный маршрут, Node | 1/6 | 6/6 |
| F33 preflight, Node | 0/5 | 5/5 |
| F34 нестабильный ответ, локальный Chromium | 0/5 | 5/5 |
| F27 частичные фрагменты, Node | 3/5 | 5/5 |
| F27 частичные фрагменты, локальный Chromium | 1/4 | 4/4 |
| F22 происхождение уведомлений, локальный Chromium | 4/15 | 15/15 |
| Сохранение настроек и таймаут панели, Node VM | 0/2 | 2/2 |
| Node suite | — | 465/465 |

A02 сообщил 30/30 целевых route/preference тестов. A04 сообщил 33/33 для смешанной разметки, reassociation и history stall. A05 сообщил 35/35 card scenarios и 9/9 network cases. A08 прошёл 97/97 focused security/queue tests. A10 повторил две целевые выборки, обе 42/42.

Полные R01–R84 по отдельности не исполнены: целевые дефекты и фиксированные seeded traces проверены синтетически, но их результаты не засчитываются вместо точных per-ID последовательностей. Pairwise 30/30, endurance 100/10/20 и seed 10/10 PASS только в Node simulation. Реальные worker restart, 3 проекта/5 вкладок, Chrome MV3 и ChatGPT остаются NOT_RUN.

Две старые проверки passive-history-safety дают 6/8 как на базе, так и на кандидате, поскольку ожидают автоматическую отправку в заблокированный чат. Живая приёмка и Chrome MV3 с реальным worker/storage не подтверждены.

## Перекрёстная per-group проверка требований

Шесть read-only ревьюеров независимо сверили диапазоны R01–R84 с исходными тестами и запустили подходящие target runs. Подробные результаты и gaps по ID сохранены в `audit/agents/MATRIX_*_2026-12-13.md`; сводка неоднозначностей ТЗ — `audit/MATRIX_REVIEW_0.6.36.md`.

| Диапазон | Target result | Ограничение |
|---|---:|---|
| R01–R12 lifecycle/counters | 28/28 + 1/1 | Unit/mock; exact per-ID sequence, same-chat/two-tab, concurrent transfers и полные пороги отсутствуют |
| R13–R20, R53–R60 DOM/history | 77/77 | Node fixtures; browser suites failed before first case |
| R21–R28 delivery/editor | 18/18 | Synthetic; late Send, real remount и focus loss не покрыты; 9 условий на 8 IDs |
| R29–R44 routes/transfers | 24/24 durable preferences; full simulation now 168/168 | Mock/synthetic; actual incident URLs, F5/update/restart/new tab IDs NOT_RUN |
| R45–R52 storage/MV3 | 3/3 + 2/2 + 8/8 + 30/30 | Mock only; nine subconditions for eight IDs, actual worker/quota NOT_RUN |
| R61–R68 network/watchdog | 38/38 | Synthetic; isolated refresh 9→10 and transfer-priority 29→30 decision boundaries 2/2; full combined network/dialog/UI sequences NOT_RUN |
| R69–R84 safety/queue/Studio | Initial 297/297; after F39 target 18/18 | Synthetic/mock; R77 same-project queue covered synthetically; R71 selected plugin, Windows notification/sound and MV3 NOT_RUN |

Эти результаты показывают доступное частичное покрытие, но **не меняют** статусы R01–R84: полные приёмочные последовательности на ID не были выполнены.
