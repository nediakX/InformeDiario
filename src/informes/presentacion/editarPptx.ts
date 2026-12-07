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

export interface CambiosPptx {
  /** Texto nuevo por id. Un texto vacío quita el párrafo. */
  editados: Record<string, string>;
  /** Ids de párrafos a quitar. */
  borrados: string[];
  /** Párrafos nuevos: se insertan después del párrafo indicado (ancla) y copian su formato. */
  nuevos: { ancla: string; texto: string }[];
}

const diapositivasOrdenadas = (zip: JSZip) =>
  Object.keys(zip.files)
    .map(ruta => ({ ruta, n: Number(RUTA_DIAPOSITIVA.exec(ruta)?.[1]) }))
    .filter(x => RUTA_DIAPOSITIVA.test(x.ruta))
    .sort((a, b) => a.n - b.n);

const parrafosDe = (doc: Document) => Array.from(doc.getElementsByTagNameNS(NS_A, 'p'));
const textoDe = (parrafo: Element) =>
  Array.from(parrafo.getElementsByTagNameNS(NS_A, 't')).map(t => t.textContent ?? '').join('');

/** Deja el texto en el primer tramo del párrafo y quita los demás tramos. Devuelve false si no hay dónde escribirlo. */
function escribirTexto(parrafo: Element, texto: string): boolean {
  const tramos = Array.from(parrafo.getElementsByTagNameNS(NS_A, 'r'));
  const t = tramos[0]?.getElementsByTagNameNS(NS_A, 't')[0];
  if (!t) return false;
  t.textContent = texto.replace(/\s*\n\s*/g, ' ');
  tramos.slice(1).forEach(r => r.parentNode?.removeChild(r));
  return true;
}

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
 * Escribe los cambios dentro del .pptx: edita, agrega y quita párrafos.
 * Las posiciones se leen una sola vez, antes de tocar nada, para que un cambio no mueva a los demás.
 */
export async function aplicarCambiosPptx(blob: Blob, cambios: CambiosPptx): Promise<Blob> {
  const hayCambios = Object.keys(cambios.editados).length || cambios.borrados.length || cambios.nuevos.length;
  if (!hayCambios) return blob;
  const zip = await JSZip.loadAsync(blob);
  const rutas = new Set<string>([
    ...Object.keys(cambios.editados),
    ...cambios.borrados,
    ...cambios.nuevos.map(n => n.ancla),
  ].map(id => id.split('#')[0]));

  for (const { ruta } of diapositivasOrdenadas(zip)) {
    if (!rutas.has(ruta)) continue;
    const doc = new DOMParser().parseFromString(await zip.file(ruta)!.async('string'), 'application/xml');
    const parrafos = parrafosDe(doc);
    const prefijo = `${ruta}#`;
    const posicion = (id: string) => (id.startsWith(prefijo) ? Number(id.slice(prefijo.length)) : NaN);
    const quitar = new Set<number>();

    // 1) Textos editados (un texto vacío equivale a quitar el párrafo).
    for (const [id, texto] of Object.entries(cambios.editados)) {
      const k = posicion(id);
      if (!Number.isFinite(k) || !parrafos[k] || !id.startsWith(prefijo)) continue;
      if (!texto.trim()) quitar.add(k);
      else escribirTexto(parrafos[k], texto);
    }
    // 2) Párrafos nuevos, después de su ancla y con su mismo formato.
    for (const nuevo of cambios.nuevos) {
      const k = posicion(nuevo.ancla);
      if (!nuevo.ancla.startsWith(prefijo) || !Number.isFinite(k) || !parrafos[k]) continue;
      const copia = parrafos[k].cloneNode(true) as Element;
      if (!escribirTexto(copia, nuevo.texto)) continue;
      parrafos[k].parentNode?.insertBefore(copia, parrafos[k].nextSibling);
    }
    // 3) Párrafos quitados.
    for (const id of cambios.borrados) {
      const k = posicion(id);
      if (Number.isFinite(k) && id.startsWith(prefijo)) quitar.add(k);
    }
    quitar.forEach(k => parrafos[k]?.parentNode?.removeChild(parrafos[k]));

    zip.file(ruta, new XMLSerializer().serializeToString(doc));
  }
  return zip.generateAsync({ type: 'blob', mimeType: TIPO_PPTX });
}
