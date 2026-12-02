// CPE (equipo de comunicaciones SAR-HM en equipos mineros): datos de los 4 informes y sus valores por defecto.
// Cada formato sigue su informe de referencia (mismas secciones, leyendas y orden de fotos):
//  - Pre-instalación: un formato por tipo de equipo ("GOP-LTE-R-…_INFORME_DE_PRE-INSTALACION_…", 12 equipos).
//  - Instalación:     "Reporte_de_Instalacion_CPE_en_CE-140"
//  - Desinstalación:  "Reporte_Desintalacion_CPE_CE_366" (llegó en PDF)
//  - Reporte de falla: "Reporte_de_Falla_CPE_CE-140_20-11-2026"
import { uid } from '../../lib/fotos';
import type { FilaBitacora, PersonaPrev } from '../preventiva/modelo';

export type FormatoCPE = 'preinstalacion' | 'instalacion' | 'desinstalacion' | 'falla';
export const FORMATOS_CPE: FormatoCPE[] = ['preinstalacion', 'instalacion', 'desinstalacion', 'falla'];

export const NOMBRE_FORMATO_CPE: Record<FormatoCPE, string> = {
  preinstalacion: 'Pre-instalación CPE',
  instalacion: 'Instalación CPE',
  desinstalacion: 'Desinstalación CPE',
  falla: 'Reporte de falla CPE',
};
export const DETALLE_FORMATO_CPE: Record<FormatoCPE, string> = {
  preinstalacion: 'Formato según el tipo de equipo (12 equipos)',
  instalacion: 'Rollout, personal, fotos de la instalación y bitácora',
  desinstalacion: 'Rollout, documentación y fotos del retiro',
  falla: 'Diagnóstico, reparación, fotos y bitácora',
};

// ---------------------------------------------------------------------------------------
// Pre-instalación: un formato por tipo de equipo
// ---------------------------------------------------------------------------------------

export type ClaveEquipoPre =
  | 'caex830e' | 'caex930e' | 'cat777f' | 'hd785' | 'd375a' | 'd475a'
  | 'wa600' | 'we1850' | 'pc800se' | 'pala5500' | 'wd834k' | 'wd600';

export interface EquipoPre {
  clave: ClaveEquipoPre;
  grupo: string;
  /** Nombre en la lista del formulario. */
  nombre: string;
  /** Inicio del título del formato (va antes del modelo). */
  prefijo: string;
  /** Modelo que trae el formato (se puede cambiar: mismo tipo de equipo, otro modelo). */
  modelo: string;
  /** Código del documento (GOP-LTE-R-…), para el nombre del archivo. */
  codigo: string;
  /** Prefijo del N° interno cuando se escribe solo el número (CE-140). */
  prefijoInterno?: string;
}

