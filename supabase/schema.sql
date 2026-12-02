-- Ejecuta este script en el SQL Editor de tu proyecto Supabase
-- (https://supabase.com/dashboard/project/_/sql/new). Se puede volver a ejecutar sin problema.
--
-- Crea: usuarios (perfiles con aprobación manual y rol de administrador), las tablas
-- compartidas de borradores, el bucket de fotos y las políticas de acceso.
--
-- ACCESO: solo las cuentas APROBADAS por un administrador pueden leer o modificar informes.
-- Al registrarse, la cuenta queda "pendiente". Para crear el PRIMER administrador, regístrate
-- en la app y luego ejecuta (con tu correo):
--
--   update public.perfiles set estado = 'aprobado', es_admin = true where email = 'tu-correo@ejemplo.cl';
--
-- Después, los demás usuarios se aprueban desde la app (Panel de administración → Usuarios).

-- ===========================================================================
-- Usuarios: perfiles, aprobación y rol de administrador
-- ===========================================================================

-- Mantiene updated_at al día en cada edición (se usa en varias tablas).
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  nombre text not null default '',
  rut text,
  faena text check (faena in ('rajo_inca', 'andina')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  es_admin boolean not null default false,
  aprobado_por uuid references auth.users (id) on delete set null,
  aprobado_at timestamptz,
  ultimo_acceso timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists perfiles_rut_unico on public.perfiles (rut) where rut is not null;
create index if not exists perfiles_estado_idx on public.perfiles (estado);

drop trigger if exists perfiles_set_updated_at on public.perfiles;
create trigger perfiles_set_updated_at
before update on public.perfiles
for each row execute function public.set_updated_at();

-- Al registrarse (auth.users), se crea su perfil "pendiente" con los datos del formulario.
-- Solo se toman nombre, RUT y faena: el estado y el rol NUNCA vienen del navegador.
create or replace function public.crear_perfil_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfiles (id, email, nombre, rut, faena)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'nombre', ''),
    nullif(new.raw_user_meta_data ->> 'rut', ''),
    nullif(new.raw_user_meta_data ->> 'faena', '')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.crear_perfil_usuario();

-- Cuentas que se registraron ANTES de ejecutar este script: se les crea su perfil (pendiente).
insert into public.perfiles (id, email, nombre, rut, faena)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'nombre', ''),
  nullif(u.raw_user_meta_data ->> 'rut', ''),
  case when u.raw_user_meta_data ->> 'faena' in ('rajo_inca', 'andina') then u.raw_user_meta_data ->> 'faena' end
from auth.users u
where u.email is not null
on conflict do nothing;

-- Funciones que usan las políticas (security definer: leen perfiles sin quedar en bucle con su RLS).
create or replace function public.es_usuario_aprobado()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and estado = 'aprobado');
$$;

create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and estado = 'aprobado' and es_admin);
$$;

-- División de la cuenta (según la faena del registro). Cada usuario ve y modifica solo los informes
-- de su división; los administradores ven ambas.
create or replace function public.mi_division()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case faena when 'andina' then 'andina' else 'el_salvador' end
  from public.perfiles where id = auth.uid();
$$;

