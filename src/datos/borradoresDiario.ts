// Informe Diario: tipos y sincronización en la nube (Supabase) de los borradores compartidos.

import { supabase, BORRADORES_TABLE } from '../lib/supabase';
import type { Division } from './divisiones';
import { borrarCarpetaFotos, uploadPhotoIfNeeded } from '../lib/storage';
import { EVENTO_SINCRONIZADO, eliminarConCola, guardarConCola, listaConCambiosLocales, registrarEjecutor } from '../lib/sincronizacion';
import { conEstado } from '../lib/conexion';
import { esRegistroGG, esReportabilidadGG, tieneReportabilidadGG } from '../informes/bloquesGG';

export interface PersonalItemLike {
  nombre: string;
  cargo: string;
}

export interface EvidenceBlockLike {
  id: string;
  title: string;
  photos: (string | null)[];
  isActivity?: boolean;
  isFixed?: boolean;
  actIndex?: number;
  photoCount?: number;
  /** Bloque especial "Cuadro Vertiv" (Turno Día): no cuenta para el avance del informe. */
  cuadroVertiv?: boolean;
  /** La persona quitó la imagen automática de este bloque (Reportabilidad de GG): no se arma ni va al Word. */
  sinImagenAutomatica?: boolean;
  /** Hojas del Checklist de Camioneta enviadas a este bloque, por patente (para reemplazarlas al actualizar). */
  checklistFotos?: Record<string, string[]>;
}

export interface BorradorEntry {
  id: string;
  turno: 'dia' | 'noche';
  fecha: string;
  faena: string;
  letraTurno: string;
  contrato: string;
  version: string;
  servicio: string;
  creadoNombre: string;
  creadoCargo: string;
  revisadoText: string;
  autorizadoNombre: string;
  autorizadoCargo: string;
  personal: PersonalItemLike[];
  actividades: string[];
  observaciones: string[];
  evidenceBlocks: EvidenceBlockLike[];
  vertivCarroPhotos: (string | null)[];
  vertivItemPhotos: (string | null)[];
  savedAt: string;
  /** División a la que pertenece el informe. */
  division: Division;
  /** Hora en que se marcó como finalizado a mano (sin valor = no). La cambia solo marcarFinalizado. */
  finalizadoEn?: string | null;
  /** Turno noche que no se realizó: el informe no muestra campos vacíos y no cuenta en los KPI. La cambia solo marcarSinTurno. */
  sinTurno?: boolean;
  /** Por qué no se realizó el turno noche (texto que escribe la persona). */
  sinTurnoMotivo?: string | null;
}

export const LS_KEY_BORRADORES = "psinet_borradores_v1";

// --- Sincronización en la nube (Supabase): todo el equipo comparte los mismos borradores ---

export type BorradorRow = {
  id: string;
  turno: 'dia' | 'noche';
  fecha: string;
  faena: string | null;
  letra_turno: string | null;
  contrato: string | null;
  version: string | null;
  servicio: string | null;
  creado_nombre: string | null;
  creado_cargo: string | null;
  revisado_text: string | null;
  autorizado_nombre: string | null;
  autorizado_cargo: string | null;
  personal: PersonalItemLike[] | null;
  actividades: string[] | null;
  observaciones: string[] | null;
  evidence_blocks: EvidenceBlockLike[] | null;
  vertiv_carro_photos: (string | null)[] | null;
  vertiv_item_photos: (string | null)[] | null;
  saved_at: string;
  division?: Division | null;
  finalizado_en?: string | null;
  sin_turno?: boolean | null;
  sin_turno_motivo?: string | null;
};

export const rowToEntry = (row: BorradorRow): BorradorEntry => ({
  id: row.id,
  turno: row.turno,
  fecha: row.fecha,
  faena: row.faena ?? "",
  letraTurno: row.letra_turno ?? "",
  contrato: row.contrato ?? "",
  version: row.version ?? "",
  servicio: row.servicio ?? "",
  creadoNombre: row.creado_nombre ?? "",
  creadoCargo: row.creado_cargo ?? "",
  revisadoText: row.revisado_text ?? "",
  autorizadoNombre: row.autorizado_nombre ?? "",
  autorizadoCargo: row.autorizado_cargo ?? "",
  personal: row.personal ?? [],
  actividades: row.actividades ?? [],
  observaciones: row.observaciones ?? [],
  evidenceBlocks: row.evidence_blocks ?? [],
  vertivCarroPhotos: row.vertiv_carro_photos ?? [],
  vertivItemPhotos: row.vertiv_item_photos ?? [],
  savedAt: row.saved_at,
  division: row.division ?? 'el_salvador',
  finalizadoEn: row.finalizado_en ?? null,
  sinTurno: row.sin_turno ?? false,
  sinTurnoMotivo: row.sin_turno_motivo ?? null,
});

