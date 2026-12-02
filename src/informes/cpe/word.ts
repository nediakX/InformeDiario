// Word de los informes CPE: se rellena la plantilla de cada formato (copia del Word de referencia con
// marcas {{...}} donde va lo que cambia), así la portada, los encabezados, los pies de página, los estilos y
// las tablas quedan iguales al original. La pre-instalación es el documento fijo de cada tipo de equipo: solo
// cambian el modelo del título, el equipo, la foto de la portada, la fecha y la tabla de aprobación (sin firmas).
// La instalación, la desinstalación y la falla además arman su cuerpo con el XML de wordXml.ts.
import plantillaInstalacion from '../../assets/plantillas/cpe_instalacion.docx?url';
import plantillaDesinstalacion from '../../assets/plantillas/cpe_desinstalacion.docx?url';
import plantillaFalla from '../../assets/plantillas/cpe_falla.docx?url';
import pre830e from '../../assets/plantillas/cpe_pre_caex830e.docx?url';
import pre930e from '../../assets/plantillas/cpe_pre_caex930e.docx?url';
import pre777f from '../../assets/plantillas/cpe_pre_cat777f.docx?url';
import preHd785 from '../../assets/plantillas/cpe_pre_hd785.docx?url';
import preD375a from '../../assets/plantillas/cpe_pre_d375a.docx?url';
import preD475a from '../../assets/plantillas/cpe_pre_d475a.docx?url';
import preWa600 from '../../assets/plantillas/cpe_pre_wa600.docx?url';
import preWe1850 from '../../assets/plantillas/cpe_pre_we1850.docx?url';
import prePc800 from '../../assets/plantillas/cpe_pre_pc800se.docx?url';
import prePala from '../../assets/plantillas/cpe_pre_pala5500.docx?url';
import preWd834k from '../../assets/plantillas/cpe_pre_wd834k.docx?url';
import preWd600 from '../../assets/plantillas/cpe_pre_wd600.docx?url';
import { medirImagen } from '../../lib/ajusteImagenes';
import { bytesDeImagen } from '../../lib/docxRecursos';
import { sinPunto } from '../preventiva/modelo';
import { encajar, type ImagenWord } from '../preventiva/wordXml';
import { type ClaveEquipoPre, type DatosCPE, equipoPre } from './modelo';
import { cuerpoDesinstalacion, cuerpoFalla, cuerpoInstalacion, ddmmaaaa, fechaLarga, mesAnio, tx } from './wordXml';

export const PLANTILLA_PRE: Record<ClaveEquipoPre, string> = {
  caex830e: pre830e, caex930e: pre930e, cat777f: pre777f, hd785: preHd785, d375a: preD375a, d475a: preD475a,
  wa600: preWa600, we1850: preWe1850, pc800se: prePc800, pala5500: prePala, wd834k: preWd834k, wd600: preWd600,
};

/** URL de la plantilla del informe (la pre-instalación según el tipo de equipo). */
export const plantillaDe = (d: Pick<DatosCPE, 'formato' | 'equipoPre'>): string =>
  d.formato === 'preinstalacion' ? PLANTILLA_PRE[equipoPre(d.equipoPre).clave]
    : d.formato === 'instalacion' ? plantillaInstalacion
      : d.formato === 'desinstalacion' ? plantillaDesinstalacion : plantillaFalla;

/** Todas las plantillas (para guardarlas en el teléfono y generar sin señal). */
export const TODAS_LAS_PLANTILLAS = [plantillaInstalacion, plantillaDesinstalacion, plantillaFalla, ...Object.values(PLANTILLA_PRE)];

const capitalizar = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export interface FotoParaWord { bytes: Uint8Array; type: 'png' | 'jpg'; ancho: number; alto: number }

/** Caja de la foto de la portada de la pre-instalación (EMU): a lo más 5,2" de ancho y 1,7" de alto (la portada sigue en una hoja). */
const PORTADA = { maxAncho: 4754880, alto: 1554480 };

const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
// Sin entradas de carpeta en el ZIP: Word en OneDrive/SharePoint ha rechazado archivos que las traen.
const SIN_CARPETAS = { createFolders: false } as const;

/** Fotos cargadas en las secciones activas (sin repetir). */
export const fuentesDeFotos = (d: Pick<DatosCPE, 'formato' | 'secciones' | 'portada'>) =>
  d.formato === 'preinstalacion'
    ? (d.portada ? [d.portada] : [])
    : [...new Set(d.secciones.filter(s => s.activa).flatMap(s => s.fotos.map(f => f.photo)).filter((p): p is string => !!p))];

/** Reemplaza <w:t>{{CLAVE}}</w:t> por el texto (o por varias líneas separadas con saltos de línea). */
function marcar(xml: string, valores: Record<string, string | string[]>): string {
  let r = xml;
  for (const [clave, valor] of Object.entries(valores)) {
    const contenido = Array.isArray(valor) ? valor.map(tx).join('<w:br/>') : tx(valor);
    r = r.split(`<w:t>{{${clave}}}</w:t>`).join(contenido);
  }
  return r;
}