create or replace function public.puede_ver_division(p_division text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.es_usuario_aprobado() and (public.es_admin() or p_division = public.mi_division());
$$;

-- Cada usuario registra su último acceso (no puede cambiar nada más de su perfil).
create or replace function public.registrar_acceso()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.perfiles set ultimo_acceso = now() where id = auth.uid();
$$;

revoke all on function public.registrar_acceso() from public, anon;
grant execute on function public.registrar_acceso() to authenticated;

alter table public.perfiles enable row level security;

-- Cada uno ve su propio perfil; los administradores ven todos.
drop policy if exists "perfiles_select" on public.perfiles;
create policy "perfiles_select" on public.perfiles
for select to authenticated using (id = auth.uid() or public.es_admin());

-- Solo un administrador cambia estados y roles (nadie puede aprobarse a sí mismo).
drop policy if exists "perfiles_update_admin" on public.perfiles;
create policy "perfiles_update_admin" on public.perfiles
for update to authenticated using (public.es_admin()) with check (public.es_admin());

-- Quién guardó por última vez cada borrador (para las estadísticas del panel de administración).
-- Lo completa la base de datos con el usuario de la sesión: no depende del navegador.
create or replace function public.set_actualizado_por()
returns trigger
language plpgsql
security invoker
as $$
begin
  new.actualizado_por = auth.uid();
  return new;
end;
$$;

-- ===========================================================================
-- Informe Diario
-- ===========================================================================

create table if not exists public.borradores (
  id uuid primary key,
  turno text not null check (turno in ('dia', 'noche')),
  fecha date not null,
  faena text,
  letra_turno text,
  contrato text,
  version text,
  servicio text,
  creado_nombre text,
  creado_cargo text,
  revisado_text text,
  autorizado_nombre text,
  autorizado_cargo text,
  personal jsonb not null default '[]',
  actividades jsonb not null default '[]',
  observaciones jsonb not null default '[]',
  evidence_blocks jsonb not null default '[]',
  vertiv_carro_photos jsonb not null default '[]',
  vertiv_item_photos jsonb not null default '[]',
  saved_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- División a la que pertenece cada informe (los existentes son de El Salvador).
alter table public.borradores add column if not exists division text not null default 'el_salvador'
  check (division in ('el_salvador', 'andina'));
create index if not exists borradores_division_fecha_idx on public.borradores (division, fecha);
-- Marca de "finalizado a mano": un informe finalizado deja de aparecer en la lista para continuar.
alter table public.borradores add column if not exists finalizado_en timestamptz;
-- Turno noche que no se realizó: el informe no muestra campos vacíos y no cuenta en los KPI.
alter table public.borradores add column if not exists sin_turno boolean not null default false;
alter table public.borradores add column if not exists sin_turno_motivo text;

alter table public.borradores enable row level security;

-- Acceso compartido entre cuentas APROBADAS de la misma división (los administradores ven ambas).
drop policy if exists "borradores_select_shared" on public.borradores;
create policy "borradores_select_shared" on public.borradores
for select to authenticated using (public.puede_ver_division(division));

drop policy if exists "borradores_insert_shared" on public.borradores;
create policy "borradores_insert_shared" on public.borradores
for insert to authenticated with check (public.puede_ver_division(division));

drop policy if exists "borradores_update_shared" on public.borradores;
create policy "borradores_update_shared" on public.borradores
for update to authenticated using (public.puede_ver_division(division)) with check (public.puede_ver_division(division));

drop policy if exists "borradores_delete_shared" on public.borradores;
create policy "borradores_delete_shared" on public.borradores
for delete to authenticated using (public.puede_ver_division(division));

drop trigger if exists borradores_set_updated_at on public.borradores;
create trigger borradores_set_updated_at
before update on public.borradores
for each row execute function public.set_updated_at();

-- Habilita Realtime para que los cambios se vean al instante en otros dispositivos.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'borradores'
  ) then
    alter publication supabase_realtime add table public.borradores;
  end if;
end $$;

-- Bucket público para las fotos de evidencia.
insert into storage.buckets (id, name, public)
values ('evidencias', 'evidencias', true)
on conflict (id) do nothing;

drop policy if exists "evidencias_public_read" on storage.objects;
create policy "evidencias_public_read" on storage.objects
for select to authenticated using (bucket_id = 'evidencias' and public.es_usuario_aprobado());

drop policy if exists "evidencias_shared_insert" on storage.objects;
create policy "evidencias_shared_insert" on storage.objects
for insert to authenticated with check (bucket_id = 'evidencias' and public.es_usuario_aprobado());

drop policy if exists "evidencias_shared_update" on storage.objects;
create policy "evidencias_shared_update" on storage.objects
for update to authenticated using (bucket_id = 'evidencias' and public.es_usuario_aprobado()) with check (bucket_id = 'evidencias' and public.es_usuario_aprobado());

drop policy if exists "evidencias_shared_delete" on storage.objects;
create policy "evidencias_shared_delete" on storage.objects
for delete to authenticated using (bucket_id = 'evidencias' and public.es_usuario_aprobado());

-- ---------------------------------------------------------------------------
-- Borradores de Mantenimiento de Generador, Informe de Falla — Carro e Informe
-- de Cierre: una sola tabla genérica. "tipo" los distingue y "datos" (JSONB)
-- guarda el formulario completo, así no hace falta migrar al agregar campos.
-- ---------------------------------------------------------------------------
create table if not exists public.borradores_otros (
  id uuid primary key,
  tipo text not null check (tipo in ('mantenimiento', 'falla', 'cierre', 'checklist_camioneta', 'cpe')),
  titulo text,
  fecha date not null,
  datos jsonb not null default '{}',
  saved_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Tipos de informe admitidos (se actualiza en bases creadas con versiones anteriores).
alter table public.borradores_otros drop constraint if exists borradores_otros_tipo_check;
alter table public.borradores_otros add constraint borradores_otros_tipo_check
  check (tipo in ('mantenimiento', 'falla', 'cierre', 'checklist_camioneta', 'cpe'));

create index if not exists borradores_otros_tipo_saved_at_idx
  on public.borradores_otros (tipo, saved_at desc);

alter table public.borradores_otros add column if not exists division text not null default 'el_salvador'
  check (division in ('el_salvador', 'andina'));
create index if not exists borradores_otros_division_tipo_idx on public.borradores_otros (division, tipo, saved_at desc);

alter table public.borradores_otros enable row level security;

-- La columna actualizado_por se crea antes de las políticas que la usan.
alter table public.borradores_otros add column if not exists actualizado_por uuid references auth.users (id) on delete set null;
alter table public.borradores_otros add column if not exists finalizado_en timestamptz;

drop policy if exists "borradores_otros_select_shared" on public.borradores_otros;
create policy "borradores_otros_select_shared" on public.borradores_otros
for select to authenticated using (
  public.puede_ver_division(division)
  and (tipo <> 'checklist_camioneta'
       or public.es_admin()
       or coalesce(datos->>'propietarioId', actualizado_por::text) = auth.uid()::text)
);

drop policy if exists "borradores_otros_insert_shared" on public.borradores_otros;
create policy "borradores_otros_insert_shared" on public.borradores_otros
for insert to authenticated with check (
  public.puede_ver_division(division)
  and (tipo <> 'checklist_camioneta'
       or coalesce(datos->>'propietarioId', auth.uid()::text) = auth.uid()::text)
);

drop policy if exists "borradores_otros_update_shared" on public.borradores_otros;
create policy "borradores_otros_update_shared" on public.borradores_otros
for update to authenticated
using (
  public.puede_ver_division(division)
  and (tipo <> 'checklist_camioneta'
       or public.es_admin()
       or coalesce(datos->>'propietarioId', actualizado_por::text) = auth.uid()::text)
)
with check (
  public.puede_ver_division(division)
  and (tipo <> 'checklist_camioneta'
       or public.es_admin()
       or coalesce(datos->>'propietarioId', auth.uid()::text) = auth.uid()::text)
);

drop policy if exists "borradores_otros_delete_shared" on public.borradores_otros;
create policy "borradores_otros_delete_shared" on public.borradores_otros
for delete to authenticated using (
  public.puede_ver_division(division)
  and (tipo <> 'checklist_camioneta'
       or public.es_admin()
       or coalesce(datos->>'propietarioId', actualizado_por::text) = auth.uid()::text)
);

create or replace function public.vehiculos_checklist(p_division text)
returns table (id uuid, fecha date, datos jsonb, saved_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (upper(regexp_replace(coalesce(b.datos->>'patente', ''), '[^A-Za-z0-9]', '', 'g')))
    b.id,
    b.fecha,
    jsonb_build_object(
      'patente', b.datos->>'patente',
      'marca', b.datos->>'marca',
      'modelo', b.datos->>'modelo',
      'anio', b.datos->>'anio',
      'fechaUltimaMantencion', b.datos->>'fechaUltimaMantencion',
      'kmProximaMantencion', b.datos->>'kmProximaMantencion',
      'fechaControlLicencia', b.datos->>'fechaControlLicencia',
      'fechaExtintor', b.datos->>'fechaExtintor'
    ) as datos,
    b.saved_at
  from public.borradores_otros b
  where b.tipo = 'checklist_camioneta'
    and b.division = p_division
    and coalesce(b.datos->>'patente', '') <> ''
    and public.puede_ver_division(p_division)
  order by upper(regexp_replace(coalesce(b.datos->>'patente', ''), '[^A-Za-z0-9]', '', 'g')), b.saved_at desc;
$$;

revoke execute on function public.vehiculos_checklist(text) from public, anon;
grant execute on function public.vehiculos_checklist(text) to authenticated;

drop trigger if exists borradores_otros_set_updated_at on public.borradores_otros;
create trigger borradores_otros_set_updated_at
before update on public.borradores_otros
for each row execute function public.set_updated_at();

-- Realtime (solo la agrega si todavía no está en la publicación).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'borradores_otros'
  ) then
    alter publication supabase_realtime add table public.borradores_otros;
  end if;
end $$;

-- IMPORTANTE: si tu proyecto es reciente, ve a
-- Project Settings > Data API > y confirma que el esquema "public" está expuesto
-- (algunos proyectos nuevos ya no exponen tablas nuevas automáticamente).

-- ===========================================================================
-- Autoría de los borradores (para el panel de administración)
-- ===========================================================================
alter table public.borradores add column if not exists actualizado_por uuid references auth.users (id) on delete set null;

drop trigger if exists borradores_set_actualizado_por on public.borradores;
create trigger borradores_set_actualizado_por
before insert or update on public.borradores
for each row execute function public.set_actualizado_por();

drop trigger if exists borradores_otros_set_actualizado_por on public.borradores_otros;
create trigger borradores_otros_set_actualizado_por
before insert or update on public.borradores_otros
for each row execute function public.set_actualizado_por();

-- Realtime de perfiles: la app se entera al instante cuando un administrador aprueba una cuenta.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'perfiles'
  ) then
    alter publication supabase_realtime add table public.perfiles;
  end if;
end $$;

-- ===========================================================================
-- Panel de administración: usuarios en línea (presencia)
-- ===========================================================================
-- Cada sesión abierta envía un "latido" cada minuto con la pantalla en que está. Un usuario se
-- considera "en línea" si su último latido tiene menos de 2 minutos. Solo los administradores
-- pueden ver esta tabla; cada usuario solo escribe su propia fila (a través de las funciones).
create table if not exists public.presencia (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  ultimo_visto timestamptz not null default now(),
  conectado_desde timestamptz not null default now(),
  pantalla text,
  dispositivo text
);

alter table public.presencia enable row level security;

drop policy if exists "presencia_select_admin" on public.presencia;
create policy "presencia_select_admin" on public.presencia
for select to authenticated using (public.es_admin());

-- Latido: actualiza (o crea) la presencia del usuario actual. Si llevaba más de 5 minutos sin
-- latidos, se cuenta como una conexión nueva ("conectado desde").
create or replace function public.latido(p_pantalla text, p_dispositivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.es_usuario_aprobado() then
    return;
  end if;
  insert into public.presencia (usuario_id, ultimo_visto, conectado_desde, pantalla, dispositivo)
  values (auth.uid(), now(), now(), left(p_pantalla, 80), left(p_dispositivo, 40))
  on conflict (usuario_id) do update set
    conectado_desde = case
      when public.presencia.ultimo_visto < now() - interval '5 minutes' then now()
      else public.presencia.conectado_desde
    end,
    ultimo_visto = now(),
    pantalla = excluded.pantalla,
    dispositivo = excluded.dispositivo;
end;
$$;

-- Al cerrar sesión: deja de aparecer en línea de inmediato.
create or replace function public.salir()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.presencia set ultimo_visto = now() - interval '10 minutes' where usuario_id = auth.uid();
$$;

revoke all on function public.latido(text, text) from public, anon;
revoke all on function public.salir() from public, anon;
grant execute on function public.latido(text, text) to authenticated;
grant execute on function public.salir() to authenticated;

-- ===========================================================================
-- Panel de administración: registro de actividad (bitácora)
-- ===========================================================================
create table if not exists public.actividad (
  id bigint generated always as identity primary key,
  usuario_id uuid references auth.users (id) on delete set null default auth.uid(),
  tipo text not null,
  detalle text not null default '',
  referencia text,
  creado_at timestamptz not null default now()
);

create index if not exists actividad_creado_at_idx on public.actividad (creado_at desc);
create index if not exists actividad_usuario_idx on public.actividad (usuario_id, creado_at desc);

alter table public.actividad enable row level security;

-- Solo los administradores leen la bitácora; cada usuario aprobado registra SUS propios eventos
-- (inicio/cierre de sesión, Word generados). Nadie puede editar ni borrar registros desde la app.
drop policy if exists "actividad_select_admin" on public.actividad;
create policy "actividad_select_admin" on public.actividad
for select to authenticated using (public.es_admin());

drop policy if exists "actividad_insert_propia" on public.actividad;
create policy "actividad_insert_propia" on public.actividad
for insert to authenticated with check (usuario_id = auth.uid() and public.es_usuario_aprobado());

-- Eventos que registra la base de datos sola: informes creados/eliminados y cambios de cuentas.
create or replace function public.auditar_borrador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_detalle text;
  v_ref text;
begin
  if TG_TABLE_NAME = 'borradores' then
    v_ref := coalesce(new.id, old.id)::text;
    v_detalle := 'Informe Diario ' || to_char(coalesce(new.fecha, old.fecha), 'DD-MM-YYYY') || ' · '
      || case coalesce(new.turno, old.turno) when 'dia' then 'Día' else 'Noche' end;
  else
    v_ref := coalesce(new.id, old.id)::text;
    v_detalle := case coalesce(new.tipo, old.tipo)
        when 'checklist_camioneta' then 'Checklist camioneta'
        else initcap(coalesce(new.tipo, old.tipo)) end
      || ' · ' || coalesce(new.titulo, old.titulo, '');
  end if;
  if coalesce(new.division, old.division) = 'andina' then
    v_detalle := v_detalle || ' · Andina';
  end if;
  v_tipo := case TG_OP when 'INSERT' then 'informe_creado' else 'informe_eliminado' end;
  insert into public.actividad (usuario_id, tipo, detalle, referencia) values (auth.uid(), v_tipo, v_detalle, v_ref);
  return null;
end;
$$;

drop trigger if exists borradores_auditar on public.borradores;
create trigger borradores_auditar
after insert or delete on public.borradores
for each row execute function public.auditar_borrador();

drop trigger if exists borradores_otros_auditar on public.borradores_otros;
create trigger borradores_otros_auditar
after insert or delete on public.borradores_otros
for each row execute function public.auditar_borrador();

-- Informe Diario que cambia de fecha o de turno (noviembre 2026): el informe "se mueve" a otro día y el día original
-- queda sin informe, sin que nada se elimine. Queda en la bitácora quién lo movió y de qué día a cuál.
create or replace function public.auditar_borrador_movido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.fecha is distinct from old.fecha or new.turno is distinct from old.turno then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (
      auth.uid(),
      'informe_movido',
      'Informe Diario ' || to_char(old.fecha, 'DD-MM-YYYY') || ' · ' || case old.turno when 'dia' then 'Día' else 'Noche' end
        || ' → ' || to_char(new.fecha, 'DD-MM-YYYY') || ' · ' || case new.turno when 'dia' then 'Día' else 'Noche' end
        || case when new.division = 'andina' then ' · Andina' else '' end,
      new.id::text
    );
  end if;
  return null;
end;
$$;

drop trigger if exists borradores_auditar_movido on public.borradores;
create trigger borradores_auditar_movido
after update on public.borradores
for each row execute function public.auditar_borrador_movido();

create or replace function public.auditar_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if TG_OP = 'INSERT' then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (new.id, 'cuenta_registrada', coalesce(nullif(new.nombre, ''), new.email), new.id::text);
    return null;
  end if;
  if new.estado is distinct from old.estado then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (auth.uid(), 'cuenta_' || new.estado, coalesce(nullif(new.nombre, ''), new.email), new.id::text);
  end if;
  if new.es_admin is distinct from old.es_admin then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (auth.uid(), case when new.es_admin then 'admin_otorgado' else 'admin_quitado' end,
            coalesce(nullif(new.nombre, ''), new.email), new.id::text);
  end if;
  if new.faena is distinct from old.faena then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (auth.uid(), 'division_cambiada',
            coalesce(nullif(new.nombre, ''), new.email) || ' → '
              || case new.faena when 'andina' then 'División Andina' else 'División El Salvador' end,
            new.id::text);
  end if;
  return null;
end;
$$;

drop trigger if exists perfiles_auditar on public.perfiles;
create trigger perfiles_auditar
after insert or update on public.perfiles
for each row execute function public.auditar_perfil();

-- ===========================================================================
-- Panel de administración: uso de almacenamiento y fotos huérfanas
-- ===========================================================================
-- Tamaño de la base de datos y de las fotos (para compararlo con el límite del plan).
create or replace function public.uso_almacenamiento()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.es_admin() then
    raise exception 'Solo administradores';
  end if;
  return json_build_object(
    'db_bytes', pg_database_size(current_database()),
    'fotos_bytes', (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'evidencias'),
    'fotos_cantidad', (select count(*) from storage.objects where bucket_id = 'evidencias')
  );
end;
$$;

-- Fotos del bucket que ningún informe usa (copias duplicadas antiguas, borradores eliminados…).
-- Protecciones (por la pérdida de fotos de un turno pasado):
--  * Se buscan referencias en TODA la fila de cada borrador y de cada borrador de otros informes.
--  * Nunca se listan fotos de una carpeta de un borrador que todavía existe (borradores/<id>/...).
--  * Se excluyen las subidas de los últimos 30 días.
-- Las fotos se borran desde la app (API de Storage), nunca con SQL, para que se eliminen de verdad.
create or replace function public.fotos_huerfanas()
returns table (nombre text, bytes bigint, creado_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_texto text;
begin
  if not public.es_admin() then
    raise exception 'Solo administradores';
  end if;
  select coalesce(string_agg(t, ' '), '') into v_texto from (
    select to_jsonb(b)::text as t from public.borradores b
    union all
    select to_jsonb(r)::text from public.borradores_otros r
  ) refs;
  return query
    select o.name, coalesce((o.metadata ->> 'size')::bigint, 0), o.created_at
    from storage.objects o
    where o.bucket_id = 'evidencias'
      and o.created_at < now() - interval '30 days'
      and not exists (
        select 1 from public.borradores b
        where o.name like 'borradores/' || b.id::text || '/%'
      )
      and position(o.name in v_texto) = 0
    order by o.created_at;
end;
$$;

revoke all on function public.uso_almacenamiento() from public, anon;
revoke all on function public.fotos_huerfanas() from public, anon;
grant execute on function public.uso_almacenamiento() to authenticated;
grant execute on function public.fotos_huerfanas() to authenticated;

-- ===========================================================================
-- Cierre automático semanal de informes diarios
-- ===========================================================================
-- Turno Día: 08:00-20:00. Turno Noche: 20:00 del día del informe hasta 08:00 del día siguiente (hora de Chile).
-- Cada martes a las 08:00 (hora de Chile) se finalizan los informes cuyo turno ya terminó antes de ese corte
-- y que no cambiaron desde que terminó, tengan fotos o no. Si se edita después, no se toca.
create or replace function public.cerrar_informes_fin_turno()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ahora_cl timestamp := now() at time zone 'America/Santiago';
  v_dias_desde_martes integer := (extract(dow from v_ahora_cl)::integer - 2 + 7) % 7;
  v_corte_fecha date;
  v_corte timestamptz;
  v_cerrados integer;
begin
  -- Último martes 08:00 (hora de Chile) ya ocurrido.
  v_corte_fecha := v_ahora_cl::date - v_dias_desde_martes;
  if v_dias_desde_martes = 0 and v_ahora_cl::time < time '08:00' then
    v_corte_fecha := v_corte_fecha - 7;
  end if;
  v_corte := (v_corte_fecha + time '08:00') at time zone 'America/Santiago';

  with fin as (
    select b.id,
      case when b.turno = 'dia'
        then (b.fecha + time '20:00') at time zone 'America/Santiago'
        else (b.fecha + 1 + time '08:00') at time zone 'America/Santiago'
      end as termina
    from public.borradores b
    where b.finalizado_en is null
  ),
  cerrar as (
    update public.borradores b
    set finalizado_en = now()
    from fin
    where fin.id = b.id
      and fin.termina < v_corte
      and b.saved_at < fin.termina
    returning 1
  )
  select count(*) into v_cerrados from cerrar;
  return v_cerrados;
end;
$$;

revoke all on function public.cerrar_informes_fin_turno() from public, anon, authenticated;

-- Se reemplaza el cierre al terminar cada turno: se quita ese job y se programa cada hora de los martes
-- (la función solo cierra lo que corresponde, así que correr varias veces es seguro).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- cron.unschedule en lugar de borrar de cron.job: el rol del SQL Editor no tiene permiso sobre esa tabla.
    begin
      perform cron.unschedule('cerrar-informes-fin-turno');
    exception when others then
      null; -- si el job no existe, no hay nada que quitar
    end;
    perform cron.schedule('cerrar-informes-fin-turno', '0 * * * 2', 'select public.cerrar_informes_fin_turno()');
  end if;
end;
$$;

-- Mantenimiento de generador y Falla de carro que quedaron sin cambios hace más de 7 días: se finalizan solos
-- (así no quedan pendientes para siempre). Cada hora. Las checklists no entran aquí.
create or replace function public.cerrar_otros_inactivos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cerrados integer;
begin
  with cerrar as (
    update public.borradores_otros
    set finalizado_en = now()
    where finalizado_en is null
      and tipo in ('mantenimiento', 'falla')
      and saved_at < now() - interval '7 days'
    returning 1
  )
  select count(*) into v_cerrados from cerrar;
  return v_cerrados;
end;
$$;

revoke all on function public.cerrar_otros_inactivos() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('cerrar-otros-inactivos', '0 * * * *', 'select public.cerrar_otros_inactivos()');
  end if;
end;
$$;

-- Realtime de presencia y actividad para el panel de administración (solo la agrega si falta).
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'presencia') then
    alter publication supabase_realtime add table public.presencia;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'actividad') then
    alter publication supabase_realtime add table public.actividad;
  end if;
end $$;


-- ===========================================================================
-- Mi perfil: cada usuario edita su nombre, RUT y firma (la firma se pone en el checklist)
-- ===========================================================================
alter table public.perfiles add column if not exists firma text;

-- El usuario no puede actualizar su fila directamente (solo un administrador): esta función
-- cambia únicamente sus propios datos personales, nunca el estado, el rol ni la división.
-- Fecha de nacimiento del usuario (la edita él mismo desde "Mi perfil").
alter table public.perfiles add column if not exists fecha_nacimiento date;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'perfiles_fecha_nacimiento_valida') then
    alter table public.perfiles add constraint perfiles_fecha_nacimiento_valida
      check (fecha_nacimiento is null or fecha_nacimiento >= date '1900-01-01');
  end if;
