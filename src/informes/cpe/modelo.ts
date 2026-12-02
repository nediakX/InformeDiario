// CPE (equipo de comunicaciones SAR-HM en camiones CAEX): datos de los 3 informes y sus valores por defecto.
// Cada formato sigue su Word de referencia (mismas secciones, leyendas y orden de fotos):
//  - Pre-instalación: "GOP-LTE-R-IPC-DSAL-17_INFORME_DE_PRE-INSTALACION_FORMATO_CAEX_930E5_CE-140"
//  - Instalación:     "Reporte_de_Instalacion_CPE_en_CE-140"
//  - Reporte de falla: "Reporte_de_Falla_CPE_CE-140_20-11-2026"
import { uid } from '../../lib/fotos';
import type { FilaBitacora, PersonaPrev } from '../preventiva/modelo';

export type FormatoCPE = 'preinstalacion' | 'instalacion' | 'falla';
export const FORMATOS_CPE: FormatoCPE[] = ['preinstalacion', 'instalacion', 'falla'];

export const NOMBRE_FORMATO_CPE: Record<FormatoCPE, string> = {
  preinstalacion: 'Pre-instalación CPE',
  instalacion: 'Instalación CPE',
  falla: 'Reporte de falla CPE',
};
export const DETALLE_FORMATO_CPE: Record<FormatoCPE, string> = {
  preinstalacion: 'Formato CAEX 930E5: solo equipo, fecha y aprobaciones',
  instalacion: 'Rollout, personal, fotos de la instalación y bitácora',
  falla: 'Diagnóstico, reparación, fotos y bitácora',
};

/** Datos del equipo (tabla "Rollout" de la instalación y encabezado del reporte de falla). */
export interface EquipoCPE {
  /** N° interno del camión (ej: CE-140). */
  interno: string;
  /** Nombre del equipo SAR-HM (ej: Sar Hm 120). */
  nombre: string;
  /** Enclosure-serial (ej: NS214962802). */
  serial: string;
  imei: string;
  tipo: string;
  marca: string;
  modelo: string;
}
export const EQUIPO_DEFECTO: EquipoCPE = { interno: '', nombre: '', serial: '', imei: '', tipo: 'Camión de extracción', marca: 'Komatsu', modelo: '930E5' };

export interface Firmante { nombre: string; cargo: string }

/**
 * Cómo va la foto en el Word:
 *  - par: dos por fila (si las dos llevan la misma leyenda, va una sola leyenda para las dos).
 *  - doc: dos por fila, más altas (documentos en papel: ART, checklists).
 *  - grande: sola a lo ancho (vista general del equipo, con título y descripción).
 *  - sola: sola (en la falla, centrada y chica; en la instalación, a lo ancho).
 *  - consola: captura o foto sola a lo ancho (ping, consola, luces LED).
 */
export type FormatoFotoCPE = 'par' | 'doc' | 'grande' | 'sola' | 'consola';

export interface FotoCPE {
  id: string;
  /** Clave estable de la casilla. Las que empiezan con "mano-" se agregaron a mano (leyenda editable). */
  k: string;
  formato: FormatoFotoCPE;
  /** Línea en negrita (ej: "Vista general del CPE", "SIM IMSI"). */
  titulo: string;
  /** Texto que va después de "Descripción:". */
  descripcion: string;
  photo: string | null;
}

export interface SeccionCPE {
  id: string;
  clave: string;
  titulo: string;
  /** Las fotos de la falla y la reparación siguen bajo "Registro fotográfico del equipo minero." sin título propio. */
  mostrarTitulo: boolean;
  activa: boolean;
  fotos: FotoCPE[];
}

/** Textos del reporte de falla. null = se arma solo con los datos (hasta que se edite). */
export interface TextosFalla {
  /** Quién avisó de la falla (ej: "Jareb Garces encargado personal Komatsu"). */
  notificadoPor: string;
  /** Sitio LTE al que quedó conectado el equipo (ej: LTE_CMF_02-1). */
  sitioLte: string;
  introduccion: string | null;
  /** "Etiqueta: texto", una viñeta por línea. */
  descripcionEquipo: string | null;
  diagnosticoIntro: string | null;
  /** Hallazgos, uno por línea (ej: "Ausencia de energía: …"). */
  diagnostico: string;
  /** Acciones correctivas, una viñeta por línea. */
  acciones: string;
  resultados: string | null;
  /** Párrafos de la conclusión, uno por línea. */
  conclusion: string;
}

