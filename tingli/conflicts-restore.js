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
  // Короткое описание занятия для экрана конфликтов: дата, время, материал
  function lessonBrief(schJSON, id) {
    var s = parse(schJSON) || {}, l = (s.lessons || {})[id];
    if (!l) return 'занятия нет';
    var mat = (l.material && l.material.unit !== undefined && l.material.unit !== null)
      ? 'материал ' + l.material.unit + (l.material.part !== undefined && l.material.part !== '' ? '.' + l.material.part : '')
      : 'без материала';
    return (l.date || '—') + ' ' + (l.time || '—') + ' · ' + mat;
  }
  // Возврат ОДНОГО занятия: пишем расписание и обновляем журнал (запись живёт, пока
  // остаются другие расхождения; решённое занятие становится одинаковым в обеих копиях).
  function applyRestore(storage, item, side, id) {
    var next = restoreLesson(storage.getItem(item.key), item[side], id);
    storage.setItem(item.key, next);
    var list = []; try { list = JSON.parse(storage.getItem('tingli-conflicts-v2') || '[]') || []; } catch (_) {}
    var out = [];
    list.forEach(function (x) {
      var mine = x.key === item.key && x.ts === item.ts && x.local === item.local && x.remote === item.remote;
      if (!mine) { out.push(x); return; }
      var fixedLocal = restoreLesson(x.local, item[side], id);
      var fixedRemote = restoreLesson(x.remote, item[side], id);
      var upd = Object.assign({}, x, {local: fixedLocal, remote: fixedRemote});
      if (x.key === 'tingli-schedule-v1') { if (diffLessons(upd.remote, upd.local).length > 0) out.push(upd); }
      else out.push(upd);
    });
    storage.setItem('tingli-conflicts-v2', JSON.stringify(out));
    return next;
  }
  root.TingliConflictsRestore = {diffLessons: diffLessons, restoreLesson: restoreLesson, restoreVersion: restoreVersion,
    lessonBrief: lessonBrief, applyRestore: applyRestore};
})(typeof window !== 'undefined' ? window : globalThis);