/**
 * Arma el Word a partir de la plantilla y las fotos ya leídas (src → bytes y medidas). No descarga nada, así
 * se puede probar aparte.
 */
export async function llenarPlantillaCPE(plantilla: ArrayBuffer, d: DatosCPE, fotos: Map<string, FotoParaWord>): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(plantilla);
  const leer = async (ruta: string) => {
    const t = await zip.file(ruta)?.async('string');
    if (t === undefined) throw new Error(`La plantilla CPE está dañada (falta ${ruta}).`);
    return t;
  };

  const equipo = d.equipo.interno.trim();
  const nombre = (f: { nombre: string }) => sinPunto(f.nombre);
  let doc = await leer('word/document.xml');

  if (d.formato === 'preinstalacion') {
    const eq = equipoPre(d.equipoPre);
    const modelo = d.modeloPre.trim() || eq.modelo;
    const [rev1, rev2] = [d.revisados[0] ?? { nombre: '', cargo: '' }, d.revisados[1] ?? { nombre: '', cargo: '' }];
    const fecha = ddmmaaaa(d.fecha);
    doc = marcar(doc, {
      TITULO: `${eq.prefijo}${modelo}`, EQUIPO: equipo,
      CONF_NOMBRE: nombre(d.creado), CONF_CARGO: sinPunto(d.creado.cargo), CONF_FECHA: fecha,
      REV1_NOMBRE: nombre(rev1), REV1_CARGO: sinPunto(rev1.cargo), REV1_FECHA: rev1.nombre.trim() ? fecha : '',
      REV2_NOMBRE: nombre(rev2), REV2_CARGO: sinPunto(rev2.cargo), REV2_FECHA: rev2.nombre.trim() ? fecha : '',
      APR_NOMBRE: nombre(d.aprobado), APR_CARGO: sinPunto(d.aprobado.cargo), APR_FECHA: fecha,
    });
    const portada = d.portada ? fotos.get(d.portada) : undefined;
    const marca = /<w:p>(?:(?!<w:p>).)*?<w:t>\{\{FOTO_PORTADA\}\}<\/w:t><\/w:r><\/w:p>/s;
    if (portada) {
      // Foto del equipo bajo el título. Para que la portada siga en una hoja se quitan los espacios vacíos que
      // hay antes de la tabla de aprobación (queda uno).
      const ext = portada.type === 'png' ? 'png' : 'jpeg';
      zip.file(`word/media/portada_equipo.${ext}`, portada.bytes, SIN_CARPETAS);
      const relsXml = await leer('word/_rels/document.xml.rels');
      zip.file('word/_rels/document.xml.rels', relsXml.replace('</Relationships>',
        `<Relationship Id="rIdPortadaEquipo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/portada_equipo.${ext}"/></Relationships>`), SIN_CARPETAS);
      const { cx, cy } = encajar(portada, PORTADA.maxAncho, PORTADA.alto);
      const dib = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="3000" name="Portada equipo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Portada equipo"/><pic:cNvPicPr><a:picLocks noChangeAspect="true"/></pic:cNvPicPr></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPortadaEquipo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
      const m = marca.exec(doc);
      if (m) {
        const fin = m.index + m[0].length;
        const tbl = doc.indexOf('<w:tbl>', fin);
        const parrafos = tbl > 0 ? doc.slice(fin, tbl).match(/<w:p[ >].*?<\/w:p>/gs) ?? [] : [];
        const resto = parrafos.length > 1 && parrafos.join('') === doc.slice(fin, tbl) ? parrafos.slice(-1).join('') : doc.slice(fin, tbl > 0 ? tbl : fin);
        doc = doc.slice(0, m.index) + m[0].replace('<w:r><w:t>{{FOTO_PORTADA}}</w:t></w:r>', dib) + resto + doc.slice(tbl > 0 ? tbl : fin);
      }
    } else {
      doc = doc.replace(marca, '');
    }
    zip.file('word/document.xml', doc, SIN_CARPETAS);
    for (const h of Object.keys(zip.files).filter(r => /^word\/header\d+\.xml$/.test(r))) {
      zip.file(h, marcar(await leer(h), {
        TITULO_HEADER: `${eq.prefijo}${modelo}${equipo ? ` (${equipo})` : ''}`, MES_ANIO: capitalizar(mesAnio(d.fecha)),
      }), SIN_CARPETAS);
    }
    return zip.generateAsync({ type: 'blob', mimeType: MIME_DOCX, compression: 'DEFLATE' });
  }

  // Fotos: cada imagen distinta se agrega una sola vez.
  const img = new Map<string, ImagenWord>();
  const rels: string[] = [];
  fuentesDeFotos(d).forEach((src, i) => {
    const f = fotos.get(src);
    if (!f) return;
    const ext = f.type === 'png' ? 'png' : 'jpeg';
    const rId = `rIdFoto${i + 1}`;
    zip.file(`word/media/foto${i + 1}.${ext}`, f.bytes, SIN_CARPETAS);
    rels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/foto${i + 1}.${ext}"/>`);
    img.set(src, { rId, ancho: f.ancho, alto: f.alto });
  });
  const relsXml = await leer('word/_rels/document.xml.rels');
  zip.file('word/_rels/document.xml.rels', relsXml.replace('</Relationships>', `${rels.join('')}</Relationships>`), SIN_CARPETAS);

  const revisados = d.revisados.map(nombre).filter(Boolean);
  if (d.formato === 'falla' || d.formato === 'desinstalacion') {
    doc = marcar(doc, {
      FECHA_LARGA: fechaLarga(d.fecha), CREADO: nombre(d.creado), CARGO_CREADO: sinPunto(d.creado.cargo),
      REVISADOS: revisados.map(r => `${r}.`).join(' '), EQUIPO: equipo,
      APROBADO: `${nombre(d.aprobado)}.`, CARGO_APROBADO: sinPunto(d.aprobado.cargo),
    });
    const desinstalacion = d.formato === 'desinstalacion';
    doc = doc.replace('<w:p><w:r><w:t>{{CUERPO}}</w:t></w:r></w:p>', desinstalacion ? cuerpoDesinstalacion(d, img) : cuerpoFalla(d, img));
    // En la desinstalación el mes va con mayúscula, como en el original ("12 Septiembre 2026").
    const fechaHeader = desinstalacion ? fechaLarga(d.fecha).replace(/ (\p{L})/u, (_, l: string) => ` ${l.toUpperCase()}`) : fechaLarga(d.fecha);
    zip.file('word/header1.xml', marcar(await leer('word/header1.xml'), { FECHA_HEADER: fechaHeader }), SIN_CARPETAS);
  } else {
    doc = marcar(doc, {
      EQUIPO: equipo, FECHA_LARGA: fechaLarga(d.fecha), CREADO: nombre(d.creado), CARGO_CREADO: sinPunto(d.creado.cargo),
      REVISADOS: revisados, APROBADO: nombre(d.aprobado), CARGO_APROBADO: sinPunto(d.aprobado.cargo),
    });
    doc = doc.replace('<w:p><w:r><w:t>{{CUERPO}}</w:t></w:r></w:p>', cuerpoInstalacion(d, img));
    for (const h of ['word/header1.xml', 'word/header2.xml']) zip.file(h, marcar(await leer(h), { MES_ANIO: mesAnio(d.fecha) }), SIN_CARPETAS);
  }
  zip.file('word/document.xml', doc, SIN_CARPETAS);
  return zip.generateAsync({ type: 'blob', mimeType: MIME_DOCX, compression: 'DEFLATE' });
}