export interface DatosCPE {
  /** Distingue estos informes en la lista de borradores (tipo "cpe"). */
  clase: 'cpe';
  formato: FormatoCPE;
  fecha: string;
  equipo: EquipoCPE;
  /** Lugar del equipo (ej: Truckshop). */
  ubicacion: string;
  creado: Firmante;
  revisados: Firmante[];
  aprobado: Firmante;
  personal: PersonaPrev[];
  secciones: SeccionCPE[];
  /** null = la bitácora por defecto (se arma con el equipo); se guarda apenas se edita. */
  bitacora: FilaBitacora[] | null;
  /** Pre-instalación: foto del camión para la portada (sin foto va la del formato original). */
  portada: string | null;
  falla: TextosFalla;
}

export const esCPE = (datos: unknown): boolean =>
  !!datos && typeof datos === 'object' && (datos as Record<string, unknown>).clase === 'cpe';

export const formatoDe = (datos: unknown): FormatoCPE => {
  const f = (datos as Partial<DatosCPE> | null)?.formato;
  return f === 'instalacion' || f === 'falla' ? f : 'preinstalacion';
};

// ---------------------------------------------------------------------------------------
// Firmas por defecto (las de los informes de referencia)
// ---------------------------------------------------------------------------------------

export const CREADO_DEFECTO: Firmante = { nombre: 'Nicolas Bahamondes', cargo: 'Líder Técnico' };

export const FIRMAS_DEFECTO: Record<FormatoCPE, { revisados: Firmante[]; aprobado: Firmante }> = {
  preinstalacion: {
    revisados: [{ nombre: 'Juan Morata Barrios', cargo: 'Ingeniero Especialista' }, { nombre: 'Juan Saavedra Valenzuela', cargo: 'Jefe de Turno' }],
    aprobado: { nombre: 'Cesar Orellana Martínez', cargo: 'Administrador de Contrato' },
  },
  instalacion: {
    revisados: [{ nombre: 'Juan Morata', cargo: 'Ingeniero Especialista' }, { nombre: 'Juan Saavedra', cargo: 'Jefe de Turno' }],
    aprobado: { nombre: 'Cesar Orellana', cargo: 'Administrador de Contrato' },
  },
  falla: {
    revisados: [{ nombre: 'Juan Saavedra', cargo: 'Jefe de Turno' }, { nombre: 'Juan Morata', cargo: 'Ingeniero Especialista' }],
    aprobado: { nombre: 'Cesar Orellana', cargo: 'ADC' },
  },
};

export const UBICACIONES_SUGERIDAS = ['Truckshop', 'La Negra'];

// ---------------------------------------------------------------------------------------
// Equipo: placa y número
// ---------------------------------------------------------------------------------------

/** "ce 140" / "CE140" / "140" → "CE-140". */
export function normalizarInterno(t: string): string {
  const limpio = t.trim().toUpperCase().replace(/\s+/g, ' ');
  const m = /^(?:CE)?[\s-]*(\d{1,4})$/.exec(limpio);
  return m ? `CE-${m[1]}` : limpio;
}
/** Número del camión ("CE-140" → "140"). */
export const numeroCaex = (interno: string) => /(\d+)\s*$/.exec(interno.trim())?.[1] ?? interno.trim();
/** "CE-140" → "CAEX-140" (placa en el reporte de falla). */
export const placaCaex = (interno: string) => (interno.trim() ? `CAEX-${numeroCaex(interno)}` : '');
/** "CE-140" → "CAEX 140" (como se nombra al camión en los textos). */
export const caexTexto = (interno: string) => (interno.trim() ? `CAEX ${numeroCaex(interno)}` : 'CAEX');

// ---------------------------------------------------------------------------------------
// Fotos por formato
// ---------------------------------------------------------------------------------------

