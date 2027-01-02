-- 2027-01-02, ветка security/audit-2027 (исправлено по замечаниям второго агента)
-- Закрытие анонимного доступа к рабочей Supabase (проект mkehzkobjxnjobkqeiwt).
-- Основано на снимке прав от 02.01.2027 19:10 МСК.
-- В снимке anon реально имел гранты на 14 таблиц, представление people_guest, 11 последовательностей и 11 функций.
-- china_entries, taichi_events и china_save(uuid, uuid, uuid, jsonb) грантов anon не имели — не трогаем.
-- authenticated/service_role не затронуты (у authenticated собственные прямые гранты EXECUTE на все функции).
begin;

-- 1. Таблицы и представление (ровно 8 прав на каждый объект)

revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.abramson_clinics from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.abramson_people from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.clinic_people from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.clinic_private from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.clinics from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.dicts from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.galya_clinics from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.galya_people from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.nastya_clinics from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.nastya_people from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.notes from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.people from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.people_guest from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.sales_monthly from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table public.user_managers from anon;

-- 2. Последовательности

revoke select, update, usage on sequence public.abramson_clinics_id_seq from anon;
revoke select, update, usage on sequence public.abramson_people_id_seq from anon;
revoke select, update, usage on sequence public.clinics_id_seq from anon;
revoke select, update, usage on sequence public.dicts_id_seq from anon;
revoke select, update, usage on sequence public.galya_clinics_id_seq from anon;
revoke select, update, usage on sequence public.galya_people_id_seq from anon;
revoke select, update, usage on sequence public.nastya_clinics_id_seq from anon;
revoke select, update, usage on sequence public.nastya_people_id_seq from anon;
revoke select, update, usage on sequence public.notes_id_seq from anon;
revoke select, update, usage on sequence public.people_id_seq from anon;
revoke select, update, usage on sequence public.sales_monthly_id_seq from anon;

-- 3. Функции: снять EXECUTE у anon и у PUBLIC (11 функций; 8 из них SECURITY DEFINER)

revoke execute on function public.can_see_private(text) from anon;
revoke execute on function public.can_see_private(text) from public;
revoke execute on function public.crm_role() from anon;
revoke execute on function public.crm_role() from public;
revoke execute on function public.current_manager() from anon;
revoke execute on function public.current_manager() from public;
revoke execute on function public.is_admin() from anon;
revoke execute on function public.is_admin() from public;
revoke execute on function public.is_boss() from anon;
revoke execute on function public.is_boss() from public;
revoke execute on function public.is_guest() from anon;
revoke execute on function public.is_guest() from public;
revoke execute on function public.is_viewer() from anon;
revoke execute on function public.is_viewer() from public;
revoke execute on function public.my_manager() from anon;
revoke execute on function public.my_manager() from public;
revoke execute on function public.recalc_clinic_money(bigint, integer) from anon;
revoke execute on function public.recalc_clinic_money(bigint, integer) from public;
revoke execute on function public.touch_updated_at() from anon;
revoke execute on function public.touch_updated_at() from public;
revoke execute on function public.trg_sales_monthly_money() from anon;
revoke execute on function public.trg_sales_monthly_money() from public;

-- 4. Дефолтные права обоих владельцев в схеме public.
 --    Важно: у функций в PostgreSQL есть встроенный дефолт EXECUTE для PUBLIC (acldefault('f')).
 --    Поэтому одного revoke у anon мало: снимаем EXECUTE и с PUBLIC в ALTER DEFAULT PRIVILEGES.
 --    Область ограничена schema public — другие схемы не затрагиваются.

alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
alter default privileges for role postgres in schema public revoke execute on functions from public;
alter default privileges for role supabase_admin in schema public revoke all on tables from anon;
alter default privileges for role supabase_admin in schema public revoke all on sequences from anon;
alter default privileges for role supabase_admin in schema public revoke execute on functions from anon;
alter default privileges for role supabase_admin in schema public revoke execute on functions from public;
commit;
