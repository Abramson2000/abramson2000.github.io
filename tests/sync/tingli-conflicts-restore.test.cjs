// Восстановление из журнала конфликтов: отдельное занятие расписания без отката остальных.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '../..');
const src = fs.readFileSync(path.join(root, 'tingli/conflicts-restore.js'), 'utf8');
const ctx = {}; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
const R = ctx.TingliConflictsRestore;
const sch = (lessons) => JSON.stringify({upd: 1, lessons});

test('diffLessons finds only the lessons that differ between the two saved versions', () => {
  const a = sch({one: {date: '2027-01-10', time: '10:00', upd: 1}, two: {date: '2027-01-11', time: '09:00', upd: 1}});
  const b = sch({one: {date: '2027-01-11', time: '10:00', upd: 2}, two: {date: '2027-01-11', time: '09:00', upd: 1}});
  assert.equal(JSON.stringify(R.diffLessons(a, b)), JSON.stringify(['one']));
});

test('restoring one lesson from a saved version keeps the current versions of all other lessons', () => {
  const current = sch({one: {date: '2027-01-11', time: '10:00', upd: 5}, two: {date: '2027-01-12', time: '09:00', upd: 5}, three: {date: '2027-01-13', time: '08:00', upd: 5}});
  const adopted = sch({one: {date: '2027-01-10', time: '12:00', upd: 3}, two: {date: '2027-01-11', time: '09:00', upd: 3}, three: {date: '2027-01-13', time: '08:00', upd: 3}});
  const out = JSON.parse(R.restoreLesson(current, adopted, 'one'));
  assert.equal(out.lessons.one.time, '12:00', 'выбранное занятие взято из сохранённой версии');
  assert.equal(out.lessons.two.date, '2027-01-12', 'остальные занятия не откатились');
  assert.equal(out.lessons.three.date, '2027-01-13');
  assert.ok(out.upd > 1, 'отметка времени обновлена — изменение уйдёт в облако');
});

test('restoring a lesson that exists only in the adopted version adds it without touching others', () => {
  const current = sch({one: {date: '2027-01-11', time: '10:00', upd: 5}});
  const adopted = sch({one: {date: '2027-01-11', time: '10:00', upd: 5}, extra: {date: '2027-01-20', time: '10:00', upd: 2}});
  const out = JSON.parse(R.restoreLesson(current, adopted, 'extra'));
  assert.equal(out.lessons.extra.date, '2027-01-20');
  assert.equal(out.lessons.one.time, '10:00');
});

test('restoring a lesson deleted in the adopted version removes only that lesson', () => {
  const current = sch({one: {date: '2027-01-11', time: '10:00', upd: 5}, two: {date: '2027-01-12', time: '09:00', upd: 5}});
  const adopted = sch({two: {date: '2027-01-12', time: '09:00', upd: 3}});
  const out = JSON.parse(R.restoreLesson(current, adopted, 'one'));
  assert.equal(out.lessons.one, undefined);
  assert.equal(out.lessons.two.date, '2027-01-12');
});

test('restoring one lesson keeps the other conflicts in the journal', () => {
  const storage = {data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); }};
  const local = sch({x: {date: '2027-01-10', time: '10:00', upd: 1}, y: {date: '2027-01-10', time: '13:00', upd: 1}});
  const remote = sch({x: {date: '2027-01-11', time: '11:00', upd: 2}, y: {date: '2027-01-10', time: '14:00', upd: 2}});
  storage.setItem('tingli-schedule-v1', local);
  const list = [{key: 'tingli-schedule-v1', local, remote, ts: 123}];
  storage.setItem('tingli-conflicts-v2', JSON.stringify(list));
  R.applyRestore(storage, list[0], 'remote', 'x');
  const sched = JSON.parse(storage.getItem('tingli-schedule-v1'));
  assert.equal(sched.lessons.x.time, '11:00', 'выбранное занятие заменено');
  assert.equal(sched.lessons.y.time, '13:00', 'второе занятие не тронуто');
  const log = JSON.parse(storage.getItem('tingli-conflicts-v2'));
  assert.equal(log.length, 1, 'конфликт по второму занятию остался в журнале');
  assert.equal(JSON.stringify(R.diffLessons(log[0].remote, log[0].local)), JSON.stringify(['y']));
});

test('lessonBrief shows date, time and material of the saved version', () => {
  const v = sch({x: {date: '2027-01-11', time: '11:00', material: {unit: 4, part: 12}, upd: 2}});
  assert.match(R.lessonBrief(v, 'x'), /2027-01-11/);
  assert.match(R.lessonBrief(v, 'x'), /11:00/);
  assert.match(R.lessonBrief(v, 'x'), /4\.12/);
  assert.match(R.lessonBrief(v, 'nope'), /нет/);
});