type Casilla = Omit<FotoCPE, 'id' | 'photo'>;
const c = (k: string, formato: FormatoFotoCPE, titulo: string, descripcion = ''): Casilla => ({ k, formato, titulo, descripcion });
const seccion = (clave: string, titulo: string, casillas: Casilla[], mostrarTitulo = true): SeccionCPE => ({
  id: uid(), clave, titulo, mostrarTitulo, activa: true, fotos: casillas.map(x => ({ ...x, id: uid(), photo: null })),
});

/** Leyendas que dependen del equipo o del sitio (si la casilla no tiene una propia). */
export function leyendaPorDefecto(k: string, interno: string, sitioLte: string): string {
  if (k === 'vista-falla') return `Vista general del ${interno.trim() || 'equipo'}.`;
  if (k === 'lte') return `CPE Operativo conectado a ${sitioLte.trim() || 'LTE'}`;
  return '';
}

export function seccionesPorDefecto(formato: FormatoCPE): SeccionCPE[] {
  if (formato === 'instalacion') {
    return [
      seccion('vista', 'Registro fotográfico de la Instalación del sistema CPE', [c('vista', 'grande', 'Vista general del Equipo', 'vista general de CAEX.')]),
      seccion('documentacion', 'Documentación.', [
        c('art1', 'doc', '', 'ART de actividad realizada.'),
        c('art2', 'doc', '', 'ART de actividad realizada.'),
        c('entorno', 'doc', 'Verificación de condición del Entorno de trabajo.'),
        c('herramientas', 'doc', 'Check list de Herramientas.'),
      ]),
      seccion('cpe', 'Instalación de Sistema CPE', [
        c('cpe1', 'par', 'Vista general del CPE'), c('cpe2', 'par', 'Vista general del CPE'),
        c('antena1', 'par', 'Instalación de la antena Mimo.'), c('antena2', 'par', 'Instalación de la antena Mimo.'),
      ]),
      seccion('canalizaciones', 'Canalizaciones', [
        c('can-antena1', 'par', 'Vista general del canalizado de la antena.'), c('can-antena2', 'par', 'Vista general del canalizado de la antena.'),
        c('can-energia1', 'par', 'Vista general del canalizado de energía.'), c('can-energia2', 'par', 'Vista general del canalizado de energía.'),
        c('gabinete', 'sola', 'Vista general entrada y conexión a gabinete eléctrico.'),
        c('rotulacion1', 'par', 'Rotulación de Conexión 24 VDC'), c('rotulacion2', 'par', 'Rotulación de Conexión 24 VDC'),
      ]),
      seccion('codificacion', 'Codificación del sistema CPE', [c('imsi', 'par', 'SIM IMSI'), c('serial', 'par', 'ENCLOSURE - SERIAL')]),
      seccion('led', 'Verificación estado de luces led en Sar Hm', [c('led', 'consola', 'Descripción: Led Status de Sar Hm, GNS, SIM 1 y Nivel RSSI')]),
      seccion('configuracion', 'Configuración en el Sar Hm', [
        c('estatus1', 'par', 'Verificación de estatus SAR-HM.'), c('estatus2', 'par', 'Verificación de estatus SAR-HM.'),
      ]),
    ];
  }
  if (formato === 'falla') {
    return [
      seccion('documentacion', 'Documentación.', [
        c('art1', 'doc', '', 'ART de actividad realizada.'),
        c('art2', 'doc', '', 'ART de actividad realizada.'),
        c('entorno', 'doc', 'Verificación de condición del Entorno de trabajo.'),
        c('herramientas', 'doc', 'Lista de verificación para herramientas manuales.'),
        c('lista1', 'doc', 'Lista de verificación.'),
        c('lista2', 'doc', 'Lista de verificación.'),
      ]),
      seccion('vista', 'Registro fotográfico del equipo minero.', [
        c('vista-falla', 'grande', 'Vista general del Equipo'),
        c('cpe', 'sola', '', 'Vista general del equipo CPE.'),
      ]),
      seccion('falla', 'Falla encontrada', [c('falla1', 'par', ''), c('falla2', 'par', '')], false),
      seccion('reparacion', 'Reparación', [c('reparacion1', 'par', ''), c('reparacion2', 'par', '')], false),
      seccion('validacion', 'Validación', [c('ping', 'consola', '', 'Validación de Ping'), c('lte', 'consola', '')], false),
    ];
  }
  return [];
}

