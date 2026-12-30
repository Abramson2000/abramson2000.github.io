/* Чистые помощники восстановления из журнала конфликтов (tingli-conflicts-v2).
   Используются страницей sync-check.html и автотестами. */
(function (root) {
  'use strict';
  function parse(v) { try { return JSON.parse(v); } catch (_) { return null; } }
  function ids(sch) { return Object.keys((sch && sch.lessons) || {}); }
  // Какие занятия различаются между двумя версиями расписания
  function diffLessons(a, b) {
    var A = parse(a) || {}, B = parse(b) || {};
    var all = ids(A).concat(ids(B).filter(function (id) { return ids(A).indexOf(id) < 0; }));
    return all.filter(function (id) {
      return JSON.stringify((A.lessons || {})[id]) !== JSON.stringify((B.lessons || {})[id]);
    });
  }
  // Взять ОДНО занятие из сохранённой версии, не откатывая остальные занятия текущего расписания
  function restoreLesson(currentJSON, adoptedJSON, id) {
    var cur = parse(currentJSON) || {}, ad = parse(adoptedJSON) || {};
    cur.lessons = cur.lessons || {};
    if (ad.lessons && ad.lessons[id] !== undefined) cur.lessons[id] = ad.lessons[id];
    else delete cur.lessons[id];
    cur.upd = Date.now();
    return JSON.stringify(cur);
  }
  // Полная замена ключа (для простых ключей: ответы ДЗ, прогресс и т. п.)
  function restoreVersion(currentJSON, adoptedJSON) { return adoptedJSON; }
  root.TingliConflictsRestore = {diffLessons: diffLessons, restoreLesson: restoreLesson, restoreVersion: restoreVersion};
})(typeof window !== 'undefined' ? window : globalThis);
