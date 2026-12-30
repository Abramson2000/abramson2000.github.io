// Проверка интерфейса Тингли в Chromium: ПК, телефон, Duo 512×744.
// Сценарий: открыть ДЗ → «Написать ответ» → ввод → сохранение → перезагрузка → ответ на месте.
// Запуск: локальный сервер из корня репозитория на 8765, затем node tingli/tools/interface-check.cjs
const path = require('node:path');
let chromium;
try { ({chromium} = require('playwright')); } catch (_) { ({chromium} = require(path.join(__dirname, '../../.github/crm/node_modules/playwright'))); }
const VIEWPORTS = [
  {name: 'desktop', width: 1280, height: 900},
  {name: 'phone', width: 390, height: 844},
  {name: 'duo', width: 512, height: 744},
];
(async () => {
  const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  let bad = 0;
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({viewport: {width: vp.width, height: vp.height}});
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:8765/tingli/', {waitUntil: 'load'});
    await page.waitForTimeout(700);
    const base = await page.evaluate(() => ({overflow: document.documentElement.scrollWidth - window.innerWidth, app: document.getElementById('app').innerHTML.length}));
    await page.evaluate(() => openPart(4, 12));
    await page.waitForTimeout(400);
    const hasHw = await page.evaluate(() => document.querySelectorAll('.hw-ans-btn').length);
    await page.click('.hw-ans-btn');
    await page.waitForTimeout(400);
    const ta = await page.evaluate(() => {
      const el = document.querySelector('textarea:focus') || document.querySelector('.hw-ans') || document.querySelector('textarea');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {x: Math.round(r.x), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight};
    });
    if (ta) {
      await page.keyboard.type('测试答案');
      await page.waitForTimeout(300);
    }
    const saved = await page.evaluate(() => localStorage.getItem('tingli-hw-4-12-0'));
    await page.reload({waitUntil: 'load'});
    await page.waitForTimeout(700);
    const afterReload = await page.evaluate(() => {
      openPart(4, 12); 
      return null;
    });
    await page.waitForTimeout(400);
    const label = await page.evaluate(() => { const b = document.querySelector('.hw-ans-btn'); return b ? b.textContent.trim().slice(0, 40) : null; });
    const problems = [];
    if (base.overflow > 1) problems.push('горизонтальный скролл ' + base.overflow + 'px');
    if (!hasHw) problems.push('нет кнопок ДЗ');
    if (!ta) problems.push('поле ответа не появилось');
    else if (ta.x < 0 || ta.right > ta.vw || ta.bottom > ta.vh) problems.push('поле ответа вне экрана ' + JSON.stringify(ta));
    if (saved !== '测试答案') problems.push('ответ не сохранился: ' + JSON.stringify(saved));
    if (!label || !label.includes('测试答案')) problems.push('после перезагрузки ответа нет: ' + JSON.stringify(label));
    if (errors.length) problems.push('js-ошибки: ' + errors.join(' | ').slice(0, 200));
    console.log(vp.name + ' ' + vp.width + '×' + vp.height + ': ' + (problems.length ? 'ПРОБЛЕМЫ — ' + problems.join('; ') : 'ок' + (ta ? ' (поле ' + ta.w + '×' + ta.h + ' в ' + ta.x + ',' + ta.top + ')' : '')));
    if (problems.length) bad++;
    await page.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