end $$;

-- La firma de la función cambió (nuevo parámetro de fecha): se quita la versión anterior.
drop function if exists public.actualizar_mi_perfil(text, text, text, boolean);

create or replace function public.actualizar_mi_perfil(p_nombre text, p_rut text, p_firma text default null, p_borrar_firma boolean default false, p_fecha_nacimiento date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sin sesión';
  end if;
  if p_fecha_nacimiento is not null and (p_fecha_nacimiento > current_date or p_fecha_nacimiento < date '1900-01-01') then
    raise exception 'fecha de nacimiento inválida';
  end if;
  if p_firma is not null and length(p_firma) > 600000 then
    raise exception 'firma demasiado grande';
  end if;
  if p_firma is not null and p_firma not like 'data:image/png;base64,%' then
    raise exception 'firma inválida';
  end if;
  update public.perfiles
     set nombre = coalesce(nullif(trim(p_nombre), ''), nombre),
         rut = nullif(trim(coalesce(p_rut, '')), ''),
         firma = case when p_borrar_firma then null when p_firma is not null then p_firma else firma end,
         fecha_nacimiento = p_fecha_nacimiento
   where id = auth.uid();
end;
$$;

revoke all on function public.actualizar_mi_perfil(text, text, text, boolean, date) from public, anon;
grant execute on function public.actualizar_mi_perfil(text, text, text, boolean, date) to authenticated;
-- Pide a la API de Supabase que relea las funciones y columnas (si no, sigue usando la versión anterior).
notify pgrst, 'reload schema';

-- Firmas de las personas de una división (nombre + firma), para el checklist de camioneta.
-- Solo para usuarios aprobados que pueden ver esa división; no expone ningún otro dato.
create or replace function public.firmas_division(p_division text)
returns table (nombre text, firma text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.nombre, p.firma
    from public.perfiles p
   where public.puede_ver_division(p_division)
     and p.estado = 'aprobado'
     and p.firma is not null
     and (case p.faena when 'andina' then 'andina' else 'el_salvador' end) = p_division;
$$;

revoke all on function public.firmas_division(text) from public, anon;
grant execute on function public.firmas_division(text) to authenticated;

-- Cumpleaños de hoy (hora de Chile) de las personas aprobadas de una división: solo el nombre.
create or replace function public.cumpleaneros_hoy(p_division text)
returns table (nombre text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.nombre
    from public.perfiles p
   where public.es_usuario_aprobado()
     and public.puede_ver_division(p_division)
     and p.estado = 'aprobado'
     and p.fecha_nacimiento is not null
     and to_char(p.fecha_nacimiento, 'MM-DD') = to_char((now() at time zone 'America/Santiago')::date, 'MM-DD')
     and (case p.faena when 'andina' then 'andina' else 'el_salvador' end) = p_division;
$$;

revoke all on function public.cumpleaneros_hoy(text) from public, anon;
grant execute on function public.cumpleaneros_hoy(text) to authenticated;

-- Elimina una cuenta (acceso y perfil). Los informes que escribió se conservan, sin autor.
create or replace function public.eliminar_usuario(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.es_admin() then
    raise exception 'Solo un administrador puede eliminar usuarios';
  end if;
  if p_id = auth.uid() then
    raise exception 'No puedes eliminar tu propia cuenta';
  end if;
  delete from auth.users where id = p_id;
end;
$$;

revoke all on function public.eliminar_usuario(uuid) from public, anon;
grant execute on function public.eliminar_usuario(uuid) to authenticated;

-- ===========================================================================
-- Reportabilidad de GG (grupos generadores): una fila por reporte, con las
-- mismas columnas del formulario "REPORTABILIDAD DE GG" de Google Forms.
-- El histórico de la planilla se carga con supabase/reportes_gg_historico_*.sql.
-- ===========================================================================
create table if not exists public.reportes_gg (
  id uuid primary key default gen_random_uuid(),
  division text not null default 'el_salvador' check (division in ('el_salvador', 'andina')),
  marca_temporal timestamptz not null default now(),
  fecha date not null,
  hora time,
  sitio text not null,
  turno text not null check (turno in ('TURNO A', 'TURNO B')),
  reporta text not null,
  combustible text,
  horometro numeric,
  nro_partidas integer,
  nivel_refrigerante text,
  nivel_aceite text,
  temperatura numeric,
  creado_por uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

-- Una sola temperatura: si la tabla se creó antes con dos columnas, se juntan en "temperatura".
alter table public.reportes_gg add column if not exists temperatura numeric;
-- Observaciones del reporte (motivo cuando no se pudo revisar el carro, o nota de bitácora).
alter table public.reportes_gg add column if not exists observaciones text;
-- Reportabilidad "no realizada": las mediciones pueden quedar vacías. Si la tabla se creó con NOT NULL
-- en una versión anterior, "create table if not exists" no lo cambia, así que se quita aquí (no hace nada si ya es nullable).
alter table public.reportes_gg
  alter column combustible drop not null,
  alter column horometro drop not null,
  alter column nro_partidas drop not null,
  alter column nivel_refrigerante drop not null,
  alter column nivel_aceite drop not null,
  alter column temperatura drop not null;
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'reportes_gg' and column_name = 'temperatura_1') then
    execute 'update public.reportes_gg set temperatura = coalesce(temperatura, temperatura_1, temperatura_2)';
    execute 'alter table public.reportes_gg drop column temperatura_1';
    execute 'alter table public.reportes_gg drop column if exists temperatura_2';
  end if;
end $$;

create index if not exists reportes_gg_division_fecha_idx on public.reportes_gg (division, fecha desc, hora desc);
create index if not exists reportes_gg_division_sitio_fecha_idx on public.reportes_gg (division, sitio, fecha desc);

alter table public.reportes_gg enable row level security;

-- Todos los de la división ven y agregan reportes; corregir o borrar uno: quien lo hizo o un administrador.
drop policy if exists "reportes_gg_select" on public.reportes_gg;
create policy "reportes_gg_select" on public.reportes_gg
for select to authenticated using (public.puede_ver_division(division));

drop policy if exists "reportes_gg_insert" on public.reportes_gg;
create policy "reportes_gg_insert" on public.reportes_gg
for insert to authenticated with check (public.puede_ver_division(division));

-- Supervisores según el listado de trabajadores (cargo "Supervisor de Operaciones"), por RUT
-- sin puntos ni guion. La cuenta se reconoce por el RUT de su perfil.
create table if not exists public.supervisores (
  rut text primary key,
  nombre text not null default '',
  division text not null default 'el_salvador'
);
alter table public.supervisores enable row level security;
drop policy if exists "supervisores_select" on public.supervisores;
create policy "supervisores_select" on public.supervisores for select to authenticated using (true);

insert into public.supervisores (rut, nombre, division) values
  ('143521761', 'Díaz Cornejo Max Andrés', 'el_salvador'),
  ('179072378', 'Fernández Ortega Luis Humberto', 'el_salvador'),
  ('177384836', 'Pailapan Hormazabal Camilo Andrés', 'el_salvador'),
  ('187106818', 'Santana Ramos Patricio Ernesto', 'el_salvador')
on conflict (rut) do update set nombre = excluded.nombre, division = excluded.division;

create or replace function public.es_supervisor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.perfiles p
      join public.supervisores s on s.rut = upper(regexp_replace(coalesce(p.rut, ''), '[^0-9kK]', '', 'g'))
     where p.id = auth.uid() and p.estado = 'aprobado'
  );
$$;

drop policy if exists "reportes_gg_update" on public.reportes_gg;
create policy "reportes_gg_update" on public.reportes_gg
for update to authenticated
using (public.puede_ver_division(division) and (public.es_supervisor() or public.es_admin()))
with check (public.puede_ver_division(division));

drop policy if exists "reportes_gg_delete" on public.reportes_gg;
create policy "reportes_gg_delete" on public.reportes_gg
for delete to authenticated
using (public.puede_ver_division(division) and (public.es_supervisor() or public.es_admin()));

drop trigger if exists reportes_gg_set_updated_at on public.reportes_gg;
create trigger reportes_gg_set_updated_at
before update on public.reportes_gg
for each row execute function public.set_updated_at();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'reportes_gg'
  ) then
    alter publication supabase_realtime add table public.reportes_gg;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Rol de cada persona, asignado por un administrador (pestaña Usuarios del panel de administración).
-- Vacío = automático: se toma del cargo en el listado de trabajadores. El rol ordena la pantalla de
-- inicio y, si es "supervisor" o "jefe", permite corregir o borrar reportes de GG.
-- Se puede ejecutar más de una vez.

alter table public.perfiles add column if not exists rol text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'perfiles_rol_valido') then
    alter table public.perfiles add constraint perfiles_rol_valido
      check (rol is null or rol in ('contrato', 'jefe', 'supervisor', 'lider_tecnico', 'ingeniero_especialista', 'electromecanico', 'electrico', 'tecnico'));
  end if;
end $$;
-- Solo los administradores pueden cambiarlo: la política "perfiles_update_admin" ya limita los cambios
-- a perfiles a los administradores, y "actualizar_mi_perfil" no toca esta columna.

-- Supervisor para la Reportabilidad de GG: rol asignado supervisor/jefe, o (sin rol asignado) el
-- cargo "Supervisor de Operaciones" del listado (tabla supervisores).
create or replace function public.es_supervisor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.perfiles p
     where p.id = auth.uid() and p.estado = 'aprobado'
       and (p.rol in ('supervisor', 'jefe')
            or (p.rol is null and exists (
                  select 1 from public.supervisores s
                   where s.rut = upper(regexp_replace(coalesce(p.rut, ''), '[^0-9kK]', '', 'g')))))
  );
