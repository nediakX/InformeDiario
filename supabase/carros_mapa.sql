-- Carros de la app (mapa de sitios y todos los informes que usan la lista de carros).
-- Ejecutar en el SQL Editor de Supabase. Sirve tanto para instalar la tabla por primera vez como
-- para actualizarla si ya se ejecutó una versión anterior (todo es idempotente).
--
-- Cada fila es un carro de la división:
--  - carro nuevo agregado desde la app (sin fila fija en el código) → se borra de verdad.
--  - carro que ya existe en la app → sus cambios (nombre, coordenadas) se guardan aquí; "ocultar" lo quita
--    de las listas sin borrar el catálogo original.
-- Solo las cuentas con sesión pueden leer y escribir; la app limita quién puede editar (supervisor,
-- jefe de turno, ingeniero especialista y administrador), igual que el resto de los permisos de la app.

create table if not exists public.carros_mapa (
  division text not null,
  carro text not null,
  nombre text,
  lat double precision check (lat is null or lat between -90 and 90),
  lon double precision check (lon is null or lon between -180 and 180),
  oculto boolean not null default false,
  actualizado_en timestamptz not null default now(),
  primary key (division, carro)
);

-- Para instalaciones anteriores de la tabla:
alter table public.carros_mapa add column if not exists nombre text;
alter table public.carros_mapa add column if not exists oculto boolean not null default false;
alter table public.carros_mapa alter column lat drop not null;
alter table public.carros_mapa alter column lon drop not null;

alter table public.carros_mapa enable row level security;

drop policy if exists "carros_mapa leer" on public.carros_mapa;
drop policy if exists "carros_mapa insertar" on public.carros_mapa;
drop policy if exists "carros_mapa editar" on public.carros_mapa;
drop policy if exists "carros_mapa borrar" on public.carros_mapa;

create policy "carros_mapa leer" on public.carros_mapa for select to authenticated using (true);
create policy "carros_mapa insertar" on public.carros_mapa for insert to authenticated with check (true);
create policy "carros_mapa editar" on public.carros_mapa for update to authenticated using (true) with check (true);
create policy "carros_mapa borrar" on public.carros_mapa for delete to authenticated using (true);
