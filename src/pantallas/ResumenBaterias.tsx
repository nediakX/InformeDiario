// Panel principal · Baterías (lo ve primero el técnico eléctrico, que está a cargo de ellas): de un vistazo, el
// estado de cada carro según su última medición, cuántas baterías hay en cada estado y cuándo toca medir.
// Mismos datos y criterios que la Medición de baterías; sin señal usa la copia guardada en este equipo.
import { useEffect, useMemo, useState } from 'react';
import { BatteryCharging, ChevronRight, CircleCheck, CircleMinus, CloudOff, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useSesion } from '../auth/sesion';
import { configDivision } from '../datos/divisiones';
import { formatDiaMes, hoyLocalISO } from '../datos/fechas';
import { ETIQUETA_ESTADO_BATERIA, type EstadoBateria } from '../datos/indicadoresBaterias';
import { listarMedicionesBaterias, suscribirMedicionesBaterias, suscribirSubidasBaterias, type MedicionesCargadas } from '../datos/medicionBaterias';
import { diasEntre } from './baterias/formato';
import { ordenarCarros, resumirCarros, type ResumenCarro } from './baterias/resumen';

const ICONO: Record<EstadoBateria, typeof CircleCheck> = {
  buen_estado: CircleCheck, advertencia: TriangleAlert, falla: OctagonAlert, sin_medir: CircleMinus,
};
/** Orden de la barra: lo bueno primero, lo grave al final (así se lee "cuánto está bien"). */
const ORDEN_BARRA: EstadoBateria[] = ['buen_estado', 'advertencia', 'falla', 'sin_medir'];
const TEXTO_CONTEO: Record<EstadoBateria, string> = {
  buen_estado: 'en buen estado', advertencia: 'en advertencia', falla: 'en falla', sin_medir: 'sin medir',
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const cuando = (iso: string) => new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "hoy", "mañana" o "en 12 días". */
const enDias = (dias: number) => (dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${dias} días`);

/** Línea chica de cada carro: cuándo toca medirlo (`corto`: lo que cabe en el cuadro del celular). */
function textoMedicion(r: ResumenCarro, hoy: string, corto = false): string {
  if (!r.proxima) return 'Sin mediciones';
  if (r.estadoProxima === 'vencida') return corto ? 'Vencida' : 'Medición vencida';
  const dias = diasEntre(hoy, r.proxima);
  if (dias === 0) return 'Medir hoy';
  if (r.estadoProxima === 'proxima') return `Medir en ${plural(dias, 'día', 'días')}`;
  return `Próxima: ${formatDiaMes(r.proxima)}`;
}

export default function ResumenBaterias({ onAbrir }: { onAbrir: (carro?: string) => void }) {
  const { division } = useSesion();
  const hoy = hoyLocalISO();
  const config = configDivision(division);
  const carros = useMemo(() => ordenarCarros(config.carros.map(c => ({ codigo: c, sitio: config.ubicacionPorCarro[c] ?? '' }))), [config]);
  const [datos, setDatos] = useState<MedicionesCargadas | null>(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vivo = true;
    listarMedicionesBaterias(division)
      .then(d => { if (vivo) { setDatos(d); setError(false); } })
      .catch(e => {
        console.error('No se pudo cargar el resumen de baterías:', e);
        if (vivo) setError(true);
      });
    return () => { vivo = false; };
  }, [division, version]);
  // Lo que registran otras personas y lo que sube desde la cola de este equipo se ve sin recargar.
  useEffect(() => suscribirMedicionesBaterias(division, () => setVersion(v => v + 1)), [division]);
  useEffect(() => suscribirSubidasBaterias(() => setVersion(v => v + 1)), []);

  const resumen = useMemo(() => (datos ? resumirCarros(carros, datos.mediciones, hoy) : []), [carros, datos, hoy]);
  const totales = useMemo(() => {
    const baterias: Record<EstadoBateria, number> = { buen_estado: 0, advertencia: 0, falla: 0, sin_medir: 0 };
    let total = 0, medidos = 0, vencidos = 0, sinMediciones = 0;
    for (const r of resumen) {
      if (r.conteo) {
        for (const e of ORDEN_BARRA) baterias[e] += r.conteo[e];
        total += r.conteo.total;
        medidos += 1;
      }
      if (r.estadoProxima === 'vencida') vencidos += 1;
      if (r.estadoProxima === 'sin_mediciones') sinMediciones += 1;
    }
    return { baterias, total, medidos, vencidos, sinMediciones };
  }, [resumen]);
  // La próxima medición que viene: la más cercana que todavía no vence.
  const siguiente = useMemo(() => resumen
    .filter(r => r.proxima && r.estadoProxima !== 'vencida')
    .sort((a, b) => (a.proxima ?? '').localeCompare(b.proxima ?? ''))[0] ?? null, [resumen]);

  const leyenda = ORDEN_BARRA.filter(e => totales.baterias[e] > 0);
  const textoLeyenda = leyenda.map(e => `${totales.baterias[e]} ${TEXTO_CONTEO[e]}`).join(', ');
  const porMedir = totales.vencidos + totales.sinMediciones;

  return (
    <section className="dash-bat" aria-labelledby="dash-bat-titulo">
      <div className="dash-gg__cabecera">
        <h2 id="dash-bat-titulo" className="font-display">Baterías</h2>
        <button type="button" onClick={() => onAbrir()} className="dash-enlace dash-gg__abrir" aria-label="Abrir Medición de baterías">
          <BatteryCharging size={14} aria-hidden="true" /><span className="dash-gg__abrir-txt">Medición de baterías</span><ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>

      {error ? (
        <div className="dash-gg__caja dash-gg__cargando">
          <p className="dash-bat__aviso">
            No se pudo cargar la medición de baterías.{' '}
            <button type="button" className="dash-enlace" onClick={() => { setError(false); setVersion(v => v + 1); }}>Reintentar</button>
          </p>
        </div>
      ) : !datos ? (
        <div className="dash-gg__caja dash-gg__cargando">Cargando baterías…</div>
      ) : (
        <div className="dash-gg__caja">
          {datos.sinConexion && (
            <p className="dash-bat__aviso">
              <CloudOff size={14} aria-hidden="true" />
              <span>{datos.copiaDel
                ? `Sin conexión: mediciones guardadas en este equipo (${cuando(datos.copiaDel)}).`
                : 'Sin conexión: abre la Medición de baterías una vez con señal para verla también sin señal.'}</span>
            </p>
          )}
          {datos.faltaTabla && <p className="dash-bat__aviso">Falta crear la tabla de mediciones en la base de datos (avísale al administrador).</p>}

          {totales.total > 0 && (
            <div className="dash-bat__baterias">
              <p className="dash-bat__subtitulo">
                {plural(totales.total, 'batería', 'baterías')} en {plural(totales.medidos, 'carro medido', 'carros medidos')}, según su última medición
              </p>
              <div className="dash-bat__barra" role="img" aria-label={`Baterías: ${textoLeyenda}`}>
                {leyenda.map(e => <span key={e} className={`dash-bat__tramo dash-bat__tramo--${e}`} style={{ flexGrow: totales.baterias[e] }} />)}
              </div>
              <ul className="dash-bat__leyenda" aria-hidden="true">
                {leyenda.map(e => (
                  <li key={e}><span className={`dash-bat__muestra dash-bat__tramo--${e}`} /><b>{totales.baterias[e]}</b> {TEXTO_CONTEO[e]}</li>
                ))}
              </ul>
            </div>
          )}

          <ul className="dash-bat__carros" aria-label="Carros (toca uno para ver su medición)">
            {resumen.map(r => {
              const Icono = ICONO[r.estado];
              const medir = textoMedicion(r, hoy);
              const estado = ETIQUETA_ESTADO_BATERIA[r.estado];
              return (
                <li key={r.codigo}>
                  <button type="button" className={`dash-bat-carro dash-bat-carro--${r.estado}`} onClick={() => onAbrir(r.codigo)}
                    title={[r.codigo, r.sitio].filter(Boolean).join(' · ')}
                    aria-label={`${[r.codigo, r.sitio].filter(Boolean).join(', ')}: ${estado}. ${medir}.`}>
                    <span className="dash-bat-carro__codigo">{r.codigo}</span>
                    <span className="dash-bat-carro__estado"><Icono size={12} aria-hidden="true" />{estado}</span>
                    <span className={`dash-bat-carro__medir dash-bat-carro__medir--${r.estadoProxima}`}>{textoMedicion(r, hoy, true)}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          {(porMedir > 0 || siguiente) && (
            <p className="dash-bat__pie">
              {porMedir > 0 && (
                <span>
                  <b>{plural(porMedir, 'carro por medir', 'carros por medir')}</b>
                  {' '}({[totales.vencidos ? plural(totales.vencidos, 'vencido', 'vencidos') : '', totales.sinMediciones ? `${totales.sinMediciones} sin mediciones` : ''].filter(Boolean).join(', ')})
                </span>
              )}
              {siguiente?.proxima && (
                <span>Próxima medición: <b>{siguiente.codigo}</b>, {formatDiaMes(siguiente.proxima)} ({enDias(diasEntre(hoy, siguiente.proxima))})</span>
              )}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
