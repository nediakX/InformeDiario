// Utilidades de fotos compartidas por todos los informes.
//
// Las fotos de un celular pesan 4-8 MB (12+ MP). Guardarlas así hace lentos el Word, la subida a
// la nube y la carga de borradores, sin ganar nada en el informe impreso. Por eso toda foto se
// reduce al cargarla: lado mayor de 2048 px y JPEG de calidad 0,92 (≈400-700 KB). Antes (1600 px y 0,8)
// las fotos salían borrosas y con bordes dentados al verse en el Word y en el celular.

export const FOTO_LADO_MAXIMO = 2048;
export const FOTO_CALIDAD_JPEG = 0.92;

/** Id corto y único para listas internas del formulario. */
export const uid = () => `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const cargarImagen = (src: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("No se pudo leer la imagen"));
  img.src = src;
});

const leerComoDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/**
 * Reduce una imagen (dataURL o URL) a JPEG con el lado mayor ≤ `ladoMaximo`.
 * Los navegadores actuales ya aplican la orientación EXIF al dibujar, así que la foto sale derecha.
 * Si algo falla, devuelve la imagen original para no perder la foto.
 */
export async function comprimirDataUrl(src: string, ladoMaximo = FOTO_LADO_MAXIMO, calidad = FOTO_CALIDAD_JPEG): Promise<string> {
  try {
    const img = await cargarImagen(src);
    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return src;
    const escala = Math.min(1, ladoMaximo / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * escala);
    canvas.height = Math.round(h * escala);
    const ctx = canvas.getContext("2d");
    if (!ctx) return src;
    // Reducir con suavizado alto: con el modo bajo del navegador la foto queda con bordes dentados.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    // Fondo blanco: un PNG con transparencia quedaría negro al pasarlo a JPEG.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const resultado = canvas.toDataURL("image/jpeg", calidad);
    // Si la imagen ya era pequeña y el JPEG sale más pesado, se conserva la original.
    return src.startsWith("data:") && resultado.length >= src.length ? src : resultado;
  } catch (error) {
    console.error("No se pudo comprimir la foto; se usa la original:", error);
    return src;
  }
}

const esHeic = (file: Blob) =>
  /image\/(heic|heif)/i.test(file.type) || ('name' in file && /\.(heic|heif)$/i.test((file as File).name));

/** Comprueba que el navegador puede dibujar la imagen (si no, en el formulario y en el Word saldría rota). */
const sePuedeMostrar = async (src: string) => {
  try { const img = await cargarImagen(src); return img.naturalWidth > 0 && img.naturalHeight > 0; } catch { return false; }
};

/** Convierte una foto HEIC/HEIF (iPhone y algunos Samsung) a JPG; la librería se descarga solo cuando hace falta. */
async function heicAJpg(file: Blob): Promise<Blob | null> {
  try {
    const { heicTo } = await import('heic-to');
    return await heicTo({ blob: file, type: 'image/jpeg', quality: FOTO_CALIDAD_JPEG });
  } catch (error) {
    console.error('No se pudo convertir la foto HEIC:', error);
    return null;
  }
}

/** Mensaje cuando una foto no se puede leer. */
export const MENSAJE_FOTO_ILEGIBLE = 'No se pudo leer esa foto (formato no compatible o archivo sin descargar). Tómala de nuevo con la cámara o elige otra.';

/**
 * Lee un archivo de imagen y lo devuelve como dataURL ya comprimido (JPG o PNG).
 * Devuelve null si la foto no se puede leer: así nunca queda una foto rota en el informe.
 */
export async function comprimirImagen(file: Blob, ladoMaximo = FOTO_LADO_MAXIMO, calidad = FOTO_CALIDAD_JPEG): Promise<string | null> {
  if (!file.size) return null;
  const resultado = await comprimirBlob(file, ladoMaximo, calidad);
  if (resultado) return resultado;
  // El navegador no la pudo leer: si es HEIC se convierte a JPG y se vuelve a intentar.
  if (esHeic(file) || /^image\/?$|^$|octet-stream/.test(file.type)) {
    const jpg = await heicAJpg(file);
    if (jpg) return comprimirBlob(jpg, ladoMaximo, calidad);
  }
  return null;
}

async function comprimirBlob(file: Blob, ladoMaximo: number, calidad: number): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const comprimida = await comprimirDataUrl(url, ladoMaximo, calidad);
    // No se pudo dibujar: la foto original solo sirve si el navegador la puede mostrar.
    if (comprimida === url) {
      const original = await leerComoDataUrl(file);
      return /^data:image\/(jpe?g|png|gif|webp)/i.test(original) && await sePuedeMostrar(original) ? original : null;
    }
    // Si la foto ya era liviana y el JPEG nuevo no pesa menos, se conserva la original tal cual, pero solo si es
    // JPG o PNG: WebP, GIF, AVIF o HEIC siempre pasan a JPG (el Word y algunos teléfonos no los muestran).
    const bytesComprimida = Math.floor((comprimida.length - comprimida.indexOf(",") - 1) * 3 / 4);
    const esJpgOPng = /^image\/(jpe?g|png)$/i.test(file.type);
    return esJpgOPng && bytesComprimida >= file.size ? await leerComoDataUrl(file) : comprimida;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Reemplazo directo del antiguo `fileToDataUrl`: lee la foto y la comprime (null si no se puede leer). */
export const fileToDataUrl = (file: File): Promise<string | null> => comprimirImagen(file);

/** Faltan pocas fotos (1-2, o queda el 10 % o menos): puede que esas no apliquen y el informe ya esté listo. */
export const casiCompleto = (f: { llenas: number; total: number } | null | undefined) => {
  if (!f || f.total <= 0 || f.llenas <= 0) return false;
  const faltan = f.total - f.llenas;
  return faltan > 0 && (faltan <= 2 || f.llenas / f.total >= 0.9);
};
