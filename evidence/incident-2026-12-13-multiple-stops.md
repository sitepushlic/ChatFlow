# Инцидент 2026-12-13: повторные остановки 0.6.35 RC
Источник: ChatFlow-logs-2026-12-13T00-13-44-765Z.json, 488 событий, три вкладки. UTC. Сырые журналы не публикуются, поскольку GitHub публичный. Идентификаторы рабочих проектов опущены.

| Время 12.12 UTC | Вкладка | Событие | Подтверждённое наблюдение |
|---|---|---|---|
| 12:01:05.360 | A | other-stop / preflight-changed | sending; clicked=false в stop, confirmed=false; предшествующий pulse clicked=true, без подтверждения, work-click отсутствует; halt очистил pending. |
| 12:03:43.957 | A | route-stop / route-unrecognized | active, route=unknown, shape пуст, chat/project пустые; через 3 мс paused. |
| 12:10:17.118 | A | route-stop / route-unrecognized | active, route=unknown, shape пуст; через 5 мс paused. |
| 12:18:29.142 | A | route-stop / route-unrecognized | waiting, pending=work, confirmed=true; через 11 мс paused, pending очищен. |
| 12:49:33.304 | C | safety-stop / safety | terminal=SAFETY; две подтверждённые команды, блокировать только данную задачу; отказ не повторять. |
| 13:08:18.416 | A | other-stop / answer | UI_UNSTABLE, confirmed=true, before stop after=true, busy=false, requestTextMatches=true, replyIdPresent=true, expectedUsers=4, users=5, finalFeedback=false. 3-минутный completionLiveness вызвал halt. |
| 13:19:22.228 | B | other-stop / generation-interrupted | NETWORK_INTERRUPTED, confirmed=true, 4 команды; ранее answers=5, затем answers=0/users=0/editor=false, далее editor=true/users=5, replyIdPresent=false, online=true. Конкретный guard recoverInterruptedTransport в журнале не различим. |
Везде armed=true на автоматической остановке. Два отдельные manual-stop не считать дефектами. 13.12 00:13:36.417 вкладка A вновь active; до экспорта прошло 8 секунд, исход следующей отправки неизвестен. Остальные две последние записи paused. Не доказано, что все вкладки остановились синхронно или из-за VPN/квот.

## Исправление узкого дефекта
В core.js workRouteWait не принимал null route, поэтому step() немедленно вызывал halt. На точном same-origin / с известным ранее обычным проектным чатом новый путь loading-root удерживает исходный checkpoint без отправки/автоматического перехода. После возвращения подтверждённого маршрута существующий механизм продолжает цикл. Незнакомый распознанный чат, другой origin, ручной Stop, управляемые и независимые задания не получают разрешения на отправку. Background runUrl принимает этот hold для сохранения резервной точки. Причина видна в панели. Это кандидат на исправление, не новая принятая сборка. Полный неизвестный URL не записан, пустая shape согласуется с /.

## Фактические локальные проверки
На исходной 0.6.35: python tests/unknown_root_0635.py — 0/5; на кандидате — 5/5. node --test tests/*.test.js — 446/446. python tests/route_restart_0635.py — 11/11. Локальная Chromium-имитация и Node worker fixture, не живой ChatGPT. Полная браузерная регрессия не запускалась. См. source/test-logs/incident-20261213/SUMMARY.md.

## Открытые дефекты для Codex
1. F25: повторно подтверждён live на 0.6.35; узкий фикс root готов локально, проверить реальное MV3 и все неизвестные маршруты. Не отправлять в неизвестный чат.
2. F33: preflight-changed — объединяет несколько разных причин. Добавить отдельные reason flags по каждому guard, отличать намерение click от реального click; при подтверждённой неотправке восстановить точную команду и checkpoint после стабильного DOM, не повторять неопределённую доставку и не трогать чужой черновик.
3. F34: UI_UNSTABLE — completionLiveness очищает подтверждённый pending через 180 с. Воспроизвести исчезновение истории, expectedUsers=4 → users=5, after=true, replyIdPresent=true, finalFeedback=false. Сохранять подтверждённый запрос в техническом ожидании, повторно связывать только по достоверным признакам; не отправлять при неоднозначности. Диагностировать отдельные причины.
4. F35: NETWORK_INTERRUPTED — после пропадания DOM и прерывания recoverInterruptedTransport вызвал halt. Установить точную причину отказа, сохранять checkpoint и проверять восстановление исходной истории. Не повторять доставленный запрос без однозначного подтверждения штатной возможности и отсутствия ограничений. Проверять повторный сбой, поздний ответ, запрет повторов и ручной Stop.
5. F04: подтверждён safety-stop отдельной задачи; независимую заранее разрешённую работу того же проекта проверить отдельно. Не обходить отказ.
