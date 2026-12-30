// backup.js — выгрузка основных таблиц CRM в JSON одним файлом.
// Работает от текущей сессии: берёт токен из localStorage, ходит в Supabase REST.
(function () {
  var API = 'https://mkehzkobjxnjobkqeiwt.supabase.co';
  var KEY = 'sb_publishable_4RVlpOkywKmEjsnKsHpRiA_q_Af-f0v';
  var TABLES = ['clinics', 'people', 'notes', 'clinic_private', 'dicts', 'user_managers', 'sales_monthly', 'clinic_people'];

  function token() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('sb-') === 0 && k.indexOf('-auth-token') > 0) {
          var v = JSON.parse(localStorage.getItem(k) || 'null');
          if (v && v.access_token) return v.access_token;
        }
      }
    } catch (e) {}
    return null;
  }

  window.exportAllData = async function () {
    var t = token();
    if (!t) { alert('Сначала войдите в базу.'); return; }
    var out = { exportedAt: new Date().toISOString(), tables: {} };
    for (var i = 0; i < TABLES.length; i++) {
      var name = TABLES[i];
      const order = {clinic_private:'clinic_id', dicts:'type,value', user_managers:'email',
        sales_monthly:'clinic_id,year,month,product', clinic_people:'clinic_id,person_id'}[name] || 'id';
      const rows = [];
      let expected;
      do {
        const query = new URLSearchParams({select:'*', order, limit:'500', offset:String(rows.length)});
        const r = await fetch(API + '/rest/v1/' + name + '?' + query, {
          headers: { apikey: KEY, Authorization: 'Bearer ' + t, Prefer: 'count=exact' }, cache:'no-store'
        });
        if (!r.ok || r.headers.has('x-crm-offline')) throw Error(name + ': проверьте сеть и синхронизацию (' + r.status + ')');
        const page = await r.json();
        const total = Number((r.headers.get('content-range') || '').split('/')[1]);
        if (!Number.isSafeInteger(total) || total < 0 || !Array.isArray(page) ||
            (expected !== undefined && total !== expected) || rows.length + page.length > total ||
            (!page.length && rows.length < total)) throw Error(name + ': полнота данных не подтверждена');
        expected = total;
        rows.push(...page);
      } while (rows.length < expected);
      out.tables[name] = rows;
    }
    var blob = new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'crm-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  };
})();
