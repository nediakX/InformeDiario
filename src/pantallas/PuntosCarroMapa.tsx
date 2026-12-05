// Diálogo del mapa de sitios para agregar, corregir o quitar la ubicación de un carro.
// Las coordenadas se pegan tal como salen de Google Maps ("-26.254049, -69.548220").
import { useState } from 'react';
import { MapPin, Trash2, X } from 'lucide-react';
import { configDivision, type Division } from '../datos/divisiones';
import { type PuntoCarro, guardarPuntoCarro, parsearCoordenadas, quitarPuntoCarro } from '../datos/carrosMapa';

interface Props {
  division: Division;
  /** Carro preseleccionado (al tocar "Agregar coordenadas" de un carro pendiente). */
  carroInicial: string | null;
  /** Puntos agregados desde la app: sirven para saber si un carro ya tiene coordenadas propias. */
  puntos: PuntoCarro[];
  /** Carros que ya tienen ubicación (fija o agregada). */
  conUbicacion: Set<string>;
  onCambiado: () => void;
  onCerrar: () => void;
}

export default function PuntosCarroMapa({ division, carroInicial, puntos, conUbicacion, onCambiado, onCerrar }: Props) {
  const carros = configDivision(division).carros;
  const [carro, setCarro] = useState(carroInicial ?? carros[0] ?? '');
  const agregado = puntos.find(p => p.carro === carro) ?? null;
  const [coordenadas, setCoordenadas] = useState(agregado ? `${agregado.lat}, ${agregado.lon}` : '');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const elegirCarro = (nuevo: string) => {
    setCarro(nuevo);
    const p = puntos.find(x => x.carro === nuevo);
    setCoordenadas(p ? `${p.lat}, ${p.lon}` : '');
    setError('');
  };

  const guardar = async () => {
    const punto = parsearCoordenadas(coordenadas);
    if (!carro) { setError('Elige el carro.'); return; }
    if (!punto) { setError('Las coordenadas no son válidas. Pega el par como lo copia Google Maps: "-26.254049, -69.548220".'); return; }
    setOcupado(true);
    try {
      await guardarPuntoCarro(division, carro, punto.lat, punto.lon);
      onCambiado();
      onCerrar();
    } catch {
      setError('No se pudo guardar. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      setOcupado(false);
    }
  };

  const quitar = async () => {
    setOcupado(true);
    try {
      await quitarPuntoCarro(division, carro);
      onCambiado();
      onCerrar();
    } catch {
      setError('No se pudo quitar el punto. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="punto-carro-titulo">
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="punto-carro-titulo" className="flex items-center gap-2 font-display text-lg font-bold text-[#0E4660]">
            <MapPin size={18} aria-hidden="true" /> Ubicación de carro
          </h2>
          <button type="button" onClick={onCerrar} className="rounded-md p-1 text-gray-500 hover:bg-gray-100" aria-label="Cerrar"><X size={18} /></button>
        </div>

        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-bold text-gray-700">Carro</span>
          <select value={carro} onChange={e => elegirCarro(e.target.value)} className="w-full rounded-md border border-[#DCE1E6] bg-white p-2 text-sm">
            {carros.map(c => (
              <option key={c} value={c}>{c}{conUbicacion.has(c) ? ' · con ubicación' : ' · sin ubicación'}</option>
            ))}
          </select>
        </label>

        <label className="mb-1 block">
          <span className="mb-1 block text-xs font-bold text-gray-700">Coordenadas (lat, lon)</span>
          <input
            value={coordenadas}
            onChange={e => { setCoordenadas(e.target.value); setError(''); }}
            placeholder="-26.254049, -69.548220"
            className="w-full rounded-md border border-[#DCE1E6] p-2 text-sm"
            inputMode="decimal"
            aria-describedby="punto-carro-ayuda"
          />
        </label>
        <p id="punto-carro-ayuda" className="mb-3 text-[11px] text-gray-500">
          En Google Maps: clic derecho sobre el punto y luego sobre el par de números para copiarlo.
        </p>

        {error && <p role="alert" className="mb-3 rounded-md bg-red-50 p-2 text-xs text-red-800">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {agregado ? (
            <button type="button" onClick={() => void quitar()} disabled={ocupado} className="flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
              <Trash2 size={14} aria-hidden="true" /> Quitar punto agregado
            </button>
          ) : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onCerrar} className="rounded-md border border-[#DCE1E6] px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50">Cancelar</button>
            <button type="button" onClick={() => void guardar()} disabled={ocupado || !coordenadas.trim()} className="rounded-md bg-[#0E4660] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a3549] disabled:bg-[#9fb3bd]">
              {ocupado ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
