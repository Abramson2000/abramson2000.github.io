begin;

-- ТОЧНЫЙ ОТКАТ: возвращает ровно то, что снял fix-скрипт, и ничего больше.

grant delete, insert, maintain, references, select, trigger, truncate, update on table public.abramson_clinics to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.abramson_people to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.clinic_people to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.clinic_private to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.clinics to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.dicts to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.galya_clinics to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.galya_people to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.nastya_clinics to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.nastya_people to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.notes to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.people to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.people_guest to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.sales_monthly to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.user_managers to anon;

grant select, update, usage on sequence public.abramson_clinics_id_seq to anon;
grant select, update, usage on sequence public.abramson_people_id_seq to anon;
grant select, update, usage on sequence public.clinics_id_seq to anon;
grant select, update, usage on sequence public.dicts_id_seq to anon;
grant select, update, usage on sequence public.galya_clinics_id_seq to anon;
grant select, update, usage on sequence public.galya_people_id_seq to anon;
grant select, update, usage on sequence public.nastya_clinics_id_seq to anon;
grant select, update, usage on sequence public.nastya_people_id_seq to anon;
grant select, update, usage on sequence public.notes_id_seq to anon;
grant select, update, usage on sequence public.people_id_seq to anon;
grant select, update, usage on sequence public.sales_monthly_id_seq to anon;

grant execute on function public.can_see_private(text) to anon;
grant execute on function public.can_see_private(text) to public;
grant execute on function public.crm_role() to anon;
grant execute on function public.crm_role() to public;
grant execute on function public.current_manager() to anon;
grant execute on function public.current_manager() to public;
grant execute on function public.is_admin() to anon;
grant execute on function public.is_admin() to public;
grant execute on function public.is_boss() to anon;
grant execute on function public.is_boss() to public;
grant execute on function public.is_guest() to anon;
grant execute on function public.is_guest() to public;
grant execute on function public.is_viewer() to anon;
grant execute on function public.is_viewer() to public;
grant execute on function public.my_manager() to anon;
grant execute on function public.my_manager() to public;
grant execute on function public.recalc_clinic_money(bigint, integer) to anon;
grant execute on function public.recalc_clinic_money(bigint, integer) to public;
grant execute on function public.touch_updated_at() to anon;
grant execute on function public.touch_updated_at() to public;
grant execute on function public.trg_sales_monthly_money() to anon;
grant execute on function public.trg_sales_monthly_money() to public;

alter default privileges for role postgres in schema public grant delete, insert, maintain, references, select, trigger, truncate, update on tables to anon;
alter default privileges for role postgres in schema public grant select, update, usage on sequences to anon;
alter default privileges for role postgres in schema public grant execute on functions to anon;
alter default privileges for role postgres in schema public grant execute on functions to public;
alter default privileges for role supabase_admin in schema public grant delete, insert, maintain, references, select, trigger, truncate, update on tables to anon;
alter default privileges for role supabase_admin in schema public grant select, update, usage on sequences to anon;
alter default privileges for role supabase_admin in schema public grant execute on functions to anon;
alter default privileges for role supabase_admin in schema public grant execute on functions to public;
commit;
