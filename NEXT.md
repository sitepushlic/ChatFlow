# Актуальное продолжение — ChatFlow 0.6.36 RC — 13.12.2026

## Уже выполнено в этой ветке

- В 0.6.36 объединены кнопка Start без блокировок интерфейсом, таймаут/автоповтор lease, retry ручной проверки истории и автоматическое восстановление после длительной ошибки `state-put`.
- После F39 исправлена очередь заранее утверждённых sibling-чатов того же проекта. Cross-check подтвердил, что конкретный заблокированный sibling изолируется, а следующий разрешённый остаётся доступен.
- После F40 долгий UI dialog или отсутствие редактора не выключают диспетчер: он ждёт без отправки и продолжает после восстановления UI.
- После F44 route-race регрессии полный Node suite: 540/540 PASS; simulation 179/179 PASS; пять F44 случаев и шесть небезопасных кнопок 11/11; независимая проверка route/exception — 1/1. Изолированные watchdog decision boundaries R61 (refresh 9→10 и transfer-priority 29→30 мин) — 2/2; второй порог только откладывает reload, перенос выполняет dispatcher. Independent review `audit/agents/R61-THRESHOLD-REVIEW.md`, лог `audit/logs/r61-thresholds-0636.tap`; combined R61–R68 остаётся незакрытым. Логи `audit/logs/*f44.tap`; отчёт `audit/F44-DISPATCHER-ERROR-RECOVERY.md`; F44 cross-review `audit/agents/F44-REVIEW.md`. Целевая F41–F43: 6/6; независимая F41–F43 + Stop/uncertain-delivery проверка: 14/14. Ранее: targeted queue 18/18, 10 fixed seed 10/10, 30 pairwise fault cases и endurance 100/10/20 в синтетическом окружении.
- F41: неполный assistant-only DOM удерживает armed цикл без отправки и продолжает после возврата user history; ожидание 240 секунд, затем одна отправка. NEED_USER/BLOCKED/DONE/safety gates проверены отдельно. См. `audit/F41-TRANSCRIPT-RECOVERY.md`.
- F42: при временно пустой истории `tailAvailable` и empty-history timeout больше не переводят цикл в paused. Он ждёт без прокрутки/отправки и продолжает после восстановления; regression 65s. См. `audit/F42-HISTORY-RECOVERY.md`.
- F44: временный exception активного dispatcher/первоначального запуска и 3-минутный таймаут небезопасной кнопки больше не снимают цикл; неоднозначный клик остаётся без повторной отправки. Отдельно проверено, что явный Stop отменяет запланированный retry запуска.
- F43: подтверждённый запрос в context/project mode больше не останавливается по UI_UNSTABLE через 180s. Он остаётся waiting до стабилизации ответа без resend; terminal NEED_USER остаётся terminal. См. `audit/F43-MANAGED-REPLY-RECOVERY.md`.
- ZIP пересобран после F44: 18 файлов, SHA-256 `a8091c067d29243332d038a9026c05415032e81d62a34bda42f879e253ceac97`; zip integrity, Manifest V3/version и source/zip `content.js` проверены.

## Открытые проверки, необходимые для приёмки

1. Выполнить R01–R84 в соответствующем реальном/DOM окружении и записать последовательность, ожидаемые инварианты, артефакт и PASS/FAIL/NOT_RUN для каждого ID. Не повышать статусы на основании групповой Node-синтетики.
2. Реальные Chrome MV3 прогоны 3 проектов/5 вкладок, включая worker restart, storage outage/recovery и новые tabId. Десять фиксированных seed уже пройдены в синтетике, live их не заменяют.
3. Проверить ZIP в Chrome и ChatGPT на отдельном тестовом проекте. Сессия владельца не использовалась: локальный Chromium отсутствует, cloud Chrome запрещает доступ к `chrome://extensions`. Не обходить этот запрет.
4. Проверить разрешённое состояние уведомлений/звука в Windows и повторить тесты после обновления расширения.

Пока эти блокеры открыты, кандидат остаётся **RC / FAIL**, не готовым релизом. См. `audit/TRACEABILITY.tsv`, `audit/KNOWN_LIMITATIONS.md` и `audit/INTEGRATION_0.6.36.md`.

Примечание по матрице: R77 получил дополнительную synthetic regression после исправления F39; статус остаётся NOT_RUN_AS_SPECIFIED. В ТЗ групповые строки R21–R28, R45–R52, R69–R76 и R77–R84 по-прежнему не задают однозначную per-ID раскладку. Cross-check и пробелы сохранены в `audit/MATRIX_REVIEW_0.6.36.md`.
