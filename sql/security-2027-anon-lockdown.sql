-- 2027-01-02, ветка security/audit-2027
-- Цель: закрыть анонимный доступ (роль anon) к таблицам public.
--
-- Что показал аудит (публичный ключ из index.html, без входа):
--   notes           → 16 строк (служебные записи [[I]]/[[V]]: отпуска, поездки, конференции)
--   clinic_private  → 10 строк (пустые: только clinic_id и даты)
--   остальные таблицы отдавали 0 строк, taichi_events — 401.
--   INSERT анонимно уже блокируется RLS (42501).
--
-- Применять: Supabase → SQL Editor → Run. Проверить сразу после.
-- Откат — в конце файла.

-- 1) Снять все права с роли anon на таблицы и последовательности public.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- 2) Проверка (должно быть 0 строк доступа; выполняется отдельно после п.1):
--    а) через REST с публичным ключом:
--       curl -s "https://mkehzkobjxnjobkqeiwt.supabase.co/rest/v1/notes?select=id&limit=1" \
--            -H "apikey: sb_publishable_4RVlpOkywKmEjsnKsHpRiA_q_Af-f0v"
--       ожидается 401/403 (или пустой массив), а не строки.
--    б) в SQL Editor:
--       select table_name, privilege_type
--         from information_schema.role_table_grants
--        where grantee = 'anon' and table_schema = 'public';
--       ожидается 0 строк.
--
-- 3) Убедиться, что вход в приложение работает как раньше (База, Тайчи, Навыки продаж —
--    читают данные под ролью authenticated, её права не менялись).
--
-- ОТКАТ (вернуть как было, если что-то отвалится):
--   grant all on all tables in schema public to anon;
--   grant all on all sequences in schema public to anon;
