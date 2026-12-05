// Listas configurables desde la app (tabla ajustes_app; ver supabase/ajustes_app.sql).
// Cada lista tiene un valor de fábrica. Si la base de datos no tiene un cambio para esa división, se usa
// el de fábrica, igual que antes. Al cargar, se aplica el valor vigente a la lista que usan los informes.
import { supabase } from '../lib/supabase';
import { UBICACIONES_SUGERIDAS } from '../informes/cpe/modelo';
import type { Division } from './divisiones';
import { fijarHoraCierreNoche } from './permisosInforme';
import { fijarParametrosMantencion } from './indicadoresMantenimientoGG';
import { SITIOS_GG } from './reportesGG';
import { DISENO_INICIO, DISENO_INICIO_ANDINA, esIdTarea, type DisenoInicio, type IdTarea, type Rol } from './roles';

export const AJUSTES_TABLE = 'ajustes_app';

export type ClaveAjuste = 'sitios_gg' | 'ubicaciones_cpe';

// Valores de fábrica, copiados antes de cualquier cambio.
const DEFECTO_SITIOS_GG: Record<Division, string[]> = {
  el_salvador: [...SITIOS_GG.el_salvador],
  andina: [...SITIOS_GG.andina],
};
const DEFECTO_UBICACIONES = [...UBICACIONES_SUGERIDAS];

// Accesos directos de cada rol, por división (copia de fábrica tomada antes de cualquier cambio).
const copiaAccesos = (d: Record<Rol, DisenoInicio>): Record<Rol, IdTarea[]> =>
  Object.fromEntries((Object.keys(d) as Rol[]).map(r => [r, [...d[r].accesos]])) as Record<Rol, IdTarea[]>;
const DEFECTO_ACCESOS_ROL: Record<Division, Record<Rol, IdTarea[]>> = {
  el_salvador: copiaAccesos(DISENO_INICIO),
  andina: copiaAccesos(DISENO_INICIO_ANDINA),
};
type AccesosPorRol = Partial<Record<Rol, IdTarea[]>>;
// Los accesos por rol son comunes a todas las divisiones: se guardan una sola vez (en El Salvador)
// y Andina usa los mismos.
const DIVISION_ACCESOS: Division = 'el_salvador';
let accesosRolGuardados: AccesosPorRol = {};

/** Accesos directos vigentes de un rol (los guardados o los de fábrica). */
export const accesosRolVigentes = (_division: Division, rol: Rol): IdTarea[] =>
  [...(accesosRolGuardados[rol] ?? DEFECTO_ACCESOS_ROL[DIVISION_ACCESOS][rol])];
/** Accesos directos de fábrica de un rol. */
export const accesosRolDefecto = (_division: Division, rol: Rol): IdTarea[] => [...DEFECTO_ACCESOS_ROL[DIVISION_ACCESOS][rol]];

/** Escribe los accesos vigentes en el diseño de inicio de ambas divisiones (reemplaza el objeto de cada rol). */
function aplicarAccesosRol() {
  for (const diseno of [DISENO_INICIO, DISENO_INICIO_ANDINA]) {
    for (const rol of Object.keys(diseno) as Rol[]) {
      diseno[rol] = { ...diseno[rol], accesos: accesosRolVigentes(DIVISION_ACCESOS, rol) };
    }
  }
}

/** Lee los accesos guardados: solo se usan los roles y accesos que existen en la app. */
function leerAccesosRol(valor: unknown): AccesosPorRol {
  const salida: AccesosPorRol = {};
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) return salida;
  const v = valor as Record<string, unknown>;
  for (const rol of Object.keys(DISENO_INICIO) as Rol[]) {
    const lista = v[rol];
    if (Array.isArray(lista)) salida[rol] = lista.filter(esIdTarea);
  }
  return salida;
}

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

// Parámetros de mantención (números). Valores de fábrica: los de la planilla.
export interface ParametrosApp {
  /** Horas entre mantenimientos (250). */
  horasMantenimiento: number;
  /** Horas entre cambios de correa (1.500). */
  horasCorrea: number;
  /** Hasta estas horas el semáforo está en verde (200). */
  verdeHasta: number;
  /** Desde estas horas el semáforo está en rojo (240). */
  rojoDesde: number;
  /** Hora hasta la que se puede terminar el informe de la noche anterior (20). */
  horaCierreNoche: number;
}
export const PARAMETROS_DEFECTO: ParametrosApp = {
  horasMantenimiento: 250, horasCorrea: 1500, verdeHasta: 200, rojoDesde: 240, horaCierreNoche: 20,
};

