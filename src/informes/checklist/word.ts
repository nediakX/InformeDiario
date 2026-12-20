// Genera el Word del Checklist de Camioneta rellenando la plantilla oficial
// (GSSO-LTE-R-LV-DSAL-29): no se rearma el documento, solo se escriben los datos en sus celdas,
// así el formato, logos, dibujos de la camioneta y textos quedan idénticos al registro original.
import plantillaUrl from '../../assets/plantillas/checklist_camioneta.docx?url';
import { DIAS_CHECKLIST, TODOS_LOS_ITEMS, fechasChecklist, type DatosChecklist, type Marca } from './catalogo';
import { medirImagen } from '../../lib/ajusteImagenes';
import { mismaPersona } from '../../lib/firma';
import type { FirmaPersona } from '../../datos/perfil';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

/** dd/mm/aaaa (vacío si no hay fecha). */
const fechaCorta = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
};

/**
 * @param firmas Firmas de las personas de la división (Mi perfil). La de cada conductor se pone en el
 *   cuadro "Firma y Nombre Conductor" del día en que figura, sobre su nombre.
 */
export async function generarChecklistWord(datos: DatosChecklist, firmas: FirmaPersona[] = [], opciones: { paraDiario?: boolean } = {}): Promise<Blob> {
  const [{ default: JSZip }, respuesta] = await Promise.all([import('jszip'), fetch(plantillaUrl)]);
  if (!respuesta.ok) throw new Error('No se pudo cargar la plantilla del checklist.');
  const zip = await JSZip.loadAsync(await respuesta.arrayBuffer());
  const archivo = zip.file('word/document.xml');
  if (!archivo) throw new Error('La plantilla del checklist está dañada.');
  const doc = new DOMParser().parseFromString(await archivo.async('string'), 'application/xml');

  const hijos = (el: Element, nombre: string) =>
    Array.from(el.children).filter(c => c.namespaceURI === W && c.localName === nombre);
  const nuevo = (nombre: string) => doc.createElementNS(W, `w:${nombre}`);
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  const tablas = hijos(body, 'tbl');

  const celda = (tabla: number, fila: number, col: number): Element => {
    const tr = hijos(tablas[tabla], 'tr')[fila];
    const tc = tr ? hijos(tr, 'tc')[col] : undefined;
    if (!tc) throw new Error(`La plantilla no tiene la celda ${tabla}/${fila}/${col}.`);
    return tc;
  };

  const primerParrafo = (tc: Element): Element => {
    let p = hijos(tc, 'p')[0];
    if (!p) { p = nuevo('p'); tc.appendChild(p); }
    return p;
  };

  /** Formato de letra del texto que ya había en el párrafo (o el de su marca de párrafo). */
  const formatoBase = (p: Element): Element => {
    const run = hijos(p, 'r')[0];
    const rPr = run ? hijos(run, 'rPr')[0] : undefined;
    if (rPr) return rPr.cloneNode(true) as Element;
    const pPr = hijos(p, 'pPr')[0];
    const marca = pPr ? hijos(pPr, 'rPr')[0] : undefined;
    return marca ? marca.cloneNode(true) as Element : nuevo('rPr');
  };

  const negrita = (rPr: Element) => {
    if (hijos(rPr, 'b').length) return;
    const fuentes = hijos(rPr, 'rFonts')[0];
    rPr.insertBefore(nuevo('b'), fuentes ? fuentes.nextSibling : rPr.firstChild);
  };

  /** Tamaño de letra en medios puntos (sz / szCs), respetando el orden de propiedades de Word. */
  const tamano = (rPr: Element, medios: number) => {
    for (const nombre of ['sz', 'szCs']) {
      let el = hijos(rPr, nombre)[0];
      if (!el) {
        el = nuevo(nombre);
        const despues = hijos(rPr, nombre === 'sz' ? 'szCs' : 'highlight')[0] ?? hijos(rPr, 'u')[0] ?? hijos(rPr, 'lang')[0];
        rPr.insertBefore(el, despues ?? null);
      }
      el.setAttributeNS(W, 'w:val', String(medios));
    }
  };

  /** Quita los márgenes laterales de una celda angosta (para que "SI" / "NO" no se partan). */
  const sinMargenes = (tc: Element) => {
    let tcPr = hijos(tc, 'tcPr')[0];
    if (!tcPr) { tcPr = nuevo('tcPr'); tc.insertBefore(tcPr, tc.firstChild); }
    if (hijos(tcPr, 'tcMar').length) return;
    const tcMar = nuevo('tcMar');
    for (const lado of ['left', 'right']) {
      const m = nuevo(lado);
      m.setAttributeNS(W, 'w:w', '0');
      m.setAttributeNS(W, 'w:type', 'dxa');
      tcMar.appendChild(m);
    }
    const despues = ['textDirection', 'tcFitText', 'vAlign', 'hideMark'].map(n => hijos(tcPr, n)[0]).find(Boolean);
    tcPr.insertBefore(tcMar, despues ?? null);
  };

  const centrar = (p: Element) => {
    let pPr = hijos(p, 'pPr')[0];
    if (!pPr) { pPr = nuevo('pPr'); p.insertBefore(pPr, p.firstChild); }
    let jc = hijos(pPr, 'jc')[0];
    if (!jc) {
      jc = nuevo('jc');
      const marca = hijos(pPr, 'rPr')[0];
      pPr.insertBefore(jc, marca ?? null);
    }
    jc.setAttributeNS(W, 'w:val', 'center');
  };

  /** Sangría izquierda y derecha de un párrafo (en twips): el texto no llega hasta el borde de la celda. */
  const sangria = (p: Element, twips: number) => {
    let pPr = hijos(p, 'pPr')[0];
    if (!pPr) { pPr = nuevo('pPr'); p.insertBefore(pPr, p.firstChild); }
    let ind = hijos(pPr, 'ind')[0];
    if (!ind) {
      ind = nuevo('ind');
      const despues = hijos(pPr, 'jc')[0] ?? hijos(pPr, 'rPr')[0];
      pPr.insertBefore(ind, despues ?? null);
    }
    ind.setAttributeNS(W, 'w:left', String(twips));
    ind.setAttributeNS(W, 'w:right', String(twips));
  };

  const run = (rPr: Element, contenido: Element) => {
    const r = nuevo('r');
    r.appendChild(rPr);
    r.appendChild(contenido);
    return r;
  };

  const texto = (valor: string) => {
    const t = nuevo('t');
    t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    t.textContent = valor;
    return t;
  };

  /**
   * Quita el texto de un párrafo, pero no los dibujos: las camionetas de "Revisión exterior" van ancladas
   * a un párrafo y se perdían al escribir la celda.
   */
  const quitarTexto = (p: Element) => {
    for (const hijo of Array.from(p.children)) {
      if (hijo.localName === 'pPr') continue;
      const tieneDibujo = hijo.getElementsByTagNameNS(W, 'drawing').length > 0 || hijo.getElementsByTagNameNS(W, 'pict').length > 0;
      if (hijo.localName === 'r' && tieneDibujo) continue;
      p.removeChild(hijo);
    }
  };

  /** Reemplaza el contenido del primer párrafo de la celda, con el mismo formato de letra. */
  const escribir = (tc: Element, valor: string, opciones: { centrado?: boolean; tamano?: number; angosta?: boolean } = {}) => {
    if (!valor) return;
    if (opciones.angosta) sinMargenes(tc);
    const p = primerParrafo(tc);
    const rPr = formatoBase(p);
    if (opciones.tamano) tamano(rPr, opciones.tamano);
    quitarTexto(p);
    if (opciones.centrado) centrar(p);
    p.appendChild(run(rPr, texto(valor)));
  };

  /**
   * El ✓ va como carácter Unicode con letra "Segoe UI Symbol" (y no como símbolo Webdings): los visores
   * sin Webdings (celulares, Google Docs, algunos lectores) lo mostraban como "α" o "a".
   */
  const letraCheck = (rPr: Element) => {
    let f = hijos(rPr, 'rFonts')[0];
    if (!f) {
      f = nuevo('rFonts');
      const estilo = hijos(rPr, 'rStyle')[0];
      rPr.insertBefore(f, estilo ? estilo.nextSibling : rPr.firstChild);
    }
    for (const a of ['ascii', 'hAnsi', 'cs', 'eastAsia']) f.setAttributeNS(W, `w:${a}`, 'Segoe UI Symbol');
    for (const a of ['asciiTheme', 'hAnsiTheme', 'cstheme', 'eastAsiaTheme']) f.removeAttributeNS(W, a);
  };

  /** ✓ (el mismo símbolo de las instrucciones del registro) o X. */
  const marcar = (tc: Element, marca: Marca) => {
    if (!marca) return;
    const p = primerParrafo(tc);
    const rPr = formatoBase(p);
    negrita(rPr);
    centrar(p);
    if (marca === 'ok') {
      letraCheck(rPr);
      p.appendChild(run(rPr, texto('\u2713')));
    } else {
      p.appendChild(run(rPr, texto('X')));
    }
  };

  /** Escribe la respuesta sobre la línea "_____" de un texto (las demás líneas se quitan). */
  const sobreLinea = (contenedor: Element, valor: string) => {
    if (!valor) return;
    let hecho = false;
    for (const t of Array.from(contenedor.getElementsByTagNameNS(W, 't'))) {
      const actual = t.textContent ?? '';
      if (!actual.includes('_')) continue;
      t.textContent = hecho ? actual.replace(/_+/g, '') : actual.replace(/_+/, ` ${valor} `).replace(/_+/g, '');
      t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      hecho = true;
    }
  };

  const fechas = fechasChecklist(datos.semanaInicio);

  // Encabezado: conductor y semana (desde / hasta).
  escribir(celda(0, 0, 1), datos.conductor);
  escribir(celda(0, 1, 2), fechaCorta(fechas[0]), { centrado: true });
  escribir(celda(0, 1, 4), fechaCorta(fechas[DIAS_CHECKLIST - 1]), { centrado: true });

  // Datos de la camioneta y de los documentos.
  escribir(celda(1, 1, 10), datos.marca);
  escribir(celda(1, 2, 10), datos.modelo);
  escribir(celda(1, 3, 10), datos.anio);
  escribir(celda(1, 4, 10), datos.patente.toUpperCase());
  escribir(celda(1, 5, 10), fechaCorta(datos.fechaUltimaMantencion), { centrado: true });
  escribir(celda(1, 6, 10), datos.kmProximaMantencion);
  escribir(celda(1, 7, 1), fechaCorta(datos.fechaControlLicencia), { centrado: true });
  escribir(celda(1, 7, 3), datos.kmInicio);
  escribir(celda(1, 8, 1), fechaCorta(datos.fechaExtintor), { centrado: true });
  escribir(celda(1, 8, 3), datos.kmFin);

  // ✓ / X de cada ítem y día.
  for (const item of TODOS_LOS_ITEMS) {
    const marcas = datos.marcas[item.id] ?? [];
    for (let dia = 0; dia < DIAS_CHECKLIST; dia++) marcar(celda(item.tabla, item.fila, item.col + dia), marcas[dia] ?? '');
  }

  // Aptitudes físicas y psicológicas (SI / NO por día).
  for (let dia = 0; dia < DIAS_CHECKLIST; dia++) {
    // Letra de 7 pt: "SI" / "NO" caben en la celda angosta sin partirse.
    escribir(celda(4, 2, 1 + dia), datos.aptitudes.alcohol[dia], { centrado: true, tamano: 14, angosta: true });
    escribir(celda(4, 2, 10 + dia), datos.aptitudes.medicamento[dia], { centrado: true, tamano: 14, angosta: true });
    escribir(celda(4, 3, 1 + dia), datos.aptitudes.aptitud[dia], { centrado: true, tamano: 14, angosta: true });
  }
  sobreLinea(celda(4, 3, 9), datos.medicamentoCual);
  sobreLinea(celda(4, 5, 0), datos.dpf);
  sobreLinea(celda(4, 6, 0), datos.limpiezaFiltro);

  // Firma y nombre del conductor de cada día.
  for (let dia = 0; dia < DIAS_CHECKLIST; dia++) escribir(celda(5, 1, 1 + dia), datos.firmas[dia], { centrado: true, tamano: 16 });

  // Firma (imagen) de cada conductor que tenga una cargada en su perfil: va sobre su nombre, ajustada
  // al cuadro del día (≈ 57 × 30 pt) sin deformarse.
  const relsArchivo = zip.file('word/_rels/document.xml.rels');
  if (firmas.length && relsArchivo) {
    const rels = new DOMParser().parseFromString(await relsArchivo.async('string'), 'application/xml');
    const relsRaiz = rels.documentElement;
    const RELS_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const idPorFirma = new Map<string, string>();
    let docPrId = 9100;
    for (let dia = 0; dia < DIAS_CHECKLIST; dia++) {
      const nombre = datos.firmas[dia]?.trim();
      const persona = nombre ? firmas.find(f => mismaPersona(f.nombre, nombre)) : undefined;
      if (!persona) continue;
      let rid = idPorFirma.get(persona.firma);
      if (!rid) {
        rid = `rIdFirmaConductor${idPorFirma.size + 1}`;
        const archivoFirma = `firma_conductor_${idPorFirma.size + 1}.png`;
        zip.file(`word/media/${archivoFirma}`, persona.firma.split(',')[1] ?? '', { base64: true });
        const rel = rels.createElementNS(RELS_NS, 'Relationship');
        rel.setAttribute('Id', rid);
        rel.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image');
        rel.setAttribute('Target', `media/${archivoFirma}`);
        relsRaiz.appendChild(rel);
        idPorFirma.set(persona.firma, rid);
      }
      const m = await medirImagen(persona.firma);
      const proporcion = m.ancho / m.alto;
      const anchoPt = Math.min(57, 30 * proporcion);
      const altoPt = anchoPt / proporcion;
      const cx = Math.round(anchoPt * 12700);
      const cy = Math.round(altoPt * 12700);
      const id = docPrId++;
      const xml = `<w:p xmlns:w="${W}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">`
        + `<w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>`
        + `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Firma ${id}"/>`
        + `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>`
        + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="firma.png"/><pic:cNvPicPr/></pic:nvPicPr>`
        + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
        + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`
        + `</wp:inline></w:drawing></w:r></w:p>`;
      const parrafo = doc.importNode(new DOMParser().parseFromString(xml, 'application/xml').documentElement, true);
      const tc = celda(5, 1, 1 + dia);
      sinMargenes(tc);
      // Solo en la hoja del Informe Diario: sin margen, el nombre centrado llegaba al borde de la celda y se encimaba
      // con la tabla. El Word exportado no cambia.
      if (opciones.paraDiario) sangria(primerParrafo(tc), 120);
      tc.insertBefore(parrafo, primerParrafo(tc));
    }
    zip.file('word/_rels/document.xml.rels', new XMLSerializer().serializeToString(rels));
  }

  // Observaciones: sobre la primera línea "____" que sigue al título.
  if (datos.observaciones.trim()) {
    const parrafos = hijos(body, 'p');
    const titulo = parrafos.findIndex(p => (p.textContent ?? '').includes('OBSERVACIONES'));
    const linea = parrafos.slice(titulo + 1).find(p => /_{5,}/.test(p.textContent ?? ''));
    if (linea) {
      const rPr = formatoBase(linea);
      quitarTexto(linea);
      datos.observaciones.trim().split('\n').forEach((renglon, i) => {
        if (i > 0) linea.appendChild(run(rPr.cloneNode(true) as Element, nuevo('br')));
        linea.appendChild(run(rPr.cloneNode(true) as Element, texto(renglon)));
      });
    }
  }

  // El ✓ de las instrucciones de la plantilla ("indicar con un ✓…") también viene en Webdings: igual que arriba.
  for (const sym of Array.from(doc.getElementsByTagNameNS(W, 'sym'))) {
    if (sym.getAttributeNS(W, 'font') !== 'Webdings' || sym.getAttributeNS(W, 'char')?.toUpperCase() !== 'F061') continue;
    const r = sym.parentNode as Element | null;
    if (!r) continue;
    let rPr = hijos(r, 'rPr')[0];
    if (!rPr) { rPr = nuevo('rPr'); r.insertBefore(rPr, r.firstChild); }
    letraCheck(rPr);
    r.replaceChild(texto('\u2713'), sym);
  }

  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
  });
}

export const nombreArchivoChecklist = (datos: DatosChecklist) => {
  const [a, m, d] = fechasChecklist(datos.semanaInicio)[0].split('-');
  const patente = datos.patente.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'CAMIONETA';
  return `GSSO-LTE-R-LV-DSAL-29_Checklist_Camioneta_${patente}_${d}-${m}-${a}.docx`;
};
