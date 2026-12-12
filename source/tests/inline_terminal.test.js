const test=require('node:test');const assert=require('node:assert/strict');const C=require('../extension/core.js');
const cases=[
['Результат\nСтатус: BLOCKED. Повторная команда «Продолжи» без результата независимой проверки сейчас не продвинет разработку.\nStudio-D1-reviewer-packet.json\nКод','BLOCKED'],
['Отчёт\n**Статус: NEED_USER.** Нужен ввод.\nФайл','NEED_USER'],
['Report\nStatus: DONE. All work complete.\nFile','DONE'],
['Report\nStatus: BLOCKED. Waiting for review.\nCONTINUE','AMBIGUOUS'],
['Статус: CONTINUE. Участие пользователя сейчас не требуется.',null],
['Возможные статусы: BLOCKED, DONE, NEED_USER\nCONTINUE',null],
['Пример:\n```text\nСтатус: BLOCKED.\n```\nCONTINUE',null],
['Пример:\n> Статус: BLOCKED.\nCONTINUE',null],
['Этот контент нельзя показать из соображений безопасности\nЕсли вам кажется, что это ошибка, поставьте этому ответу дизлайк.','SAFETY'],
['This content cannot be shown for safety reasons.\nIf you think this is an error.','SAFETY'],
['Пример:\n```\nЭтот контент нельзя показать из соображений безопасности\n```\nCONTINUE',null],
['Фраза «Этот контент нельзя показать из соображений безопасности» — пример.\nCONTINUE',null],
];
for(const [i,[text,expected]] of cases.entries())test('inline stop '+(i+1),()=>assert.equal(C.stopStatus(text),expected));
