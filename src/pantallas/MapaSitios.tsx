// Mapa de sitios: ubicación de todos los carros LTE de la mina (satélite o mapa), con la orientación
// de sus sectores, la distancia desde donde está uno, un enlace para llegar con Google Maps y la
// reportabilidad de GG actual de cada carro (último reporte, estado y alertas, igual que el monitoreo).
// Leaflet se carga solo al abrir esta pantalla.
import CuentaCabecera from '../componentes/CuentaCabecera';
import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './mapaSitios.css';
import { ArrowLeft, Copy, Crosshair, Layers, LocateFixed, MapPin, MapPinOff, Navigation, Pencil, Plus, Radio, Search } from 'lucide-react';
import logoPsinet from '../assets/logo_psinet.png';
import logoEdificio from '../assets/LogoEdificio.png';
import { nombreVisible, useSesion } from '../auth/sesion';
import { configDivision } from '../datos/divisiones';
import { rolDePersona } from '../datos/roles';
import { combinarPuntos, listarPuntosCarro, puedeEditarMapa, type PuntoCarro } from '../datos/carrosMapa';
import PuntosCarroMapa from './PuntosCarroMapa';
import { SITIOS_MAPA, type SitioMapa, carrosSinUbicacion, distanciaMetros, puntoDesde, textoCoordenadas } from '../datos/sitiosMapa';
import type { ReporteGG } from '../datos/reportesGG';
import type { EstadoGG, SitioGG } from '../datos/analisisGG';
import { useGGSitios } from './useGGSitios';

const CAPAS = {
  satelite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    atribucion: 'Imágenes © Esri, Maxar, Earthstar Geographics',
  },
  mapa: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    atribucion: '© colaboradores de OpenStreetMap',
  },
} as const;
type Capa = keyof typeof CAPAS;

const COLOR_SECTOR = ['#F5B300', '#29B6F6', '#EF5350'];
const RADIO_SECTOR = 260; // metros
const ANCHO_SECTOR = 60; // grados

const corto = (codigo: string) => codigo.replace(/^LIGHT_LTE_/, 'LIGHT_').replace(/^LTE_/, '');
const formatoDistancia = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const escapar = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const ESTADO_TEXTO: Record<EstadoGG, string> = { ok: 'Normal', atencion: 'Atención', critico: 'Crítico', sin_datos: 'Sin reportes' };
const fmtNum = (n: number | null) => (n === null ? '—' : n.toLocaleString('es-CL', { maximumFractionDigits: 1 }));
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const cuandoReporte = (r: ReporteGG) => `${ddmm(r.fecha)}${r.hora ? ` ${r.hora}` : ''}`;
const antiguedad = (g: SitioGG) => (g.diasSinReporte === 0 ? 'hoy' : g.diasSinReporte === 1 ? 'ayer' : Number.isFinite(g.diasSinReporte) ? `hace ${g.diasSinReporte} días` : '');

/** Bloque de reportabilidad para el globo del carro. */
function htmlReportabilidad(g: SitioGG | null | undefined): string {
  if (g === undefined) return '<div class="mapa-gg mapa-gg--cargando">Reportabilidad de GG no disponible por ahora (cargando o sin conexión).</div>';
  if (g === null) return '<div class="mapa-gg mapa-gg--na">Sin generador en la reportabilidad de GG.</div>';
  const u = g.ultimo;
  const filas = u ? [
    ['Combustible', u.combustible ?? '—'], ['Horómetro', u.horometro !== null ? `${fmtNum(u.horometro)} h` : '—'],
    ['Temperatura', u.temperatura !== null ? `${fmtNum(u.temperatura)} °C` : '—'], ['Partidas', fmtNum(u.nroPartidas)],
    ['Aceite', u.nivelAceite ?? '—'], ['Refrigerante', u.nivelRefrigerante ?? '—'],
  ] : [];
  return `<div class="mapa-gg mapa-gg--${g.estado}">
    <div class="mapa-gg__cabecera"><span>Reportabilidad GG</span><span class="mapa-gg__estado">${ESTADO_TEXTO[g.estado]}</span></div>
    ${u ? `<div class="mapa-gg__ultimo">Último: ${escapar(cuandoReporte(u))} (${antiguedad(g)}) · ${escapar(u.reporta)}</div>
      <dl class="mapa-gg__datos">${filas.map(([k, v]) => `<dt>${k}</dt><dd>${escapar(String(v))}</dd>`).join('')}</dl>` : '<div class="mapa-gg__ultimo">Sin reportes en los últimos 30 días.</div>'}
    ${g.alertas.length ? `<ul class="mapa-gg__alertas">${g.alertas.map(a => `<li class="mapa-gg__alerta--${a.severidad}">${escapar(a.titulo)}</li>`).join('')}</ul>` : ''}
  </div>`;
}

