// Revisión de la presentación generada: se editan los textos y recién al descargar se escriben en el archivo.
import { useEffect, useMemo, useState } from 'react';
import { saveAs } from 'file-saver';
import { aplicarTextosPptx, textosDelPptx, type TextoPptx } from './editarPptx';

export default function RevisarPresentacion({ blob, nombreArchivo, titulo, onCerrar }: {
  blob: Blob;
  nombreArchivo: string;
  titulo: string;
  onCerrar: () => void;
}) {
  const [textos, setTextos] = useState<TextoPptx[] | null>(null);
  const [cambios, setCambios] = useState<Record<string, string>>({});
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    textosDelPptx(blob)
      .then(lista => { if (vigente) setTextos(lista); })
      .catch(() => { if (vigente) setError('No se pudieron leer los textos de la presentación.'); });
    return () => { vigente = false; };
  }, [blob]);

  const porDiapositiva = useMemo(() => {
    const grupos = new Map<number, TextoPptx[]>();
    for (const t of textos ?? []) grupos.set(t.diapositiva, [...(grupos.get(t.diapositiva) ?? []), t]);
    return Array.from(grupos.entries());
  }, [textos]);

  const descargar = async () => {
    setDescargando(true);
    setError('');
    try {
      const final = await aplicarTextosPptx(blob, cambios);
      saveAs(final, nombreArchivo);
      onCerrar();
    } catch {
      setError('No se pudo preparar el archivo. Intenta de nuevo.');
    } finally {
      setDescargando(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="revisar-pptx-titulo" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl bg-white shadow-xl">
        <header className="border-b border-[#DCE1E6] p-4">
          <h2 id="revisar-pptx-titulo" className="font-display text-lg font-bold text-[#0E4660]">Revisar antes de descargar</h2>
          <p className="mt-1 text-sm text-gray-600">{titulo}. Edita lo que haga falta; los cambios se guardan en el archivo al descargarlo.</p>
        </header>

        <div className="space-y-5 overflow-y-auto p-4">
          {!textos && !error && <p className="text-sm text-gray-600">Leyendo la presentación…</p>}
          {porDiapositiva.map(([n, lista]) => (
            <section key={n}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#0E4660]">Lámina {n}</h3>
              <div className="space-y-2">
                {lista.map(t => (
                  <textarea
                    key={t.id}
                    rows={Math.max(1, Math.ceil(t.texto.length / 90))}
                    value={cambios[t.id] ?? t.texto}
                    onChange={e => setCambios(previos => ({ ...previos, [t.id]: e.target.value }))}
                    className="w-full resize-y rounded-md border border-[#DCE1E6] px-3 py-2 text-sm focus:border-[#0E4660] focus:outline-none"
                  />
                ))}
              </div>
            </section>
          ))}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>

        <footer className="flex justify-end gap-3 border-t border-[#DCE1E6] p-4">
          <button type="button" onClick={onCerrar} disabled={descargando} className="rounded-md px-4 py-2 text-sm font-semibold text-[#0E4660] disabled:opacity-50">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void descargar()}
            disabled={descargando || !textos}
            className="rounded-md bg-[#0E4660] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {descargando ? 'Preparando…' : 'Descargar presentación'}
          </button>
        </footer>
      </div>
    </div>
  );
}
