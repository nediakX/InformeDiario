// Respaldo local de la mantención preventiva en curso (este dispositivo, IndexedDB).
// Guarda cada cambio al momento, incluidas las fotos, hasta que la nube confirma el mismo contenido.
// Así una foto tomada no se pierde si se recarga la página antes de que termine de subir.
import { guardarLocal, leerLocal, borrarLocal } from '../../lib/almacenLocal';
import type { DatosPreventiva } from './modelo';

const CLAVE = 'respaldo-mantencion-preventiva';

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

export const leerRespaldoPreventiva = () => leerLocal<RespaldoPreventiva>(CLAVE);
export const guardarRespaldoPreventiva = (respaldo: RespaldoPreventiva) => guardarLocal(CLAVE, respaldo);
export const borrarRespaldoPreventiva = () => borrarLocal(CLAVE);
