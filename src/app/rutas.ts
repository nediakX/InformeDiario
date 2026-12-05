// Rutas de la app: cada pantalla tiene su propia URL, así funcionan el botón "Atrás" del
// navegador/teléfono, recargar la página sin perder la pantalla y compartir un enlace directo
// a un informe.
//
//   /                          Panel principal
//   /informe-diario/:id        Informe Diario (id del borrador)
//   /borradores/:tipo          Borradores (diario | mantenimiento | falla | cpe)
//   /cierre                    Informe de Cierre semanal
//   /presentacion-turno        Presentación del turno (láminas del turno completo)
//   /presentacion-fin-de-semana Presentación del fin de semana (viernes a domingo)
//   /mantenimiento/:id?        Mantenimiento de Generador (sin id = nuevo)
//   /falla/:id?                Informe de Falla — Carro (sin id = nuevo)
//   /mantencion-preventiva/:id? Mantención preventiva de sitio (sin id = nuevo)
//   /cpe/:param                Informes CPE: pre-instalación, instalación o falla (param = formato nuevo o id del borrador)
//   /checklist-camioneta       Checklist diario de la camioneta
//   /impresion                 Impresión Rápida
//   /mapa-sitios               Mapa con la ubicación de los carros
//   /reportabilidad-gg         Reportabilidad de GG (formulario + tabla de grupos generadores)
//   /tabla-mantenimiento       Tabla de mantenimiento de generadores (horas, editable)
//   /medicion-baterias/:carro? Medición de baterías (sin carro = todos los carros)
//   /archivo-documentos        Archivo de documentos escaneados (todos los informes de la división)
//   /perfil                    Mi perfil (datos, contraseña y firma)
//   /admin/:pestana?           Panel de administración (resumen | actividades | generadores | en-linea | usuarios | actividad | sistema)
//   /login, /registro          Acceso (solo sin sesión)

export type Vista = 'dashboard' | 'diario' | 'borradores' | 'cierre' | 'presentacion' | 'presentacion-fds' | 'mantenimiento' | 'preventiva' | 'cpe' | 'falla-carro' | 'checklist' | 'impresion' | 'reportabilidad-gg' | 'tabla-mantenimiento' | 'baterias' | 'archivo' | 'mapa' | 'admin' | 'perfil';
export type TipoBorradores = 'diario' | 'mantenimiento' | 'falla' | 'cpe';
export type PestanaAdmin = 'resumen' | 'actividades' | 'generadores' | 'listas' | 'accesos' | 'en-linea' | 'usuarios' | 'actividad' | 'sistema';

/** Nombre legible de cada pantalla (se muestra en "Usuarios en línea"). */
export const NOMBRE_PANTALLA: Record<Vista, string> = {
  dashboard: 'Panel principal',
  diario: 'Informe Diario',
  borradores: 'Borradores',
  cierre: 'Informe de Cierre',
  presentacion: 'Presentación del turno',
  'presentacion-fds': 'Presentación fin de semana',
  mantenimiento: 'Mantenimiento de Generador',
  preventiva: 'Mantención preventiva de sitio',
  cpe: 'Informe CPE',
  'falla-carro': 'Informe de Falla — Carro',
  checklist: 'Checklist de Camioneta',
  impresion: 'Impresión Rápida',
  'reportabilidad-gg': 'Reportabilidad de GG',
  'tabla-mantenimiento': 'Tabla de mantenimiento de generadores',
  baterias: 'Medición de baterías',
  archivo: 'Archivo de documentos',
  mapa: 'Mapa de sitios',
  admin: 'Panel de administración',
  perfil: 'Mi perfil',
};

const BASE: Record<Vista, string> = {
  dashboard: '/',
  diario: '/informe-diario',
  borradores: '/borradores',
  cierre: '/cierre',
  presentacion: '/presentacion-turno',
  'presentacion-fds': '/presentacion-fin-de-semana',
  mantenimiento: '/mantenimiento',
  preventiva: '/mantencion-preventiva',
  cpe: '/cpe',
  'falla-carro': '/falla',
  checklist: '/checklist-camioneta',
  impresion: '/impresion',
  'reportabilidad-gg': '/reportabilidad-gg',
  'tabla-mantenimiento': '/tabla-mantenimiento',
  baterias: '/medicion-baterias',
  archivo: '/archivo-documentos',
  mapa: '/mapa-sitios',
  admin: '/admin',
  perfil: '/perfil',
};

/** URL de una pantalla; `param` es el id del informe, el tipo de borradores, la pestaña de administración o el carro. */
export function rutaDe(vista: Vista, param?: string | null): string {
  return param ? `${BASE[vista]}/${encodeURIComponent(param)}` : BASE[vista];
}

export interface RutaLeida {
  /** null = la URL no corresponde a ninguna pantalla (se redirige al panel principal). */
  vista: Vista | null;
  param: string | null;
}

export function leerRuta(pathname: string): RutaLeida {
  const partes = pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (partes.length === 0) return { vista: 'dashboard', param: null };
  const [primera, segunda = null, ...resto] = partes;
  if (resto.length) return { vista: null, param: null };
  const vista = (Object.keys(BASE) as Vista[]).find(v => v !== 'dashboard' && BASE[v] === `/${primera}`) ?? null;
  if (!vista) return { vista: null, param: null };
  if (segunda && (vista === 'cierre' || vista === 'presentacion' || vista === 'presentacion-fds' || vista === 'impresion' || vista === 'reportabilidad-gg' || vista === 'checklist' || vista === 'perfil' || vista === 'mapa' || vista === 'archivo')) return { vista: null, param: null };
  return { vista, param: segunda };
}

export const esTipoBorradores = (v: string | null): v is TipoBorradores =>
  v === 'diario' || v === 'mantenimiento' || v === 'falla' || v === 'cpe';

export const esPestanaAdmin = (v: string | null): v is PestanaAdmin =>
  v === 'resumen' || v === 'actividades' || v === 'generadores' || v === 'listas' || v === 'accesos' || v === 'en-linea' || v === 'usuarios' || v === 'actividad' || v === 'sistema';