/** Casilla agregada a mano (leyenda editable). */
export const casillaNueva = (formato: FormatoFotoCPE = 'par'): FotoCPE => ({ id: uid(), k: `mano-${uid()}`, formato, titulo: '', descripcion: '', photo: null });

/** Casillas cuya descripción se escribe en el formulario (las de la falla y la reparación, y las agregadas a mano). */
export const leyendaEditable = (s: Pick<SeccionCPE, 'clave'>, f: Pick<FotoCPE, 'k'>) =>
  f.k.startsWith('mano-') || s.clave === 'falla' || s.clave === 'reparacion';

// ---------------------------------------------------------------------------------------
// Textos fijos
// ---------------------------------------------------------------------------------------

export const PROCEDIMIENTO_INSTALACION = [
  'Documentación.',
  'Instalación de CPE y antena.',
  'Tendido de canalizaciones.',
  'Tendido de cables en canalizaciones.',
  'Instalación de conectores en cables de datos y energía.',
  'Conexionado de cables (RF, energía y datos).',
  'Energización de equipos.',
];

export const TEXTOS_FALLA_VACIOS: TextosFalla = {
  notificadoPor: '', sitioLte: '',
  introduccion: null, descripcionEquipo: null, diagnosticoIntro: null, diagnostico: '',
  acciones: '', resultados: null, conclusion: '',
};

/** Ejemplo: los textos del reporte de referencia (falla de energía por fusibles faltantes). */
export function ejemploFalla(interno: string): Pick<TextosFalla, 'diagnostico' | 'acciones' | 'conclusion'> & { antecedentes: string } {
  const caex = caexTexto(interno);
  return {
    antecedentes: 'Antecedentes Operacionales: El montaje físico del equipamiento fue ejecutado el jueves; sin embargo, debido a intervenciones simultáneas de otras empresas contratistas en el camión, no fue posible realizar las pruebas de energización en ese momento, quedando pendiente la validación remota una vez que el equipo fuera desbloqueado y puesto en servicio.',
    diagnostico: [
      'Ausencia de energía: El equipo SAR-HM se encontraba completamente apagado, a pesar de que el camión estaba energizado.',
      'Estado del conexionado: Tanto el conector de alimentación en el equipo SAR-HM como las conexiones en las borneras de energía del CAEX se encontraban correctamente fijadas y sin daños visibles.',
      'Causa raíz (Falta de fusibles): Al realizar una revisión exhaustiva de la línea de alimentación, se detectó que el portafusibles conectado a la barra positiva no contaba con su fusible instalado. Posteriormente, tras intervenir la línea positiva y verificar que el equipo aún no encendía, se identificó la instalación de un segundo portafusibles en la barra negativa, el cual tampoco poseía fusible en su interior, manteniendo el circuito abierto.',
    ].join('\n'),
    acciones: [
      `Inspección de circuito y protecciones: Revisión punto a punto del cableado de alimentación entre las borneras del ${caex} y el puerto del equipo SAR-HM.`,
      'Normalización de línea positiva: Instalación de un fusible de 5 A en el portafusibles conectado a la barra positiva.',
      'Normalización de línea negativa: Identificación e instalación de un segundo fusible de 5 A en el portafusibles dispuesto en la barra negativa.',
      'Restablecimiento de energía y encendido: Se verificó la llegada de tensión nominal al equipo SAR-HM, constatando su encendido inmediato y secuencia de arranque normal.',
      'Validación remota: Se coordinó con el personal del NOC para efectuar las pruebas de enlace, comunicación y estatus en red, confirmando la estabilidad y operatividad del sistema.',
    ].join('\n'),
    conclusion: [
      `La falta de energización del equipo SAR-HM en el ${caex} tras su puesta en marcha se debió exclusivamente a la ausencia de los fusibles de protección en ambos portafusibles de alimentación (línea positiva y línea negativa), lo que impedía cerrar el circuito eléctrico hacia el equipo.`,
      'El inconveniente fue resuelto mediante la instalación de dos fusibles de 5 A (uno por cada polaridad). Tras la normalización, el equipo encendió correctamente y su enlace fue validado conforme por el NOC, quedando 100% operativo y en condiciones normales de servicio.',
    ].join('\n'),
  };
}

