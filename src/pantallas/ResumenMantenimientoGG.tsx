// Panel principal · Mantenimiento de GG (lo ve el electromecánico, que hace los mantenimientos): los generadores
// más urgentes, las horas desde su último mantenimiento con el semáforo de la planilla (verde hasta 200 h, naranjo
// hasta 239 h, rojo desde 240 h) y los cambios de correa que vienen. Mismos cálculos que la Tabla de mantenimiento
// GG; sin señal usa la copia guardada en este equipo.
import { useEffect, useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, ChevronRight, CircleDashed, CloudOff, Table2 } from 'lucide-react';
import { useSesion } from '../auth/sesion';
import { hoyLocalISO } from '../datos/fechas';
import { listarMantenimientoGG, suscribirMantenimientoGG, type TablaMantenimientoCargada } from '../datos/mantenimientoGG';
import {
  HORAS_ENTRE_CAMBIOS_CORREA, HORAS_ENTRE_MANTENIMIENTOS, LIMITES_DESDE_ULTIMO, ORDEN_VENCIMIENTO, contarEstados, horasActuales,
  indicadoresCorrea, indicadoresMantenimiento, semaforoDesdeUltimo, ultimoConHorometro, type IndicadoresCorrea, type Vencimiento,
} from '../datos/indicadoresMantenimientoGG';
import { esErrorDeRed } from '../lib/conexion';
import { useAnalisisGG } from './mantenimientoGG/useAnalisisGG';
import { ETIQUETA_ESTADO, fmtHoras, motivoEstado } from './mantenimientoGG/formato';

/** Generadores que se muestran (los más urgentes); el resto está en la tabla. */
const MAX_FILAS = 5;
const ICONO: Record<Vencimiento, typeof CheckCircle2> = {
  vencido: AlertOctagon, proximo: AlertTriangle, al_dia: CheckCircle2, sin_datos: CircleDashed,
};
const SIN_DATO = Number.MAX_SAFE_INTEGER;
/** Posición de las marcas del semáforo en la barra (de 0 a 250 h). */
const marcasSemaforo = () => [LIMITES_DESDE_ULTIMO.verdeHasta, LIMITES_DESDE_ULTIMO.rojoDesde].map(h => (h / HORAS_ENTRE_MANTENIMIENTOS) * 100);

const cuando = (iso: string) => new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "excedido 40 h" o "faltan 120 h". */
function motivoCorrea(c: IndicadoresCorrea): string {
  if (c.faltanHoras === null) return 'sin datos';
  return c.faltanHoras <= 0 ? `excedido ${fmtHoras(-c.faltanHoras)} h` : `faltan ${fmtHoras(c.faltanHoras)} h`;
}

