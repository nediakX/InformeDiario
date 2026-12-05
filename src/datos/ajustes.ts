// Listas configurables desde la app (tabla ajustes_app; ver supabase/ajustes_app.sql).
// Cada lista tiene un valor de fábrica. Si la base de datos no tiene un cambio para esa división, se usa
// el de fábrica, igual que antes. Al cargar, se aplica el valor vigente a la lista que usan los informes.
import { supabase } from '../lib/supabase';
import { UBICACIONES_SUGERIDAS } from '../informes/cpe/modelo';
import type { Division } from './divisiones';
import { SITIOS_GG } from './reportesGG';

export const AJUSTES_TABLE = 'ajustes_app';

export type ClaveAjuste = 'sitios_gg' | 'ubicaciones_cpe';

// Valores de fábrica, copiados antes de cualquier cambio.
const DEFECTO_SITIOS_GG: Record<Division, string[]> = {
  el_salvador: [...SITIOS_GG.el_salvador],
  andina: [...SITIOS_GG.andina],
};
const DEFECTO_UBICACIONES = [...UBICACIONES_SUGERIDAS];

interface DefinicionAjuste {
  clave: ClaveAjuste;
  titulo: string;
  ayuda: string;
  /** Divisiones a las que aplica (ubicaciones de CPE solo existen en El Salvador). */
  divisiones: Division[];
  defecto: (d: Division) => string[];
  /** Escribe la lista en la configuración que usan los informes (mismo array, así todos la ven). */
  aplicar: (d: Division, valores: string[]) => void;
}

export const AJUSTES: DefinicionAjuste[] = [
  {
    clave: 'sitios_gg',
    titulo: 'Sitios de generadores (Reportabilidad GG)',
    ayuda: 'Los sitios que se reportan en la Reportabilidad de GG y en la Tabla de mantenimiento, en este orden.',
    divisiones: ['el_salvador', 'andina'],
    defecto: d => DEFECTO_SITIOS_GG[d],
    aplicar: (d, valores) => {
      const lista = SITIOS_GG[d];
      lista.splice(0, lista.length, ...valores);
    },
  },
  {
    clave: 'ubicaciones_cpe',
    titulo: 'Ubicaciones sugeridas (informes CPE)',
    ayuda: 'Ubicaciones que aparecen para elegir en los informes CPE. Siempre se puede escribir otra.',
    divisiones: ['el_salvador'],
    defecto: () => DEFECTO_UBICACIONES,
    aplicar: (_d, valores) => {
      UBICACIONES_SUGERIDAS.splice(0, UBICACIONES_SUGERIDAS.length, ...valores);
    },
  },
];

export const definicionAjuste = (clave: ClaveAjuste) => AJUSTES.find(a => a.clave === clave)!;

// Lo que hay guardado en la base de datos, por división y clave.
const guardadoPorDivision = new Map<Division, Map<string, string[]>>();
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach(f => f());

export function suscribirAjustes(alCambiar: () => void): () => void {
  oyentes.add(alCambiar);
  return () => { oyentes.delete(alCambiar); };
}

/** Valor vigente de una lista (el guardado o el de fábrica). */
export function listaVigente(division: Division, clave: ClaveAjuste): string[] {
  const guardado = guardadoPorDivision.get(division)?.get(clave);
  return guardado ?? definicionAjuste(clave).defecto(division);
}

/** true si la lista tiene un cambio guardado (distinto del de fábrica). */
export const hayCambioGuardado = (division: Division, clave: ClaveAjuste) => guardadoPorDivision.get(division)?.has(clave) ?? false;

const esListaDeTextos = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');

function aplicarTodo(division: Division) {
  for (const def of AJUSTES) {
    if (!def.divisiones.includes(division)) continue;
    def.aplicar(division, listaVigente(division, def.clave));
  }
}

/** Trae los cambios de la división y los aplica a los informes. */
export async function cargarAjustes(division: Division): Promise<void> {
  const { data, error } = await supabase
    .from(AJUSTES_TABLE)
    .select('clave, valor')
    .eq('division', division);
  if (error) throw error;
  const mapa = new Map<string, string[]>();
  for (const fila of data ?? []) {
    if (esListaDeTextos(fila.valor)) mapa.set(String(fila.clave), fila.valor);
  }
  guardadoPorDivision.set(division, mapa);
  aplicarTodo(division);
  avisar();
}

/** Guarda la lista completa (reemplaza la anterior). */
export async function guardarAjuste(division: Division, clave: ClaveAjuste, valores: string[]): Promise<void> {
  const limpia = valores.map(v => v.trim()).filter(Boolean);
  const { error } = await supabase
    .from(AJUSTES_TABLE)
    .upsert({ division, clave, valor: limpia, actualizado_en: new Date().toISOString() }, { onConflict: 'division,clave' });
  if (error) throw error;
  await cargarAjustes(division);
}

/** Vuelve a la lista de fábrica. */
export async function restaurarAjuste(division: Division, clave: ClaveAjuste): Promise<void> {
  const { error } = await supabase.from(AJUSTES_TABLE).delete().eq('division', division).eq('clave', clave);
  if (error) throw error;
  await cargarAjustes(division);
}
