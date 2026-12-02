// XML del cuerpo de los Word de CPE (instalación y reporte de falla). Los párrafos, tablas, viñetas y
// tamaños están copiados del XML de los informes de referencia (src/assets/plantillas/cpe_*.docx), así el
// Word queda igual al original: mismas fuentes, mismas tablas de fotos y la misma bitácora. Cada sección
// de fotos parte en hoja nueva (como en los originales) y dentro de ella las tablas pasan a la hoja
// siguiente cuando no caben.
import { MESES } from '../../datos/fechas';
import { encajar, escaparXml, personalDeFila, type ImagenWord } from '../preventiva/wordXml';
import { type FilaBitacora, type PersonaPrev, sinPunto } from '../preventiva/modelo';
import {
  type DatosCPE, type FotoCPE, type FormatoFotoCPE, type SeccionCPE,
  INTRO_DESINSTALACION, INTRO_PROCEDIMIENTO, PROCEDIMIENTO_INSTALACION, bitacoraPorDefecto, nemonicoPorDefecto, leyendaPorDefecto, lineas, placaCaex, textosAutomaticos,
} from './modelo';

export const tx = (t: string) => `<w:t xml:space="preserve">${escaparXml(t)}</w:t>`;

// ---------------------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------------------

const partes = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return { y, m, d }; };
/** "20 noviembre 2026" (portada y encabezado). */
export const fechaLarga = (iso: string) => { const { y, m, d } = partes(iso); return `${d} ${MESES[m - 1]} ${y}`; };
/** "20 de noviembre de 2026" (introducción del reporte de falla). */
export const fechaTexto = (iso: string) => { const { y, m, d } = partes(iso); return `${d} de ${MESES[m - 1]} de ${y}`; };
/** "noviembre 2026" (encabezado de la instalación y la pre-instalación). */
export const mesAnio = (iso: string) => { const { y, m } = partes(iso); return `${MESES[m - 1]} ${y}`; };
/** "20/11/2026" */
export const ddmmaaaa = (iso: string) => { const { y, m, d } = partes(iso); return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`; };

// ---------------------------------------------------------------------------------------
// Fotos
// ---------------------------------------------------------------------------------------

let docPrId = 2000;
const dibujo = (img: ImagenWord, maxAncho: number, maxAlto: number) => {
  const { cx, cy } = encajar(img, maxAncho, maxAlto);
  const id = docPrId++;
  return `<w:r><w:drawing><wp:inline distT="0" distR="0" distB="0" distL="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Foto ${id}" descr="foto_${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Foto ${id}" descr="foto_${id}"/><pic:cNvPicPr><a:picLocks noChangeAspect="true"/></pic:cNvPicPr></pic:nvPicPr><pic:blipFill><a:blip r:embed="${img.rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
};

const bordes = (color: string) =>
  `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(l => `<w:${l} w:val="single" w:sz="4" w:space="0" w:color="${color}"/>`).join('')}</w:tblBorders>`;
const LOOK = '<w:tblLook w:val="01E0" w:firstRow="1" w:lastRow="1" w:firstColumn="1" w:lastColumn="1" w:noHBand="0" w:noVBand="0"/>';
const tabla = (ind: number, anchos: number[], filas: string, color = '000000') =>
  `<w:tbl><w:tblPr><w:tblStyle w:val="TableNormal"/><w:tblW w:w="0" w:type="auto"/><w:tblInd w:w="${ind}" w:type="dxa"/>${bordes(color)}<w:tblLayout w:type="fixed"/>${LOOK}</w:tblPr><w:tblGrid>${anchos.map(a => `<w:gridCol w:w="${a}"/>`).join('')}</w:tblGrid>${filas}</w:tbl>`;
const fila = (alto: number, celdas: string, encabezado = false) =>
  `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${alto}"/>${encabezado ? '<w:tblHeader/>' : ''}</w:trPr>${celdas}</w:tr>`;
