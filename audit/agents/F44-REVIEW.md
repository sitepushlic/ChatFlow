# Независимая перекрёстная проверка F44

Дата: 13.12.2026. Read-only review исходников и локальной ветки. Испытания — VM/synthetic.

## Проверки и результат

- Первичный targeted review после F44: 23/23 PASS. Подтверждены confirmed/ambiguous-click handling, Stop/terminal guards, exact draft, F41–F43.
- После добавления startup recovery и сброса backoff: 21/21 PASS. Ревьюер отметил, что `dispatcherFailures` должен сбрасываться после успешного шага; исправлено в `finally`.
- Перекрёстная проверка обнаружила Stop bypass: ручной Stop не очищал сохранённый `startRetry`, и следующий tick мог повторить запуск. Исправлено: manual `halt()` удаляет `startRetry`, retry branch требует `armed`, startup catch требует тот же epoch и исходный canonical route.
- Регрессия `audit F44: trusted Stop cancels a scheduled startup recovery` добавлена; targeted после фикса Stop: 22/22 PASS. Подтверждены `armed=false`, удалённый retry и 0 sends.
- После заключительного route-binding guard полный Node suite — 540/540 PASS, simulation — 179/179 PASS; targeted F44 + шесть unsafe controls — 11/11 PASS. Это локальные VM/synthetic проверки.
- Независимая приёмка окончательного ZIP/TAP после пересборки: archive SHA `a8091c067d29243332d038a9026c05415032e81d62a34bda42f879e253ceac97`; ZIP integrity, Manifest V3 0.6.36, packaged/source `content.js` exact match. Live acceptance не выполнена.
- Отдельная route/exception регрессия теперь добавлена. Независимый маршрутный reviewer запустил `node --test --test-name-pattern='startup DOM exception after route change' source/tests/simulation.test.js`: **1/1 PASS**. Тест меняет URL непосредственно внутри DOM fault injection; после 15 тиков `startRetry` отсутствует и отправок 0. VM only.
- Изолированный целевой TAP сохранён в `audit/logs/f44-focused-0636-f44.tap` (11/11 PASS).

## Ограничения

В этой среде нет подтверждённого Chrome MV3/ChatGPT live acceptance. Эта проверка не закрывает R01–R84, многопроектный live стресс, Windows notifications или worker restart. Итоговый release verdict остаётся **RC / acceptance incomplete**.