$$;

-- Bitácora: queda registrado quién cambió el rol de quién.
create or replace function public.auditar_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if TG_OP = 'INSERT' then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (new.id, 'cuenta_registrada', coalesce(nullif(new.nombre, ''), new.email), new.id::text);
    return null;
  end if;
  if new.estado is distinct from old.estado then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (auth.uid(), 'cuenta_' || new.estado, coalesce(nullif(new.nombre, ''), new.email), new.id::text);
  end if;
  if new.es_admin is distinct from old.es_admin then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (auth.uid(), case when new.es_admin then 'admin_otorgado' else 'admin_quitado' end,
            coalesce(nullif(new.nombre, ''), new.email), new.id::text);
  end if;
  if new.faena is distinct from old.faena then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (auth.uid(), 'division_cambiada',
            coalesce(nullif(new.nombre, ''), new.email) || ' → '
              || case new.faena when 'andina' then 'División Andina' else 'División El Salvador' end,
            new.id::text);
  end if;
  if new.rol is distinct from old.rol then
    insert into public.actividad (usuario_id, tipo, detalle, referencia)
    values (auth.uid(), 'rol_cambiado',
            coalesce(nullif(new.nombre, ''), new.email) || ' → ' || coalesce(new.rol, 'automático'),
            new.id::text);
  end if;
  return null;
