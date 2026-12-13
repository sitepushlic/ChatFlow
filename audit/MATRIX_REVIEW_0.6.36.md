# Перекрёстная проверка матрицы R01–R84 — 0.6.36 RC

Дата: 13.12.2026. Статус сборки: **RC / приёмка не завершена**.

## Итог

Все R01–R84 сохранены как `NOT_RUN_AS_SPECIFIED`: ни один точный end-to-end сценарий не имеет полного независимого per-ID протокола с исходным состоянием, последовательностью, инвариантами и артефактом. Это не означает отсутствия тестов: ниже зафиксировано частичное synthetic/mock покрытие и отдельные тестовые результаты. Оно не засчитывается как live Chrome/MV3 или ChatGPT PASS.

В самом `CODEX_AUDIT_SPEC.md` диапазоны ID описаны группами, а не 84 отдельными строками с уникальными процедурами. В нескольких группах число перечисленных условий отличается от числа ID:

| Диапазон | ID | Перечислено условий/подслучаев | Следствие |
|---|---:|---:|---|
| R21–R28 | 8 | не менее 9 | Нельзя определить точную привязку каждого условия к ID без выбора аудитора |
| R45–R52 | 8 | не менее 9 | Та же неоднозначность для отказов recovery/state/quota/worker/backup/Stop |
| R69–R76 | 8 | 7 крупных условий | Не указан отдельный восьмой случай |
| R77–R84 | 8 | 7 крупных условий | Не указан отдельный восьмой случай |

Поэтому автоматическая нумерация подусловий как будто она исходная создала бы выдуманные критерии. В таблице ниже результаты привязаны к группам и фактически найденным тестам; приёмочные статусы не подменены.

## Перекрёстные ревьюеры и воспроизведение

Шесть отдельных read-only ревьюеров получили непересекающиеся диапазоны. Они сопоставили исходный текст ТЗ с тест-кодом и выполнили целевые Node-команды; код не редактировали.

| Диапазон | Фактический результат ревью | Что остаётся незакрытым |
|---|---|---|
| R01–R12 | 28/28 target Node + 1/1 сохранение порога, unit/mock | Нет exact per-ID sequence, same-chat/two-tab, concurrent transfers, полных границ 0/1/29/30 и счётчика off |
| R13–R20, R53–R60 | 77/77 focused Node history/core | Четыре Chromium DOM набора не стартовали: отсутствует `/usr/lib/chromium/chromium`; нет real card capture и полного per-ID доказательства |
| R21–R28 | 18/18 targeted Node delivery/preflight; после F40 добавлены 2 UI timeout recovery regressions | Нет позднего появления именно Send, реального editor remount и потери фокуса; нет live DOM |
| R29–R44 | `durable_preferences.test.js` 24/24; общая simulation 166/166 | Реальные incident URL, новая вкладка, F5, обновление расширения, restart Chrome с новыми `tabId` не проверены |
| R45–R52 | storage retry 3/3, lock 2/2, background mock 8/8, checkpoint/backup 30/30 | Реальные storage quota, service worker termination/restart, задержанный MV3 callback и Stop во время незавершённой записи не проверены |
| R69–R84 | 297/297 в `simulation`, `independent_queue_0629`, `attention`, `studio`, `managed`; после исправления F39 — `independent_queue_0629` 18/18 | Same-project sibling queue получила synthetic coverage и независимый повторный просмотр; R71 выбранный plugin и R83 реальный Windows toast/sound не проверены; live/MV3 отсутствует |

Дополнительно координатор запустил `node --test --test-name-pattern='network|offline|configured live refresh|progress resets clock|completed response discovered|initial completed history after 46|force rollover|quota .*wait|same project transient root' source/tests/core.test.js source/tests/watchdog.test.js source/tests/simulation.test.js`: **38/38 PASS**. Это synthetic. Дополнительно два изолированных watchdog boundary теста прошли: refresh 9→10 минут и решение transfer-priority 29→30 минут (`ok`→`slow`, то есть transfer получает возможность отработать без конкурирующего reload), 2/2 (`audit/logs/r61-thresholds-0636.tap`). Watchdog сам transfer не запускает; независимая проверка `audit/agents/R61-THRESHOLD-REVIEW.md`. Это закрывает только решения watchdog на границах, не полный specified sweep/комбинированную последовательность; `R64` имеет progress-reset test; `R65` — 46-minute simulated sleep; exact closed-dialog и UI timeout sequences для R66/R67 не установлены; R68 имеет manual new/forced-rollover fixtures, не live UI.

## Браузерный блокер

Целевые Playwright-скрипты по карточке контекста, маршрутам и rollover завершились **до первого сценария**. `/usr/bin/chromium` — wrapper на отсутствующий `/usr/lib/chromium/chromium`. Облачный Chrome не разрешил `chrome://extensions`; обход политики не предпринимался. Ни один результат выше не называет эти попытки browser PASS.

## Что подтверждено и что нет

- Подтверждены только обозначенные синтетические/VM/mock сценарии и результаты в таблице.
- Р01–R84 остаются `NOT_RUN_AS_SPECIFIED` до появления уникальной процедуры на ID и её точного прогона.
- Настоящий Chrome MV3 (content + worker + storage + popup), живой ChatGPT, три одновременных проекта/пять вкладок, UI/Windows notifications не проверены.
- После исходного cross-check найден F39: код запрещал заранее разрешённую независимую очередь в sibling-чате того же проекта. Ограничение исправлено, два regression-сценария проверяют same-project dispatch и изоляцию уже заблокированного sibling; `audit/F39-SAME-PROJECT-QUEUE.md`. Это повышает synthetic coverage R77, но не закрывает его как live/per-ID приёмку.
- После проверки самопауз найден F40: UI editor/dialog timeout переводил техническое ожидание в `paused`. Исправлено безопасное ожидание UI с продолжением после восстановления, два synthetic regressions; независимый review `audit/agents/MATRIX_LIFECYCLE_F40_2026-12-13.md`. Полный UI/Chrome сценарий всё ещё не принят.
- Сводная трассировка: `TRACEABILITY.tsv`; целевые логи и полный текущий Node TAP перечислены в `TEST_MATRIX.md`.
