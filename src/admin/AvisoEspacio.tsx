// Aviso solo para administración: si las fotos o la base llegan al 80 % del límite del plan,
// aparece una franja arriba de la app con cuánto espacio queda. Se revisa al abrir y cada 10 minutos.
import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useSesion } from '../auth/sesion';
import { LIMITES, formatoBytes, leerPlan, leerUso, porcentaje, type Uso } from './espacio';

const UMBRAL_AVISO = 80;
const REVISAR_CADA_MS = 10 * 60 * 1000;

export default function AvisoEspacio() {
  const { esAdmin } = useSesion();
  const [uso, setUso] = useState<Uso | null>(null);

  useEffect(() => {
    if (!esAdmin) return;
    let vivo = true;
    const revisar = () => {
      leerUso()
        .then(datos => { if (vivo) setUso(datos); })
        .catch(() => { /* sin conexión o proyecto restringido: no se muestra el aviso */ });
    };
    revisar();
    const id = window.setInterval(revisar, REVISAR_CADA_MS);
    return () => { vivo = false; window.clearInterval(id); };
  }, [esAdmin]);

  if (!esAdmin || !uso) return null;
  const limites = LIMITES[leerPlan()];
  const pctFotos = porcentaje(uso.fotos_bytes, limites.fotos);
  const pctDb = porcentaje(uso.db_bytes, limites.db);
  if (pctFotos < UMBRAL_AVISO && pctDb < UMBRAL_AVISO) return null;

  const fotosCritico = pctFotos >= pctDb;
  const restante = fotosCritico
    ? formatoBytes(Math.max(0, limites.fotos - uso.fotos_bytes))
    : formatoBytes(Math.max(0, limites.db - uso.db_bytes));
  const etiqueta = fotosCritico ? `Fotos al ${pctFotos}%` : `Base de datos al ${pctDb}%`;

  return (
    <div role="alert" className="fixed bottom-4 left-4 right-4 sm:left-auto sm:max-w-md z-40 rounded-lg border border-[#f5c26b] bg-[#fff4e5] text-[#7a4b00] shadow-lg px-4 py-3 text-sm flex items-start gap-2">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <strong>{etiqueta}</strong> del límite del plan. Te quedan {restante}.
        <div className="text-xs mt-0.5">Revisa Admin → Sistema para liberar espacio antes de que se restrinja la app.</div>
      </div>
    </div>
  );
}
