// Carros de cada división, con su nombre (ubicación) y coordenadas, guardados en la tabla carros_mapa
// (ver supabase/carros_mapa.sql). Es la fuente única para el mapa de sitios y para las listas de carros
// de los informes (falla, diario, mantención preventiva, baterías…): al cargar, aplica los cambios a la
// configuración de la división, así cada informe usa el mismo nombre y las mismas coordenadas.
import { useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import { CONFIG_DIVISION, type Division } from './divisiones';
import type { Rol } from './roles';
import { SITIOS_MAPA, coordenadasPorCarro, textoCoordenadas, type SitioMapa } from './sitiosMapa';

export const CARROS_MAPA_TABLE = 'carros_mapa';

export interface FilaCarro {
  division: Division;
  carro: string;
  /** Nombre o ubicación del carro en los informes (null = el de la app). */
  nombre: string | null;
  lat: number | null;
  lon: number | null;
  /** Quitado de las listas. Los carros de la app se ocultan; los agregados se borran. */
  oculto: boolean;
}

/** Carros que trae la app de fábrica (antes de cualquier cambio desde la base de datos). */
const CARROS_BASE: Record<Division, string[]> = {
  el_salvador: [...CONFIG_DIVISION.el_salvador.carros],
  andina: [...CONFIG_DIVISION.andina.carros],
};
export const esCarroBase = (division: Division, carro: string) => CARROS_BASE[division].includes(carro);

/** Roles que pueden agregar, corregir, ocultar y borrar carros (además del administrador). */
const ROLES_EDITAN_CARROS: Rol[] = ['supervisor', 'jefe', 'ingeniero_especialista'];
export const puedeEditarCarros = (rol: Rol | null, esAdmin: boolean) => esAdmin || (rol !== null && ROLES_EDITAN_CARROS.includes(rol));

// ---------------------------------------------------------------------------------------
// Estado compartido (por división)
// ---------------------------------------------------------------------------------------

const filasPorDivision = new Map<Division, FilaCarro[]>();
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach(f => f());

/** Para useSyncExternalStore y para que la app vuelva a pintarse cuando cambian los carros. */
export function suscribirCarros(alCambiar: () => void): () => void {
  oyentes.add(alCambiar);
  return () => { oyentes.delete(alCambiar); };
}

const SIN_FILAS: FilaCarro[] = [];
export const filasDeDivision = (division: Division): FilaCarro[] => filasPorDivision.get(division) ?? SIN_FILAS;

export function useFilasCarros(division: Division): FilaCarro[] {
  return useSyncExternalStore(suscribirCarros, () => filasDeDivision(division), () => SIN_FILAS);
}

/** Aplica los cambios a la configuración de la división: lista de carros (sin los ocultos, con los agregados)
 *  y nombre/ubicación de cada carro. Así falla, diario, baterías y la preventiva ven lo mismo. */
function aplicarAConfig(division: Division, filas: FilaCarro[]) {
  const cfg = CONFIG_DIVISION[division];
  const ocultos = new Set(filas.filter(f => f.oculto).map(f => f.carro));
  const agregados = filas.filter(f => !f.oculto && !esCarroBase(division, f.carro)).map(f => f.carro);
  const visibles = [...CARROS_BASE[division].filter(c => !ocultos.has(c)), ...agregados];
  cfg.carros.splice(0, cfg.carros.length, ...visibles);
  for (const f of filas) {
    if (f.nombre) cfg.ubicacionPorCarro[f.carro] = f.nombre;
    else if (!esCarroBase(division, f.carro)) delete cfg.ubicacionPorCarro[f.carro];
  }
}

/** Trae los carros de la división desde la base de datos y actualiza la app. */
export async function cargarCarros(division: Division): Promise<FilaCarro[]> {
  const { data, error } = await supabase
    .from(CARROS_MAPA_TABLE)
    .select('carro, nombre, lat, lon, oculto')
    .eq('division', division);
  if (error) throw error;
  const filas: FilaCarro[] = (data ?? []).map(r => ({
    division,
    carro: String(r.carro),
    nombre: r.nombre ? String(r.nombre) : null,
    lat: r.lat == null ? null : Number(r.lat),
    lon: r.lon == null ? null : Number(r.lon),
    oculto: Boolean(r.oculto),
  }));
  filasPorDivision.set(division, filas);
  aplicarAConfig(division, filas);
  avisar();
  return filas;
}

export interface DatosCarro {
  /** Código del carro (en mayúsculas, sin espacios). */
  carro: string;
  nombre: string | null;
  lat: number | null;
  lon: number | null;
  oculto?: boolean;
}

/** Crea o modifica un carro (la fila completa; si existía, se reemplaza). */
export async function guardarCarro(division: Division, datos: DatosCarro): Promise<void> {
  const { error } = await supabase
    .from(CARROS_MAPA_TABLE)
    .upsert({
      division,
      carro: datos.carro,
      nombre: datos.nombre || null,
      lat: datos.lat,
      lon: datos.lon,
      oculto: datos.oculto ?? false,
      actualizado_en: new Date().toISOString(),
    }, { onConflict: 'division,carro' });
  if (error) throw error;
  await cargarCarros(division);
}

/** Borra un carro agregado desde la app. */
export async function borrarCarroAgregado(division: Division, carro: string): Promise<void> {
  const { error } = await supabase.from(CARROS_MAPA_TABLE).delete().eq('division', division).eq('carro', carro);
  if (error) throw error;
  await cargarCarros(division);
}

/** Código de carro normalizado: mayúsculas, espacios y guiones se convierten en guion bajo. */
export const codigoCarro = (texto: string) => texto.trim().toUpperCase().replace(/[\s-]+/g, '_');

// ---------------------------------------------------------------------------------------
// Coordenadas: fijas de la mina + las que se agregan o corrigen desde la app
// ---------------------------------------------------------------------------------------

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

/** Sitios del mapa de una división: las coordenadas fijas, con las de la base de datos encima
 *  (un carro con coordenadas nuevas se mueve; uno oculto no aparece). */
export function sitiosDeMapa(division: Division, filas: FilaCarro[]): SitioMapa[] {
  const ocultos = new Set(filas.filter(f => f.oculto).map(f => f.carro));
  const porCarro = new Map<string, SitioMapa>();
  for (const s of SITIOS_MAPA[division]?.sitios ?? []) {
    const clave = s.carro ?? s.codigo;
    if (!ocultos.has(clave)) porCarro.set(clave, s);
  }
  for (const f of filas) {
    if (f.oculto || f.lat === null || f.lon === null) continue;
    const previo = porCarro.get(f.carro);
    // Una coordenada corregida desde la app no conserva altitud ni sectores del dato fijo (eran de otro punto).
    porCarro.set(f.carro, previo
      ? { codigo: previo.codigo, carro: previo.carro, gg: previo.gg, lat: f.lat, lon: f.lon }
      : { codigo: f.carro, carro: f.carro, lat: f.lat, lon: f.lon });
  }
  return [...porCarro.values()];
}

/** Coordenadas "lat, lon" por carro, con los cambios de la base de datos (para la mantención preventiva). */
export function coordenadasDeCarros(): Record<string, string> {
  const r = coordenadasPorCarro();
  for (const filas of filasPorDivision.values()) {
    for (const f of filas) {
      if (f.oculto) delete r[f.carro];
      else if (f.lat !== null && f.lon !== null) r[f.carro] = textoCoordenadas({ lat: f.lat, lon: f.lon });
    }
  }
  return r;
}