end;
$$;

-- Actividades sin evidencia (compartidas entre dispositivos).
-- Actividades sin bloque de evidencia (Informe Diario), compartidas entre todos los dispositivos.
-- Ejecutar en el SQL Editor de Supabase. Se puede ejecutar más de una vez sin problema.
-- Hasta ejecutarlo, las marcas quedan guardadas en cada equipo y se suben al ejecutarlo.

create table if not exists public.sin_evidencia (
  turno text not null check (turno in ('dia', 'noche')),
  division text not null check (division in ('el_salvador', 'andina')),
  actividad text not null,
  creado_at timestamptz not null default now(),
  primary key (turno, division, actividad)
);

alter table public.sin_evidencia enable row level security;

drop policy if exists "sin_evidencia_select_shared" on public.sin_evidencia;
create policy "sin_evidencia_select_shared" on public.sin_evidencia
for select to authenticated using (public.puede_ver_division(division));

drop policy if exists "sin_evidencia_insert_shared" on public.sin_evidencia;
create policy "sin_evidencia_insert_shared" on public.sin_evidencia
for insert to authenticated with check (public.puede_ver_division(division));

drop policy if exists "sin_evidencia_delete_shared" on public.sin_evidencia;
create policy "sin_evidencia_delete_shared" on public.sin_evidencia
for delete to authenticated using (public.puede_ver_division(division));

