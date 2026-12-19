-- ===========================================================================
-- Fotos sin borrador: restos de borradores eliminados cuando la limpieza de fotos falló.
-- Solo administración. Excluye las subidas de las últimas 24 horas, por si un borrador
-- todavía no alcanzó a guardarse en la nube. Las fotos se borran desde la app (API de Storage).
-- ===========================================================================
create or replace function public.fotos_sin_borrador()
returns table (nombre text, bytes bigint, creado_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.es_admin() then
    raise exception 'Solo administradores';
  end if;
  return query
  select o.name::text,
         coalesce((o.metadata ->> 'size')::bigint, 0),
         o.created_at
  from storage.objects o
  where o.bucket_id = 'evidencias'
    and o.created_at < now() - interval '24 hours'
    and (
      (split_part(o.name, '/', 1) = 'borradores' and not exists (
        select 1 from public.borradores b where b.id::text = split_part(o.name, '/', 2)))
      or
      (split_part(o.name, '/', 1) in ('borradores-otros', 'cierre') and not exists (
        select 1 from public.borradores_otros x where x.id::text = split_part(o.name, '/', 2)))
    )
  order by o.created_at;
end;
$$;

revoke all on function public.fotos_sin_borrador() from public, anon;
grant execute on function public.fotos_sin_borrador() to authenticated;
