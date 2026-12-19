// Respaldo local de cada mantención preventiva (este dispositivo, IndexedDB).
// Guarda cada cambio al momento, incluidas las fotos, hasta que la nube confirma el mismo contenido.
// Cada informe tiene su propio respaldo (por id), así un informe nunca carga los cambios de otro.
import { guardarLocal, leerLocal, borrarLocal } from '../../lib/almacenLocal';
import type { DatosPreventiva } from './modelo';

const PREFIJO = 'respaldo-mantencion-preventiva:';
// Versión anterior: una sola ranura para todos los informes. Solo se usa si es del mismo informe.
const CLAVE_ANTIGUA = 'respaldo-mantencion-preventiva';

export interface RespaldoPreventiva {
  /** Id del borrador en la nube (o el que tendrá al guardarse por primera vez). */
  draftId: string;
  /** Ya existe en la nube, aunque con cambios pendientes de subir. */
  enNube: boolean;
  /** Momento (ms) del último cambio. */
  cambiadoEn: number;
  datos: DatosPreventiva;
}

export const hayFotosPreventiva = (datos: DatosPreventiva) =>
  datos.secciones.some(s => s.fotos.some(f => f.photo));

export const leerRespaldoPreventiva = async (draftId: string): Promise<RespaldoPreventiva | null> => {
  const propio = await leerLocal<RespaldoPreventiva>(PREFIJO + draftId);
  if (propio) return propio;
  const antiguo = await leerLocal<RespaldoPreventiva>(CLAVE_ANTIGUA);
  return antiguo && antiguo.draftId === draftId ? antiguo : null;
};
export const guardarRespaldoPreventiva = (respaldo: RespaldoPreventiva) => guardarLocal(PREFIJO + respaldo.draftId, respaldo);
export const borrarRespaldoPreventiva = async (draftId: string) => {
  const antiguo = await leerLocal<RespaldoPreventiva>(CLAVE_ANTIGUA);
  if (antiguo?.draftId === draftId) await borrarLocal(CLAVE_ANTIGUA);
  await borrarLocal(PREFIJO + draftId);
};
