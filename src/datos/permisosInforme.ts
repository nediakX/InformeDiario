// Quién puede modificar un informe diario.
//  - Supervisor, jefe de turno, administración de contrato y administradores de la app: cualquiera.
//  - El resto: todos los informes (Día y Noche) de los 7 días del turno que está trabajando (A o B);
//    y la última noche del turno anterior hasta las 20:00 del día siguiente. Así el Turno B no cambia los
//    informes del Turno A, ni al revés.
import type { Perfil } from '../auth/sesion';
import { nombreVisible } from '../auth/sesion';
import type { Division } from './divisiones';
import { rolDePersona, type Rol } from './roles';
import { fechaDelTurno, letraDeFecha, semanaDeFecha } from './turnos';
import { sumarDias } from './fechas';

export const ROLES_EDITAN_ANTERIORES: Rol[] = ['supervisor', 'jefe', 'contrato'];
/** Hora hasta la que se puede terminar el informe de la noche anterior: hasta que empieza la noche siguiente. */
export let HORA_CIERRE_NOCHE = 20;
/** Cambia la hora de cierre del turno noche (configurable desde Listas, admin). */
export function fijarHoraCierreNoche(hora: number) { HORA_CIERRE_NOCHE = hora; }

/** La persona puede modificar informes de otros turnos y días anteriores. */
export function editaInformesAnteriores(perfil: Perfil | null, esAdmin: boolean, division: Division): boolean {
  if (esAdmin) return true;
  if (!perfil) return false;
  return ROLES_EDITAN_ANTERIORES.includes(rolDePersona(perfil, nombreVisible(perfil), division).rol);
}

/** El informe es del turno en curso (o es la noche anterior antes de la entrega del turno). */
export function esDelTurnoEnCurso(b: { fecha: string; turno: 'dia' | 'noche' }, ahora: Date = new Date()): boolean {
  const { min, max } = fechasDelTurnoEnCurso(b.turno, ahora);
  return b.fecha >= min && b.fecha <= max;
}

/**
 * Fechas en que se puede crear o modificar un informe de ese turno sin permisos especiales: la del turno en curso
 * (ni días anteriores ni futuros, que son de otro turno) y, para Noche, la de ayer hasta la entrega del turno.
 */
export function fechasDelTurnoEnCurso(turno: 'dia' | 'noche', ahora: Date = new Date()): { min: string; max: string } {
  // El turno que está trabajando (A o B) edita todos los informes de su semana, de Día y de Noche (los 7 días).
  const semana = semanaDeFecha(fechaDelTurno('dia', ahora));
  if (turno === 'dia') return { min: semana.inicio, max: semana.fin };
  // La última noche del turno anterior se puede terminar hasta las 20:00 del día siguiente (cambio de turno).
  const ayer = sumarDias(fechaDelTurno('dia', ahora), -1);
  const min = ahora.getHours() < HORA_CIERRE_NOCHE && ayer < semana.inicio ? ayer : semana.inicio;
  return { min, max: semana.fin };
}

export const puedeEditarDiario = (b: { fecha: string; turno: 'dia' | 'noche' }, editaAnteriores: boolean, ahora: Date = new Date()) =>
  editaAnteriores || esDelTurnoEnCurso(b, ahora);

export const MOTIVO_FECHA = 'Solo puedes crear o mover informes a fechas de tu turno en curso (los 7 días de esta semana). Para otra fecha, pídeselo al supervisor o al jefe de turno.';

export const MOTIVO_SOLO_LECTURA = 'Este informe es de otro turno: solo el supervisor, el jefe de turno o un administrador lo pueden modificar.';

// ---------------------------------------------------------------------------------------
// Informes CPE
// ---------------------------------------------------------------------------------------
// Los hacen los encargados: líder técnico, jefe de turno y supervisor, y solo los de su propio turno (A o B, según
// la fecha del informe). Los administradores de la app, cualquiera. El resto los puede ver y descargar.

export const ROLES_CPE: Rol[] = ['lider_tecnico', 'jefe', 'supervisor'];

export function esEncargadoCPE(perfil: Perfil | null, esAdmin: boolean, division: Division): boolean {
  if (esAdmin) return true;
  if (!perfil) return false;
  return ROLES_CPE.includes(rolDePersona(perfil, nombreVisible(perfil), division).rol);
}

/** Puede crear, modificar, finalizar o eliminar este informe CPE. */
export function puedeEditarCPE(entry: { fecha: string }, encargado: boolean, esAdmin: boolean, ahora: Date = new Date()): boolean {
  if (esAdmin) return true;
  return encargado && letraDeFecha(entry.fecha) === letraDeFecha(fechaDelTurno('dia', ahora));
}

/** Fechas que un encargado (no administrador) puede poner en un informe CPE: las de la semana de su turno en curso. */
export const fechasCPE = (ahora: Date = new Date()) => {
  const s = semanaDeFecha(fechaDelTurno('dia', ahora));
  return { min: s.inicio, max: s.fin };
};

export const MOTIVO_CPE = 'Los informes CPE solo los modifica el líder técnico, el jefe de turno o el supervisor de ese turno (o un administrador).';

// ---------------------------------------------------------------------------------------
// Tabla de mantenimiento de GG
// ---------------------------------------------------------------------------------------
// La lleva el electromecánico (encargado); también la modifican el supervisor, el jefe de turno y los
// administradores. El resto la ve en solo lectura. No depende del turno.
export const ROLES_TABLA_MANTENIMIENTO: Rol[] = ['electromecanico', 'supervisor', 'jefe'];

export function editaTablaMantenimiento(perfil: Perfil | null, esAdmin: boolean, division: Division): boolean {
  if (esAdmin) return true;
  if (!perfil) return false;
  return ROLES_TABLA_MANTENIMIENTO.includes(rolDePersona(perfil, nombreVisible(perfil), division).rol);
}

export const MOTIVO_TABLA_MANTENIMIENTO = 'La tabla de mantenimiento solo la modifican el electromecánico, el supervisor, el jefe de turno o un administrador.';

// ---------------------------------------------------------------------------------------
// Medición de baterías
// ---------------------------------------------------------------------------------------
// La hace el eléctrico; también el supervisor, el jefe de turno y los administradores. El resto la ve en solo
// lectura. No depende del turno.
export const ROLES_BATERIAS: Rol[] = ['electrico', 'supervisor', 'jefe'];
export function editaBaterias(perfil: Perfil | null, esAdmin: boolean, division: Division): boolean {
  if (esAdmin) return true;
  if (!perfil) return false;
  return ROLES_BATERIAS.includes(rolDePersona(perfil, nombreVisible(perfil), division).rol);
}

export const MOTIVO_BATERIAS = 'Las mediciones de baterías solo las registran, corrigen o eliminan el eléctrico, el supervisor, el jefe de turno o un administrador.';
