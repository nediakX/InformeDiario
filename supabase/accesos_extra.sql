-- Accesos directos extra por persona (pestaña "Accesos" del panel de administración).
-- Ejecutar en el SQL Editor de Supabase. Es idempotente.
--
-- Cada persona recibe, además de los accesos de su rol, los que el administrador le marque.
-- Si la columna está vacía, la app se ve exactamente igual que antes.

alter table public.perfiles add column if not exists accesos_extra text[] not null default '{}';