// finalizado_en y sin_turno no van aquí: solo los cambian marcarFinalizado y marcarSinTurno, así un guardado viejo no los pisa.
const entryToRow = (entry: BorradorEntry) => ({
  id: entry.id,
  turno: entry.turno,
  fecha: entry.fecha,
  faena: entry.faena,
  letra_turno: entry.letraTurno,
  contrato: entry.contrato,
  version: entry.version,
  servicio: entry.servicio,
  creado_nombre: entry.creadoNombre,
  creado_cargo: entry.creadoCargo,
  revisado_text: entry.revisadoText,
  autorizado_nombre: entry.autorizadoNombre,
  autorizado_cargo: entry.autorizadoCargo,
  personal: entry.personal,
  actividades: entry.actividades,
  observaciones: entry.observaciones,
  evidence_blocks: entry.evidenceBlocks,
  vertiv_carro_photos: entry.vertivCarroPhotos,
  vertiv_item_photos: entry.vertivItemPhotos,
  saved_at: entry.savedAt,
  division: entry.division,
});

/** Trae los borradores compartidos de una división (todos los dispositivos ven lo mismo). */
// Sin conexión se usa la última lista descargada + los cambios guardados en este dispositivo.
export async function fetchBorradores(division: Division): Promise<BorradorEntry[]> {
  return listaConCambiosLocales<BorradorEntry>(
    `cache_borradores_${division}`,
    async () => {
      const { data, error } = await supabase
        .from(BORRADORES_TABLE)
        .select("*")
        .eq("division", division)
        .order("fecha", { ascending: true });
      if (error) throw error;
      return (data as BorradorRow[]).map(rowToEntry);
    },
    "borradores",
    entry => entry.division === division,
    (a, b) => a.fecha.localeCompare(b.fecha),
  );
}

/** Versión actual en la nube de un informe (null si no existe o no hay señal). */
export async function obtenerBorradorNube(id: string): Promise<BorradorEntry | null> {
  try {
    const { data, error } = await supabase.from(BORRADORES_TABLE).select("*").eq("id", id).maybeSingle();
    if (error || !data) return null;
    return rowToEntry(data as BorradorRow);
  } catch {
    return null;
  }
}

const uploadPhotoArray = (photos: (string | null)[], folder: string) =>
  Promise.all(photos.map(photo => uploadPhotoIfNeeded(photo, folder)));

/**
 * Guarda el borrador: sube las fotos pendientes y lo guarda en la nube. Sin conexión queda en la
 * cola de este dispositivo (con sus fotos) y se sube solo al volver la señal.
 */
export function upsertBorrador(entry: BorradorEntry): Promise<BorradorEntry> {
  return guardarConCola("borradores", entry.id, entry, upsertBorradorNube);
}

async function upsertBorradorNube(entry: BorradorEntry): Promise<BorradorEntry> {
  const evidenceBlocks = await Promise.all(entry.evidenceBlocks.map(async block => ({
    ...block,
    photos: await uploadPhotoArray(block.photos, `borradores/${entry.id}`),
  })));
  const vertivCarroPhotos = await uploadPhotoArray(entry.vertivCarroPhotos, `borradores/${entry.id}`);
  const vertivItemPhotos = await uploadPhotoArray(entry.vertivItemPhotos, `borradores/${entry.id}`);

  const withUploadedPhotos: BorradorEntry = { ...entry, evidenceBlocks, vertivCarroPhotos, vertivItemPhotos };

  const { error, status } = await supabase.from(BORRADORES_TABLE).upsert(entryToRow(withUploadedPhotos));
  if (error) throw conEstado(error, status);
  return withUploadedPhotos;
}

/** Elimina un borrador compartido (afecta a todos los dispositivos). Sin conexión, queda en cola. */
export function deleteBorrador(id: string): Promise<void> {
  return eliminarConCola("borradores", id, deleteBorradorNube);
}

async function deleteBorradorNube(id: string): Promise<void> {
  const { error, status } = await supabase.from(BORRADORES_TABLE).delete().eq("id", id);
  if (error) throw conEstado(error, status);
  void borrarCarpetaFotos(`borradores/${id}`);
}

registrarEjecutor("borradores", {
  guardar: entry => upsertBorradorNube(entry as BorradorEntry),
  eliminar: deleteBorradorNube,
});

