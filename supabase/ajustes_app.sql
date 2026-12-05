-- Ajustes de la app que se pueden cambiar desde el panel de administración (pestaña Listas).
-- Ejecutar en el SQL Editor de Supabase. Es idempotente.
--
-- Cada fila reemplaza el valor de fábrica de una lista (ej.: sitios de generadores) para una división.
-- Si no hay fila, la app usa el valor de fábrica, igual que antes.

create table if not exists public.ajustes_app (
  division text not null,
  clave text not null,
  valor jsonb not null,
  actualizado_en timestamptz not null default now(),
  primary key (division, clave)
);

alter table public.ajustes_app enable row level security;

drop policy if exists "ajustes_app leer" on public.ajustes_app;
drop policy if exists "ajustes_app insertar" on public.ajustes_app;
drop policy if exists "ajustes_app editar" on public.ajustes_app;
drop policy if exists "ajustes_app borrar" on public.ajustes_app;

create policy "ajustes_app leer" on public.ajustes_app for select to authenticated using (true);
create policy "ajustes_app insertar" on public.ajustes_app for insert to authenticated with check (true);
create policy "ajustes_app editar" on public.ajustes_app for update to authenticated using (true) with check (true);
create policy "ajustes_app borrar" on public.ajustes_app for delete to authenticated using (true);