-- Avisa en tiempo real a los otros dispositivos cuando cambia una marca.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sin_evidencia'
  ) then
    alter publication supabase_realtime add table public.sin_evidencia;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------
-- Tabla de mantenimiento de generadores (horas del último mantenimiento y horas registradas).
create table if not exists public.mantenimiento_gg (
  id uuid primary key default gen_random_uuid(),
  division text not null default 'el_salvador' check (division in ('el_salvador', 'andina')),
  sitio text not null,
  nombre text not null default '',
  ultimo_horas numeric,
  ultimo_fecha date,
  horas_registradas numeric,
  ciclo_dias integer not null default 180 check (ciclo_dias between 1 and 3650),
  refrigerante text,
  status_pct smallint not null default 100 check (status_pct between 0 and 100),
  horas_registradas_en timestamptz,
  correa_horas numeric,
  correa_fecha date,
  orden integer not null default 0,
  actualizado_por uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (division, sitio)
);
alter table public.mantenimiento_gg enable row level security;

drop policy if exists "mantenimiento_gg_select" on public.mantenimiento_gg;
create policy "mantenimiento_gg_select" on public.mantenimiento_gg
for select to authenticated using (public.puede_ver_division(division));

drop policy if exists "mantenimiento_gg_insert" on public.mantenimiento_gg;
create policy "mantenimiento_gg_insert" on public.mantenimiento_gg
for insert to authenticated with check (public.puede_ver_division(division));

