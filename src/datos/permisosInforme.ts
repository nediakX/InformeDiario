// Quién puede modificar un informe diario.
//  - Supervisor, jefe de turno, administración de contrato y administradores de la app: cualquiera.
//  - El resto: solo el del turno en curso (el de hoy de Día o de Noche). Así el Turno B no cambia los informes
//    del Turno A y los días anteriores quedan cerrados. El de Noche se puede terminar hasta las 10:00 del día
//    siguiente (entrega del turno).
import type { Perfil } from '../auth/sesion';
import { nombreVisible } from '../auth/sesion';
import type { Division } from './divisiones';
import { rolDePersona, type Rol } from './roles';
import { fechaDelTurno } from './turnos';
import { sumarDias } from './fechas';

export const ROLES_EDITAN_ANTERIORES: Rol[] = ['supervisor', 'jefe', 'contrato'];
/** Hora hasta la que se puede terminar el informe de la noche anterior. */
export const HORA_CIERRE_NOCHE = 10;

/** La persona puede modificar informes de otros turnos y días anteriores. */
export function editaInformesAnteriores(perfil: Perfil | null, esAdmin: boolean, division: Division): boolean {
  if (esAdmin) return true;
  if (!perfil) return false;
  return ROLES_EDITAN_ANTERIORES.includes(rolDePersona(perfil, nombreVisible(perfil), division).rol);
}

/** El informe es del turno en curso (o es la noche anterior antes de la entrega del turno). */
export function esDelTurnoEnCurso(b: { fecha: string; turno: 'dia' | 'noche' }, ahora: Date = new Date()): boolean {
  if (b.fecha >= fechaDelTurno(b.turno, ahora)) return true;
  if (b.turno !== 'noche' || ahora.getHours() >= HORA_CIERRE_NOCHE) return false;
  return b.fecha === sumarDias(fechaDelTurno('dia', ahora), -1);
}

export const puedeEditarDiario = (b: { fecha: string; turno: 'dia' | 'noche' }, editaAnteriores: boolean, ahora: Date = new Date()) =>
  editaAnteriores || esDelTurnoEnCurso(b, ahora);

export const MOTIVO_SOLO_LECTURA = 'Solo el supervisor, el jefe de turno o un administrador pueden modificar informes de otro turno o de días anteriores.';