/** Un parámetro es válido si es un número entero dentro de su rango y el semáforo queda en orden. */
export function parametrosValidos(p: ParametrosApp): string | null {
  const entero = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (!entero(p.horasMantenimiento, 1, 5000)) return 'Las horas entre mantenimientos deben ser un número entero entre 1 y 5.000.';
  if (!entero(p.horasCorrea, 1, 20000)) return 'Las horas de correa deben ser un número entero entre 1 y 20.000.';
  if (!entero(p.verdeHasta, 1, 5000)) return 'El límite verde debe ser un número entero entre 1 y 5.000.';
  if (!entero(p.rojoDesde, 1, 5000)) return 'El límite rojo debe ser un número entero entre 1 y 5.000.';
  if (p.verdeHasta >= p.rojoDesde) return 'El límite verde tiene que ser menor que el límite rojo.';
  if (p.rojoDesde > p.horasMantenimiento) return 'El límite rojo no puede superar las horas entre mantenimientos.';
  if (!entero(p.horaCierreNoche, 0, 23)) return 'La hora de cierre de la noche debe ser una hora entre 0 y 23.';
  return null;
}

// Lo que hay guardado en la base de datos, por división y clave.
const guardadoPorDivision = new Map<Division, Map<string, string[]>>();
// Parámetros guardados, por división (los de fábrica si no hay).
const parametrosPorDivision = new Map<Division, ParametrosApp>();
export const parametrosVigentes = (division: Division): ParametrosApp => parametrosPorDivision.get(division) ?? PARAMETROS_DEFECTO;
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
  const p = parametrosVigentes(division);
  fijarParametrosMantencion(p);
  fijarHoraCierreNoche(p.horaCierreNoche);
}

/** Trae los cambios de la división y los aplica a los informes. */
export async function cargarAjustes(division: Division): Promise<void> {
  const { data, error } = await supabase
    .from(AJUSTES_TABLE)
    .select('clave, valor')
    .eq('division', division);
  if (error) throw error;
  const mapa = new Map<string, string[]>();
  let parametros: ParametrosApp = PARAMETROS_DEFECTO;
  for (const fila of data ?? []) {
    if (fila.clave === 'parametros') {
      const v = fila.valor as Partial<ParametrosApp> | null;
      const candidatos: ParametrosApp = { ...PARAMETROS_DEFECTO, ...(v ?? {}) };
      // Si los valores guardados no cuadran, se usan los de fábrica (así nunca queda una configuración rota).
      if (v && typeof v === 'object' && parametrosValidos(candidatos) === null) parametros = candidatos;
    } else if (esListaDeTextos(fila.valor)) {
      mapa.set(String(fila.clave), fila.valor);
    }
  }
  guardadoPorDivision.set(division, mapa);
  // Los accesos por rol vienen de la división común (El Salvador), también para Andina.
  const { data: filaAcc, error: errorAcc } = await supabase
    .from(AJUSTES_TABLE)
    .select('valor')
    .eq('division', DIVISION_ACCESOS)
    .eq('clave', 'accesos_roles')
    .maybeSingle();
  if (errorAcc) throw errorAcc;
  accesosRolGuardados = leerAccesosRol(filaAcc?.valor);
  parametrosPorDivision.set(division, parametros);
  aplicarAccesosRol();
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

/** Guarda los parámetros de mantención. Devuelve el mensaje de error si no son válidos. */
export async function guardarParametros(division: Division, p: ParametrosApp): Promise<string | null> {
  const error = parametrosValidos(p);
  if (error) return error;
  const { error: fallo } = await supabase
    .from(AJUSTES_TABLE)
    .upsert({ division, clave: 'parametros', valor: p, actualizado_en: new Date().toISOString() }, { onConflict: 'division,clave' });
  if (fallo) throw fallo;
  await cargarAjustes(division);
  return null;
}

/** Vuelve los parámetros de mantención a los de fábrica. */
export async function restaurarParametros(division: Division): Promise<void> {
  const { error } = await supabase.from(AJUSTES_TABLE).delete().eq('division', division).eq('clave', 'parametros');
  if (error) throw error;
  await cargarAjustes(division);
}

/** Guarda los accesos directos de todos los roles de una división (se aplican a cada persona según su rol). */
export async function guardarAccesosRol(division: Division, accesos: Record<Rol, IdTarea[]>): Promise<void> {
  const { error } = await supabase
    .from(AJUSTES_TABLE)
    .upsert({ division: DIVISION_ACCESOS, clave: 'accesos_roles', valor: accesos, actualizado_en: new Date().toISOString() }, { onConflict: 'division,clave' });
  if (error) throw error;
  await cargarAjustes(division);
}

/** Vuelve los accesos de todos los roles de la división a los de fábrica. */
export async function restaurarAccesosRol(division: Division): Promise<void> {
  const { error } = await supabase.from(AJUSTES_TABLE).delete().eq('division', DIVISION_ACCESOS).eq('clave', 'accesos_roles');
  if (error) throw error;
  await cargarAjustes(division);
}
