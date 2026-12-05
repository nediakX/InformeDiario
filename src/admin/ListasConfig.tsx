// Pestaña "Listas" del panel de administración: edita las listas que hoy vienen de fábrica
// (sitios de generadores y ubicaciones sugeridas de CPE). Se puede volver al valor de fábrica.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useSesion } from '../auth/sesion';
import { AJUSTES, guardarAjuste, hayCambioGuardado, listaVigente, restaurarAjuste, type ClaveAjuste } from '../datos/ajustes';
import { CONFIG_DIVISION } from '../datos/divisiones';

function EditorLista({ clave }: { clave: ClaveAjuste }) {
  const { division } = useSesion();
  const def = AJUSTES.find(a => a.clave === clave)!;
  const [valores, setValores] = useState<string[]>(() => [...listaVigente(division, clave)]);
  const [clavesVersion, setClavesVersion] = useState(0);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const personalizada = hayCambioGuardado(division, clave);

  if (!def.divisiones.includes(division)) return null;

  const cambiar = (i: number, nuevo: string) => setValores(v => v.map((x, j) => (j === i ? nuevo : x)));
  const quitar = (i: number) => setValores(v => v.filter((_, j) => j !== i));
  const mover = (i: number, d: -1 | 1) => setValores(v => {
    const j = i + d;
    if (j < 0 || j >= v.length) return v;
    const copia = [...v];
    [copia[i], copia[j]] = [copia[j], copia[i]];
    return copia;
  });
  const agregar = () => { setValores(v => [...v, '']); setClavesVersion(n => n + 1); };

  const ejecutar = async (accion: () => Promise<void>, ok: string) => {
    setOcupado(true);
    setMensaje(null);
    try {
      await accion();
      setValores([...listaVigente(division, clave)]);
      setMensaje({ tipo: 'ok', texto: ok });
    } catch {
      setMensaje({ tipo: 'error', texto: 'No se pudo guardar. Revisa la conexión e inténtalo de nuevo.' });
    } finally {
      setOcupado(false);
    }
  };

  const vacios = valores.some(v => !v.trim());
  const duplicados = new Set(valores.map(v => v.trim())).size !== valores.filter(v => v.trim()).length;

  return (
    <section className="panel p-5 space-y-3" aria-labelledby={`lista-${clave}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={`lista-${clave}`} className="font-display text-base font-bold text-[#0E4660]">{def.titulo}</h3>
          <p className="text-xs text-gray-600">{def.ayuda}</p>
          <p className="mt-1 text-[11px] font-bold text-gray-500">
            {personalizada ? 'Con cambios guardados para esta división' : 'Valores de fábrica'}
          </p>
        </div>
      </div>

      <ol className="space-y-2" key={clavesVersion}>
        {valores.map((v, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <input
              value={v}
              onChange={e => cambiar(i, e.target.value)}
              aria-label={`Elemento ${i + 1}`}
              className="flex-1 rounded-md border border-[#DCE1E6] p-2 text-sm"
            />
            <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100 disabled:opacity-30" aria-label="Subir"><ArrowUp size={15} /></button>
            <button type="button" onClick={() => mover(i, 1)} disabled={i === valores.length - 1} className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100 disabled:opacity-30" aria-label="Bajar"><ArrowDown size={15} /></button>
            <button type="button" onClick={() => quitar(i)} className="rounded-md p-1.5 text-red-700 hover:bg-red-50" aria-label="Quitar"><Trash2 size={15} /></button>
          </li>
        ))}
      </ol>

      <button type="button" onClick={agregar} className="flex items-center gap-1.5 rounded-md border border-dashed border-[#0E4660] px-3 py-2 text-xs font-bold text-[#0E4660] hover:bg-[#d5e7f8]">
        <Plus size={14} aria-hidden="true" /> Agregar
      </button>

      {vacios && <p className="text-xs text-red-800">Hay elementos vacíos: se van a descartar al guardar.</p>}
      {duplicados && <p className="text-xs text-red-800">Hay elementos repetidos.</p>}
      {mensaje && <p role="status" className={`text-xs font-bold ${mensaje.tipo === 'ok' ? 'text-green-700' : 'text-red-800'}`}>{mensaje.texto}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE1E6] pt-3">
        <button
          type="button"
          onClick={() => void ejecutar(() => restaurarAjuste(division, clave), 'Se volvió a la lista de fábrica.')}
          disabled={ocupado || !personalizada}
          className="flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40"
        >
          <RotateCcw size={14} aria-hidden="true" /> Volver a fábrica
        </button>
        <button
          type="button"
          onClick={() => void ejecutar(() => guardarAjuste(division, clave, valores.filter(v => v.trim())), 'Lista guardada.')}
          disabled={ocupado || duplicados}
          className="flex items-center gap-1.5 rounded-md bg-[#0E4660] px-4 py-2 text-xs font-bold text-white hover:bg-[#0a3549] disabled:bg-[#9fb3bd]"
        >
          <Save size={14} aria-hidden="true" /> {ocupado ? 'Guardando…' : 'Guardar lista'}
        </button>
      </div>
    </section>
  );
}

export default function ListasConfig() {
  const { division } = useSesion();
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Listas de {CONFIG_DIVISION[division].nombre}. Los cambios se ven en los informes nuevos; los informes ya guardados no cambian.
      </p>
      {AJUSTES.filter(a => a.divisiones.includes(division)).map(a => <EditorLista key={`${division}-${a.clave}`} clave={a.clave} />)}
    </div>
  );
}