export default function ResumenMantenimientoGG({ onAbrir }: { onAbrir: () => void }) {
  const { division } = useSesion();
  const hoy = hoyLocalISO();
  const [tabla, setTabla] = useState<TablaMantenimientoCargada | null>(null);
  const [error, setError] = useState<'' | 'sin_senal' | 'error'>('');
  const [version, setVersion] = useState(0);
  // Horómetro de los reportes de GG: las horas actuales salen del último reporte (igual que en la tabla).
  const { analisis } = useAnalisisGG(division);

  useEffect(() => {
    let vivo = true;
    listarMantenimientoGG(division)
      .then(t => { if (vivo) { setTabla(t); setError(''); } })
      .catch(e => {
        console.error('No se pudo cargar el resumen de mantenimiento GG:', e);
        if (vivo) setError(esErrorDeRed(e) ? 'sin_senal' : 'error');
      });
    return () => { vivo = false; };
  }, [division, version]);
  useEffect(() => suscribirMantenimientoGG(division, () => setVersion(v => v + 1)), [division]);

  const equipos = useMemo(() => (tabla?.filas ?? []).map(fila => {
    const gg = analisis?.porSitio.get(fila.sitio) ?? null;
    const actuales = horasActuales(fila, gg ? ultimoConHorometro(gg.serie) : null);
    const ritmo = gg?.ritmoHorasDia ?? null;
    return { fila, mtto: indicadoresMantenimiento(fila, actuales, hoy, ritmo), correa: indicadoresCorrea(fila, actuales, hoy, ritmo) };
  }), [tabla, analisis, hoy]);

  // Más urgente primero: vencidos, próximos y al día; dentro de cada uno, el que menos horas le quedan.
  const ordenados = useMemo(() => [...equipos].sort((a, b) =>
    (ORDEN_VENCIMIENTO[a.mtto.estado] - ORDEN_VENCIMIENTO[b.mtto.estado])
    || ((a.mtto.faltanHoras ?? SIN_DATO) - (b.mtto.faltanHoras ?? SIN_DATO))
    || ((a.mtto.diasParaFecha ?? SIN_DATO) - (b.mtto.diasParaFecha ?? SIN_DATO))), [equipos]);
  const conteo = useMemo(() => contarEstados(equipos.map(e => e.mtto.estado)), [equipos]);
  const correas = useMemo(() => equipos
    .filter(e => e.correa.estado === 'vencido' || e.correa.estado === 'proximo')
    .sort((a, b) => (a.correa.faltanHoras ?? SIN_DATO) - (b.correa.faltanHoras ?? SIN_DATO)), [equipos]);
  const correasSinDatos = equipos.length > 0 && equipos.every(e => e.correa.estado === 'sin_datos');
  const visibles = ordenados.slice(0, MAX_FILAS);

  return (
    <section className="dash-mgg" aria-labelledby="dash-mgg-titulo">
      <div className="dash-gg__cabecera">
        <h2 id="dash-mgg-titulo" className="font-display">Mantenimiento de GG</h2>
        {equipos.length > 0 && (
          <span className="dash-gg__resumen"
            aria-label={`${conteo.vencido} ${conteo.vencido === 1 ? 'vencido' : 'vencidos'}, ${conteo.proximo} ${conteo.proximo === 1 ? 'próximo' : 'próximos'}, ${conteo.al_dia} al día`}>
            <span className="dash-gg-cuenta dash-gg-cuenta--critico" title="Mantenimiento vencido"><AlertOctagon size={13} aria-hidden="true" /><strong>{conteo.vencido}</strong><span className="dash-gg-cuenta__txt">{conteo.vencido === 1 ? 'vencido' : 'vencidos'}</span></span>
            <span className="dash-gg-cuenta dash-gg-cuenta--atencion" title="Mantenimiento próximo"><AlertTriangle size={13} aria-hidden="true" /><strong>{conteo.proximo}</strong><span className="dash-gg-cuenta__txt">{conteo.proximo === 1 ? 'próximo' : 'próximos'}</span></span>
            <span className="dash-gg-cuenta dash-gg-cuenta--ok" title="Mantenimiento al día"><CheckCircle2 size={13} aria-hidden="true" /><strong>{conteo.al_dia}</strong><span className="dash-gg-cuenta__txt">al día</span></span>
          </span>
        )}
        <button type="button" onClick={onAbrir} className="dash-enlace dash-gg__abrir" aria-label="Abrir Tabla de mantenimiento GG">
          <Table2 size={14} aria-hidden="true" /><span className="dash-gg__abrir-txt">Tabla de mantenimiento</span><ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>

      {error ? (
        <div className="dash-gg__caja dash-gg__cargando">
          <p className="dash-bat__aviso">
            {error === 'sin_senal'
              ? 'Sin conexión: abre la Tabla de mantenimiento una vez con señal para verla también sin señal.'
              : 'No se pudo cargar la tabla de mantenimiento.'}{' '}
            <button type="button" className="dash-enlace" onClick={() => { setError(''); setVersion(v => v + 1); }}>Reintentar</button>
          </p>
        </div>
      ) : !tabla ? (
        <div className="dash-gg__caja dash-gg__cargando">Cargando tabla de mantenimiento…</div>
      ) : (
        <div className="dash-gg__caja">
          {tabla.copiaDel && (
            <p className="dash-bat__aviso"><CloudOff size={14} aria-hidden="true" /><span>Sin conexión: tabla guardada en este equipo ({cuando(tabla.copiaDel)}).</span></p>
          )}
          {equipos.length === 0 ? (
            <p className="dash-bat__aviso">La tabla de mantenimiento todavía no tiene generadores.</p>
          ) : (
            <>
              <p className="dash-bat__subtitulo">
                Horas desde el último mantenimiento (cada {fmtHoras(HORAS_ENTRE_MANTENIMIENTOS)} h o según los días de cada equipo)
              </p>
              <ul className="dash-mgg__lista">
                {visibles.map(({ fila, mtto }) => {
                  const Icono = ICONO[mtto.estado];
                  const desde = mtto.desdeUltimo;
                  const motivo = motivoEstado(mtto);
                  return (
                    <li key={fila.sitio} className="dash-mgg-fila">
                      <span className="dash-mgg-fila__nombre">
                        <strong>{fila.sitio}</strong>
                        {fila.nombre && <span>{fila.nombre}</span>}
                      </span>
                      <span className="dash-mgg-fila__horas">
                        {desde === null ? <span className="dash-mgg-fila__valor">Sin horas registradas</span> : (
                          <>
                            <span className="dash-mgg-barra" role="img"
                              aria-label={`${fmtHoras(desde)} horas desde el último mantenimiento, de ${HORAS_ENTRE_MANTENIMIENTOS}`}>
                              <span className={`dash-mgg-barra__relleno dash-mgg-barra__relleno--${semaforoDesdeUltimo(desde)}`}
                                style={{ width: `${Math.max(0, Math.min(100, (desde / HORAS_ENTRE_MANTENIMIENTOS) * 100))}%` }} />
                              {marcasSemaforo().map(m => <span key={m} className="dash-mgg-barra__marca" style={{ left: `${m}%` }} />)}
                            </span>
                            <span className="dash-mgg-fila__valor">{fmtHoras(desde)} h</span>
                          </>
                        )}
                      </span>
                      <span className="dash-mgg-fila__estado">
                        <span className={`dash-mgg-chip dash-mgg-chip--${mtto.estado}`}><Icono size={12} aria-hidden="true" />{ETIQUETA_ESTADO[mtto.estado]}</span>
                        {motivo && <span className="dash-mgg-fila__motivo">{motivo}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <ul className="dash-mgg__leyenda" aria-label="Semáforo de horas">
                <li><span className="dash-bat__muestra dash-mgg-barra__relleno--verde" />hasta {LIMITES_DESDE_ULTIMO.verdeHasta} h</li>
                <li><span className="dash-bat__muestra dash-mgg-barra__relleno--naranjo" />{LIMITES_DESDE_ULTIMO.verdeHasta + 1} a {LIMITES_DESDE_ULTIMO.rojoDesde - 1} h</li>
                <li><span className="dash-bat__muestra dash-mgg-barra__relleno--rojo" />desde {LIMITES_DESDE_ULTIMO.rojoDesde} h</li>
              </ul>
              <p className="dash-bat__pie">
                <span>
                  <b>Cambio de correa</b> (cada {fmtHoras(HORAS_ENTRE_CAMBIOS_CORREA)} h):{' '}
                  {correasSinDatos ? 'sin datos registrados' : correas.length === 0 ? 'todos al día' : (
                    <>
                      {correas.slice(0, 3).map((e, i) => (
                        <span key={e.fila.sitio}>{i > 0 ? ' · ' : ''}<b className={`dash-mgg-correa--${e.correa.estado}`}>{e.fila.sitio}</b> {motivoCorrea(e.correa)}</span>
                      ))}
                      {correas.length > 3 && ` y ${correas.length - 3} más`}
                    </>
                  )}
                </span>
                {ordenados.length > visibles.length && (
                  <button type="button" className="dash-enlace" onClick={onAbrir}>Ver los {ordenados.length} generadores</button>
                )}
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
