// Puntos de carros agregados desde la app (tabla carros_mapa; ver supabase/carros_mapa.sql).
// Se suman a las coordenadas fijas de sitiosMapa.ts: si un carro ya tiene punto aquí, este reemplaza al fijo.
import { supabase } from '../lib/supabase';
import type { Division } from './divisiones';
import type { Rol } from './roles';
import { type SitioMapa } from './sitiosMapa';

export const CARROS_MAPA_TABLE = 'carros_mapa';

export interface PuntoCarro {
  division: Division;
  carro: string;
  lat: number;
  lon: number;
}

/** Roles que pueden agregar, corregir y quitar puntos del mapa (además del administrador). */
const ROLES_EDITAN_MAPA: Rol[] = ['supervisor', 'jefe', 'ingeniero_especialista'];
export const puedeEditarMapa = (rol: Rol | null, esAdmin: boolean) => esAdmin || (rol !== null && ROLES_EDITAN_MAPA.includes(rol));

/** Lee "lat, lon" tal como lo copia Google Maps (decimales con punto). Devuelve null si no es válido. */
export function parsearCoordenadas(texto: string): { lat: number; lon: number } | null {
  const m = texto.trim().match(/^(-?\d{1,3}(?:\.\d+)?)\s*[,;]?\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

export async function listarPuntosCarro(division: Division): Promise<PuntoCarro[]> {
  const { data, error } = await supabase
    .from(CARROS_MAPA_TABLE)
    .select('division, carro, lat, lon')
    .eq('division', division);
  if (error) throw error;
  return (data ?? []).map(r => ({ division, carro: String(r.carro), lat: Number(r.lat), lon: Number(r.lon) }));
}

export async function guardarPuntoCarro(division: Division, carro: string, lat: number, lon: number): Promise<void> {
  const { error } = await supabase
    .from(CARROS_MAPA_TABLE)
    .upsert({ division, carro, lat, lon, actualizado_en: new Date().toISOString() }, { onConflict: 'division,carro' });
  if (error) throw error;
}

export async function quitarPuntoCarro(division: Division, carro: string): Promise<void> {
  const { error } = await supabase.from(CARROS_MAPA_TABLE).delete().eq('division', division).eq('carro', carro);
  if (error) throw error;
}

/** Une los puntos fijos con los agregados: el agregado reemplaza al fijo del mismo carro. */
export function combinarPuntos(fijos: SitioMapa[], agregados: PuntoCarro[]): SitioMapa[] {
  const porCarro = new Map<string, SitioMapa>();
  for (const s of fijos) porCarro.set(s.carro ?? s.codigo, s);
  for (const p of agregados) {
    const previo = porCarro.get(p.carro);
    // Una coordenada corregida a mano no conserva altitud, sectores ni nota del dato fijo (eran de otro punto).
    porCarro.set(p.carro, previo
      ? { codigo: previo.codigo, carro: previo.carro, gg: previo.gg, lat: p.lat, lon: p.lon }
      : { codigo: p.carro, carro: p.carro, lat: p.lat, lon: p.lon });
  }
  return [...porCarro.values()];
}
