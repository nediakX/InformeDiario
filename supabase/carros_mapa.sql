-- Puntos de carros agregados desde la app (mapa de sitios). Ejecutar una vez en el SQL Editor de Supabase.
-- Solo las cuentas con sesión pueden leer; la app limita quién puede escribir (supervisor, jefe de turno,
-- ingeniero especialista y administrador), igual que el resto de los permisos de la app.

create table if not exists public.carros_mapa (
  division text not null,
  carro text not null,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  actualizado_en timestamptz not null default now(),
  primary key (division, carro)
);

alter table public.carros_mapa enable row level security;

drop policy if exists "carros_mapa leer" on public.carros_mapa;
drop policy if exists "carros_mapa insertar" on public.carros_mapa;
drop policy if exists "carros_mapa editar" on public.carros_mapa;
drop policy if exists "carros_mapa borrar" on public.carros_mapa;

create policy "carros_mapa leer" on public.carros_mapa for select to authenticated using (true);
create policy "carros_mapa insertar" on public.carros_mapa for insert to authenticated with check (true);
create policy "carros_mapa editar" on public.carros_mapa for update to authenticated using (true) with check (true);
create policy "carros_mapa borrar" on public.carros_mapa for delete to authenticated using (true);
