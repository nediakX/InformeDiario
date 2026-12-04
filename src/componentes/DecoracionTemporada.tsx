// Guirnalda de temporada (Fiestas Patrias, Halloween, Navidad) bajo la barra superior de los informes.
// Sale según el mes de la fecha del informe (o de hoy, si la pantalla no tiene fecha).
import { DECORACIONES_MENSUALES } from '../informes/diario/constantes';
import { hoyLocalISO } from '../datos/fechas';

export default function DecoracionTemporada({ fecha }: { fecha?: string | null }) {
  const mes = Number((fecha || hoyLocalISO()).split('-')[1]);
  const decoracion = DECORACIONES_MENSUALES[mes];
  if (!decoracion) return null;
  return (
    <div className="seasonal-decoration" aria-label={decoracion.message}>
      <img src={decoracion.source} alt={decoracion.label} />
    </div>
  );
}