const enlaceRuta = (s: SitioMapa) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`;

export default function MapaSitios({ onBack }: { onBack: () => void }) {
  const { division, perfil, esAdmin } = useSesion();
  const datos = SITIOS_MAPA[division];
  const { ubicacionPorCarro } = configDivision(division);
  // Puntos agregados desde la app (tabla carros_mapa), que se suman a las coordenadas fijas.
  const [puntos, setPuntos] = useState<PuntoCarro[]>([]);
  const [versionPuntos, setVersionPuntos] = useState(0);
  const [dialogo, setDialogo] = useState<{ carro: string | null } | null>(null);
  const rol = perfil ? rolDePersona(perfil, nombreVisible(perfil), division).rol : null;
  const editable = puedeEditarMapa(rol, esAdmin);
  useEffect(() => {
    let vivo = true;
    listarPuntosCarro(division).then(p => { if (vivo) setPuntos(p); }).catch(() => { if (vivo) setPuntos([]); });
    return () => { vivo = false; };
  }, [division, versionPuntos]);
  const sitios = useMemo(() => combinarPuntos(datos?.sitios ?? [], puntos), [datos, puntos]);
  const conUbicacion = useMemo(() => new Set(sitios.map(s => s.carro ?? s.codigo)), [sitios]);
  const agregados = useMemo(() => new Set(puntos.map(p => p.carro)), [puntos]);
  // Carros de la división que aún no tienen coordenadas: se listan aparte, con su reportabilidad.
  const pendientes = useMemo(() => carrosSinUbicacion(division, sitios), [division, sitios]);
  const todos = useMemo(() => [...sitios, ...pendientes.map(codigo => ({ codigo }))], [sitios, pendientes]);
  const ubicacion = (s: SitioMapa) => ubicacionPorCarro[s.carro ?? s.codigo] ?? '';
  const conSectores = sitios.some(s => s.azimuts?.length);

  const contenedorRef = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<L.Map | null>(null);
  const capaRef = useRef<L.TileLayer | null>(null);
  const sectoresRef = useRef<L.LayerGroup | null>(null);
  const marcadoresRef = useRef(new Map<string, L.Marker>());
  const yoRef = useRef<L.LayerGroup | null>(null);

  const [capa, setCapa] = useState<Capa>('satelite');
  const [verSectores, setVerSectores] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [elegido, setElegido] = useState<string | null>(null);
  const [yo, setYo] = useState<{ lat: number; lon: number; precision: number } | null>(null);
  const [errorUbicacion, setErrorUbicacion] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);

  // --- Reportabilidad de GG (mismos datos y reglas que el monitoreo del panel) ---
  const ggPorCodigo = useGGSitios(division, todos);

  // Mapa (una sola vez)
  useEffect(() => {
    const centro = datos?.centro;
    if (!contenedorRef.current || (!sitios.length && !centro)) return;
    const mapa = L.map(contenedorRef.current, { zoomControl: false, attributionControl: true });
    L.control.zoom({ position: 'bottomright' }).addTo(mapa);
    if (sitios.length) mapa.fitBounds(L.latLngBounds(sitios.map(s => [s.lat, s.lon] as [number, number])).pad(0.12));
    else if (centro) mapa.setView([centro.lat, centro.lon], centro.zoom);
    sectoresRef.current = L.layerGroup().addTo(mapa);
    yoRef.current = L.layerGroup().addTo(mapa);

    for (const s of sitios) {
      const icono = L.divIcon({
        className: 'mapa-pin-envoltura',
        html: `<span class="mapa-pin${s.nota ? ' mapa-pin--aviso' : ''}${s.etiquetaIzquierda ? ' mapa-pin--izq' : ''}"><span class="mapa-pin__punto"></span><span class="mapa-pin__texto">${escapar(corto(s.codigo))}</span></span>`,
        iconSize: [0, 0],
      });
      const marcador = L.marker([s.lat, s.lon], { icon: icono, title: s.codigo, keyboard: true, riseOnHover: true }).addTo(mapa);
      // El globo se corre para no quedar bajo los botones de arriba ni la leyenda.
      marcador.bindPopup('', { maxWidth: 280, autoPanPaddingTopLeft: [16, 64], autoPanPaddingBottomRight: [60, 56] });
      marcador.on('click', () => setElegido(s.codigo));
      marcadoresRef.current.set(s.codigo, marcador);
    }
    mapaRef.current = mapa;
    const marcadores = marcadoresRef.current;
    // El contenedor cambia de tamaño (celular girado, panel lateral): Leaflet necesita saberlo.
    const observador = new ResizeObserver(() => mapa.invalidateSize());
    observador.observe(contenedorRef.current);
    return () => { observador.disconnect(); mapa.remove(); mapaRef.current = null; marcadores.clear(); };
  }, [sitios, datos]);

  // Globo y color de cada carro según su reportabilidad (se actualiza al llegar reportes nuevos).
  useEffect(() => {
    for (const s of sitios) {
      const marcador = marcadoresRef.current.get(s.codigo);
      if (!marcador) continue;
      const g = ggPorCodigo.get(s.codigo);
      const u = ubicacion(s);
      const el = marcador.getElement()?.querySelector('.mapa-pin');
      if (el) el.setAttribute('data-gg', g ? g.estado : g === null ? 'na' : 'cargando');
      marcador.setPopupContent(`
        <div class="mapa-popup">
          <strong>${escapar(s.codigo)}</strong>
          ${u ? `<span class="mapa-popup__lugar">${escapar(u)}</span>` : ''}
          <span>${textoCoordenadas(s)}${s.altitud ? ` · ${s.altitud} m s.n.m.` : ''}</span>
          ${s.azimuts ? `<span>Sectores: ${s.azimuts.map(a => `${a}°`).join(' · ')}</span>` : ''}
          ${s.nota ? `<span class="mapa-popup__nota">${escapar(s.nota)}</span>` : ''}
          ${htmlReportabilidad(g)}
          <a href="${enlaceRuta(s)}" target="_blank" rel="noopener noreferrer">Cómo llegar (Google Maps)</a>
        </div>`);
    }
    // ubicacion depende solo de la división (igual que sitios).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ggPorCodigo, sitios]);

  // Satélite / mapa
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa) return;
    capaRef.current?.remove();
    capaRef.current = L.tileLayer(CAPAS[capa].url, { maxZoom: 19, maxNativeZoom: capa === 'satelite' ? 18 : 19, attribution: CAPAS[capa].atribucion }).addTo(mapa);
    capaRef.current.bringToBack();
  }, [capa, sitios]);

  // Sectores de antena (cuñas de 60° hacia cada azimut)
  useEffect(() => {
    const grupo = sectoresRef.current;
    if (!grupo) return;
    grupo.clearLayers();
    if (!verSectores) return;
    for (const s of sitios) {
      (s.azimuts ?? []).forEach((az, i) => {
        const puntos: [number, number][] = [[s.lat, s.lon]];
        for (let a = az - ANCHO_SECTOR / 2; a <= az + ANCHO_SECTOR / 2; a += 6) puntos.push(puntoDesde(s, a, RADIO_SECTOR));
        L.polygon(puntos, { color: COLOR_SECTOR[i % 3], weight: 1, fillOpacity: 0.28, interactive: false }).addTo(grupo);
      });
    }
  }, [verSectores, sitios]);

  // Mi ubicación (punto azul con su precisión)
  useEffect(() => {
    const grupo = yoRef.current;
    if (!grupo) return;
    grupo.clearLayers();
    if (!yo) return;
    L.circle([yo.lat, yo.lon], { radius: yo.precision, color: '#1a73e8', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(grupo);
    L.circleMarker([yo.lat, yo.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#1a73e8', fillOpacity: 1 }).bindTooltip('Estás aquí').addTo(grupo);
  }, [yo]);

  const vigiaRef = useRef<number | null>(null);
  useEffect(() => () => { if (vigiaRef.current !== null) navigator.geolocation.clearWatch(vigiaRef.current); }, []);
  const ubicarme = () => {
    if (!('geolocation' in navigator)) { setErrorUbicacion('Este equipo no permite obtener la ubicación.'); return; }
    setErrorUbicacion(null);
    let primera = true;
    if (vigiaRef.current !== null) navigator.geolocation.clearWatch(vigiaRef.current);
    vigiaRef.current = navigator.geolocation.watchPosition(
      p => {
        const punto = { lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy };
        setYo(punto);
        if (primera) { primera = false; mapaRef.current?.flyTo([punto.lat, punto.lon], Math.max(mapaRef.current.getZoom(), 15)); }
      },
      e => setErrorUbicacion(e.code === e.PERMISSION_DENIED ? 'Permiso de ubicación denegado.' : 'No se pudo obtener tu ubicación.'),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
  };

  const irA = (s: SitioMapa) => {
    setElegido(s.codigo);
    const mapa = mapaRef.current;
    if (!mapa) return;
    mapa.closePopup();
    // El globo se abre al terminar el vuelo: así el mapa se corre para que quepa entero.
    mapa.once('moveend', () => marcadoresRef.current.get(s.codigo)?.openPopup());
    mapa.flyTo([s.lat, s.lon], 16, { duration: 0.8 });
    // En el celular el mapa queda arriba de la lista.
    contenedorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const verTodos = () => {
    const centro = datos?.centro;
    if (sitios.length) mapaRef.current?.flyToBounds(L.latLngBounds(sitios.map(s => [s.lat, s.lon] as [number, number])).pad(0.12), { duration: 0.8 });
    else if (centro) mapaRef.current?.flyTo([centro.lat, centro.lon], centro.zoom, { duration: 0.8 });
  };

  const copiar = async (s: SitioMapa) => {
    try { await navigator.clipboard.writeText(textoCoordenadas(s)); setCopiado(s.codigo); setTimeout(() => setCopiado(null), 1800); } catch { /* sin portapapeles */ }
  };

  const q = busqueda.trim().toLowerCase();
  const normal = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  const pendientesFiltrados = pendientes.filter(c => !q || c.toLowerCase().includes(q) || (ubicacionPorCarro[c] ?? '').toLowerCase().includes(q));
  /** Reportabilidad de GG de un carro, en una línea (igual para carros con y sin ubicación). */
  const lineaGG = (codigo: string) => {
    const g = ggPorCodigo.get(codigo);
    if (g === null) return null;
    if (g === undefined) return <span className="mapa-item__gg">GG: cargando…</span>;
    const u = g.ultimo;
    return (
      <span className={`mapa-item__gg mapa-item__gg--${g.estado}`}>
        <span className="mapa-item__gg-estado">{ESTADO_TEXTO[g.estado]}</span>
        {u ? ` ${cuandoReporte(u)} · Comb. ${u.combustible ?? '—'} · ${fmtNum(u.horometro)} h` : ' en los últimos 30 días'}
        {u && g.alertas.length > 0 && ` · ${g.alertas[0].corto}${g.alertas.length > 1 ? ` +${g.alertas.length - 1}` : ''}`}
      </span>
    );
  };
  const lista = sitios
    .map(s => ({ s, dist: yo ? distanciaMetros(yo, s) : null }))
    .filter(({ s }) => !q || s.codigo.toLowerCase().includes(q) || ubicacion(s).toLowerCase().includes(q))
    .sort((a, b) => (a.dist !== null && b.dist !== null ? a.dist - b.dist : a.s.codigo.localeCompare(b.s.codigo)));

  return (
    <div className="mapa-pantalla text-[#222] font-sans">
      <header className="site-header">
        <div className="site-header__inner">
          <div className="flex items-center gap-4 py-3 px-5 flex-1 min-w-0">
            <div className="site-header__plate"><img src={logoPsinet} alt="PSINet" /></div>
            <div className="min-w-0">
              <div className="site-header__title font-display font-bold text-xl leading-tight truncate">Mapa de sitios</div>
              <div className="site-header__meta text-xs truncate">{datos ? `${datos.nombre} · ${todos.length} carros${sitios.length ? '' : ' · ubicaciones pendientes'}` : 'Sin datos para esta división'}</div>
            </div>
          </div>
          <CuentaCabecera />
          <div className="site-header__photo"><img src={logoEdificio} alt="" aria-hidden="true" /></div>
        </div>
        <div className="site-header__rule" />
      </header>

      {!datos ? (
        <main className="max-w-[700px] mx-auto p-5 space-y-3">
          <button type="button" onClick={onBack} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1"><ArrowLeft size={14} /> Volver</button>
          <p className="panel p-5 text-sm">Todavía no hay coordenadas de los sitios de esta división.</p>
        </main>
      ) : (
        <main className="mapa-cuerpo">
          <div className="mapa-lienzo">
            <div ref={contenedorRef} className="mapa-leaflet" role="application" aria-label="Mapa de los sitios" />
            <div className="mapa-controles">
              <button type="button" onClick={onBack} className="mapa-btn" aria-label="Volver"><ArrowLeft size={16} /></button>
              <div className="mapa-segmento" role="group" aria-label="Tipo de mapa">
                <button type="button" aria-pressed={capa === 'satelite'} onClick={() => setCapa('satelite')}>Satélite</button>
                <button type="button" aria-pressed={capa === 'mapa'} onClick={() => setCapa('mapa')}>Mapa</button>
              </div>
            </div>
            <div className="mapa-controles mapa-controles--derecha">
              {conSectores && (
                <button type="button" className={`mapa-btn ${verSectores ? 'mapa-btn--activo' : ''}`} aria-pressed={verSectores} onClick={() => setVerSectores(v => !v)} title="Sectores de antena">
                  <Radio size={16} /> <span className="mapa-btn__texto">Sectores</span>
                </button>
              )}
              {editable && (
                <button type="button" className="mapa-btn" onClick={() => setDialogo({ carro: null })} title="Agregar la ubicación de un carro"><Plus size={16} /> <span className="mapa-btn__texto">Agregar carro</span></button>
              )}
              <button type="button" className="mapa-btn" onClick={verTodos} title={sitios.length ? 'Ver todos los sitios' : 'Volver a la mina'}><Layers size={16} /> <span className="mapa-btn__texto">{sitios.length ? 'Todos' : 'Mina'}</span></button>
              <button type="button" className={`mapa-btn ${yo ? 'mapa-btn--activo' : ''}`} onClick={ubicarme} title="Mi ubicación"><LocateFixed size={16} /> <span className="mapa-btn__texto">Mi ubicación</span></button>
            </div>
            {errorUbicacion && <div className="mapa-aviso" role="status">{errorUbicacion}</div>}
            {sitios.length > 0 ? (
              <div className="mapa-leyenda" aria-label="Estado de la reportabilidad de GG">
                <span><i data-gg="ok" /> Normal</span><span><i data-gg="atencion" /> Atención</span>
                <span><i data-gg="critico" /> Crítico</span><span><i data-gg="na" /> Sin GG</span>
              </div>
            ) : (
              <div className="mapa-pendiente" role="note">
                <MapPinOff size={16} aria-hidden="true" />
                <span><strong>Ubicaciones pendientes.</strong> Los carros aparecerán en el mapa cuando se carguen sus coordenadas.</span>
              </div>
            )}
          </div>

          <aside className="mapa-lista" aria-label="Lista de sitios">
            <label className="mapa-buscar">
              <Search size={14} aria-hidden="true" />
              <input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar sitio o sector" aria-label="Buscar sitio" />
            </label>
            {yo && <p className="mapa-lista__nota"><Crosshair size={12} /> Ordenados por distancia desde tu ubicación (en línea recta).</p>}
            <ul>
              {lista.map(({ s, dist }) => (
                <li key={s.codigo}>
                  <div className={`mapa-item ${elegido === s.codigo ? 'mapa-item--elegido' : ''}`}>
                    <button type="button" className="mapa-item__principal" onClick={() => irA(s)}>
                      <span className="mapa-item__codigo">{s.codigo}{s.nota && <span className="mapa-item__aviso" title={s.nota}>revisar</span>}</span>
                      <span className="mapa-item__detalle">{[ubicacion(s), s.altitud ? `${s.altitud} m` : ''].filter(Boolean).join(' · ') || textoCoordenadas(s)}</span>
                      {lineaGG(s.codigo)}
                    </button>
                    {dist !== null && <span className="mapa-item__dist">{formatoDistancia(dist)}</span>}
                    <button type="button" className="mapa-item__accion" onClick={() => void copiar(s)} title="Copiar coordenadas" aria-label={`Copiar coordenadas de ${s.codigo}`}>
                      {copiado === s.codigo ? <span className="text-[10px] font-bold">✓</span> : <Copy size={14} />}
                    </button>
                    {editable && agregados.has(s.carro ?? s.codigo) && (
                      <button type="button" className="mapa-item__accion" onClick={() => setDialogo({ carro: s.carro ?? s.codigo })} title="Corregir coordenadas" aria-label={`Corregir coordenadas de ${s.codigo}`}><Pencil size={14} /></button>
                    )}
                    <a className="mapa-item__accion" href={enlaceRuta(s)} target="_blank" rel="noopener noreferrer" title="Cómo llegar" aria-label={`Cómo llegar a ${s.codigo}`}><Navigation size={14} /></a>
                  </div>
                </li>
              ))}
            </ul>
            {pendientesFiltrados.length > 0 && (
              <>
                <p className="mapa-lista__titulo">{sitios.length ? 'Sin ubicación todavía' : `Carros de ${datos.nombre}`}</p>
                <ul>
                  {pendientesFiltrados.map(codigo => {
                    const lugar = ubicacionPorCarro[codigo] ?? '';
                    return (
                      <li key={codigo}>
                        <div className="mapa-item mapa-item--pendiente">
                          <div className="mapa-item__principal">
                            <span className="mapa-item__codigo">{codigo}<span className="mapa-item__aviso">sin ubicación</span></span>
                            {lugar && normal(lugar) !== normal(codigo) && <span className="mapa-item__detalle">{lugar}</span>}
                            {lineaGG(codigo)}
                          </div>
                          {editable && (
                            <button type="button" className="mapa-item__accion" onClick={() => setDialogo({ carro: codigo })} title="Agregar coordenadas" aria-label={`Agregar coordenadas de ${codigo}`}><MapPin size={14} /></button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {lista.length === 0 && pendientesFiltrados.length === 0 && <p className="mapa-lista__nota">Ningún sitio coincide con «{busqueda}».</p>}
          </aside>
        </main>
      )}
      {dialogo && editable && (
        <PuntosCarroMapa
          division={division}
          carroInicial={dialogo.carro}
          puntos={puntos}
          conUbicacion={conUbicacion}
          onCambiado={() => setVersionPuntos(v => v + 1)}
          onCerrar={() => setDialogo(null)}
        />
      )}
    </div>
  );
}