drop policy if exists "mantenimiento_gg_update" on public.mantenimiento_gg;
create policy "mantenimiento_gg_update" on public.mantenimiento_gg
for update to authenticated using (public.puede_ver_division(division)) with check (public.puede_ver_division(division));

-- Datos iniciales (al 18-11-2026). No pisa lo que ya se haya editado.
insert into public.mantenimiento_gg (division, sitio, nombre, ultimo_horas, ultimo_fecha, horas_registradas, ciclo_dias, refrigerante, orden) values
  ('el_salvador', 'LTE_CMM_05', 'EX Barrio Cívico', 3151, '2026-09-03', 3211, 180, 'Alta', 1),
  ('el_salvador', 'LTE_CMM_10', 'Cerro Pisquero', 4683, '2026-10-21', 4851, 180, 'Alta', 2),
  ('el_salvador', 'LTE_CMM_06', 'Mirador Fase 2', 4682, '2026-10-14', 4860, 180, 'Alta', 3),
  ('el_salvador', 'LTE_CMF_08', 'Ex Garita Rajo Inca', 3433, '2026-11-14', 3441, 180, 'Alta', 4),
  ('el_salvador', 'LTE_CMF_02', 'Truck shop', 3333, '2026-11-15', 3343, 180, 'Alta', 5),
  ('el_salvador', 'LTE_CMM_07', 'Campamento Antiguo', 2525, '2026-08-26', 2588, 180, 'Alta', 6),
  ('el_salvador', 'LTE_CMF_09', 'Cerro La Ballena', 5483, '2026-11-11', 5529, 210, 'Alta', 7),
  ('el_salvador', 'LTE_11', 'Ex ventiladores', 1208, '2026-09-02', 1379, 180, 'Alta', 8),
  ('el_salvador', 'LTE_CMF_01', 'Bloquera', 4114, '2026-11-02', 4180, 180, 'Alta', 9),
  ('el_salvador', 'LTE_CMM_03', 'Cerro Pepa', 5207, '2026-10-28', 5401, 180, 'Alta', 10),
  ('el_salvador', 'LTE_CM_MMOO_01', 'Chancado Primario', 228, '2025-08-27', 404, 180, 'Alta', 11),
  ('el_salvador', 'LTE_CMF_04', 'Cerro Antenas', 5201, '2026-11-14', 5227, 210, 'Alta', 12)
