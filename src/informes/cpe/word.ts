// Word de los informes CPE: se rellena la plantilla de cada formato (copia del Word de referencia con
// marcas {{...}} donde va lo que cambia), así la portada, los encabezados, los pies de página, los estilos y
// las tablas quedan iguales al original. La pre-instalación es el documento fijo del CAEX 930E5: solo cambian
// el equipo, la fecha y la tabla de aprobación (sin firmas). La instalación y la falla además arman su
// cuerpo con el XML de wordXml.ts.
import plantillaPreinstalacion from '../../assets/plantillas/cpe_preinstalacion.docx?url';
import plantillaInstalacion from '../../assets/plantillas/cpe_instalacion.docx?url';
import plantillaFalla from '../../assets/plantillas/cpe_falla.docx?url';
import { medirImagen } from '../../lib/ajusteImagenes';
import { bytesDeImagen } from '../../lib/docxRecursos';
import { sinPunto } from '../preventiva/modelo';
import { encajar, type ImagenWord } from '../preventiva/wordXml';
import type { DatosCPE, FormatoCPE } from './modelo';
import { cuerpoFalla, cuerpoInstalacion, ddmmaaaa, fechaLarga, mesAnio, tx } from './wordXml';

const PLANTILLA: Record<FormatoCPE, string> = {
  preinstalacion: plantillaPreinstalacion,
  instalacion: plantillaInstalacion,
  falla: plantillaFalla,
};

export interface FotoParaWord { bytes: Uint8Array; type: 'png' | 'jpg'; ancho: number; alto: number }

/** Caja de la foto de la portada de la pre-instalación (EMU): mismo alto que la del formato, a lo más 5,2" de ancho. */
const PORTADA = { maxAncho: 4754880, alto: 1837545 };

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
    const [rev1, rev2] = [d.revisados[0] ?? { nombre: '', cargo: '' }, d.revisados[1] ?? { nombre: '', cargo: '' }];
    const fecha = ddmmaaaa(d.fecha);
    doc = marcar(doc, {
      EQUIPO: equipo,
      CONF_NOMBRE: nombre(d.creado), CONF_CARGO: sinPunto(d.creado.cargo), CONF_FECHA: fecha,
      REV1_NOMBRE: nombre(rev1), REV1_CARGO: sinPunto(rev1.cargo), REV1_FECHA: rev1.nombre.trim() ? fecha : '',
      REV2_NOMBRE: nombre(rev2), REV2_CARGO: sinPunto(rev2.cargo), REV2_FECHA: rev2.nombre.trim() ? fecha : '',
      APR_NOMBRE: nombre(d.aprobado), APR_CARGO: sinPunto(d.aprobado.cargo), APR_FECHA: fecha,
    });
    const portada = d.portada ? fotos.get(d.portada) : undefined;
    if (portada) {
      // La foto del equipo reemplaza a la del formato (mismo alto, sin el recorte de la original).
      const ext = portada.type === 'png' ? 'png' : 'jpeg';
      zip.file(`word/media/portada_equipo.${ext}`, portada.bytes, SIN_CARPETAS);
      const relsXml = await leer('word/_rels/document.xml.rels');
      zip.file('word/_rels/document.xml.rels', relsXml.replace('</Relationships>',
        `<Relationship Id="rIdPortadaEquipo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/portada_equipo.${ext}"/></Relationships>`), SIN_CARPETAS);
      const { cx, cy } = encajar(portada, PORTADA.maxAncho, PORTADA.alto);
      doc = doc.replace(/<w:drawing>(?:(?!<\/w:drawing>).)*?name="PortadaCPE"(?:(?!<\/w:drawing>).)*<\/w:drawing>/s, dib => dib
        .replace(/<wp:extent cx="\d+" cy="\d+"\/>/, `<wp:extent cx="${cx}" cy="${cy}"/>`)
        .replace(/<a:ext cx="\d+" cy="\d+"\/>/, `<a:ext cx="${cx}" cy="${cy}"/>`)
        .replace(/r:embed="[^"]+"/, 'r:embed="rIdPortadaEquipo"')
        .replace(/<a:srcRect [^>]*\/>/, ''));
    }
    zip.file('word/document.xml', doc, SIN_CARPETAS);
    zip.file('word/header1.xml', marcar(await leer('word/header1.xml'), { EQUIPO: equipo, MES_ANIO: mesAnio(d.fecha) }), SIN_CARPETAS);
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
  if (d.formato === 'falla') {
    doc = marcar(doc, {
      FECHA_LARGA: fechaLarga(d.fecha), CREADO: nombre(d.creado), CARGO_CREADO: sinPunto(d.creado.cargo),
      REVISADOS: revisados.map(r => `${r}.`).join(' '), EQUIPO: equipo,
      APROBADO: `${nombre(d.aprobado)}.`, CARGO_APROBADO: sinPunto(d.aprobado.cargo),
    });
    doc = doc.replace('<w:p><w:r><w:t>{{CUERPO}}</w:t></w:r></w:p>', cuerpoFalla(d, img));
    zip.file('word/header1.xml', marcar(await leer('word/header1.xml'), { FECHA_HEADER: fechaLarga(d.fecha) }), SIN_CARPETAS);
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
  const respuesta = await fetch(PLANTILLA[d.formato]);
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
export function nombreArchivoCPE(d: Pick<DatosCPE, 'formato' | 'fecha' | 'equipo'>): string {
  const eq = limpiarNombre(d.equipo.interno);
  if (d.formato === 'preinstalacion') return `GOP-LTE-R-IPC-DSAL-17_INFORME_DE_PRE-INSTALACION_FORMATO_CAEX_930E5_${eq}.docx`;
  if (d.formato === 'instalacion') return `Reporte_de_Instalacion_CPE_en_${eq}.docx`;
  const [y, m, dd] = d.fecha.split('-');
  return `Reporte_de_Falla_CPE_${eq}_${dd}-${m}-${y}.docx`;
}
