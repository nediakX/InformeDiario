// Lectura y edición de los textos de un .pptx ya generado, para revisarlo antes de descargarlo.
// Cada párrafo se identifica por su diapositiva y su posición dentro de ella (ver textosDelPptx).
import JSZip from 'jszip';

const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const RUTA_DIAPOSITIVA = /^ppt\/slides\/slide(\d+)\.xml$/;
const TIPO_PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export interface TextoPptx {
  /** "ppt/slides/slideN.xml#posición del párrafo". */
  id: string;
  diapositiva: number;
  texto: string;
}

const diapositivasOrdenadas = (zip: JSZip) =>
  Object.keys(zip.files)
    .map(ruta => ({ ruta, n: Number(RUTA_DIAPOSITIVA.exec(ruta)?.[1]) }))
    .filter(x => RUTA_DIAPOSITIVA.test(x.ruta))
    .sort((a, b) => a.n - b.n);

const parrafosDe = (doc: Document) => Array.from(doc.getElementsByTagNameNS(NS_A, 'p'));
const textoDe = (parrafo: Element) =>
  Array.from(parrafo.getElementsByTagNameNS(NS_A, 't')).map(t => t.textContent ?? '').join('');

/** Los párrafos con texto de todas las diapositivas, en orden. */
export async function textosDelPptx(blob: Blob): Promise<TextoPptx[]> {
  const zip = await JSZip.loadAsync(blob);
  const salida: TextoPptx[] = [];
  for (const { ruta, n } of diapositivasOrdenadas(zip)) {
    const xml = await zip.file(ruta)!.async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    parrafosDe(doc).forEach((parrafo, k) => {
      const texto = textoDe(parrafo);
      if (texto.trim()) salida.push({ id: `${ruta}#${k}`, diapositiva: n, texto });
    });
  }
  return salida;
}

/**
 * Escribe los textos cambiados dentro del .pptx. Cada párrafo editado conserva el formato de su primer tramo de texto;
 * los saltos de línea se cambian por espacios, porque un párrafo es una sola línea.
 */
export async function aplicarTextosPptx(blob: Blob, cambios: Record<string, string>): Promise<Blob> {
  if (!Object.keys(cambios).length) return blob;
  const zip = await JSZip.loadAsync(blob);
  for (const { ruta } of diapositivasOrdenadas(zip)) {
    const prefijo = `${ruta}#`;
    if (!Object.keys(cambios).some(id => id.startsWith(prefijo))) continue;
    const doc = new DOMParser().parseFromString(await zip.file(ruta)!.async('string'), 'application/xml');
    parrafosDe(doc).forEach((parrafo, k) => {
      const nuevo = cambios[`${prefijo}${k}`];
      if (nuevo === undefined) return;
      const texto = nuevo.replace(/\s*\n\s*/g, ' ');
      if (texto === textoDe(parrafo)) return;
      const [primera, ...resto] = Array.from(parrafo.getElementsByTagNameNS(NS_A, 'r'));
      const t = primera?.getElementsByTagNameNS(NS_A, 't')[0];
      if (!t) return;
      t.textContent = texto;
      resto.forEach(r => r.parentNode?.removeChild(r));
    });
    zip.file(ruta, new XMLSerializer().serializeToString(doc));
  }
  return zip.generateAsync({ type: 'blob', mimeType: TIPO_PPTX });
}
