// Panel del supervisor · Mantención preventiva por turno: cuántos sitios ya tienen la mantención de la semana
// y cuántos quedan, para el Turno A y el Turno B (cada turno debe hacer todos los sitios).
import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useSesion } from '../auth/sesion';
import { hoyLocalISO } from '../datos/fechas';
import { cargarMantencionPorTurno, type EstadoTurnoMantencion } from '../datos/mantencionTurnos';

const fmtDia = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });

export default function MantencionPorTurno() {
  const { division } = useSesion();
  const hoy = hoyLocalISO();
  const [estados, setEstados] = useState<EstadoTurnoMantencion[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    cargarMantencionPorTurno(division, hoy)
      .then(e => { if (vivo) { setEstados(e); setError(false); } })
      .catch(() => { if (vivo) setError(true); });
    return () => { vivo = false; };
  }, [division, hoy]);

  return (
    <section className="dash-mgg" aria-labelledby="dash-mant-turno-titulo">
      <div className="dash-gg__cabecera">
        <h2 id="dash-mant-turno-titulo" className="font-display">Mantención preventiva por turno</h2>
        <span className="dash-gg__resumen">Cada turno debe hacer todos los sitios</span>
      </div>

      {error && <p className="text-sm text-gray-600">No se pudo cargar la mantención de esta semana.</p>}
      {!error && !estados && <p className="text-sm text-gray-500">Cargando…</p>}

      {estados && (
        <div className="grid gap-3">
          {estados.filter(e => e.desde <= hoy && hoy <= e.hasta).map(e => {
            const completo = e.quedan.length === 0;
            return (
              <div key={e.letra} className="rounded-lg border border-[#DCE1E6] bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[#0E4660]">Turno {e.letra}</strong>
                  <span className="text-xs text-gray-500">{fmtDia(e.desde)} – {fmtDia(e.hasta)}</span>
                </div>
                <p className={`mt-1 flex items-center gap-1.5 text-sm font-bold ${completo ? 'text-green-700' : 'text-[#7a5600]'}`}>
                  {completo ? <CheckCircle2 size={15} aria-hidden="true" /> : <AlertTriangle size={15} aria-hidden="true" />}
                  {e.hechos} de {e.total} sitios hechos · {e.quedan.length} {e.quedan.length === 1 ? 'queda' : 'quedan'}
                </p>
                {!completo && (
                  <p className="mt-2 text-xs leading-relaxed text-gray-600">
                    <span className="font-bold">Quedan:</span> {e.quedan.join(', ')}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
