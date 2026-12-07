// Revisión de la presentación generada: se editan, agregan o quitan textos, y al descargar se escriben en el archivo.
import { useEffect, useMemo, useState } from 'react';
import { saveAs } from 'file-saver';
import { aplicarCambiosPptx, textosDelPptx, type CambiosPptx, type TextoPptx } from './editarPptx';

interface Nuevo {
  id: string;
  ancla: string;
  texto: string;
}

export default function RevisarPresentacion({ blob, nombreArchivo, titulo, onCerrar }: {
  blob: Blob;
  nombreArchivo: string;
  titulo: string;
  onCerrar: () => void;
}) {
  const [textos, setTextos] = useState<TextoPptx[] | null>(null);
  const [editados, setEditados] = useState<Record<string, string>>({});
  const [borrados, setBorrados] = useState<Set<string>>(new Set());
  const [nuevos, setNuevos] = useState<Nuevo[]>([]);
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    textosDelPptx(blob)
      .then(lista => { if (vigente) setTextos(lista); })
      .catch(() => { if (vigente) setError('No se pudieron leer los textos de la presentación.'); });
    return () => { vigente = false; };
  }, [blob]);

  // Láminas con sus textos originales y los agregados, en orden.
  const porLamina = useMemo(() => {
    const grupos = new Map<number, { originales: TextoPptx[]; nuevos: Nuevo[] }>();
    const grupo = (n: number) => {
      if (!grupos.has(n)) grupos.set(n, { originales: [], nuevos: [] });
      return grupos.get(n)!;
    };
    for (const t of textos ?? []) grupo(t.diapositiva).originales.push(t);
    for (const n of nuevos) {
      const original = textos?.find(t => t.id === n.ancla);
      if (original) grupo(original.diapositiva).nuevos.push(n);
    }
    return Array.from(grupos.entries()).sort(([a], [b]) => a - b);
  }, [textos, nuevos]);

  const agregar = (ancla: string) => {
    setNuevos(previos => [...previos, { id: `nuevo-${Date.now()}-${previos.length}`, ancla, texto: '' }]);
  };

  const alternarBorrado = (id: string) => {
    setBorrados(previos => {
      const siguiente = new Set(previos);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });
  };

  const descargar = async () => {
    setDescargando(true);
    setError('');
    try {
      const cambios: CambiosPptx = {
        editados: Object.fromEntries(
          Object.entries(editados).filter(([id, texto]) => (textos ?? []).some(t => t.id === id && t.texto !== texto)),
        ),
        borrados: Array.from(borrados),
        nuevos: nuevos.filter(n => n.texto.trim()).map(n => ({ ancla: n.ancla, texto: n.texto })),
      };
      const final = await aplicarCambiosPptx(blob, cambios);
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
          <p className="mt-1 text-sm text-gray-600">{titulo}. Edita, agrega o quita textos; los cambios quedan en el archivo al descargarlo.</p>
        </header>

        <div className="space-y-5 overflow-y-auto p-4">
          {!textos && !error && <p className="text-sm text-gray-600">Leyendo la presentación…</p>}
          {porLamina.map(([n, grupo]) => (
            <section key={n}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#0E4660]">Lámina {n}</h3>
              <div className="space-y-2">
                {grupo.originales.map(t => {
                  const quitado = borrados.has(t.id);
                  return (
                    <div key={t.id} className="flex items-start gap-2">
                      <textarea
                        rows={Math.max(1, Math.ceil((editados[t.id] ?? t.texto).length / 90))}
                        value={editados[t.id] ?? t.texto}
                        disabled={quitado}
                        onChange={e => setEditados(previos => ({ ...previos, [t.id]: e.target.value }))}
                        className="w-full resize-y rounded-md border border-[#DCE1E6] px-3 py-2 text-sm focus:border-[#0E4660] focus:outline-none disabled:bg-gray-100 disabled:text-gray-400 disabled:line-through"
                      />
                      <button type="button" onClick={() => alternarBorrado(t.id)} className="mt-1 shrink-0 text-xs font-semibold text-red-700 underline">
                        {quitado ? 'Restaurar' : 'Quitar'}
                      </button>
                    </div>
                  );
                })}
                {grupo.nuevos.map(n => (
                  <div key={n.id} className="flex items-start gap-2">
                    <textarea
                      rows={2}
                      value={n.texto}
                      placeholder="Texto nuevo"
                      onChange={e => setNuevos(previos => previos.map(x => (x.id === n.id ? { ...x, texto: e.target.value } : x)))}
                      className="w-full resize-y rounded-md border border-dashed border-[#0E4660] px-3 py-2 text-sm focus:outline-none"
                    />
                    <button type="button" onClick={() => setNuevos(previos => previos.filter(x => x.id !== n.id))} className="mt-1 shrink-0 text-xs font-semibold text-red-700 underline">
                      Quitar
                    </button>
                  </div>
                ))}
              </div>
              {grupo.originales.length > 0 && (
                <button
                  type="button"
                  onClick={() => agregar(grupo.originales[grupo.originales.length - 1].id)}
                  className="mt-2 text-xs font-semibold text-[#0E4660] underline"
                >
                  + Agregar texto en esta lámina
                </button>
              )}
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
