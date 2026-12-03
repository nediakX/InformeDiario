// Bloques del Informe Diario que llevan una imagen automática de los generadores cuando no se carga foto
// (sin dependencias, para usarlos también al contar las fotos del informe).
import type { Division } from '../datos/divisiones';

/** La división hace reportabilidad de GG (Andina no: su Word no lleva esta imagen). */
export const tieneReportabilidadGG = (division: Division) => division !== 'andina';

/** Bloque de evidencia "Registro de mantenimiento de GG. (fecha)" del Informe Diario: lleva la tabla de mantenimiento. */
export const esRegistroGG = (titulo: string) => titulo.trim().toLowerCase().startsWith('registro de mantenimiento de gg.');

/**
 * Bloque de evidencia de la reportabilidad de GG del Informe Diario ("Reportabilidad de GG" en Día, "REPORTABILIDAD
 * GG." en Noche): lleva la imagen del estado de los generadores. No es el del ART ("ART Reportabilidad de GG").
 */
export const esReportabilidadGG = (titulo: string) =>
  /^reportabilidad( diaria)?( de)? gg$/.test(titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\.+$/, '').replace(/\s+/g, ' '));