const P_EN = 'REGISTRO INFORME DE PRE-INSTALACION DE CPE EN ';
const P_FORMATO = 'REGISTRO INFORME DE PRE-INSTALACION FORMATO ';
export const EQUIPOS_PRE: EquipoPre[] = [
  { clave: 'caex830e', grupo: 'CAEX', nombre: 'CAEX 830E', prefijo: P_FORMATO, modelo: 'CAEX 830E', codigo: 'IPC-DSAL-16', prefijoInterno: 'CE' },
  { clave: 'caex930e', grupo: 'CAEX', nombre: 'CAEX 930E', prefijo: P_EN, modelo: 'CAEX 930E5', codigo: 'IPC-DSAL-17', prefijoInterno: 'CE' },
  { clave: 'cat777f', grupo: 'CAEX', nombre: 'CAEX CAT-777F', prefijo: P_FORMATO, modelo: 'CAEX CAT-777F', codigo: 'IPC-DSAL-18', prefijoInterno: 'CE' },
  { clave: 'hd785', grupo: 'Aljibe', nombre: 'Aljibe HD785', prefijo: 'REGISTRO INFORME DE PRE-INSTALACIÓN DE CPE EN ', modelo: 'ALJIBE HD785', codigo: 'IPCA-DSAL-13' },
  { clave: 'd375a', grupo: 'Bulldozer', nombre: 'Bulldozer D375A', prefijo: P_EN, modelo: 'BULLDOZER D375A', codigo: 'IPB-DSAL-14' },
  { clave: 'd475a', grupo: 'Bulldozer', nombre: 'Bulldozer D475A', prefijo: P_EN, modelo: 'BULLDOZER D475A', codigo: 'IPB-DSAL-15' },
  { clave: 'wa600', grupo: 'Cargador frontal', nombre: 'Cargador frontal de apoyo WA600', prefijo: P_EN, modelo: 'CARGADOR FRONTAL DE APOYO WA600', codigo: 'CFA-DSAL-19' },
  { clave: 'we1850', grupo: 'Cargador frontal', nombre: 'Cargador frontal WE1850-E', prefijo: P_FORMATO, modelo: 'CARGADOR FRONTAL WE1850-E', codigo: 'CFA-DSAL-20' },
  { clave: 'pc800se', grupo: 'Excavadora', nombre: 'Excavadora PC-800SE', prefijo: P_EN, modelo: 'PC-800SE', codigo: 'IPPC-DSAL-22' },
  { clave: 'pala5500', grupo: 'Pala', nombre: 'Pala 5500-7000', prefijo: P_EN, modelo: 'PALA 5500-7000', codigo: 'IPP-DSAL-21' },
  { clave: 'wd834k', grupo: 'Wheeldozer', nombre: 'Wheeldozer CAT 834K', prefijo: P_EN, modelo: 'WHEELDOZER CAT834K', codigo: 'IPW-DSAL-23' },
  { clave: 'wd600', grupo: 'Wheeldozer', nombre: 'Wheeldozer WD600', prefijo: P_EN, modelo: 'WHEELDOZER WD600', codigo: 'IPW-DSAL-24' },
];
export const EQUIPO_PRE_DEFECTO: ClaveEquipoPre = 'caex930e';
export const equipoPre = (clave: string | undefined): EquipoPre =>
  EQUIPOS_PRE.find(e => e.clave === clave) ?? EQUIPOS_PRE.find(e => e.clave === EQUIPO_PRE_DEFECTO)!;

/** Datos del equipo (tablas "Rollout" de la instalación y la desinstalación, y encabezado del reporte de falla). */
export interface EquipoCPE {
  /** N° interno del equipo (ej: CE-140). */
  interno: string;
  /** Nombre del equipo SAR-HM (ej: Sar Hm 120, CDLO-RJI-SARHm-091). */
  nombre: string;
  /** Enclosure-serial / número de serie (ej: NS214962802). */
  serial: string;
  imei: string;
  tipo: string;
  marca: string;
  modelo: string;
  /** Sigla del tipo de equipo en el rollout de la desinstalación (ej: CAEX). */
  sigla: string;
  /** Rollout de la desinstalación: CPE (ej: CPE_91), enclosure (ej: 254460369), nemónico, IP e IMSI. */
  cpe: string;
  enclosure: string;
  nemonico: string;
  ip: string;
  imsi: string;
}
export const EQUIPO_DEFECTO: EquipoCPE = {
  interno: '', nombre: '', serial: '', imei: '', tipo: 'Camión de extracción', marca: 'Komatsu', modelo: '930E5',
  sigla: 'CAEX', cpe: '', enclosure: '', nemonico: '', ip: '', imsi: '',
};

/** Nemónico del rollout cuando no se escribe uno: "RJI" + sigla + número (ej: RJICAEX366). */
export const nemonicoPorDefecto = (sigla: string, interno: string) =>
  interno.trim() ? `RJI${sigla.trim().toUpperCase()}${(/(\d+)\s*$/.exec(interno.trim())?.[1]) ?? ''}` : '';

export interface Firmante { nombre: string; cargo: string }

/**
 * Cómo va la foto en el Word:
 *  - par: dos por fila (si las dos llevan la misma leyenda, va una sola leyenda para las dos).
 *  - doc: dos por fila, más altas (documentos en papel: ART, checklists).
 *  - grande: sola a lo ancho (vista general del equipo, con título y descripción).
 *  - sola: sola (en la falla, centrada y chica; en la instalación, a lo ancho).
 *  - consola: captura o foto sola a lo ancho (ping, consola, luces LED).
 *  - libre: foto suelta centrada, sin tabla ni leyenda (equipo en el "Alcance" de la desinstalación).
 */
export type FormatoFotoCPE = 'par' | 'doc' | 'grande' | 'sola' | 'consola' | 'libre';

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
  /** Pre-instalación: foto del equipo bajo el título de la portada (opcional). */
  portada: string | null;
  /** Pre-instalación: formato según el tipo de equipo y el modelo que va en el título. */
  equipoPre: ClaveEquipoPre;
  modeloPre: string;
  falla: TextosFalla;
  desinstalacion: TextosDesinstalacion;
}