on conflict (division, sitio) do nothing;

-- ---------------------------------------------------------------------------------------
-- Tabla de mantenimiento GG (noviembre 2026): STATUS MMTTO, cuándo se escribieron las horas registradas
-- (si un reporte de GG es más nuevo, la app usa el reporte) y el último cambio de correa (cada 1500 h).
-- Se puede correr más de una vez.
alter table public.mantenimiento_gg
  add column if not exists status_pct smallint not null default 100 check (status_pct between 0 and 100),
  add column if not exists horas_registradas_en timestamptz,
  add column if not exists correa_horas numeric,
  add column if not exists correa_fecha date;

-- Días entre mantenimientos (noviembre 2026): además de 180 y 210, la cantidad que se escriba en la tabla (1 a 3650).
alter table public.mantenimiento_gg drop constraint if exists mantenimiento_gg_ciclo_dias_check;
alter table public.mantenimiento_gg add constraint mantenimiento_gg_ciclo_dias_check check (ciclo_dias between 1 and 3650);

-- Las horas registradas que ya había quedan con la fecha de su último cambio.
update public.mantenimiento_gg set horas_registradas_en = updated_at
where horas_registradas_en is null and horas_registradas is not null;

-- Último cambio de correa (planilla, hoja "Tabla para presentacion"). No pisa lo escrito en la app.
update public.mantenimiento_gg m
set correa_horas = v.horas, correa_fecha = v.fecha::date
from (values
  ('LTE_CM_MMOO_01', 228, '2025-09-11'),
  ('LTE_11', 933, '2025-09-10'),
  ('LTE_CMM_07', 1320, '2025-08-07'),
  ('LTE_CMF_08', 2650, '2025-10-13'),
  ('LTE_CMF_02', 3287, '2026-11-05'),
  ('LTE_CMM_05', 2557, '2025-05-05'),
  ('LTE_CMF_01', 3262, '2026-06-04'),
  ('LTE_CMM_10', 4683, '2026-10-28'),
  ('LTE_CMF_09', 2068, '2025-09-10'),
  ('LTE_CMM_06', 3571, '2026-06-03'),
  ('LTE_CMM_03', 4207, '2026-07-29'),
  ('LTE_CMF_04', 3831, '2025-05-30')
) as v(sitio, horas, fecha)
where m.division = 'el_salvador' and m.sitio = v.sitio and m.correa_horas is null and m.correa_fecha is null;

-- En vivo: lo que alguien cambia en la tabla se ve al instante en los otros equipos.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mantenimiento_gg'
  ) then
    alter publication supabase_realtime add table public.mantenimiento_gg;
  end if;
end $$;

notify pgrst, 'reload schema';

-- ===========================================================================
-- Medición de baterías (noviembre 2026): reemplaza la planilla "MEDICION BATERIAS DSAL".
-- Una fila por medición: un carro en una fecha, con todos sus bancos y baterías en "bancos":
--   [{"baterias": [{"resistencia": 3.38, "voltaje": 13.52}, ...]}, ...]   (resistencia en mΩ, voltaje en V)
-- Todos los de la división ven, registran y corrigen mediciones; borrar una: quien la registró, un
-- supervisor o un administrador. Se puede correr más de una vez.
-- ===========================================================================
create table if not exists public.mediciones_baterias (
  id uuid primary key default gen_random_uuid(),
  division text not null default 'el_salvador' check (division in ('el_salvador', 'andina')),
  carro text not null,
  fecha date not null,
  turno text check (turno in ('TURNO A', 'TURNO B')),
  bancos jsonb not null default '[]'::jsonb check (jsonb_typeof(bancos) = 'array'),
  observaciones text,
  registrado_por uuid default auth.uid(),
  registrado_nombre text,
  actualizado_nombre text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mediciones_baterias_division_carro_fecha_idx on public.mediciones_baterias (division, carro, fecha desc);

alter table public.mediciones_baterias enable row level security;

drop policy if exists "mediciones_baterias_select" on public.mediciones_baterias;
create policy "mediciones_baterias_select" on public.mediciones_baterias
for select to authenticated using (public.puede_ver_division(division));

drop policy if exists "mediciones_baterias_insert" on public.mediciones_baterias;
create policy "mediciones_baterias_insert" on public.mediciones_baterias
for insert to authenticated
with check (public.puede_ver_division(division) and (registrado_por is null or registrado_por = auth.uid()));

drop policy if exists "mediciones_baterias_update" on public.mediciones_baterias;
create policy "mediciones_baterias_update" on public.mediciones_baterias
for update to authenticated using (public.puede_ver_division(division)) with check (public.puede_ver_division(division));

drop policy if exists "mediciones_baterias_delete" on public.mediciones_baterias;
create policy "mediciones_baterias_delete" on public.mediciones_baterias
for delete to authenticated
using (public.puede_ver_division(division) and (registrado_por = auth.uid() or public.es_supervisor() or public.es_admin()));

drop trigger if exists mediciones_baterias_set_updated_at on public.mediciones_baterias;
create trigger mediciones_baterias_set_updated_at
before update on public.mediciones_baterias
for each row execute function public.set_updated_at();

-- En vivo: una medición registrada se ve al instante en los otros equipos.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mediciones_baterias'
  ) then
    alter publication supabase_realtime add table public.mediciones_baterias;
  end if;
end $$;

notify pgrst, 'reload schema';
