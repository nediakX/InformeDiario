// Mantención preventiva por turno: cada turno (A y B) debe hacer la mantención de TODOS los sitios
// en su semana. Este cálculo cuenta, por turno, qué sitios ya tienen un informe de mantenimiento
// de generador en su semana y cuáles faltan.
import { BORRADORES_OTROS_TABLE, supabase } from '../lib/supabase';
import { SITIOS_GG } from './reportesGG';
import type { Division } from './divisiones';
import { rowToOtroEntry, type BorradorOtroEntry, type BorradorOtroRow } from './borradoresOtros';
import { cicloDeFecha } from './turnos';

/** Sitios que deben tener mantención en el turno. El carro Light_12 recibe mantención aunque no reporte GG. */
const SITIOS_MANTENCION_TURNO: Record<Division, string[]> = {
  el_salvador: [...SITIOS_GG.el_salvador, 'Light_12'],
  andina: SITIOS_GG.andina,
};

export interface EstadoTurnoMantencion {
  letra: 'A' | 'B';
  /** Primer y último día de la semana del turno. */
  desde: string;
  hasta: string;
  total: number;
  hechos: number;
  /** Sitios de la lista que ya tienen mantención en esta semana. */
  realizados: string[];
  /** Sitios de la lista que todavía no tienen mantención en esta semana. */
  quedan: string[];
}

/** Compara nombres de sitio ignorando mayúsculas, espacios y guiones bajos ("LTE CMM 06" = "LTE_CMM_06"). */
// El microondas aparece como "MMOO_01", "MMOO 01" o "LTE_CM_MMOO_01" según el informe: todos cuentan como el mismo sitio.
const claveSitio = (s: string) => {
  const limpio = s.trim().toUpperCase().replace(/[\s_]+/g, '_');
  const mmoo = limpio.match(/MMOO_?(\d+)$/);
  return mmoo ? `MMOO_${mmoo[1]}` : limpio;
};

/** Cuenta, para cada turno de la semana actual, los sitios con mantención hecha y los que faltan. */
export function estadoMantencionPorTurno(
  informes: BorradorOtroEntry[],
  sitios: string[],
  hoy: string,
): EstadoTurnoMantencion[] {
  const ciclo = cicloDeFecha(hoy);
  const mantenciones = informes.filter(i => i.tipo === 'mantenimiento');
  return [ciclo.A, ciclo.B].map(semana => {
    const hechosEnSemana = new Set(
      mantenciones
        .filter(i => i.fecha >= semana.inicio && i.fecha <= semana.fin)
        .map(i => claveSitio(String((i.datos as Record<string, unknown>).sitio ?? ''))),
    );
    const quedan = sitios.filter(s => !hechosEnSemana.has(claveSitio(s)));
    const realizados = sitios.filter(s => hechosEnSemana.has(claveSitio(s)));
    return {
      letra: semana.letra,
      desde: semana.inicio,
      hasta: semana.fin,
      total: sitios.length,
      hechos: realizados.length,
      realizados,
      quedan,
    };
  });
}

/** Informes de mantenimiento de la división en las dos semanas del ciclo que contiene `hoy`. */
export async function cargarMantencionPorTurno(division: Division, hoy: string): Promise<EstadoTurnoMantencion[]> {
  const ciclo = cicloDeFecha(hoy);
  const { data, error } = await supabase
    .from(BORRADORES_OTROS_TABLE)
    .select('*')
    .eq('division', division)
    .eq('tipo', 'mantenimiento')
    .gte('fecha', ciclo.A.inicio)
    .lte('fecha', ciclo.B.fin);
  if (error) throw error;
  const informes = (data as BorradorOtroRow[]).map(rowToOtroEntry);
  return estadoMantencionPorTurno(informes, SITIOS_MANTENCION_TURNO[division], hoy);
}
