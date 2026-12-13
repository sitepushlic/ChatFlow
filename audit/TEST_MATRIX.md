# Повторный аудит 13.12.2026

## Итоги актуального прохода

| Набор | Результат | Тип доказательства |
|---|---:|---|
| Полный Node suite | 512/512 PASS, exit 0 | Локальные unit/VM/simulation; лог logs/node-full-512.tap |
| Simulation | 156/156 PASS | Synthetic DOM/storage/fault simulation; включает bootstrap retry, 30 парных отказов и endurance test |
| History + simulation после исправления retry | 162/162 PASS | Regression + synthetic dispatch |
| Парные chaos-комбинации | 30/30 PASS | 10 fault classes, pairs; no duplicate send invariant; synthetic only |
| Endurance simulation | 100 replies, 10 transfers, 20 tab reloads | Content-script reinitialization only; no real MV3 worker restart |
| Routing + simulation + durable preferences | 219/219 PASS | Перекрывающаяся targeted выборка A02 |
| Delivery/recovery/watchdog | 138/138 PASS | Перекрывающаяся targeted выборка A03 |
| Storage/checkpoint/activation | 32/32 PASS | Перекрывающаяся targeted выборка A07 |
| Security/independent queue | 20/20 PASS | Synthetic tests A08 |
| Settings/activation | 26/26 PASS | Targeted tests A06 |
| DOM classifier core | 71/71 PASS | Unit/classifier only, not live page |
| Playwright Python browser suite | NOT RUN | Chromium wrapper targets missing /usr/lib/chromium/chromium; 61 files found |
| Chrome MV3 / live ChatGPT | NOT RUN | chrome://extensions blocked by cloud-browser URL policy |
| Полная приёмка R01–R84 | NOT RUN as specified | Individual acceptance sequences/invariants not all exercised; see TRACEABILITY.tsv |
| 30 парных chaos | 30/30 PASS | Synthetic pairwise simulation; see CHAOS_2026-12-13.md |
| Endurance 100/10/20 | PASS in simulation | 100 replies, 10 transfers, 20 content-script reloads; real worker restarts NOT RUN |
| Multi-tab stress on 3 projects / 5 tabs | NOT RUN | No live Chrome MV3 worker/storage run |

Counts from focused agents overlap; do not add them. A09 independently ran 480/480 before the final chaos/stress tests were added; coordinator reran the full suite at 512/512. Previous audit section below is historical and its 465-test count is superseded. Earlier local-Chromium passes were not repeated this turn and are not represented as current live evidence.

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

Полная матрица R01–R84 не завершена. Закрыты целевые сценарии воспроизведённых дефектов. Остальные статусы NOT_RUN, включая 30 хаос-комбинаций, 10 seed, 100 ответов, 10 переносов, 20 перезапусков и пять реальных вкладок. Эти локальные фикстуры не являются живой приёмкой ChatGPT.

Две старые проверки passive-history-safety дают 6/8 как на базе, так и на кандидате, поскольку ожидают автоматическую отправку в заблокированный чат. Живая приёмка и Chrome MV3 с реальным worker/storage не подтверждены.
