// Borrado masivo de borradores (solo administración): elimina de la nube los borradores de todas
// las divisiones y tipos, y las fotos de sus carpetas del bucket "evidencias". No se puede deshacer.

import { supabase, BORRADORES_TABLE, BORRADORES_OTROS_TABLE, EVIDENCIAS_BUCKET } from '../lib/supabase';
import { borrarRespaldoPreventiva } from '../informes/preventiva/respaldoPreventiva';

const MAX_PASADAS = 10000; // tope de seguridad: si algo no se borra, no se queda girando para siempre

/** Vacía una carpeta del bucket (archivos dentro de ella). A diferencia de borrarCarpetaFotos, lanza el error. */
async function vaciarCarpeta(folder: string): Promise<void> {
  const bucket = supabase.storage.from(EVIDENCIAS_BUCKET);
  for (let pasada = 0; pasada < MAX_PASADAS; pasada++) {
    const { data, error } = await bucket.list(folder, { limit: 100 });
    if (error) throw error;
    const archivos = (data ?? []).filter(item => item.id).map(item => `${folder}/${item.name}`);
    if (!archivos.length) return;
    const { error: errorBorrado } = await bucket.remove(archivos);
    if (errorBorrado) throw errorBorrado;
  }
}

/** Vacía todas las carpetas que cuelgan de un prefijo (p. ej. "borradores" → "borradores/<id>/…"). */
async function vaciarPrefijo(prefijo: string): Promise<void> {
  const bucket = supabase.storage.from(EVIDENCIAS_BUCKET);
  for (let pasada = 0; pasada < MAX_PASADAS; pasada++) {
    const { data, error } = await bucket.list(prefijo, { limit: 100 });
    if (error) throw error;
    const carpetas = (data ?? []).filter(item => !item.id);
    if (!carpetas.length) return;
    for (const carpeta of carpetas) await vaciarCarpeta(`${prefijo}/${carpeta.name}`);
  }
}

export async function borrarTodosLosBorradores(): Promise<void> {
  const { error: errorDiario } = await supabase.from(BORRADORES_TABLE).delete().not('id', 'is', null);
  if (errorDiario) throw errorDiario;
  const { error: errorOtros } = await supabase.from(BORRADORES_OTROS_TABLE).delete().not('id', 'is', null);
  if (errorOtros) throw errorOtros;
  // Carpetas de fotos: informes diarios, Mantenimiento/Falla/CPE/Checklist y Cierre.
  for (const prefijo of ['borradores', 'borradores-otros', 'cierre']) await vaciarPrefijo(prefijo);
  // Copia local de Mantención preventiva: si quedara, se volvería a subir al reabrir la app.
  await borrarRespaldoPreventiva();
}
