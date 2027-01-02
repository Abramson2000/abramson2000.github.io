-- 2027-01-02, ветка security/audit-2027: автоматическая проверка полного цикла.
-- Запуск на локальном PostgreSQL 17 (в пустой БД, НЕ на рабочей):
--   psql "$TEST_DB" -v ON_ERROR_STOP=1 -f test-acl-cycle.sql
-- Скрипт: строит тестовую модель (таблицы, последовательность, функции, дефолты),
-- снимает снимок, применяет fix, сверяет, применяет rollback, сверяет с исходным.

\set ON_ERROR_STOP on
begin;

-- модель: как в рабочей базе (упрощённо)
create schema if not exists modeling;
create table if not exists modeling.t1 (id serial primary key, v text);
create table if not exists modeling.t2 (id int);
create sequence if not exists modeling.s1;
create or replace function modeling.f1() returns int language sql security definer as $$ select 1 $$;
create or replace function modeling.f2() returns int language sql as $$ select 2 $$;

-- дефолты обоих владельцев (в тесте роли-заглушки не создаём — смотрим каталог)
grant usage on schema modeling to anon;
grant delete, insert, references, select, trigger, truncate, update on modeling.t1 to anon;
grant delete, insert, references, select, trigger, truncate, update on modeling.t2 to anon;
grant usage, select, update on sequence modeling.s1 to anon;
grant execute on function modeling.f1() to anon;
grant execute on function modeling.f2() to anon;

-- 1) СНИМОК
create temp table snap as
select 'tbl' k, c.relname n, c.relacl::text acl
  from pg_class c join pg_namespace ns on ns.oid=c.relnamespace
 where ns.nspname='modeling' and c.relkind in ('r','S');
insert into snap
select 'fn', p.proname, p.proacl::text from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='modeling';

-- 2) FIX (то же, что в supabase-acl-fix.sql, для модели)
revoke delete, insert, maintain, references, select, trigger, truncate, update on table modeling.t1 from anon;
revoke delete, insert, maintain, references, select, trigger, truncate, update on table modeling.t2 from anon;
revoke select, update, usage on sequence modeling.s1 from anon;
revoke execute on function modeling.f1() from anon;
revoke execute on function modeling.f1() from public;
revoke execute on function modeling.f2() from anon;
revoke execute on function modeling.f2() from public;
alter default privileges for role postgres in schema modeling revoke all on tables from anon;
alter default privileges for role postgres in schema modeling revoke all on sequences from anon;
alter default privileges for role postgres in schema modeling revoke execute on functions from anon;
alter default privileges for role postgres in schema modeling revoke execute on functions from public;

-- проверка fix: у anon нет прав, у PUBLIC нет EXECUTE на функции
do $$
declare n int;
begin
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid=c.relnamespace
   where ns.nspname='modeling' and c.relkind='r'
     and has_table_privilege('anon', c.oid, 'SELECT');
  if n<>0 then raise exception 'FIX: anon всё ещё может читать таблицы (%)', n; end if;
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
   where ns.nspname='modeling' and has_function_privilege('public', p.oid, 'EXECUTE');
  if n<>0 then raise exception 'FIX: PUBLIC всё ещё имеет EXECUTE на функции (%)', n; end if;
  raise notice 'FIX OK';
end $$;

-- 3) ROLLBACK (обратный набор)
grant delete, insert, references, select, trigger, truncate, update on modeling.t1 to anon;
grant delete, insert, references, select, trigger, truncate, update on modeling.t2 to anon;
grant usage, select, update on sequence modeling.s1 to anon;
grant execute on function modeling.f1() to anon;
grant execute on function modeling.f1() to public;
grant execute on function modeling.f2() to anon;
grant execute on function modeling.f2() to public;
alter default privileges for role postgres in schema modeling grant select, update, usage on sequences to anon;
alter default privileges for role postgres in schema modeling grant execute on functions to anon;
alter default privileges for role postgres in schema modeling grant execute on functions to public;

-- 4) СРАВНЕНИЕ: права вернулись
do $$
declare n int;
begin
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid=c.relnamespace
   where ns.nspname='modeling' and c.relkind='r'
     and has_table_privilege('anon', c.oid, 'SELECT');
  if n<>2 then raise exception 'ROLLBACK: anon должен снова читать обе таблицы, прочитано %', n; end if;
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
   where ns.nspname='modeling' and has_function_privilege('public', p.oid, 'EXECUTE');
  if n<>2 then raise exception 'ROLLBACK: PUBLIC должен снова иметь EXECUTE, %', n; end if;
  raise notice 'ROLLBACK OK: права совпали с исходными';
end $$;

rollback;
