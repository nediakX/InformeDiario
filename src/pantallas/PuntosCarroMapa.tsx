// Diálogo para administrar los carros de la división: crear, modificar (nombre y coordenadas), ocultar,
// borrar y restaurar. Los cambios quedan en la base de datos y se ven en el mapa y en los informes.
// Las coordenadas se pegan tal como salen de Google Maps ("-26.254049, -69.548220").
import { useState } from 'react';
import { MapPin, RotateCcw, Trash2, X } from 'lucide-react';
import { configDivision, type Division } from '../datos/divisiones';
import {
  borrarCarroAgregado, codigoCarro, esCarroBase, guardarCarro, parsearCoordenadas, useFilasCarros,
} from '../datos/carrosMapa';

const NUEVO = '__nuevo';

interface Props {
  division: Division;
  /** Carro que se abre (al tocar "Agregar coordenadas" o "Corregir" en la lista). null = carro nuevo. */
  carroInicial: string | null;
  onCerrar: () => void;
}

export default function PuntosCarroMapa({ division, carroInicial, onCerrar }: Props) {
  const filas = useFilasCarros(division);
  const visibles = configDivision(division).carros;
  const ocultos = filas.filter(f => f.oculto);
  const ubicacionApp = configDivision(division).ubicacionPorCarro;

  const filaDe = (c: string) => filas.find(f => f.carro === c) ?? null;
  const inicial = carroInicial ?? (visibles[0] ?? NUEVO);
  const [seleccion, setSeleccion] = useState<string>(inicial);
  const esNuevo = seleccion === NUEVO;
  const [codigoNuevo, setCodigoNuevo] = useState('');
  const fila0 = esNuevo ? null : filaDe(seleccion);
  const [nombre, setNombre] = useState(fila0?.nombre ?? '');
  const [coordenadas, setCoordenadas] = useState(fila0?.lat != null && fila0?.lon != null ? `${fila0.lat}, ${fila0.lon}` : '');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);

  const elegir = (nuevo: string) => {
    setSeleccion(nuevo);
    setConfirmarBorrar(false);
    setError('');
    const f = nuevo === NUEVO ? null : filaDe(nuevo);
    setNombre(f?.nombre ?? '');
    setCoordenadas(f?.lat != null && f?.lon != null ? `${f.lat}, ${f.lon}` : '');
    setCodigoNuevo('');
  };

  const carroActual = esNuevo ? codigoCarro(codigoNuevo) : seleccion;
  const esAgregado = !esNuevo && !esCarroBase(division, seleccion);

  const ejecutar = async (accion: () => Promise<void>, mensajeError: string) => {
    setOcupado(true);
    setError('');
    try {
      await accion();
      onCerrar();
    } catch {
      setError(mensajeError);
    } finally {
      setOcupado(false);
    }
  };

  const guardar = () => {
    if (!carroActual) { setError('Escribe el código del carro (ej.: LTE_12).'); return; }
    if (esNuevo && (visibles.includes(carroActual) || ocultos.some(f => f.carro === carroActual))) {
      setError(`Ya existe un carro ${carroActual}. Elígelo en la lista para modificarlo.`); return;
    }
    let punto: { lat: number; lon: number } | null = null;
    if (coordenadas.trim()) {
      punto = parsearCoordenadas(coordenadas);
      if (!punto) { setError('Las coordenadas no son válidas. Pega el par como lo copia Google Maps: "-26.254049, -69.548220".'); return; }
    }
    void ejecutar(
      () => guardarCarro(division, { carro: carroActual, nombre: nombre.trim() || null, lat: punto?.lat ?? null, lon: punto?.lon ?? null, oculto: false }),
      'No se pudo guardar. Revisa la conexión e inténtalo de nuevo.',
    );
  };

  const ocultar = () => {
    const f = fila0;
    void ejecutar(
      () => guardarCarro(division, { carro: seleccion, nombre: f?.nombre ?? null, lat: f?.lat ?? null, lon: f?.lon ?? null, oculto: true }),
      'No se pudo ocultar el carro. Revisa la conexión e inténtalo de nuevo.',
    );
  };

  const borrar = () => void ejecutar(
    () => borrarCarroAgregado(division, seleccion),
    'No se pudo borrar el carro. Revisa la conexión e inténtalo de nuevo.',
  );

  const restaurar = (carro: string) => {
    const f = filaDe(carro);
    void ejecutar(
      () => guardarCarro(division, { carro, nombre: f?.nombre ?? null, lat: f?.lat ?? null, lon: f?.lon ?? null, oculto: false }),
      'No se pudo restaurar el carro. Revisa la conexión e inténtalo de nuevo.',
    );
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="punto-carro-titulo">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="punto-carro-titulo" className="flex items-center gap-2 font-display text-lg font-bold text-[#0E4660]">
            <MapPin size={18} aria-hidden="true" /> Carros de la división
          </h2>
          <button type="button" onClick={onCerrar} className="rounded-md p-1 text-gray-500 hover:bg-gray-100" aria-label="Cerrar"><X size={18} /></button>
        </div>

        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-bold text-gray-700">Carro</span>
          <select value={seleccion} onChange={e => elegir(e.target.value)} className="w-full rounded-md border border-[#DCE1E6] bg-white p-2 text-sm">
            {visibles.map(c => (
              <option key={c} value={c}>{c}{filaDe(c)?.lat != null ? ' · con ubicación' : ''}</option>
            ))}
            <option value={NUEVO}>+ Carro nuevo…</option>
          </select>
        </label>

        {esNuevo && (
          <label className="mb-3 block">
            <span className="mb-1 block text-xs font-bold text-gray-700">Código del carro</span>
            <input value={codigoNuevo} onChange={e => { setCodigoNuevo(e.target.value); setError(''); }} placeholder="Ej.: LTE_12"
              className="w-full rounded-md border border-[#DCE1E6] p-2 text-sm uppercase" />
            {codigoNuevo.trim() && <span className="mt-1 block text-[11px] text-gray-500">Se guardará como {carroActual}</span>}
          </label>
        )}

        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-bold text-gray-700">Nombre o ubicación</span>
          <input value={nombre} onChange={e => setNombre(e.target.value)}
            placeholder={!esNuevo && ubicacionApp[seleccion] ? ubicacionApp[seleccion] : 'Ej.: Truckshop'}
            className="w-full rounded-md border border-[#DCE1E6] p-2 text-sm" />
        </label>

        <label className="mb-1 block">
          <span className="mb-1 block text-xs font-bold text-gray-700">Coordenadas (lat, lon) · opcional</span>
          <input value={coordenadas} onChange={e => { setCoordenadas(e.target.value); setError(''); }}
            placeholder="-26.254049, -69.548220" inputMode="decimal" aria-describedby="punto-carro-ayuda"
            className="w-full rounded-md border border-[#DCE1E6] p-2 text-sm" />
        </label>
        <p id="punto-carro-ayuda" className="mb-3 text-[11px] text-gray-500">
          En Google Maps: clic derecho sobre el punto y luego sobre el par de números para copiarlo.
        </p>

        {error && <p role="alert" className="mb-3 rounded-md bg-red-50 p-2 text-xs text-red-800">{error}</p>}

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {!esNuevo && (esAgregado ? (
            confirmarBorrar ? (
              <span className="flex items-center gap-2 text-xs">
                <span className="font-bold text-red-800">¿Borrar {seleccion}?</span>
                <button type="button" onClick={borrar} disabled={ocupado} className="rounded-md bg-red-700 px-3 py-1.5 font-bold text-white hover:bg-red-800 disabled:opacity-50">Sí, borrar</button>
                <button type="button" onClick={() => setConfirmarBorrar(false)} className="rounded-md px-2 py-1.5 font-bold text-gray-600 hover:bg-gray-100">No</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmarBorrar(true)} disabled={ocupado}
                className="flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
                <Trash2 size={14} aria-hidden="true" /> Borrar carro
              </button>
            )
          ) : (
            <button type="button" onClick={ocultar} disabled={ocupado}
              className="flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50">
              <X size={14} aria-hidden="true" /> Ocultar carro
            </button>
          ))}
          <div className="flex gap-2">
            <button type="button" onClick={onCerrar} className="rounded-md border border-[#DCE1E6] px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50">Cancelar</button>
            <button type="button" onClick={guardar} disabled={ocupado || (esNuevo && !codigoNuevo.trim())}
              className="rounded-md bg-[#0E4660] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a3549] disabled:bg-[#9fb3bd]">
              {ocupado ? 'Guardando…' : esNuevo ? 'Crear carro' : 'Guardar'}
            </button>
          </div>
        </div>

        {ocultos.length > 0 && (
          <div className="border-t border-[#DCE1E6] pt-3">
            <p className="mb-2 text-xs font-bold text-gray-700">Carros ocultos</p>
            <ul className="space-y-1.5">
              {ocultos.map(f => (
                <li key={f.carro} className="flex items-center justify-between gap-2 text-xs">
                  <span>{f.carro}{f.nombre ? ` · ${f.nombre}` : ''}</span>
                  <button type="button" onClick={() => restaurar(f.carro)} disabled={ocupado}
                    className="flex items-center gap-1 rounded-md px-2 py-1 font-bold text-[#0E4660] hover:bg-[#d5e7f8] disabled:opacity-50">
                    <RotateCcw size={12} aria-hidden="true" /> Restaurar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
