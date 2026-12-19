// Uso de almacenamiento de la base y de las fotos frente al límite del plan de Supabase.
// Lo usan la pestaña Sistema y el aviso de administración que aparece en toda la app.
import { supabase } from '../lib/supabase';

export type Plan = 'gratis' | 'pro';
export const LIMITES: Record<Plan, { etiqueta: string; db: number; fotos: number }> = {
  gratis: { etiqueta: 'Gratis', db: 500 * 1024 ** 2, fotos: 1024 ** 3 },
  pro: { etiqueta: 'Pro', db: 8 * 1024 ** 3, fotos: 100 * 1024 ** 3 },
};
export const CLAVE_PLAN = 'psinet_admin_plan_supabase';

/** Plan elegido en Sistema (se recuerda en este navegador). */
export function leerPlan(): Plan {
  try { return localStorage.getItem(CLAVE_PLAN) === 'pro' ? 'pro' : 'gratis'; } catch { return 'gratis'; }
}

export interface Uso { db_bytes: number; fotos_bytes: number; fotos_cantidad: number }

/** Consulta el uso real a la base (solo administradores). Lanza error si el proyecto no responde. */
export async function leerUso(): Promise<Uso> {
  const { data, error } = await supabase.rpc('uso_almacenamiento');
  if (error) throw error;
  return data as Uso;
}

export const formatoBytes = (n: number) => {
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} MB`;
  return `${(n / 1024 ** 3).toFixed(2).replace('.', ',')} GB`;
};

/** Porcentaje usado de un límite, sin pasarse de 100. */
export const porcentaje = (usado: number, limite: number) => Math.min(100, Math.round((usado / limite) * 100));