const celda = (ancho: number, contenido: string, o: { span?: number; centrada?: boolean; fondo?: string } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/>${o.span ? `<w:gridSpan w:val="${o.span}"/>` : ''}${o.fondo ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fondo}"/>` : ''}${o.centrada ? '<w:vAlign w:val="center"/>' : ''}</w:tcPr>${contenido}</w:tc>`;

// La fila de la foto queda "con la siguiente": la leyenda nunca se separa de su foto.
const parrafoFoto = (dib: string) => `<w:p><w:pPr><w:pStyle w:val="TableParagraph"/><w:keepNext/><w:jc w:val="center"/></w:pPr>${dib}</w:p>`;
const VACIO_CELDA = '<w:p><w:pPr><w:pStyle w:val="TableParagraph"/><w:keepNext/></w:pPr></w:p>';

type Estilo = 'falla' | 'instalacion' | 'desinstalacion';
interface Caja { ind: number; ancho: number; fila: number; w: number; h: number; leyenda: number }

// Medidas de cada tipo de casilla (twips para filas y anchos, EMU para la foto), tomadas de los originales.
const CAJAS: Record<Estilo, Record<FormatoFotoCPE, Caja>> = {
  falla: {
    doc: { ind: 264, ancho: 4960, fila: 6462, w: 2900000, h: 3850000, leyenda: 485 },
    par: { ind: 380, ancho: 4960, fila: 4772, w: 2900000, h: 2800000, leyenda: 508 },
    grande: { ind: 365, ancho: 10439, fila: 8248, w: 6300000, h: 4950000, leyenda: 715 },
    sola: { ind: 2747, ancho: 4960, fila: 4253, w: 2900000, h: 2550000, leyenda: 652 },
    consola: { ind: 624, ancho: 9921, fila: 5458, w: 6000000, h: 3300000, leyenda: 652 },
    libre: { ind: 365, ancho: 10439, fila: 8248, w: 6300000, h: 4950000, leyenda: 715 },
  },
  // Desinstalación (PDF CE 366): cuatro documentos por hoja y la foto final centrada, más chica.
  desinstalacion: {
    doc: { ind: 264, ancho: 4960, fila: 4700, w: 2850000, h: 2850000, leyenda: 420 },
    par: { ind: 264, ancho: 4960, fila: 4700, w: 2850000, h: 2850000, leyenda: 420 },
    grande: { ind: 2080, ancho: 7000, fila: 5400, w: 4300000, h: 3300000, leyenda: 420 },
    sola: { ind: 2747, ancho: 4960, fila: 4700, w: 2850000, h: 2850000, leyenda: 420 },
    consola: { ind: 624, ancho: 9921, fila: 5458, w: 6000000, h: 3300000, leyenda: 420 },
    libre: { ind: 2080, ancho: 7000, fila: 5400, w: 4300000, h: 3300000, leyenda: 420 },
  },
  instalacion: {
    doc: { ind: 370, ancho: 5396, fila: 5103, w: 3100000, h: 3050000, leyenda: 455 },
    par: { ind: 370, ancho: 5396, fila: 4649, w: 3100000, h: 2800000, leyenda: 455 },
    grande: { ind: 370, ancho: 10792, fila: 7882, w: 6400000, h: 4800000, leyenda: 506 },
    sola: { ind: 370, ancho: 10792, fila: 4651, w: 6400000, h: 2800000, leyenda: 453 },
    consola: { ind: 370, ancho: 10792, fila: 6576, w: 6400000, h: 3950000, leyenda: 455 },
    libre: { ind: 370, ancho: 10792, fila: 7882, w: 6400000, h: 4800000, leyenda: 506 },
  },
};
const EMU_POR_TWIP = 635;

// --- Leyendas (mismas fuentes y escalas de letra que cada original) ---
const pLeyenda = (extra: string, rpr: string, runs: string) =>
  `<w:p><w:pPr><w:pStyle w:val="TableParagraph"/>${extra}<w:ind w:left="60" w:right="60"/><w:jc w:val="center"/><w:rPr>${rpr}</w:rPr></w:pPr>${runs}</w:p>`;
const run = (rpr: string, t: string) => `<w:r><w:rPr>${rpr}</w:rPr>${tx(t)}</w:r>`;
const ARIAL = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>';
const CALIBRI = '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>';

function leyendaFalla(f: FotoCPE, desc: string): string {
  const titulo = f.titulo.trim();
  if (f.formato === 'libre') return '';
  if (f.formato === 'doc') {
    const t = titulo ? pLeyenda('<w:spacing w:before="82"/>', `${ARIAL}<w:b/>`, run(`${ARIAL}<w:b/><w:w w:val="80"/>`, titulo)) : '';
    const d = desc ? pLeyenda('<w:spacing w:before="107"/>', CALIBRI, run(`${CALIBRI}<w:b/>`, 'Descripción') + run(CALIBRI, `: ${desc}`)) : '';
    return t + d;
  }
  const w = f.formato === 'consola' ? 90 : 75;
  const descripcion = (extra: string) => pLeyenda(extra, '<w:sz w:val="24"/>',
    run(`${ARIAL}<w:b/><w:w w:val="${w}"/><w:sz w:val="24"/>`, 'Descripción') + run(`<w:w w:val="${w}"/><w:sz w:val="24"/>`, `: ${desc}`));
  if (f.formato === 'grande') {
    const t = titulo ? pLeyenda('<w:spacing w:before="40" w:line="209" w:lineRule="exact"/>', `${ARIAL}<w:b/><w:sz w:val="20"/>`, run(`${ARIAL}<w:b/><w:sz w:val="20"/>`, titulo)) : '';
    return t + (desc ? descripcion('<w:spacing w:line="274" w:lineRule="exact"/>') : '');
  }
  const t = titulo ? pLeyenda('<w:spacing w:before="82"/>', `${ARIAL}<w:b/><w:sz w:val="24"/>`, run(`${ARIAL}<w:b/><w:w w:val="${w}"/><w:sz w:val="24"/>`, titulo)) : '';
  return t + (desc ? descripcion(`<w:spacing w:before="${t ? 0 : 82}"/>`) : '');
}

function leyendaInstalacion(f: FotoCPE, desc: string): string {
  const titulo = f.titulo.trim();
  if (f.formato === 'grande') {
    const t = titulo ? pLeyenda('<w:spacing w:before="40" w:line="217" w:lineRule="exact"/>', `${ARIAL}<w:b/><w:sz w:val="20"/>`, run(`${ARIAL}<w:b/><w:sz w:val="20"/>`, titulo)) : '';
    const d = desc ? pLeyenda('<w:spacing w:line="268" w:lineRule="exact"/>', `${ARIAL}<w:sz w:val="24"/>`,
      run(`${ARIAL}<w:b/><w:w w:val="80"/><w:sz w:val="24"/>`, 'Descripción') + run(`${ARIAL}<w:w w:val="80"/><w:sz w:val="24"/>`, `: ${desc}`)) : '';
    return t + d;
  }
  const w = f.formato === 'doc' && titulo ? 80 : 75;
  const t = titulo ? pLeyenda('<w:spacing w:before="38"/>', '<w:b/><w:sz w:val="28"/>', run(`<w:b/><w:w w:val="${w}"/><w:sz w:val="28"/>`, titulo)) : '';
  const d = desc ? pLeyenda(`<w:spacing w:before="${t ? 0 : 38}"/>`, '<w:sz w:val="28"/>',
    run('<w:b/><w:w w:val="75"/><w:sz w:val="28"/>', 'Descripción:') + run('<w:w w:val="75"/><w:sz w:val="28"/>', ` ${desc}`)) : '';
  return t + d;
}

export interface Bloque { xml: string; alto: number }

interface Contexto {
  estilo: Estilo;
  img: Map<string, ImagenWord>;
  /** Descripción final de cada foto (la propia o la que depende del equipo/sitio). */
  desc: (f: FotoCPE) => string;
}

const leyendaDe = (ctx: Contexto, f: FotoCPE) => (ctx.estilo === 'instalacion' ? leyendaInstalacion(f, ctx.desc(f)) : leyendaFalla(f, ctx.desc(f)));
const textoLeyenda = (ctx: Contexto, f: FotoCPE) => `${f.titulo.trim()}|${ctx.desc(f)}`;

/** Alto aproximado (twips) de la leyenda en una celda de `ancho` twips (~100 twips por letra: letra condensada). */
function altoLeyenda(ctx: Contexto, f: FotoCPE, ancho: number, minimo: number): number {
  const porLinea = Math.max(20, Math.floor(ancho / 100));
  const piezas = [f.titulo.trim(), ctx.desc(f) ? `Descripción: ${ctx.desc(f)}` : ''].filter(Boolean);
  const lineasTexto = piezas.reduce((n, p) => n + Math.max(1, Math.ceil(p.length / porLinea)), 0);
  return Math.max(minimo, 140 + lineasTexto * 320);
}
const altoFoto = (ctx: Contexto, f: FotoCPE, caja: Caja) => {
  const i = f.photo ? ctx.img.get(f.photo) : undefined;
  return Math.max(caja.fila, i ? encajar(i, caja.w, caja.h).cy / EMU_POR_TWIP + 160 : 0);
};
const celdaFoto = (ctx: Contexto, f: FotoCPE, caja: Caja, span?: number) => {
  const i = f.photo ? ctx.img.get(f.photo) : undefined;
  return celda(caja.ancho * (span ?? 1), i ? parrafoFoto(dibujo(i, caja.w, caja.h)) : VACIO_CELDA, { centrada: true, span });
};

/** Dos fotos lado a lado. Si las dos llevan la misma leyenda (y no son documentos), va una sola leyenda para ambas. */
function tablaPar(ctx: Contexto, a: FotoCPE, b: FotoCPE): Bloque {
  const formato = a.formato === 'doc' || b.formato === 'doc' ? 'doc' : 'par';
  const caja = CAJAS[ctx.estilo][formato];
  const unida = formato === 'par' && textoLeyenda(ctx, a) === textoLeyenda(ctx, b) && textoLeyenda(ctx, a) !== '|';
  const filaFotos = fila(caja.fila, celdaFoto(ctx, a, caja) + celdaFoto(ctx, b, caja));
  const filaLeyenda = unida
    ? fila(caja.leyenda, celda(caja.ancho * 2, leyendaDe(ctx, a) || VACIO_CELDA, { span: 2, centrada: true }))
    : fila(caja.leyenda, celda(caja.ancho, leyendaDe(ctx, a) || VACIO_CELDA, { centrada: true }) + celda(caja.ancho, leyendaDe(ctx, b) || VACIO_CELDA, { centrada: true }));
  const altoLey = unida ? altoLeyenda(ctx, a, caja.ancho * 2, caja.leyenda) : Math.max(altoLeyenda(ctx, a, caja.ancho, caja.leyenda), altoLeyenda(ctx, b, caja.ancho, caja.leyenda));
  return {
    xml: tabla(caja.ind, [caja.ancho, caja.ancho], filaFotos + filaLeyenda),
    alto: Math.max(altoFoto(ctx, a, caja), altoFoto(ctx, b, caja)) + altoLey,
  };
}

/** Una foto sola. Las de a dos que quedan solas van centradas con el ancho de media hoja. */
function tablaUna(ctx: Contexto, f: FotoCPE): Bloque {
  const base = CAJAS[ctx.estilo][f.formato];
  const mitad = f.formato === 'par' || f.formato === 'doc';
  const caja: Caja = mitad ? { ...base, ind: base.ind + Math.round(base.ancho / 2) } : base;
  const xml = tabla(caja.ind, [caja.ancho],
    fila(caja.fila, celdaFoto(ctx, f, caja)) + fila(caja.leyenda, celda(caja.ancho, leyendaDe(ctx, f) || VACIO_CELDA, { centrada: true })));
  return { xml, alto: altoFoto(ctx, f, caja) + altoLeyenda(ctx, f, caja.ancho, caja.leyenda) };
}

/** Tablas de una sección: las fotos "par"/"doc" van de a dos (del mismo tipo); las demás, solas. */
function bloquesDeFotos(ctx: Contexto, fotos: FotoCPE[]): Bloque[] {
  const bloques: Bloque[] = [];
  let pendientes: FotoCPE[] = [];
  const vaciar = () => {
    for (let i = 0; i < pendientes.length; i += 2) {
      const [a, b] = [pendientes[i], pendientes[i + 1]];
      bloques.push(b ? tablaPar(ctx, a, b) : tablaUna(ctx, a));
    }
    pendientes = [];
  };
  for (const f of fotos) {
    if (f.formato === 'par' || f.formato === 'doc') {
      if (pendientes.length && pendientes[0].formato !== f.formato) vaciar();
      pendientes.push(f);
    } else {
      vaciar();
      bloques.push(tablaUna(ctx, f));
    }
  }
  vaciar();
  return bloques;
}

// ---------------------------------------------------------------------------------------
// Bitácora
// ---------------------------------------------------------------------------------------

const BITACORA: Record<Estilo, { ind: number; anchos: number[]; color: string; fondo: string; fila: number; numActividad: number; numPersonal: number; porLinea: number }> = {
  falla: { ind: 735, anchos: [1797, 3345, 1350, 3665], color: '545454', fondo: '9CC2E0', fila: 1742, numActividad: 2, numPersonal: 4, porLinea: 34 },
  desinstalacion: { ind: 735, anchos: [1797, 3345, 1350, 3665], color: '545454', fondo: '9CC2E0', fila: 1742, numActividad: 2, numPersonal: 4, porLinea: 34 },
  instalacion: { ind: 370, anchos: [1414, 5103, 1276, 2997], color: '575757', fondo: '9CC2E3', fila: 1881, numActividad: 4, numPersonal: 3, porLinea: 52 },
};

function tablaBitacora(estilo: Estilo, filas: FilaBitacora[], personal: PersonaPrev[]): Bloque {
  const b = BITACORA[estilo];
  const enc = (t: string, centrado: boolean) =>
    `<w:p><w:pPr><w:pStyle w:val="TableParagraph"/><w:spacing w:line="230" w:lineRule="exact"/><w:ind w:left="${centrado ? 20 : 124}" w:right="20"/>${centrado ? '<w:jc w:val="center"/>' : ''}<w:rPr>${ARIAL}<w:b/><w:sz w:val="20"/></w:rPr></w:pPr>${run(`${ARIAL}<w:b/><w:sz w:val="20"/>`, t)}</w:p>`;
  const cab = fila(462, [['Hora Inicio', true], ['Descripción de la Actividad', estilo === 'instalacion'], ['Hora de Termino', true], ['Personal', false]]
    .map(([t, c], i) => celda(b.anchos[i], enc(t as string, c as boolean), { fondo: b.fondo, centrada: true })).join(''), true);
  const hora = (t: string) =>
    `<w:p><w:pPr><w:pStyle w:val="TableParagraph"/><w:jc w:val="center"/><w:rPr>${estilo === 'instalacion' ? ARIAL : ''}<w:sz w:val="20"/></w:rPr></w:pPr>${run(`${estilo === 'instalacion' ? ARIAL : ''}<w:sz w:val="20"/>`, t)}</w:p>`;
  const vineta = (t: string, numId: number, condensado: boolean) =>
    `<w:p><w:pPr><w:pStyle w:val="TableParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr><w:tabs><w:tab w:val="left" w:pos="${estilo === 'falla' ? 431 : 279}"/></w:tabs><w:spacing w:line="${estilo === 'falla' ? 232 : 268}" w:lineRule="auto"/><w:ind w:left="${estilo === 'falla' ? 431 : 279}" w:right="62" w:hanging="${estilo === 'falla' ? 283 : 215}"/></w:pPr>${run(condensado ? '<w:w w:val="80"/>' : '', t)}</w:p>`;
  let alto = 462;
  const cuerpo = filas.map(f => {
    const acts = f.actividades.map(a => a.trim()).filter(Boolean);
    const nombres = personalDeFila(f, personal).map(sinPunto);
    alto += Math.max(acts.reduce((n, a) => n + Math.ceil((a.length + 3) / b.porLinea) * 270, 0), nombres.length * 270, b.fila) + 120;
    return fila(b.fila,
      celda(b.anchos[0], hora(f.inicio.trim()), { centrada: true })
      + celda(b.anchos[1], acts.length ? acts.map(a => vineta(a, b.numActividad, estilo === 'falla')).join('') : VACIO_CELDA, { centrada: true })
      + celda(b.anchos[2], hora(f.termino.trim()), { centrada: true })
      + celda(b.anchos[3], nombres.length ? nombres.map(n => vineta(n, b.numPersonal, false)).join('') : VACIO_CELDA, { centrada: true }));
  }).join('');
  return { xml: tabla(b.ind, b.anchos, cab + cuerpo, b.color), alto };
}

// ---------------------------------------------------------------------------------------
// Paginación de las secciones de fotos
// ---------------------------------------------------------------------------------------

interface Paginacion {
  /** Alto útil de una hoja (twips), con ~8% de holgura porque Word y los visores miden distinto. */
  altoHoja: number;
  salto: string;
  titulo: (s: SeccionCPE, numero: number) => string;
  espacioTitulo: string;
  espacio: string;
  altoTitulo: number;
  altoEspacio: number;
  /** Espacio al comienzo de una hoja que sigue sin título (como en los originales, la tabla no parte pegada al encabezado). */
  inicioHoja: string;
  altoInicioHoja: number;
  tituloBitacora: (numero: number) => string;
}

/** Secciones de fotos y bitácora. Cada sección con título parte en hoja nueva; las sin título siguen a la anterior. */
function seccionesYBitacora(d: DatosCPE, ctx: Contexto, pg: Paginacion, numeroInicial: number, bitacora: FilaBitacora[], personal: PersonaPrev[]): string {
  const salida: string[] = [];
  let usado = 0;
  let numero = numeroInicial;
  let tituloPendiente: SeccionCPE | null = null;
  const nuevaHoja = () => { if (usado > 0) { salida.push(pg.salto); usado = 0; } };
  for (const s of d.secciones) {
    if (!s.activa) continue;
    if (s.mostrarTitulo) tituloPendiente = s;
    const bloques = bloquesDeFotos(ctx, s.fotos.filter(f => f.photo && ctx.img.has(f.photo)));
    if (!bloques.length) continue;
    if (tituloPendiente) {
      nuevaHoja();
      salida.push(pg.titulo(tituloPendiente, numero++), pg.espacioTitulo);
      usado += pg.altoTitulo;
      tituloPendiente = null;
    }
    bloques.forEach((b, i) => {
      const separacion = usado > pg.altoTitulo || i > 0 ? pg.altoEspacio : 0;
      if (usado + separacion + b.alto > pg.altoHoja && usado > pg.altoTitulo) {
        nuevaHoja();
        salida.push(pg.inicioHoja);
        usado = pg.altoInicioHoja;
      } else if (separacion) { salida.push(pg.espacio); usado += separacion; }
      salida.push(b.xml);
      usado += b.alto;
    });
  }
  const filas = bitacora.filter(f => f.inicio.trim() || f.termino.trim() || f.actividades.some(a => a.trim()));
  if (filas.length) {
    nuevaHoja();
    salida.push(pg.tituloBitacora(numero), pg.espacioTitulo, tablaBitacora(ctx.estilo, filas, personal).xml);
  }
  return salida.join('');
}

// ---------------------------------------------------------------------------------------
// Reporte de falla
// ---------------------------------------------------------------------------------------

// Margen superior un poco mayor que el original (2660): el encabezado flotante queda con aire y no tapa el texto.
const F_HOJA = '<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="2900" w:right="360" w:bottom="680" w:left="720" w:header="1032" w:footer="458" w:gutter="0"/>';
/** Salto a hoja nueva con el encabezado del reporte (en el original cada hoja es una sección). */
const F_SALTO = `<w:p><w:pPr><w:pStyle w:val="TableParagraph"/><w:sectPr><w:headerReference w:type="default" r:id="rId13"/><w:footerReference w:type="default" r:id="rId14"/>${F_HOJA}<w:cols w:space="720"/></w:sectPr></w:pPr></w:p>`;
const fVacio = (extra = '', rpr = '') => `<w:p><w:pPr><w:pStyle w:val="Textoindependiente"/>${extra}${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}</w:pPr></w:p>`;
const fTexto = (extra: string, t: string) => `<w:p><w:pPr><w:pStyle w:val="Textoindependiente"/>${extra}</w:pPr><w:r>${tx(t)}</w:r></w:p>`;
const fTitulo = (t: string, antes?: number) =>
  `<w:p><w:pPr><w:pStyle w:val="Ttulo3"/><w:keepNext/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr><w:tabs><w:tab w:val="left" w:pos="263"/></w:tabs>${antes !== undefined ? `<w:spacing w:before="${antes}"/>` : ''}<w:ind w:left="263" w:hanging="263"/></w:pPr><w:r><w:rPr><w:spacing w:val="-2"/></w:rPr>${tx(t)}</w:r></w:p>`;
const F_LISTA = '<w:pStyle w:val="Prrafodelista"/>';
const F_RPR_24 = '<w:sz w:val="24"/><w:szCs w:val="24"/>';
const fVinetaProc = (t: string) =>
  `<w:p><w:pPr>${F_LISTA}<w:numPr><w:ilvl w:val="0"/><w:numId w:val="9"/></w:numPr><w:spacing w:line="235" w:lineRule="auto"/><w:jc w:val="both"/><w:rPr>${F_RPR_24}</w:rPr></w:pPr><w:r><w:rPr>${F_RPR_24}</w:rPr>${tx(t)}</w:r></w:p>`;
const F_VACIO_PROC = `<w:p><w:pPr>${F_LISTA}<w:spacing w:line="235" w:lineRule="auto"/><w:ind w:left="720" w:firstLine="0"/><w:rPr>${F_RPR_24}</w:rPr></w:pPr></w:p>`;
const F_RPR_CONCLUSION = '<w:rFonts w:ascii="Arial" w:eastAsia="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:b w:val="0"/><w:bCs w:val="0"/><w:sz w:val="24"/><w:szCs w:val="24"/>';
const fConclusion = (t: string) =>
  `<w:p><w:pPr><w:pStyle w:val="Ttulo1"/><w:spacing w:line="379" w:lineRule="exact"/><w:jc w:val="both"/><w:rPr>${F_RPR_CONCLUSION}</w:rPr></w:pPr>${t ? `<w:r><w:rPr>${F_RPR_CONCLUSION}</w:rPr>${tx(t)}</w:r>` : ''}</w:p>`;
const F_IND_DATO = '<w:spacing w:line="244" w:lineRule="auto"/><w:ind w:right="7766"/>';
const F_ARIAL_B = '<w:rFonts w:ascii="Arial"/><w:b/><w:sz w:val="20"/>';

/** Hoja de texto del reporte de falla (datos, introducción, descripción, diagnóstico, procedimiento, resultados y conclusión). */
function textoFalla(d: DatosCPE): string {
  const t = d.falla;
  const auto = textosAutomaticos(fechaTexto(d.fecha), d.equipo.interno, d.ubicacion, t);
  const p: string[] = [];
  p.push(
    '<w:p><w:pPr><w:pStyle w:val="Textoindependiente"/></w:pPr><w:r><w:br w:type="textWrapping" w:clear="all"/></w:r></w:p>',
    fVacio('<w:spacing w:before="182"/>'),
    `<w:p><w:pPr><w:pStyle w:val="Ttulo3"/><w:ind w:left="0" w:firstLine="0"/></w:pPr><w:r><w:rPr><w:spacing w:val="-2"/></w:rPr>${tx('Informe de Reparación de Equipo CPE en CAEX ')}</w:r></w:p>`,
    fVacio('', '<w:rFonts w:ascii="Arial"/><w:b/>'),
    fTexto('<w:spacing w:line="275" w:lineRule="exact"/>', `Fecha: ${ddmmaaaa(d.fecha)}`),
    fTexto('<w:spacing w:line="242" w:lineRule="auto"/><w:ind w:right="4021"/>', `Nombre del responsable del informe: ${sinPunto(d.creado.nombre)}. Ubicación del equipo: ${d.ubicacion.trim().toUpperCase()}`),
    fTexto(F_IND_DATO, `Placa: ${placaCaex(d.equipo.interno)}`),
    fTexto(F_IND_DATO, `Enclosure-serial: ${d.equipo.serial.trim()}`),
    `<w:p><w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="Times New Roman" w:hAnsi="Calibri" w:cs="Calibri"/><w:color w:val="000000"/><w:sz w:val="18"/><w:szCs w:val="18"/><w:lang w:val="es-CL" w:eastAsia="es-CL"/></w:rPr></w:pPr><w:r>${tx(`IMEI: ${d.equipo.imei.trim()}`)}</w:r></w:p>`,
    fVacio(F_IND_DATO),
    fVacio('<w:spacing w:before="266"/>'),
  );
  // 1. Introducción
  p.push(fTitulo('Introducción:'),
    fTexto('<w:spacing w:before="242" w:line="242" w:lineRule="auto"/><w:ind w:right="416"/><w:jc w:val="both"/>', (t.introduccion ?? auto.introduccion).trim()),
    fVacio(), fVacio('<w:spacing w:before="38"/>'));
  // 2. Descripción del equipo y soportes
  p.push(fTitulo('Descripción del Equipo y Soportes:'), fVacio('<w:spacing w:line="242" w:lineRule="auto"/><w:jc w:val="both"/>'));
  for (const x of lineas(t.descripcionEquipo ?? auto.descripcionEquipo).filter(x => !/:\s*$/.test(x))) {
    p.push(fTexto('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr><w:spacing w:before="12"/><w:jc w:val="both"/>', x));
  }
  p.push(fVacio('<w:spacing w:before="12"/>'), fVacio());
  // 3. Diagnóstico inicial
  p.push(fTitulo('Diagnóstico Inicial:'), fVacio(), fTexto('<w:jc w:val="both"/>', (t.diagnosticoIntro ?? auto.diagnosticoIntro).trim()));
  for (const x of lineas(t.diagnostico)) p.push(fVacio(), fTexto('<w:jc w:val="both"/>', x));
  p.push(fVacio(), fVacio());
  // 4. Procedimiento de reparación
  p.push(fTitulo('Procedimiento de Reparación:', 1),
    `<w:p><w:pPr>${F_LISTA}<w:spacing w:line="235" w:lineRule="auto"/><w:rPr>${F_RPR_24}</w:rPr></w:pPr></w:p>`,
    fVinetaProc(INTRO_PROCEDIMIENTO));
  for (const x of lineas(t.acciones)) p.push(F_VACIO_PROC, fVinetaProc(x));
  // 5. Resultados
  p.push(fTitulo('Resultados:', 259),
    fTexto('<w:spacing w:before="238"/><w:ind w:right="564"/><w:jc w:val="both"/>', (t.resultados ?? auto.resultados).trim()),
    fVacio('<w:spacing w:before="240"/>'));
  // 6. Conclusión
  p.push(fTitulo('Conclusión:', 1), fVacio('<w:jc w:val="both"/>'));
  lineas(t.conclusion).forEach((x, i) => { if (i) p.push(fConclusion('')); p.push(fConclusion(x)); });
  return p.join('');
}

const PAGINACION_FALLA: Paginacion = {
  altoHoja: 11300,
  salto: F_SALTO,
  titulo: s => s.clave === 'documentacion'
    ? `<w:p><w:pPr><w:pStyle w:val="Ttulo1"/><w:keepNext/><w:spacing w:line="379" w:lineRule="exact"/><w:rPr>${CALIBRI}</w:rPr></w:pPr><w:r><w:rPr>${CALIBRI}<w:spacing w:val="-2"/></w:rPr>${tx(s.titulo)}</w:r></w:p>`
    : `<w:p><w:pPr><w:pStyle w:val="Ttulo1"/><w:keepNext/><w:spacing w:line="361" w:lineRule="exact"/></w:pPr><w:r><w:rPr><w:w w:val="75"/></w:rPr>${tx(s.titulo)}</w:r></w:p>`,
  espacioTitulo: fVacio('<w:spacing w:before="212"/>', `<w:rFonts w:ascii="Calibri"/>${'<w:b/><w:sz w:val="20"/>'}`),
  espacio: fVacio('<w:spacing w:before="126" w:after="1"/>', F_ARIAL_B),
  altoTitulo: 900,
  altoEspacio: 360,
  inicioHoja: fVacio('<w:spacing w:before="177" w:after="1"/>', F_ARIAL_B),
  altoInicioHoja: 420,
  tituloBitacora: () => `<w:p><w:pPr><w:pStyle w:val="Ttulo2"/><w:keepNext/></w:pPr><w:r>${tx('Bitácora de la actividad.')}</w:r></w:p>`,
};

/** Cuerpo del reporte de falla (todo lo que va después de la portada). */
export function cuerpoFalla(d: DatosCPE, img: Map<string, ImagenWord>): string {
  docPrId = 2000;
  const ctx: Contexto = {
    estilo: 'falla', img,
    desc: f => (f.descripcion.trim() || leyendaPorDefecto(f.k, d.equipo.interno, d.falla.sitioLte)).trim(),
  };
  const personal = d.personal.filter(p => p.nombre.trim());
  const bitacora = d.bitacora ?? bitacoraPorDefecto('falla', d.equipo.interno);
  return textoFalla(d) + F_SALTO + seccionesYBitacora(d, ctx, PAGINACION_FALLA, 1, bitacora, personal) + '<w:p/>';
}

// ---------------------------------------------------------------------------------------
// Instalación
// ---------------------------------------------------------------------------------------

// Margen superior un poco mayor que el original (1700): el encabezado flotante queda con aire y no tapa el texto
// aunque el visor dibuje la tabla del encabezado un poco más alta.
const I_HOJA_TEXTO = '<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1840" w:right="360" w:bottom="940" w:left="360" w:header="223" w:footer="711" w:gutter="0"/>';
const I_HOJA_FOTOS = '<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1840" w:right="360" w:bottom="540" w:left="360" w:header="223" w:footer="313" w:gutter="0"/>';
/** Fin de la hoja de texto: el encabezado de la instalación y la numeración desde la página 2 (como el original). */
const I_SALTO_TEXTO = `<w:p><w:pPr><w:pStyle w:val="TableParagraph"/><w:spacing w:line="251" w:lineRule="exact"/><w:sectPr><w:headerReference w:type="default" r:id="rId9"/><w:footerReference w:type="default" r:id="rId10"/>${I_HOJA_TEXTO}<w:pgNumType w:start="2"/><w:cols w:space="720"/></w:sectPr></w:pPr></w:p>`;
const I_SALTO_FOTOS = `<w:p><w:pPr><w:pStyle w:val="TableParagraph"/><w:sectPr><w:headerReference w:type="default" r:id="rId16"/><w:footerReference w:type="default" r:id="rId17"/>${I_HOJA_FOTOS}<w:cols w:space="720"/></w:sectPr></w:pPr></w:p>`;

/** Título numerado (1., 2., …). Los de dos dígitos llevan más sangría, como en el original. */
const iTitulo = (t: string, numero: number, o: { antes0?: boolean; condensado?: boolean } = {}) => {
  const dos = numero >= 10;
  return `<w:p><w:pPr><w:pStyle w:val="Ttulo1"/><w:keepNext/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="5"/></w:numPr><w:tabs><w:tab w:val="left" w:pos="${dos ? 1800 : 1079}"/></w:tabs>${o.antes0 ? '<w:spacing w:before="0"/>' : ''}<w:ind w:left="${dos ? 1800 : 1079}" w:hanging="${dos ? 1080 : 359}"/><w:rPr><w:u w:val="none"/></w:rPr></w:pPr><w:r><w:rPr>${o.condensado === false ? '<w:spacing w:val="-2"/>' : '<w:w w:val="85"/>'}</w:rPr>${tx(t)}</w:r></w:p>`;
};
const I_ESPACIO_TITULO = '<w:p><w:pPr><w:pStyle w:val="Textoindependiente"/><w:spacing w:before="8"/><w:rPr><w:b/></w:rPr></w:pPr></w:p>';
const I_ESPACIO = '<w:p><w:pPr><w:pStyle w:val="Textoindependiente"/><w:spacing w:before="8"/></w:pPr></w:p>';
const I_ESPACIO_FOTOS = '<w:p><w:pPr><w:pStyle w:val="Textoindependiente"/><w:spacing w:before="33"/><w:rPr><w:b/><w:sz w:val="20"/></w:rPr></w:pPr></w:p>';
const iVineta = (t: string) =>
  `<w:p><w:pPr><w:pStyle w:val="Prrafodelista"/><w:numPr><w:ilvl w:val="1"/><w:numId w:val="5"/></w:numPr><w:tabs><w:tab w:val="left" w:pos="1080"/></w:tabs><w:ind w:right="768"/></w:pPr><w:r>${tx(t)}</w:r></w:p>`;

function rolloutInstalacion(d: DatosCPE): string {
  const e = d.equipo;
  const datos: [string, string][] = [
    ['Nombre de equipo', e.nombre], ['Enclosure-serial', e.serial], ['IMEI', e.imei], ['N° Interno', e.interno],
    ['Tipo de Equipo', e.tipo], ['Marca', e.marca], ['Modelo', e.modelo],
  ];
  const parrafo = (t: string, ind: number) =>
    `<w:p><w:pPr><w:pStyle w:val="TableParagraph"/><w:spacing w:line="248" w:lineRule="exact"/><w:ind w:left="${ind}"/></w:pPr><w:r>${tx(t)}</w:r></w:p>`;
  const filas = datos.map(([k, v]) => `<w:tr><w:trPr><w:trHeight w:val="268"/></w:trPr>${celda(2122, parrafo(k, 107))}${celda(3396, parrafo(v.trim(), 108))}</w:tr>`).join('');
  return tabla(1935, [2122, 3396], filas);
}

function textoInstalacion(d: DatosCPE): string {
  const ejecutantes = d.personal.filter(p => p.ejecutante && p.nombre.trim());
  const largo = Math.max(0, ...ejecutantes.map(p => sinPunto(p.nombre).length));
  const tabCargo = largo > 20 ? 4320 : 3240;
  const persona = (p: PersonaPrev) =>
    `<w:p><w:pPr><w:pStyle w:val="Prrafodelista"/><w:numPr><w:ilvl w:val="1"/><w:numId w:val="5"/></w:numPr><w:tabs><w:tab w:val="left" w:pos="1080"/><w:tab w:val="left" w:pos="${tabCargo}"/></w:tabs><w:spacing w:before="1"/><w:ind w:hanging="360"/></w:pPr><w:r>${tx(sinPunto(p.nombre))}</w:r><w:r><w:tab/>${tx(sinPunto(p.cargo))}</w:r></w:p>`;
  const p: string[] = [];
  p.push(iTitulo('Descripción', 1, { condensado: false }), I_ESPACIO_TITULO,
    iVineta(`El objetivo de este documento es exponer las pruebas de instalación del CPE, realizadas sobre el equipo (${d.equipo.interno.trim()}). en la división El Salvador – sector ${d.ubicacion.trim()}.`),
    iVineta('Se muestra el registro fotográfico de las distintas etapas de instalación.'),
    iVineta('La instalación del CPE se realiza según el procedimiento y el documento de Pre-Instalación que fue confeccionado para este modelo y autorizado por los dueños del equipo.'),
    I_ESPACIO);
  p.push(iTitulo('Personal Ejecutante', 2, { antes0: true }), I_ESPACIO_TITULO, ...ejecutantes.map(persona), I_ESPACIO);
  p.push(iTitulo('Procedimiento de Instalación', 3, { antes0: true }), I_ESPACIO_TITULO, ...PROCEDIMIENTO_INSTALACION.map(iVineta), I_ESPACIO);
  p.push(iTitulo('Rollout Instalación CPE', 4, { antes0: true }),
    '<w:p><w:pPr><w:pStyle w:val="Textoindependiente"/><w:spacing w:before="32"/><w:rPr><w:b/><w:sz w:val="20"/></w:rPr></w:pPr></w:p>',
    rolloutInstalacion(d));
  return p.join('');
}

const PAGINACION_INSTALACION: Paginacion = {
  altoHoja: 12460,
  salto: I_SALTO_FOTOS,
  titulo: (s, n) => iTitulo(s.titulo, n, { condensado: s.clave !== 'documentacion' }),
  espacioTitulo: I_ESPACIO_FOTOS,
  espacio: I_ESPACIO_FOTOS,
  altoTitulo: 950,
  altoEspacio: 300,
  inicioHoja: I_ESPACIO_FOTOS,
  altoInicioHoja: 300,
  tituloBitacora: n => iTitulo('Bitácora de la actividad.', n),
};

/** Cuerpo del informe de instalación (todo lo que va después de la portada). */
export function cuerpoInstalacion(d: DatosCPE, img: Map<string, ImagenWord>): string {
  docPrId = 2000;
  const ctx: Contexto = { estilo: 'instalacion', img, desc: f => f.descripcion.trim() };
  const personal = d.personal.filter(p => p.nombre.trim());
  const bitacora = d.bitacora ?? bitacoraPorDefecto('instalacion', d.equipo.interno);
  // Los títulos siguen la numeración del Word (1-4 en la hoja de texto).
  return textoInstalacion(d) + I_SALTO_TEXTO + seccionesYBitacora(d, ctx, PAGINACION_INSTALACION, 5, bitacora, personal) + '<w:p/>';
}

// ---------------------------------------------------------------------------------------
// Desinstalación
// ---------------------------------------------------------------------------------------
// Misma plantilla que la falla (portada y encabezado); el cuerpo sigue el PDF de referencia (CE 366): títulos
// Calibri con línea inferior, texto Arial justificado, viñetas con guion y la tabla del rollout a lo ancho.

const D_SALTO = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
const D_CALIBRI_B = (sz: number) => `${CALIBRI}<w:b/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
const D_ARIAL = (sz: number) => `<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
const dTitulo = (t: string) =>
  `<w:p><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr><w:spacing w:before="120" w:after="240"/><w:ind w:left="300" w:right="300"/><w:rPr>${D_CALIBRI_B(28)}</w:rPr></w:pPr>${run(D_CALIBRI_B(28), t)}</w:p>`;
const dSubtitulo = (t: string) =>
  `<w:p><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="120"/><w:rPr>${CALIBRI}<w:sz w:val="24"/></w:rPr></w:pPr>${run(`${CALIBRI}<w:sz w:val="24"/>`, t)}</w:p>`;
const dTexto = (t: string, after = 160) =>
  `<w:p><w:pPr><w:spacing w:after="${after}"/><w:jc w:val="both"/><w:rPr>${D_ARIAL(20)}</w:rPr></w:pPr>${t ? run(D_ARIAL(20), t) : ''}</w:p>`;
const dVineta = (t: string, calibri: boolean) => {
  const rpr = calibri ? `${CALIBRI}<w:sz w:val="22"/><w:szCs w:val="22"/>` : D_ARIAL(20);
  return `<w:p><w:pPr><w:spacing w:after="0"/><w:ind w:left="${calibri ? 300 : 0}"/><w:rPr>${rpr}</w:rPr></w:pPr>${run(rpr, `- ${t.replace(/^[-–•]\s*/, '')}`)}</w:p>`;
};
const D_VACIO = '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>';

function rolloutDesinstalacion(d: DatosCPE): string {
  const e = d.equipo;
  const anchos = [900, 900, 900, 1080, 1520, 1180, 1220, 1080, 1260, 1120];
  const cab = ['EQUIPO', 'PLACA', 'CPE', 'Enclosure', 'Nombre del Sar-H', 'Nemónico RJI', 'Numero de Serie', 'IP', 'IMEI', 'IMSI Nuevo Rollo'];
  const valores = [e.sigla, e.interno, e.cpe, e.enclosure, e.nombre, e.nemonico.trim() || nemonicoPorDefecto(e.sigla, e.interno), e.serial, e.ip, e.imei, e.imsi].map(v => v.trim());
  const rpr = (b: boolean) => `${CALIBRI}${b ? '<w:b/>' : ''}<w:sz w:val="14"/><w:szCs w:val="14"/>`;
  const p = (t: string, b: boolean) => `<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="center"/><w:rPr>${rpr(b)}</w:rPr></w:pPr>${t ? run(rpr(b), t) : ''}</w:p>`;
  const filaCab = fila(300, cab.map((t, i) => celda(anchos[i], p(t, true), { fondo: 'FCE4D6', centrada: true })).join(''), true);
  const filaDatos = fila(300, valores.map((t, i) => celda(anchos[i], p(t, false), { fondo: i === 5 ? '92D050' : 'EDEDED', centrada: true })).join(''));
  return tabla(0, anchos, filaCab + filaDatos, 'BFBFBF');
}

/** Cuerpo del informe de desinstalación (todo lo que va después de la portada). */
export function cuerpoDesinstalacion(d: DatosCPE, img: Map<string, ImagenWord>): string {
  docPrId = 2000;
  const ctx: Contexto = { estilo: 'desinstalacion', img, desc: f => f.descripcion.trim() };
  const t = d.desinstalacion;
  const seccion = (clave: string) => d.secciones.find(s => s.clave === clave && s.activa);
  const fotosDe = (clave: string) => (seccion(clave)?.fotos ?? []).filter(f => f.photo && img.has(f.photo));
  const tablas = (fotos: FotoCPE[]) => bloquesDeFotos(ctx, fotos).map(b => b.xml).join(D_VACIO);
  const p: string[] = [];
  const n = { v: 1 };
  const num = () => n.v++;

  p.push('<w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:br w:type="textWrapping" w:clear="all"/></w:r></w:p>');
  p.push(dTitulo(`${num()} Introducción`), dTexto(INTRO_DESINSTALACION, 360));
  p.push(dTitulo(`${num()} Alcance`), dTexto('La desinstalación se realizó en los siguientes equipos:', 0),
    dTexto(`-${d.equipo.sigla.trim() || 'CAEX'} – ${d.equipo.interno.trim()}`),
    dTexto(`El trabajo se llevó a cabo en áreas autorizadas: ${d.ubicacion.trim()}`, 240));
  for (const f of fotosDe('alcance')) {
    const caja = CAJAS.desinstalacion.libre;
    p.push(`<w:p><w:pPr><w:spacing w:before="240" w:after="0"/><w:jc w:val="center"/></w:pPr>${dibujo(img.get(f.photo!)!, caja.w, caja.h)}</w:p>`);
  }
  const docs = fotosDe('documentacion');
  if (docs.length) p.push(D_SALTO, dTitulo(`${num()}  Documentación.`), tablas(docs));

  const proc = num();
  p.push(D_SALTO, dTitulo(`${proc} Procedimiento de Desinstalación`), dSubtitulo(`${proc}.1 Rollout CPE`), rolloutDesinstalacion(d), D_VACIO);
  p.push(dSubtitulo(`${proc}.2 ${seccion('enclosure')?.titulo ?? 'Desinstalación de soporte Barandal Enclosure'}`), ...lineas(t.pasosEnclosure).map(x => dVineta(x, true)), D_VACIO);
  const enclosure = fotosDe('enclosure');
  if (enclosure.length) p.push(D_VACIO, tablas(enclosure));
  const antena = fotosDe('antena');
  p.push(D_SALTO, dSubtitulo(`${proc}.3 ${seccion('antena')?.titulo ?? 'Desinstalación del soporte de antena'}`), ...lineas(t.pasosAntena).map(x => dVineta(x, false)), D_VACIO);
  if (antena.length) p.push(D_VACIO, tablas(antena));

  p.push(D_SALTO);
  const obs = lineas(t.observaciones);
  if (obs.length) p.push(dTitulo(`${num()}. Observaciones`), ...obs.map(x => dVineta(x, false)), D_VACIO, D_VACIO);
  p.push(dTitulo(`${num()}. Conclusiones`), ...lineas(t.conclusiones).map(x => dTexto(x)));
  return p.join('') + '<w:p/>';
}