/** Primera parte del nombre de quien avisó (para el diagnóstico): "Jareb Garces encargado personal Komatsu" → "Jareb Garces". */
export function nombreCorto(notificadoPor: string): string {
  const t = notificadoPor.trim();
  const corte = t.search(/\s(?:encargad[oa]|supervisor|jefe|operador|de|del|personal|,)\b/i);
  return (corte > 0 ? t.slice(0, corte) : t).replace(/,$/, '').trim();
}

/** Textos que se arman solos con los datos (mientras no se editen). */
export function textosAutomaticos(fechaLarga: string, interno: string, ubicacion: string, t: TextosFalla) {
  const caex = caexTexto(interno);
  const equipo = interno.trim() || 'CE-___';
  const aviso = t.notificadoPor.trim() || '___';
  return {
    introduccion: `Con fecha ${fechaLarga}, se acude a atender una falla en el equipo CPE instalado en CAEX ${equipo}, ubicada en ${ubicacion.trim() || '___'}. La atención se realizó en respuesta a una notificación emitida por ${aviso}.`,
    descripcionEquipo: [
      `Equipo Afectado: Equipo de comunicaciones SAR-HM instalado en el camión de extracción ${caex}.`,
      'Sistema de Alimentación y Protección: Circuito eléctrico de corriente continua (24 V DC) derivado desde las borneras del CAEX hacia el equipo SAR-HM, protegido mediante dos portafusibles aéreos independientes (uno en la línea positiva y otro en la línea negativa).',
    ].join('\n'),
    diagnosticoIntro: `Tras recibir el aviso de que el ${caex} sin comunicación en el sistema por parte de ${nombreCorto(aviso) || aviso}, se acudió a terreno para verificar el estado del equipo SAR-HM. Al realizar la inspección eléctrica y física del sistema, se constató lo siguiente:`,
    resultados: `Una vez finalizada la intervención, se comprueba que el equipo Sar-hm encendió de manera correcta, estableciendo conexión con la red al sitio ${t.sitioLte.trim() || '___'}. NOC verifica el restablecimiento total de la funcionalidad del sistema.`,
  };
}

/** Intro fija del procedimiento de reparación (primera viñeta, como en el original). */
export const INTRO_PROCEDIMIENTO = 'Con el diagnóstico confirmado y bajo condiciones seguras de intervención, se ejecutaron las siguientes acciones correctivas:';

// ---------------------------------------------------------------------------------------
// Bitácora por defecto
// ---------------------------------------------------------------------------------------

const fila = (inicio: string, termino: string, actividades: string[], modoPersonal: FilaBitacora['modoPersonal']): FilaBitacora =>
  ({ id: uid(), inicio, termino, actividades, modoPersonal, personalManual: '' });

export function bitacoraPorDefecto(formato: FormatoCPE, interno: string): FilaBitacora[] {
  const eq = interno.trim();
  if (formato === 'instalacion') {
    return [
      fila('16:00', '17:00', ['Planificación de la actividad.', 'Charla de seguridad.', 'Se carga los materiales y herramientas para realizar la instalación de Antena.'], 'turno'),
      fila('18:30', '20:00', ['Coordinación con encargado de Komatsu.', 'Se realiza la documentación necesaria para realizar la instalación.', `Instalación de CPE y antena${eq ? ` en ${eq}` : ''}.`], 'ejecutantes'),
    ];
  }
  if (formato === 'falla') {
    return [
      fila('11:00', '11:30', ['Planificación de la actividad', 'Charla de seguridad.', `Se carga los materiales y herramientas para realizar la reparación de CPE${eq ? ` ${eq}` : ''}.`], 'turno'),
      fila('12:00', '13:30', ['Coordinación con jefe de turno coordinador de mantención.', 'Se realiza la documentación necesaria.', 'Reparación de equipo CPE.', 'Pruebas remotas de CPE.'], 'turno'),
    ];
  }
  return [];
}

/** Líneas no vacías de un texto (una viñeta o párrafo por línea). */
export const lineas = (t: string | null | undefined) => (t ?? '').split('\n').map(x => x.trim()).filter(Boolean);