/** Textos de la desinstalación (una viñeta o párrafo por línea). */
export interface TextosDesinstalacion {
  pasosEnclosure: string;
  pasosAntena: string;
  observaciones: string;
  conclusiones: string;
}
export const INTRO_DESINSTALACION = 'El presente informe describe el procedimiento ejecutado para la desinstalación del sistema CPE en equipos mineros de la flota. Se detallan las etapas de trabajo, herramientas utilizadas, medidas de seguridad aplicadas y acciones finales de cierre, conforme al procedimiento corporativo GOP-LTE-P-SE-08 y los estándares de PSINet.';
export const TEXTOS_DESINSTALACION_DEFECTO: TextosDesinstalacion = {
  pasosEnclosure: ['Aislación y bloqueo del equipo según procedimiento.', 'Retiro de soporte ubicado en barandal izquierdo de cabina.', 'Herramienta: llave chicharra N°13 para pernos U 5/16”.'].join('\n'),
  pasosAntena: ['Retiro de antena MIMO instalada en barandal.', 'Herramienta: llave punta corona N°11.', 'Desmontaje de pernos U ¼” x 1 ½.'].join('\n'),
  observaciones: ['No se reportaron novedades en la ejecución.', 'Se cumplieron los estándares de seguridad y control establecidos.'].join('\n'),
  conclusiones: 'El procedimiento de desinstalación del sistema CPE en la flota minera se ejecutó satisfactoriamente, cumpliendo con los lineamientos técnicos y normativos de la Gerencia de Operaciones. El área quedó en condiciones de operación normal y con registro de orden y limpieza finalizado.',
};

export const esCPE = (datos: unknown): boolean =>
  !!datos && typeof datos === 'object' && (datos as Record<string, unknown>).clase === 'cpe';

export const formatoDe = (datos: unknown): FormatoCPE => {
  const f = (datos as Partial<DatosCPE> | null)?.formato;
  return f === 'instalacion' || f === 'desinstalacion' || f === 'falla' ? f : 'preinstalacion';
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
  desinstalacion: {
    revisados: [{ nombre: 'Juan Morata', cargo: 'Ingeniero Especialista' }, { nombre: 'Juan Saavedra', cargo: 'Jefe de Turno' }],
    aprobado: { nombre: 'Cesar Orellana', cargo: 'Adm. de Contrato' },
  },
  falla: {
    revisados: [{ nombre: 'Juan Saavedra', cargo: 'Jefe de Turno' }, { nombre: 'Juan Morata', cargo: 'Ingeniero Especialista' }],
    aprobado: { nombre: 'Cesar Orellana', cargo: 'ADC' },
  },
};

export const UBICACIONES_SUGERIDAS = ['Truckshop', 'La Negra', 'Patio Pala Tepsac'];

// ---------------------------------------------------------------------------------------
// Equipo: placa y número
// ---------------------------------------------------------------------------------------

/** "ce 140" / "CE140" / "140" → "CE-140". Con otro prefijo (o ninguno) solo se pasa a mayúsculas. */
export function normalizarInterno(t: string, prefijo = 'CE'): string {
  const limpio = t.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!prefijo) return limpio;
  const m = new RegExp(`^(?:${prefijo})?[\\s-]*(\\d{1,4})$`).exec(limpio);
  return m ? `${prefijo}-${m[1]}` : limpio;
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
  if (formato === 'desinstalacion') {
    return [
      seccion('alcance', 'Alcance', [c('vista', 'libre', 'Vista del equipo')]),
      seccion('documentacion', 'Documentación', [
        c('art1', 'doc', '', 'ART de actividad realizada.'),
        c('art2', 'doc', '', 'ART de actividad realizada.'),
        c('entorno', 'doc', 'Verificación de condición del Entorno de trabajo.'),
        c('bloqueo-registro', 'doc', 'Registro de personal de bloqueo de equipo.'),
      ]),
      seccion('enclosure', 'Desinstalación de soporte Barandal Enclosure', [c('bloqueo', 'par', 'Bloqueo de CAEX'), c('enclosure', 'par', 'Enclosure a Desconectar')]),
      seccion('antena', 'Desinstalación del soporte de antena', [
        c('sim', 'par', 'Enclosure y datos de SIM y seriales. (Equipo reutilizado)'),
        c('antena', 'par', 'Desinstalación de Antena Mimo'),
        c('barandas', 'grande', 'Barandas libres de Enclosure y antena MIMO'),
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