/** Escucha cambios en tiempo real: cuando alguien crea/edita/borra un borrador en otro dispositivo, refresca la lista. */
export function subscribeBorradores(division: Division, onChange: (list: BorradorEntry[]) => void): () => void {
  // Nombre único por suscripción: dos vistas (Dashboard/App e Informe de Cierre) pueden
  // estar montadas a la vez, y reusar el mismo topic hace fallar el segundo `.subscribe()`.
  const channel = supabase
    .channel(`borradores-sync-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: BORRADORES_TABLE, filter: `division=eq.${division}` }, () => {
      void fetchBorradores(division).then(onChange);
    })
    .subscribe();
  // Al terminar de subir cambios hechos sin conexión, la lista se refresca (fotos ya en la nube).
  const alSincronizar = () => { void fetchBorradores(division).then(onChange); };
  window.addEventListener(EVENTO_SINCRONIZADO, alSincronizar);
  return () => { window.removeEventListener(EVENTO_SINCRONIZADO, alSincronizar); void supabase.removeChannel(channel); };
}

/** Marca de guardado de los borradores "vacíos" que se mostraban antes de tener fotos; sirve para reconocerlos y limpiarlos. */
export const savedAtSemilla = (fecha: string) => `${fecha}T00:00:00.000Z`;

/** true = borrador vacío autogenerado que nadie ha editado (no es un informe real guardado por una persona). */
export const esSemillaSinEditar = (entry: BorradorEntry) =>
  new Date(entry.savedAt).getTime() === new Date(savedAtSemilla(entry.fecha)).getTime();

/** Fotos del informe: total de espacios y cuántos están llenos. Vertiv (12 carros + 7 ítems) solo cuenta en Turno Noche. */
export const contarFotos = (entry: BorradorEntry) => {
  // El Cuadro Vertiv es opcional: no cuenta para saber si el informe está completo.
  const bloques = entry.evidenceBlocks.filter(b => !b.cuadroVertiv);
  let total = bloques.reduce((n, b) => n + b.photos.length, 0);
  let llenas = bloques.reduce((n, b) => n + b.photos.filter(Boolean).length, 0);
  // Reportabilidad y registro de mantenimiento de GG sin foto: el Word lleva la imagen automática en la primera
  // casilla (el formulario la muestra), así que cuenta como cargada. Solo el primer bloque de cada uno, como en el
  // formulario, y solo si el informe ya tiene alguna foto (un informe sin tocar sigue "Sin fotos" y no se sube).
  const conFotos = llenas > 0 || (entry.turno === 'noche' && [...entry.vertivCarroPhotos, ...entry.vertivItemPhotos].some(Boolean));
  if (conFotos && tieneReportabilidadGG(entry.division)) {
    for (const es of [esReportabilidadGG, esRegistroGG]) {
      const b = bloques.find(x => es(x.title));
      if (b && b.photos.length > 0 && !b.photos.some(Boolean)) llenas += 1;
    }
  }
  if (entry.turno === 'noche') {
    total += entry.vertivCarroPhotos.length + entry.vertivItemPhotos.length;
    llenas += entry.vertivCarroPhotos.filter(Boolean).length + entry.vertivItemPhotos.filter(Boolean).length;
  }
  return { total, llenas };
};

export type EstadoBorrador = 'pendiente' | 'iniciado' | 'finalizado';

/** Según las fotos cargadas: pendiente sin fotos, iniciado con alguna, finalizado con todas. */
const estadoPorFotos = (entry: BorradorEntry): EstadoBorrador => {
  const { total, llenas } = contarFotos(entry);
  if (llenas === 0) return 'pendiente';
  return llenas >= total ? 'finalizado' : 'iniciado';
};

/** Finalizado si se marcó a mano o si ya están todas las fotos; si no, lo que digan las fotos. */
export const estadoBorrador = (entry: BorradorEntry): EstadoBorrador =>
  entry.finalizadoEn ? 'finalizado' : estadoPorFotos(entry);

/**
 * Puede haber más de un informe para el mismo día y turno (se creó otro aparte). Prima el más completo:
 * finalizado, luego turno no realizado, luego el que tenga más fotos y, al final, el más reciente.
 * Un informe que solo existe en pantalla (semilla sin tocar) va siempre después.
 */
const pesoInforme = (b: BorradorEntry) =>
  esSemillaSinEditar(b) ? -1 : estadoBorrador(b) === 'finalizado' ? 3 : b.sinTurno ? 2 : estadoBorrador(b) === 'iniciado' ? 1 : 0;
export function compararInformes(a: BorradorEntry, b: BorradorEntry): number {
  return (pesoInforme(b) - pesoInforme(a))
    || (contarFotos(b).llenas - contarFotos(a).llenas)
    || b.savedAt.localeCompare(a.savedAt);
}

/** El informe que vale para ese día y turno (el más completo), o null. */
export function informeDelTurno<T extends BorradorEntry>(lista: T[], fecha: string, turno: 'dia' | 'noche'): T | null {
  return lista.filter(b => b.fecha === fecha && b.turno === turno).sort(compararInformes)[0] ?? null;
}

/** Un informe por día y turno (el que vale); los demás son copias aparte. */
export function unoPorTurno<T extends BorradorEntry>(lista: T[]): T[] {
  const m = new Map<string, T>();
  for (const b of lista) {
    const k = `${b.division}|${b.fecha}|${b.turno}`;
    const previo = m.get(k);
    if (!previo || compararInformes(b, previo) < 0) m.set(k, b);
  }
  return lista.filter(b => m.get(`${b.division}|${b.fecha}|${b.turno}`) === b);
}

/** Elimina varios borradores de la nube de una sola vez. */
export async function deleteBorradores(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from(BORRADORES_TABLE).delete().in("id", ids);
  if (error) throw error;
  ids.forEach(id => { void borrarCarpetaFotos(`borradores/${id}`); });
}