/** Genera el Word con el formato de su informe de referencia. */
export async function generarWordCPE(d: DatosCPE): Promise<Blob> {
  const respuesta = await fetch(plantillaDe(d));
  if (!respuesta.ok) throw new Error('No se pudo cargar la plantilla del informe CPE.');
  const plantilla = await respuesta.arrayBuffer();
  const fotos = new Map<string, FotoParaWord>();
  await Promise.all(fuentesDeFotos(d).map(async src => {
    const [{ bytes, type }, medida] = await Promise.all([bytesDeImagen(src), medirImagen(src)]);
    fotos.set(src, { bytes, type, ancho: medida.ancho, alto: medida.alto });
  }));
  return llenarPlantillaCPE(plantilla, d, fotos);
}

const limpiarNombre = (t: string) => t.trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_') || 'EQUIPO';

/** Nombre del archivo, igual que los informes de referencia. */
export function nombreArchivoCPE(d: Pick<DatosCPE, 'formato' | 'fecha' | 'equipo' | 'equipoPre' | 'modeloPre'>): string {
  const eq = limpiarNombre(d.equipo.interno);
  if (d.formato === 'preinstalacion') {
    const e = equipoPre(d.equipoPre);
    return `GOP-LTE-R-${e.codigo}_INFORME_DE_PRE-INSTALACION_FORMATO_${limpiarNombre((d.modeloPre ?? '').trim() || e.modelo)}_${eq}.docx`;
  }
  if (d.formato === 'instalacion') return `Reporte_de_Instalacion_CPE_en_${eq}.docx`;
  if (d.formato === 'desinstalacion') return `Reporte_Desinstalacion_CPE_${eq}.docx`;
  const [y, m, dd] = d.fecha.split('-');
  return `Reporte_de_Falla_CPE_${eq}_${dd}-${m}-${y}.docx`;
}
