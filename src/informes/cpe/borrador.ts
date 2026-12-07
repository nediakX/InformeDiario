// CPE: lo que muestra el formulario al abrirse (informe nuevo o borrador guardado) y los datos completos del
// Word. Lo usan el formulario y "Descargar" en Borradores, así los dos arman exactamente el mismo documento.
import { hoyLocalISO } from '../../datos/fechas';
import type { Division } from '../../datos/divisiones';
import type { BorradorOtroEntry } from '../../datos/borradoresOtros';
import { personalDelTurnoCon } from '../preventiva/borrador';
import {
  type DatosCPE, type EquipoCPE, type FormatoCPE,
  CREADO_DEFECTO, EQUIPO_DEFECTO, FIRMAS_DEFECTO, NOMBRE_FORMATO_CPE, TEXTOS_DESINSTALACION_DEFECTO, TEXTOS_FALLA_VACIOS,
  equipoPre, esCPE, formatoDe, lineas, normalizarInterno, seccionesPorDefecto,
} from './modelo';

/** Lo que cambia de un informe a otro (todo lo del Word, salvo la marca de clase). */
export type EstadoCPE = Omit<DatosCPE, 'clase'>;

/** Lo que muestra el formulario al abrirse: lo guardado en el borrador o, si falta, lo de un informe nuevo. */
export function estadoInicialCPE(guardados: unknown, formatoNuevo: FormatoCPE, division: Division): EstadoCPE {
  const d0 = (esCPE(guardados) ? guardados : null) as Partial<DatosCPE> | null;
  const formato = d0 ? formatoDe(d0) : formatoNuevo;
  const fecha = d0?.fecha ?? hoyLocalISO();
  const firmas = FIRMAS_DEFECTO[formato];
  return {
    formato,
    fecha,
    equipo: { ...EQUIPO_DEFECTO, ...(d0?.equipo ?? {}) },
    ubicacion: d0?.ubicacion ?? 'Truckshop',
    creado: d0?.creado ?? CREADO_DEFECTO,
    revisados: d0?.revisados ?? firmas.revisados,
    aprobado: d0?.aprobado ?? firmas.aprobado,
    personal: formato === 'preinstalacion' || formato === 'desinstalacion' ? d0?.personal ?? [] : personalDelTurnoCon(fecha, division, d0?.personal),
    secciones: d0?.secciones ?? seccionesPorDefecto(formato),
    bitacora: d0?.bitacora ?? null,
    portada: d0?.portada ?? null,
    equipoPre: equipoPre(d0?.equipoPre).clave,
    modeloPre: d0?.modeloPre ?? equipoPre(d0?.equipoPre).modelo,
    falla: { ...TEXTOS_FALLA_VACIOS, ...(d0?.falla ?? {}) },
    desinstalacion: { ...TEXTOS_DESINSTALACION_DEFECTO, ...(d0?.desinstalacion ?? {}) },
  };
}

export const armarDatosCPE = (e: EstadoCPE): DatosCPE => ({ clase: 'cpe', ...e });

export const tituloBorradorCPE = (e: Pick<EstadoCPE, 'formato' | 'equipo'>) =>
  `${NOMBRE_FORMATO_CPE[e.formato]} · ${e.equipo.interno.trim() || 'sin equipo'}`;

/** Fotos cargadas en las secciones activas. */
export const fotosCargadasCPE = (e: Pick<EstadoCPE, 'secciones'>) =>
  e.secciones.filter(s => s.activa).reduce((n, s) => n + s.fotos.filter(f => f.photo).length, 0);

/** Lo que falta para poder armar el Word (null si está todo). */
export function faltaParaWordCPE(e: EstadoCPE): string | null {
  if (!e.equipo.interno.trim()) return 'Indica el N° interno del equipo (ej: CE-140).';
  if (!e.fecha) return 'Selecciona la fecha.';
  if (!e.creado.nombre.trim()) return 'Indica quién crea el informe.';
  if (e.formato === 'preinstalacion') return e.modeloPre.trim() ? null : 'Indica el modelo del equipo.';
  if (e.formato === 'desinstalacion') return lineas(e.desinstalacion.conclusiones).length ? null : 'Escribe las conclusiones.';
  if (!fotosCargadasCPE(e)) return 'Agrega al menos una foto.';
  if (e.formato === 'instalacion') {
    return e.personal.some(p => p.ejecutante && p.nombre.trim()) ? null : 'Marca quién ejecutó la instalación (en Personal).';
  }
  const t = e.falla;
  if (t.introduccion === null && !t.notificadoPor.trim()) return 'Indica quién avisó de la falla.';
  if (t.resultados === null && !t.sitioLte.trim()) return 'Indica el sitio LTE al que quedó conectado el equipo.';
  if (!lineas(t.diagnostico).length) return 'Escribe lo que se encontró en el diagnóstico.';
  if (!lineas(t.acciones).length) return 'Escribe las acciones de la reparación.';
  if (!lineas(t.conclusion).length) return 'Escribe la conclusión.';
  return null;
}

/**
 * Datos de cada equipo según los informes CPE ya hechos (N° interno → datos). Por cada campo vale el valor
 * más reciente que no esté vacío, así el serial o el IMEI se completan solos en el siguiente informe.
 */
export function equiposConocidos(anteriores: BorradorOtroEntry[]): Map<string, EquipoCPE> {
  const m = new Map<string, EquipoCPE>();
  const ordenados = [...anteriores].filter(e => esCPE(e.datos)).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  for (const entry of ordenados) {
    const eq = (entry.datos as Partial<DatosCPE>).equipo;
    const clave = eq?.interno ? normalizarInterno(eq.interno) : '';
    if (!eq || !clave) continue;
    const previo = m.get(clave);
    if (!previo) { m.set(clave, { ...EQUIPO_DEFECTO, ...eq, interno: clave }); continue; }
    const completado = { ...previo };
    for (const k of Object.keys(previo) as (keyof EquipoCPE)[]) {
      if (!completado[k]?.trim() && eq[k]?.trim()) completado[k] = eq[k];
    }
    m.set(clave, completado);
  }
  return m;
}

/** Completa solo los campos vacíos del equipo con los datos conocidos. */
export function completarEquipo(actual: EquipoCPE, conocido: EquipoCPE | undefined): EquipoCPE {
  if (!conocido) return actual;
  const r = { ...actual };
  for (const k of ['nombre', 'serial', 'imei', 'cpe', 'enclosure', 'nemonico', 'ip', 'imsi'] as const) if (!r[k].trim() && conocido[k]?.trim()) r[k] = conocido[k];
  // Tipo, marca y modelo traen un valor por defecto: se usan los del equipo si no se cambiaron a mano.
  for (const k of ['tipo', 'marca', 'modelo', 'sigla'] as const) if (r[k] === EQUIPO_DEFECTO[k] && conocido[k]?.trim()) r[k] = conocido[k];
  return r;
}
