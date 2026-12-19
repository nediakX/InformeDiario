// Informes CPE (pre-instalación, instalación, desinstalación y reporte de falla): formulario + Word con el
// formato de los informes de referencia. El formulario pide solo lo que cambia de un informe a otro y lo demás
// sale igual que el original:
//  - Pre-instalación: tipo de equipo (uno de los 12 formatos), modelo, equipo, fecha, foto de portada y la tabla
//    de aprobación (el resto del documento es fijo del formato).
//  - Instalación: equipo (rollout), personal, fotos de cada etapa y la bitácora.
//  - Desinstalación: rollout, pasos, fotos, observaciones y conclusiones.
//  - Falla: equipo, aviso, diagnóstico, reparación, conclusión, fotos y la bitácora. La introducción, la
//    descripción del equipo y los resultados se escriben solos con los datos (se pueden editar).
// Los datos del equipo (serial, IMEI, nombre del SAR-HM) se completan solos desde los informes anteriores.
import CuentaCabecera from '../../componentes/CuentaCabecera';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { saveAs } from 'file-saver';
import {
  ArrowLeft, Camera, Check, ChevronDown, ClipboardList, Copy, FileText, Image as ImageIcon, Loader2, PenLine, Plus,
  RefreshCw, RotateCcw, Save, ScanLine, Trash2, Truck, Users, X, CheckCircle2, Clock, Wand2,
  Lock,
} from 'lucide-react';
import logoPsinet from '../../assets/logo_psinet.png';
import logoEdificio from '../../assets/LogoEdificio.png';
import EscanerDocumento from '../../componentes/EscanerDocumento';
import SelectConOtro from '../../componentes/SelectConOtro';
import VisorFoto from '../../componentes/VisorFoto';
import { fotoConBloque, type FotoAmpliada } from '../../componentes/fotosDelVisor';
import { copiarImagenAlPortapapel } from '../../lib/copiarImagen';
import { pareceDocumento } from '../../lib/documentosEscaneables';
import { fileToDataUrl, MENSAJE_FOTO_ILEGIBLE, uid } from '../../lib/fotos';
import { registrarActividad } from '../../lib/actividad';
import { mapaFotosSubidas, aplicarFotosSubidas } from '../../lib/storage';
import { borrandose, registrarDeshacer, reinsertar } from '../../lib/deshacer';
import { type BorradorOtroEntry, upsertBorradorOtro, deleteBorradorOtro, contarFotosGenerico } from '../../datos/borradoresOtros';
import { marcarFinalizado, mensajeErrorFinalizar } from '../../datos/finalizarInforme';
import BotonAccionesInforme from '../../componentes/BotonAccionesInforme';
import { letraDeFecha } from '../../datos/turnos';
import { configDivision } from '../../datos/divisiones';
import { TRABAJADORES } from '../../datos/trabajadores';
import { useSesion } from '../../auth/sesion';
import { MOTIVO_CPE, esEncargadoCPE, fechasCPE, puedeEditarCPE } from '../../datos/permisosInforme';
import { type FilaBitacora, type PersonaPrev, sinPunto } from '../preventiva/modelo';
import { personalDelTurno } from '../preventiva/borrador';
import {
  type ClaveEquipoPre, type DatosCPE, type EquipoCPE, type Firmante, type FormatoCPE, type FotoCPE, type SeccionCPE, type TextosDesinstalacion, type TextosFalla,
  DETALLE_FORMATO_CPE, EQUIPOS_PRE, EQUIPO_DEFECTO, INTRO_PROCEDIMIENTO, NOMBRE_FORMATO_CPE, TEXTOS_DESINSTALACION_DEFECTO, UBICACIONES_SUGERIDAS,
  bitacoraPorDefecto, casillaNueva, ejemploFalla, equipoPre, esCPE, formatoDe, leyendaEditable, leyendaPorDefecto, lineas,
  nemonicoPorDefecto, normalizarInterno, textosAutomaticos,
} from './modelo';
import { armarDatosCPE, completarEquipo, equiposConocidos, estadoInicialCPE, faltaParaWordCPE, fotosCargadasCPE, tituloBorradorCPE } from './borrador';
import { fijarDetalleTitulo } from '../../app/titulo';
import { fechaTexto } from './wordXml';
import { PLANTILLA_PRE, generarWordCPE, nombreArchivoCPE } from './word';
import DecoracionTemporada from '../../componentes/DecoracionTemporada';

/** Deja la plantilla en la caché del teléfono (el service worker la guarda al pedirla), así se genera sin señal. */
const precargar = (url: string) => { void fetch(url).catch(() => undefined); };
const GRUPOS_PRE = [...new Set(EQUIPOS_PRE.map(e => e.grupo))];
/** Sigla del equipo en el rollout de la desinstalación. */
const SIGLAS_EQUIPO = ['CAEX', 'ALJIBE', 'BULLDOZER', 'CARGADOR', 'EXCAVADORA', 'PALA', 'WHEELDOZER'];

interface Props {
  /** Formato de un informe nuevo (un borrador abierto trae el suyo). */
  formato: FormatoCPE;
  onBack: () => void;
  borradorInicial?: BorradorOtroEntry | null;
  /** Informes CPE ya guardados: completan los datos del equipo y permiten copiar textos de otra falla. */
  anteriores?: BorradorOtroEntry[];
}

const PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='75'%3E%3Crect width='100%25' height='100%25' fill='%23eef1f2'/%3E%3C/svg%3E";
const campo = 'w-full p-2 border border-[#DCE1E6] rounded-md text-sm bg-white';
const claseEtiqueta = 'block text-xs text-[#6B6B6B] font-bold mb-1';
const btnSec = 'btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8] inline-flex items-center gap-1';

function Panel({ icono, titulo, resumen, abierto = true, children }: { icono: ReactNode; titulo: string; resumen?: string; abierto?: boolean; children: ReactNode }) {
  return (
    <details open={abierto} className="panel p-4 sm:p-5">
      <summary className="panel__summary font-display font-bold text-lg">
        {icono} {titulo}
        {resumen && <span className="ml-auto text-xs font-sans font-bold text-gray-500 truncate max-w-[45%]">{resumen}</span>}
      </summary>
      {children}
    </details>
  );
}

const ddmmaaaa = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };

export default function InformeCPE({ formato: formatoNuevo, onBack, borradorInicial = null, anteriores = [] }: Props) {
  const { division, perfil, esAdmin } = useSesion();
  const cfg = configDivision(division);
  const encargado = esEncargadoCPE(perfil, esAdmin, division);
  const rangoFechas = esAdmin ? null : fechasCPE();
  const [inicial] = useState(() => estadoInicialCPE(borradorInicial?.datos, formatoNuevo, division));
  const formato = inicial.formato;
  const esFalla = formato === 'falla';
  const esDesinst = formato === 'desinstalacion';
  const conFotos = formato !== 'preinstalacion';
  /** Personal y bitácora: solo instalación y falla (la desinstalación no los lleva). */
  const conPersonal = formato === 'instalacion' || esFalla;

  const [fecha, setFecha] = useState(inicial.fecha);
  // Solo lectura: no es encargado (líder técnico, jefe de turno, supervisor o admin) o el informe es de otro turno.
  const soloLectura = !puedeEditarCPE({ fecha: borradorInicial?.fecha ?? fecha }, encargado, esAdmin);
  const [equipo, setEquipo] = useState<EquipoCPE>(inicial.equipo);
  // Título de la pestaña: tipo de informe y número interno del equipo.
  useEffect(() => {
    fijarDetalleTitulo(tituloBorradorCPE({ formato, equipo }));
    return () => fijarDetalleTitulo('');
  }, [formato, equipo]);
  const [ubicacion, setUbicacion] = useState(inicial.ubicacion);
  const [creado, setCreado] = useState<Firmante>(inicial.creado);
  const [creadoAMano, setCreadoAMano] = useState(false);
  const [revisados, setRevisados] = useState<Firmante[]>(inicial.revisados);
  const [aprobado, setAprobado] = useState<Firmante>(inicial.aprobado);
  const [personal, setPersonal] = useState<PersonaPrev[]>(inicial.personal);
  const [secciones, setSecciones] = useState<SeccionCPE[]>(inicial.secciones);
  const [bitacora, setBitacora] = useState<FilaBitacora[] | null>(inicial.bitacora);
  const [falla, setFalla] = useState<TextosFalla>(inicial.falla);
  const [portada, setPortada] = useState<string | null>(inicial.portada);
  const [verTipoEquipo, setVerTipoEquipo] = useState(false);
  const [claveEquipoPre, setClaveEquipoPre] = useState<ClaveEquipoPre>(inicial.equipoPre);
  const [modeloPre, setModeloPre] = useState(inicial.modeloPre);
  const [desinst, setDesinst] = useState<TextosDesinstalacion>(inicial.desinstalacion);
  const eqPre = equipoPre(claveEquipoPre);
  useEffect(() => { if (formato === 'preinstalacion') precargar(PLANTILLA_PRE[claveEquipoPre]); }, [formato, claveEquipoPre]);
  const elegirEquipoPre = (clave: ClaveEquipoPre) => { setClaveEquipoPre(clave); setModeloPre(equipoPre(clave).modelo); };

  const [generando, setGenerando] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [fotoAmpliada, setFotoAmpliada] = useState<FotoAmpliada | null>(null);
  const [escanear, setEscanear] = useState<{ seccion: string; foto: string } | null>(null);
  const [seleccion, setSeleccion] = useState<{ seccion: string; foto: string } | null>(null);
  const showToast = (text: string, error = false) => { setToast({ text, error }); setTimeout(() => setToast(null), 3500); };

  // --- Equipo: se completa con lo guardado en informes anteriores del mismo camión ---
  const conocidos = useMemo(() => equiposConocidos(anteriores.filter(a => a.id !== borradorInicial?.id)), [anteriores, borradorInicial?.id]);
  const cambiarEquipo = (patch: Partial<EquipoCPE>) => setEquipo(e => ({ ...e, ...patch }));
  const equiposLista = useMemo(() => [...conocidos.keys()].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })), [conocidos]);

  // Ubicaciones: las del formato, las de los sitios de la división y las usadas en otros informes CPE.
  const ubicacionesLista = useMemo(() => {
    const vistas = new Map<string, string>();
    const clave = (u: string) => u.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '').toLowerCase();
    const usadas = anteriores.map(a => (esCPE(a.datos) ? (a.datos as Partial<DatosCPE>).ubicacion ?? '' : ''));
    for (const u of [...UBICACIONES_SUGERIDAS, ...usadas, ...Object.values(cfg.ubicacionPorCarro)]) {
      const t = u.trim();
      if (t && !vistas.has(clave(t))) vistas.set(clave(t), t);
    }
    return [...vistas.values()].sort((a, b) => a.localeCompare(b, 'es'));
  }, [anteriores, cfg]);
  const sitiosLte = useMemo(() => cfg.carros.filter(c => c.startsWith('LTE')), [cfg]);
  const prefijoInterno = formato === 'preinstalacion' ? (eqPre.prefijoInterno ?? '') : !equipo.sigla.trim() || equipo.sigla.trim().toUpperCase() === 'CAEX' ? 'CE' : '';
  const fijarInterno = (valor: string) => {
    const interno = normalizarInterno(valor, prefijoInterno);
    setEquipo(e => completarEquipo({ ...e, interno }, conocidos.get(interno)));
  };

  // --- Creado por ---
  const creadoresLista = useMemo(() => {
    const clave = (n: string) => sinPunto(n).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toLowerCase();
    const vistos = new Set<string>();
    return [{ nombre: 'Nicolas Bahamondes', cargo: 'Líder Técnico' }, ...cfg.diario.creadoPor.A, ...cfg.diario.creadoPor.B]
      .map(p => ({ nombre: sinPunto(p.nombre), cargo: sinPunto(p.cargo) }))
      .filter(p => { const k = clave(p.nombre); if (vistos.has(k)) return false; vistos.add(k); return true; });
  }, [cfg]);
  const enCreadores = creadoresLista.find(p => p.nombre === sinPunto(creado.nombre) && p.cargo === sinPunto(creado.cargo));
  const valorCreado = creadoAMano ? '__otro' : enCreadores ? `${enCreadores.nombre}|${enCreadores.cargo}` : '__actual';

  // --- Personal ---
  const cambiarPersona = (id: string, patch: Partial<PersonaPrev>) => setPersonal(prev => prev.map(p => (p.id === id ? { ...p, ...patch } : p)));
  const quitarPersona = (id: string) => {
    const i = personal.findIndex(p => p.id === id);
    const quitada = personal[i];
    setPersonal(prev => prev.filter(p => p.id !== id));
    if (quitada) registrarDeshacer(`Se quitó a ${quitada.nombre || 'una persona'}`, () => setPersonal(prev => reinsertar(prev, i, quitada)));
  };
  const cargoDe = (nombre: string) => {
    const n = sinPunto(nombre).toLowerCase();
    if (!n) return '';
    return TRABAJADORES[division].find(x => n.split(/\s+/).every(p => x.nombre.toLowerCase().includes(p)))?.cargo ?? '';
  };
  const nombresSugeridos = useMemo(() => [...new Set(TRABAJADORES[division].map(t => sinPunto(t.nombre)))], [division]);

  // --- Fotos ---
  const cambiarSeccion = (id: string, f: (s: SeccionCPE) => SeccionCPE) => setSecciones(prev => prev.map(s => (s.id === id ? f(s) : s)));
  const cambiarFoto = (sid: string, fid: string, patch: Partial<FotoCPE>) =>
    cambiarSeccion(sid, s => ({ ...s, fotos: s.fotos.map(f => (f.id === fid ? { ...f, ...patch } : f)) }));
  const asignarFoto = async (sid: string, fid: string, file: File) => {
    const photo = await fileToDataUrl(file);
    if (!photo) { showToast(MENSAJE_FOTO_ILEGIBLE, true); return; }
    cambiarFoto(sid, fid, { photo });
  };
  const asignarPortada = async (file: File) => {
    const foto = await fileToDataUrl(file);
    if (foto) setPortada(foto); else showToast(MENSAJE_FOTO_ILEGIBLE, true);
  };
  const quitarCasilla = (sid: string, fid: string) => {
    const s = secciones.find(x => x.id === sid);
    const i = s?.fotos.findIndex(f => f.id === fid) ?? -1;
    const quitada = s?.fotos[i];
    cambiarSeccion(sid, x => ({ ...x, fotos: x.fotos.filter(f => f.id !== fid) }));
    if (quitada) registrarDeshacer('Se quitó una casilla de foto', () => cambiarSeccion(sid, x => ({ ...x, fotos: reinsertar(x.fotos, i, quitada) })));
  };
  const totalFotos = secciones.filter(s => s.activa).reduce((n, s) => n + s.fotos.length, 0);
  const fotosListas = fotosCargadasCPE({ secciones });

  // Ctrl+V sobre la casilla elegida; la selección avanza sola a la siguiente casilla vacía.
  const seccionesRef = useRef(secciones);
  useEffect(() => { seccionesRef.current = secciones; }, [secciones]);
  useEffect(() => {
    if (!seleccion) return;
    const alPegar = (e: ClipboardEvent) => {
      if (soloLectura) return;
      const item = Array.from(e.clipboardData?.items ?? []).find(i => i.type.startsWith('image/'));
      const file = item?.getAsFile();
      if (!file) return;
      e.preventDefault();
      void asignarFoto(seleccion.seccion, seleccion.foto, file);
      const casillas = seccionesRef.current.filter(s => s.activa).flatMap(s => s.fotos.map(f => ({ seccion: s.id, foto: f.id, vacia: !f.photo })));
      const idx = casillas.findIndex(c => c.foto === seleccion.foto);
      const siguiente = casillas.slice(idx + 1).find(c => c.vacia);
      setSeleccion(siguiente ? { seccion: siguiente.seccion, foto: siguiente.foto } : null);
    };
    document.addEventListener('paste', alPegar);
    return () => document.removeEventListener('paste', alPegar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccion]);

  // --- Bitácora (la por defecto se arma con el equipo hasta que se edite) ---
  const bitacoraDefecto = useMemo(() => bitacoraPorDefecto(formato, equipo.interno), [formato, equipo.interno]);
  const filasBitacora = bitacora ?? bitacoraDefecto;
  const cambiarFila = (id: string, patch: Partial<FilaBitacora>) => setBitacora(prev => (prev ?? filasBitacora).map(f => (f.id === id ? { ...f, ...patch } : f)));

  // --- Falla: textos ---
  const auto = textosAutomaticos(fechaTexto(fecha), equipo.interno, ubicacion, falla);
  const cambiarFalla = (patch: Partial<TextosFalla>) => setFalla(t => ({ ...t, ...patch }));
  const otrasFallas = anteriores.filter(a => a.id !== borradorInicial?.id && esCPE(a.datos) && formatoDe(a.datos) === 'falla');
  const usarEjemplo = () => {
    const ej = ejemploFalla(equipo.interno);
    setFalla(t => ({
      ...t,
      descripcionEquipo: t.descripcionEquipo ?? `${auto.descripcionEquipo}\n${ej.antecedentes}`,
      diagnostico: t.diagnostico.trim() ? t.diagnostico : ej.diagnostico,
      acciones: t.acciones.trim() ? t.acciones : ej.acciones,
      conclusion: t.conclusion.trim() ? t.conclusion : ej.conclusion,
    }));
    showToast('Se completaron los textos vacíos con el ejemplo del formato. Ajústalos a esta falla.');
  };
  const copiarDe = (id: string) => {
    const otro = otrasFallas.find(a => a.id === id);
    const t = (otro?.datos as Partial<DatosCPE> | undefined)?.falla;
    if (!t) return;
    setFalla(prev => ({
      ...prev,
      descripcionEquipo: t.descripcionEquipo ?? prev.descripcionEquipo,
      diagnostico: t.diagnostico ?? prev.diagnostico,
      acciones: t.acciones ?? prev.acciones,
      conclusion: t.conclusion ?? prev.conclusion,
    }));
    showToast('Textos copiados. Revisa que el equipo y los detalles correspondan a esta falla.');
  };

  // --- Datos completos del informe ---
  const estado = { formato, fecha, equipo, ubicacion, creado, revisados, aprobado, personal, secciones, bitacora, portada, equipoPre: claveEquipoPre, modeloPre, falla, desinstalacion: desinst };
  const datos: DatosCPE = armarDatosCPE(estado);
  const datosRef = useRef(datos);
  useEffect(() => { datosRef.current = datos; });

  // --- Borrador en la nube (tipo "cpe") ---
  const [draftId, setDraftId] = useState(() => borradorInicial?.id ?? crypto.randomUUID());
  const enNubeRef = useRef(!!borradorInicial);
  const pausarRef = useRef(false);
  const [guardadoEn, setGuardadoEn] = useState<string | null>(borradorInicial?.savedAt ?? null);
  const [guardando, setGuardando] = useState(false);
  const [finalizadoDe, setFinalizadoDe] = useState<{ id: string; en: string | null }>(() => ({ id: borradorInicial?.id ?? '', en: borradorInicial?.finalizadoEn ?? null }));
  const finalizadoEn = finalizadoDe.id === draftId ? finalizadoDe.en : null;
  const fotosCompletas = conFotos && (() => { const c = contarFotosGenerico(datos); return c.total > 0 && c.llenas >= c.total; })();
  const primeraVezRef = useRef(true);
  useEffect(() => {
    if (primeraVezRef.current) { primeraVezRef.current = false; return; }
    if (pausarRef.current) { pausarRef.current = false; return; }
    if (soloLectura) return;
    const d = datosRef.current;
    if (!d.equipo.interno.trim() && !d.portada && !d.secciones.some(s => s.fotos.some(f => f.photo)) && !enNubeRef.current) return;
    const t = setTimeout(() => {
      const entry: BorradorOtroEntry = {
        id: draftId, tipo: 'cpe', division, fecha: d.fecha, savedAt: new Date().toISOString(),
        titulo: tituloBorradorCPE(d), datos: d as unknown as Record<string, unknown>,
      };
      setGuardando(true);
      upsertBorradorOtro(entry)
        .then(g => {
          const subidas = mapaFotosSubidas(entry.datos, g.datos);
          if (subidas.size) { setSecciones(prev => aplicarFotosSubidas(prev, subidas)); setPortada(prev => aplicarFotosSubidas(prev, subidas)); }
          enNubeRef.current = true;
          setGuardadoEn(g.savedAt);
        })
        .catch(error => { console.error('No se pudo guardar el borrador:', error); showToast('No se pudo sincronizar el borrador con la nube. Revisa tu conexión.', true); })
        .finally(() => setGuardando(false));
    }, 900);
    return () => clearTimeout(t);
  }, [soloLectura, draftId, division, fecha, equipo, ubicacion, creado, revisados, aprobado, personal, secciones, bitacora, portada, claveEquipoPre, modeloPre, falla, desinst]);

  const alternarFinalizado = async () => {
    if (soloLectura) { showToast(MOTIVO_CPE, true); return; }
    const finalizar = finalizadoEn === null;
    try {
      const en = await marcarFinalizado('borradores_otros', draftId, finalizar);
      setFinalizadoDe({ id: draftId, en });
      showToast(finalizar ? 'Informe finalizado: ya no aparece en la lista para continuar.' : 'Informe reabierto.');
    } catch (error) {
      showToast(mensajeErrorFinalizar(error, finalizar), true);
    }
  };

  const borrarBorrador = () => {
    if (soloLectura) { showToast(MOTIVO_CPE, true); return; }
    const idPrevio = draftId;
    const habia = enNubeRef.current;
    const guardadoPrevio = guardadoEn;
    enNubeRef.current = false;
    pausarRef.current = true;
    setGuardadoEn(null);
    setDraftId(crypto.randomUUID());
    if (habia) borrandose.add(idPrevio);
    registrarDeshacer('Se eliminó el borrador', () => {
      borrandose.delete(idPrevio); setDraftId(idPrevio); enNubeRef.current = habia; setGuardadoEn(guardadoPrevio);
    }, () => {
      if (!habia) return;
      deleteBorradorOtro(idPrevio).catch(() => showToast('No se pudo eliminar el borrador en la nube.', true)).finally(() => borrandose.delete(idPrevio));
    });
  };

  const generar = async () => {
    const falta = faltaParaWordCPE(estado);
    if (falta) { showToast(falta, true); return; }
    setGenerando(true);
    try {
      const blob = await generarWordCPE(datosRef.current);
      const nombre = nombreArchivoCPE(datosRef.current);
      saveAs(blob, nombre);
      void registrarActividad('word_generado', nombre, draftId);
      showToast(`Documento generado: ${nombre}`);
    } catch (error) {
      console.error(error);
      showToast('No se pudo generar el Word.', true);
    } finally {
      setGenerando(false);
    }
  };

  // --- Casilla de foto ---
  const leyendaCasilla = (f: FotoCPE) => [f.titulo.trim(), f.descripcion.trim() || leyendaPorDefecto(f.k, equipo.interno, falla.sitioLte)].filter(Boolean).join(' · ');
  const fotoCasilla = (s: SeccionCPE, f: FotoCPE) => {
    const elegida = seleccion?.foto === f.id;
    const editable = esDesinst || leyendaEditable(s, f);
    const campoLeyenda = esDesinst && (f.titulo.trim() || f.k.startsWith('mano-')) ? 'titulo' : 'descripcion';
    const esDoc = f.formato === 'doc' || pareceDocumento(f.descripcion, f.titulo, s.titulo);
    return (
      <div key={f.id} className={`rounded-lg border p-2 bg-white flex gap-2 ${elegida ? 'border-[#0E4660] ring-2 ring-[#0E4660]/20' : 'border-[#DCE1E6]'}`}
        onClick={() => setSeleccion({ seccion: s.id, foto: f.id })}>
        <div className="w-[92px] flex-none">
          <div className="relative">
            <img src={f.photo || PLACEHOLDER} alt="" onClick={e => { if (f.photo) { e.stopPropagation(); setFotoAmpliada(fotoConBloque(s.fotos.map(x => x.photo), s.fotos.indexOf(f), s.titulo, s.fotos.map(leyendaCasilla))); } }}
              className={`w-full h-[68px] object-cover rounded bg-[#eef1f2] ${f.photo ? 'cursor-zoom-in' : ''}`} />
            {f.photo ? (
              <span className="absolute top-1 right-1 bg-[#1e8e3e] text-white rounded-full w-4 h-4 flex items-center justify-center"><Check size={11} /></span>
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-[10px] text-gray-400 pointer-events-none">{elegida ? 'Ctrl+V' : 'Sin foto'}</span>
            )}
            {f.photo && (
              <button type="button" aria-label="Copiar imagen" onClick={async e => { e.stopPropagation(); const ok = await copiarImagenAlPortapapel(f.photo!); showToast(ok ? 'Imagen copiada.' : 'No se pudo copiar la imagen.', !ok); }}
                className="absolute top-1 left-1 bg-black/55 text-white rounded-full w-5 h-5 flex items-center justify-center"><Copy size={11} /></button>
            )}
          </div>
          <input type="file" accept="image/*" capture="environment" id={`cpe-cam-${f.id}`} className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) void asignarFoto(s.id, f.id, file); e.target.value = ''; }} />
          <input type="file" accept="image/*" id={`cpe-gal-${f.id}`} className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) void asignarFoto(s.id, f.id, file); e.target.value = ''; }} />
          <div className="flex gap-1 mt-1">
            <label htmlFor={`cpe-cam-${f.id}`} title="Tomar foto" className="flex-1 flex items-center justify-center bg-[#0E4660] text-white rounded py-1 cursor-pointer"><Camera size={13} /></label>
            <label htmlFor={`cpe-gal-${f.id}`} title="Elegir de la galería" className="flex-1 flex items-center justify-center bg-gray-200 text-gray-700 rounded py-1 cursor-pointer"><ImageIcon size={13} /></label>
            <button type="button" title="Escanear documento" onClick={e => { e.stopPropagation(); setEscanear({ seccion: s.id, foto: f.id }); }}
              className={`flex-1 flex items-center justify-center rounded py-1 ${esDoc ? 'bg-[#ED7D31] text-white' : 'bg-[#e3edf3] text-[#0E4660]'}`}><ScanLine size={13} /></button>
          </div>
        </div>
        <div className="flex-1 min-w-0 space-y-1">
          {editable ? (
            <textarea value={f[campoLeyenda]} rows={2} onChange={e => cambiarFoto(s.id, f.id, { [campoLeyenda]: e.target.value })}
              placeholder={esDesinst ? 'Leyenda de la foto' : s.clave === 'reparacion' ? 'Ej: Instalación de fusible de 5A bornera negativa.' : 'Ej: Portafusibles sin fusible de 5A bornera negativa.'}
              aria-label="Descripción de la foto" className="w-full text-xs p-1.5 border border-[#DCE1E6] rounded resize-y" />
          ) : (
            <p className="text-xs text-[#333] leading-snug first-letter:uppercase">{leyendaCasilla(f)}</p>
          )}
          <div className="flex gap-2 text-[11px]">
            {f.photo && <button type="button" onClick={e => { e.stopPropagation(); cambiarFoto(s.id, f.id, { photo: null }); }} className="text-gray-500 underline">Quitar foto</button>}
            {editable && <button type="button" onClick={e => { e.stopPropagation(); quitarCasilla(s.id, f.id); }} className="text-red-700 underline">Quitar casilla</button>}
          </div>
        </div>
      </div>
    );
  };

  // --- Texto automático de la falla (se puede editar y volver al automático) ---
  type ClaveAuto = 'introduccion' | 'descripcionEquipo' | 'diagnosticoIntro' | 'resultados';
  const textoAuto = (clave: ClaveAuto, titulo: string, filas: number, ayuda?: string) => {
    const automatico = falla[clave] === null;
    return (
      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <label className="text-xs text-[#6B6B6B] font-bold" htmlFor={`cpe-${clave}`}>{titulo}</label>
          {automatico
            ? <span className="text-[11px] font-bold text-[#1e6b34] inline-flex items-center gap-1"><Wand2 size={11} /> Automático</span>
            : <button type="button" onClick={() => cambiarFalla({ [clave]: null })} className="text-[11px] font-bold text-[#0E4660] underline inline-flex items-center gap-1"><RotateCcw size={11} /> Volver al automático</button>}
        </div>
        <textarea id={`cpe-${clave}`} rows={filas} value={falla[clave] ?? auto[clave]} onChange={e => cambiarFalla({ [clave]: e.target.value })}
          className={`${campo} ${automatico ? 'bg-[#f6faf7]' : ''}`} />
        {ayuda && <p className="text-[11px] text-gray-500 mt-0.5">{ayuda}</p>}
      </div>
    );
  };
  const textoLibre = (clave: 'diagnostico' | 'acciones' | 'conclusion', titulo: string, filas: number, ayuda: string, ejemplo: string) => (
    <div>
      <label className={claseEtiqueta} htmlFor={`cpe-${clave}`}>{titulo}</label>
      <textarea id={`cpe-${clave}`} rows={filas} value={falla[clave]} onChange={e => cambiarFalla({ [clave]: e.target.value })} placeholder={ejemplo} className={campo} />
      <p className="text-[11px] text-gray-500 mt-0.5">{ayuda}</p>
    </div>
  );

  const firmante = (f: Firmante, cambiar: (f: Firmante) => void, etiqueta: string, quitar?: () => void) => (
    <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center" key={etiqueta}>
      <input type="text" value={f.nombre} onChange={e => cambiar({ ...f, nombre: e.target.value })} placeholder="Nombre" aria-label={`${etiqueta}: nombre`} className={campo} />
      <input type="text" value={f.cargo} onChange={e => cambiar({ ...f, cargo: e.target.value })} placeholder="Cargo" aria-label={`${etiqueta}: cargo`} className={campo} />
      {quitar ? <button type="button" aria-label={`Quitar ${etiqueta}`} onClick={quitar} className="bg-red-50 text-red-700 px-2 py-2 rounded-md hover:bg-red-100"><Trash2 size={14} /></button> : <span className="w-[30px]" />}
    </div>
  );

  const resumenDatos = [formato === 'preinstalacion' ? modeloPre.trim() : '', equipo.interno.trim(), fecha ? ddmmaaaa(fecha) : ''].filter(Boolean).join(' · ');
  // Numeración de los paneles según los que lleva el formato.
  let nPanel = 0;
  const np = () => ++nPanel;
  const textoDesinst = (clave: keyof TextosDesinstalacion, titulo: string, filas: number, ayuda: string) => (
    <div>
      <label className={claseEtiqueta} htmlFor={`cpe-d-${clave}`}>{titulo}</label>
      <textarea id={`cpe-d-${clave}`} rows={filas} value={desinst[clave]} onChange={e => setDesinst(t => ({ ...t, [clave]: e.target.value }))} className={campo} />
      <p className="text-[11px] text-gray-500 mt-0.5">{ayuda}</p>
    </div>
  );

  return (
    <div className="min-h-screen text-[#222] font-sans pb-20">
      <header className="site-header">
        <div className="site-header__inner">
          <div className="flex items-center gap-4 py-3 px-5 flex-1 min-w-0">
            <div className="site-header__plate"><img src={logoPsinet} alt="PSINet" /></div>
            <div className="min-w-0">
              <div className="site-header__title font-display font-bold text-xl leading-tight truncate">{NOMBRE_FORMATO_CPE[formato]}</div>
              <div className="site-header__meta text-xs truncate">{DETALLE_FORMATO_CPE[formato]}</div>
            </div>
          </div>
          <CuentaCabecera />
          <div className="site-header__photo"><img src={logoEdificio} alt="" aria-hidden="true" /></div>
        </div>
        <div className="site-header__rule" />
      </header>
      <DecoracionTemporada fecha={fecha} />

      <main className="max-w-[1000px] mx-auto p-3 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button type="button" onClick={onBack} className={btnSec}><ArrowLeft size={14} /> Volver</button>
          <div className="text-xs text-gray-500 flex items-center gap-2 flex-wrap">
            {soloLectura ? (
              <span className="inline-flex items-center gap-1 font-bold px-2.5 py-1 rounded-md bg-[#fff4d6] text-[#7a5600]"><Lock size={12} /> Solo lectura</span>
            ) : guardando ? (
              <span className="inline-flex items-center gap-1 font-bold text-[#0E4660]"><Loader2 size={12} className="animate-spin" /> Guardando…</span>
            ) : guardadoEn ? (
              <>
                <span className="inline-flex items-center gap-1 font-bold text-[#0E4660]"><Save size={12} /> Guardado · {new Date(guardadoEn).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}</span>
                <button type="button" onClick={borrarBorrador} className="inline-flex items-center gap-1 underline hover:text-red-700"><X size={12} /> Borrar borrador</button>
                {finalizadoEn ? (
                  <>
                    <span className="inline-flex items-center gap-1 font-bold text-green-700"><CheckCircle2 size={12} /> Finalizado</span>
                    <button type="button" onClick={() => void alternarFinalizado()} className="inline-flex items-center gap-1 underline hover:text-[#0E4660]"><RotateCcw size={12} /> Reabrir</button>
                  </>
                ) : fotosCompletas ? (
                  <span className="inline-flex items-center gap-1 font-bold text-green-700"><CheckCircle2 size={12} /> Finalizado</span>
                ) : (
                  <button type="button" onClick={() => void alternarFinalizado()} className="inline-flex items-center gap-1 font-bold text-green-700 underline hover:text-green-800"><CheckCircle2 size={12} /> Finalizar informe</button>
                )}
              </>
            ) : <span>Se guarda solo (en la nube) apenas indiques el equipo.</span>}
          </div>
        </div>

        {soloLectura && (
          <div role="status" className="panel p-4 border-l-4 border-[#d39b00] flex items-start gap-3">
            <Lock size={18} className="text-[#9a6c00] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm">
              <p className="font-bold text-[#0E4660]">Solo lectura</p>
              <p className="text-gray-600 text-xs mt-0.5">{MOTIVO_CPE} Puedes revisarlo y generar el Word.</p>
            </div>
          </div>
        )}

        <fieldset disabled={soloLectura} className={`space-y-4 min-w-0 border-0 p-0 m-0${soloLectura ? ' solo-lectura' : ''}`}>
        <Panel icono={<Truck size={18} className="panel__summary-icon" />} titulo={`${np()}. Datos del informe`} resumen={resumenDatos}>
          {formato === 'preinstalacion' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
              <div className="sm:col-span-2">
                <label className={claseEtiqueta} htmlFor="cpe-tipo-pre">Tipo de equipo (formato)</label>
                <select id="cpe-tipo-pre" value={claveEquipoPre} onChange={e => elegirEquipoPre(e.target.value as ClaveEquipoPre)} className={campo}>
                  {GRUPOS_PRE.map(g => (
                    <optgroup key={g} label={g}>
                      {EQUIPOS_PRE.filter(x => x.grupo === g).map(x => <option key={x.clave} value={x.clave}>{x.nombre}</option>)}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div>
                <label className={claseEtiqueta} htmlFor="cpe-modelo-pre">Modelo (va en el título)</label>
                <input id="cpe-modelo-pre" type="text" value={modeloPre} autoCapitalize="characters" onChange={e => setModeloPre(e.target.value)}
                  onBlur={e => setModeloPre(e.target.value.trim().toUpperCase())} placeholder={eqPre.modelo} className={campo} />
                {modeloPre.trim().toUpperCase() !== eqPre.modelo && (
                  <button type="button" onClick={() => setModeloPre(eqPre.modelo)} className="text-[11px] font-bold text-[#0E4660] underline mt-0.5 inline-flex items-center gap-1"><RotateCcw size={11} /> Volver a {eqPre.modelo}</button>
                )}
              </div>
              <p className="sm:col-span-3 text-[11px] text-gray-500 -mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>El formato elegido queda guardado en el teléfono para generar sin señal.</span>
                <button type="button" onClick={() => { Object.values(PLANTILLA_PRE).forEach(precargar); showToast('Guardando los 12 formatos en el teléfono para usarlos sin señal.'); }}
                  className="font-bold text-[#0E4660] underline">Guardar todos los formatos</button>
              </p>
              <p className="sm:col-span-3 text-[11px] text-gray-500 -mt-1.5">Título: <strong className="text-[#0E4660]">{eqPre.prefijo}{modeloPre.trim() || eqPre.modelo}</strong>. Si es el mismo equipo con otro modelo (ej: 930E en vez de 930E5), cambia solo el modelo.</p>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={claseEtiqueta} htmlFor="cpe-interno">N° interno del equipo</label>
              <SelectConOtro id="cpe-interno" value={equipo.interno} opciones={equiposLista} mayusculas className={campo}
                textoOtro="Otro equipo…" textoVacio="Elige el equipo…"
                placeholder={formato === 'preinstalacion' && !eqPre.prefijoInterno ? 'N° interno del equipo' : 'Ej: CE-140'}
                onChange={v => (conocidos.has(v) ? fijarInterno(v) : cambiarEquipo({ interno: v }))} onBlurOtro={fijarInterno} />
            </div>
            <div>
              <label className={claseEtiqueta} htmlFor="cpe-fecha">Fecha</label>
              <input id="cpe-fecha" type="date" value={fecha} min={rangoFechas?.min} max={rangoFechas?.max}
                onChange={e => { if (!rangoFechas || (e.target.value >= rangoFechas.min && e.target.value <= rangoFechas.max)) setFecha(e.target.value); else showToast('La fecha debe ser de la semana de tu turno.', true); }} className={campo} />
            </div>
            <div>
              <label className={claseEtiqueta} htmlFor="cpe-creado">Creado por</label>
              <select id="cpe-creado" value={valorCreado} onChange={e => {
                const v = e.target.value;
                if (v === '__otro') { setCreadoAMano(true); return; }
                setCreadoAMano(false);
                if (v === '__actual') return;
                const [n, c] = v.split('|'); setCreado({ nombre: n, cargo: c });
              }} className={campo}>
                {!enCreadores && !creadoAMano && <option value="__actual">{sinPunto(creado.nombre)} · {creado.cargo}</option>}
                {creadoresLista.map(p => <option key={p.nombre} value={`${p.nombre}|${p.cargo}`}>{p.nombre} · {p.cargo}</option>)}
                <option value="__otro">Otra persona…</option>
              </select>
              {creadoAMano && (
                <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                  <input type="text" value={creado.nombre} onChange={e => setCreado(c => ({ ...c, nombre: e.target.value }))} placeholder="Nombre" aria-label="Nombre de quien crea" className={campo} />
                  <input type="text" value={creado.cargo} onChange={e => setCreado(c => ({ ...c, cargo: e.target.value }))} placeholder="Cargo" aria-label="Cargo de quien crea" className={campo} />
                </div>
              )}
            </div>
            {conFotos && (
              <div>
                <label className={claseEtiqueta} htmlFor="cpe-ubicacion">Ubicación del equipo</label>
                <SelectConOtro id="cpe-ubicacion" value={ubicacion} opciones={ubicacionesLista} onChange={setUbicacion} className={campo}
                  textoOtro="Otra ubicación…" textoVacio="Elige la ubicación…" placeholder="Escribe la ubicación" />
              </div>
            )}
          </div>
          {formato === 'preinstalacion' && (
            <div className="mt-3 flex items-center gap-3 rounded-lg border border-[#DCE1E6] bg-white p-2.5">
              <img src={portada || PLACEHOLDER} alt="" onClick={() => { if (portada) setFotoAmpliada({ src: portada, titulo: 'Foto de la portada' }); }}
                className={`w-[110px] h-[80px] flex-none object-cover rounded bg-[#eef1f2] ${portada ? 'cursor-zoom-in' : ''}`} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-xs font-bold text-[#0E4660]">Foto del equipo para la portada</p>
                <p className="text-[11px] text-gray-500 leading-snug">{portada ? 'Va bajo el título y el N° interno.' : 'Opcional: sin foto, la portada lleva solo el título y el N° interno.'}</p>
                <input type="file" accept="image/*" capture="environment" id="cpe-portada-cam" className="hidden" onChange={async e => { const file = e.target.files?.[0]; if (file) void asignarPortada(file); e.target.value = ''; }} />
                <input type="file" accept="image/*" id="cpe-portada-gal" className="hidden" onChange={async e => { const file = e.target.files?.[0]; if (file) void asignarPortada(file); e.target.value = ''; }} />
                <div className="flex gap-1.5 flex-wrap">
                  <label htmlFor="cpe-portada-cam" className="inline-flex items-center gap-1 bg-[#0E4660] text-white rounded px-2 py-1 text-[11px] font-bold cursor-pointer"><Camera size={12} /> Tomar</label>
                  <label htmlFor="cpe-portada-gal" className="inline-flex items-center gap-1 bg-gray-200 text-gray-700 rounded px-2 py-1 text-[11px] font-bold cursor-pointer"><ImageIcon size={12} /> Galería</label>
                  {portada && <button type="button" onClick={() => setPortada(null)} className="text-[11px] text-gray-500 underline">Quitar</button>}
                </div>
              </div>
            </div>
          )}
          {formato === 'preinstalacion' && (
            <p className="text-xs text-gray-600 mt-3 bg-[#f4f8fb] border border-[#dbe6ee] rounded-md p-2.5">
              El resto del documento (dispositivos, diagramas, ubicación de componentes, punto eléctrico, datasheets y la hoja de aprobación del cliente) es el del formato {eqPre.nombre} y sale igual que el original. La tabla de aprobación va sin firmas, para firmarla al imprimir.
            </p>
          )}
        </Panel>

        {conFotos && (
          <Panel icono={<ClipboardList size={18} className="panel__summary-icon" />} titulo={`${np()}. ${esDesinst ? 'Rollout CPE' : 'Equipo CPE'}`} resumen={[equipo.nombre, equipo.serial].filter(Boolean).join(' · ')}>
            {conocidos.has(equipo.interno) && <p className="text-[11px] text-[#1e6b34] font-bold mb-2">Datos completados con el último informe de {equipo.interno}.</p>}
            {esDesinst ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className={claseEtiqueta} htmlFor="cpe-r-sigla">Equipo</label>
                  <SelectConOtro id="cpe-r-sigla" value={equipo.sigla} opciones={SIGLAS_EQUIPO} onChange={v => cambiarEquipo({ sigla: v.toUpperCase() })}
                    className={campo} textoOtro="Otro…" textoVacio="Elige…" placeholder="Ej: CAEX" mayusculas />
                </div>
                {([
                  ['cpe', 'CPE', 'Ej: CPE_91', 'characters'],
                  ['enclosure', 'Enclosure', 'Ej: 254460369', 'numeric'],
                  ['nombre', 'Nombre del Sar-H', 'Ej: CDLO-RJI-SARHm-091', 'characters'],
                  ['nemonico', 'Nemónico RJI', nemonicoPorDefecto(equipo.sigla || 'CAEX', equipo.interno) || 'Ej: RJICAEX366', 'characters'],
                  ['serial', 'Número de serie', 'Ej: NS254263394', 'characters'],
                  ['ip', 'IP', 'Ej: 10.55.160.88', 'decimal'],
                  ['imei', 'IMEI', 'Ej: 359074062934387', 'numeric'],
                  ['imsi', 'IMSI nuevo rollo', 'Ej: 999990100000496', 'numeric'],
                ] as const).map(([k, etiqueta, ejemplo, modo]) => (
                  <div key={k}>
                    <label className={claseEtiqueta} htmlFor={`cpe-r-${k}`}>{etiqueta}</label>
                    <input id={`cpe-r-${k}`} type="text" value={equipo[k]} placeholder={ejemplo}
                      {...(modo === 'characters' ? { autoCapitalize: 'characters' } : { inputMode: modo })}
                      onChange={e => cambiarEquipo({ [k]: e.target.value })} className={campo} />
                  </div>
                ))}
                <p className="col-span-2 sm:col-span-3 text-[11px] text-gray-500 -mt-1">La placa es el N° interno. Si dejas el nemónico vacío va “{nemonicoPorDefecto(equipo.sigla || 'CAEX', equipo.interno) || 'RJI + sigla + número'}”.</p>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {formato === 'instalacion' && (
                <div>
                  <label className={claseEtiqueta} htmlFor="cpe-nombre">Nombre de equipo (SAR-HM)</label>
                  <input id="cpe-nombre" type="text" value={equipo.nombre} onChange={e => cambiarEquipo({ nombre: e.target.value })} placeholder="Ej: Sar Hm 120" className={campo} />
                </div>
              )}
              <div>
                <label className={claseEtiqueta} htmlFor="cpe-serial">Enclosure-serial</label>
                <input id="cpe-serial" type="text" value={equipo.serial} autoCapitalize="characters" onChange={e => cambiarEquipo({ serial: e.target.value })} placeholder="Ej: NS214962802" className={campo} />
              </div>
              <div>
                <label className={claseEtiqueta} htmlFor="cpe-imei">IMEI</label>
                <input id="cpe-imei" type="text" inputMode="numeric" value={equipo.imei} onChange={e => cambiarEquipo({ imei: e.target.value })} placeholder="Ej: 359074062936374" className={campo} />
              </div>
            </div>
            )}
            {formato === 'instalacion' && (verTipoEquipo ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                {(['tipo', 'marca', 'modelo'] as const).map(k => (
                  <div key={k}>
                    <label className={claseEtiqueta} htmlFor={`cpe-${k}`}>{k === 'tipo' ? 'Tipo de equipo' : k === 'marca' ? 'Marca' : 'Modelo'}</label>
                    <input id={`cpe-${k}`} type="text" value={equipo[k]} onChange={e => cambiarEquipo({ [k]: e.target.value })} placeholder={EQUIPO_DEFECTO[k]} className={campo} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-gray-600 mt-2 flex items-center gap-1.5 flex-wrap">
                {equipo.tipo} · {equipo.marca} · {equipo.modelo}
                <button type="button" onClick={() => setVerTipoEquipo(true)} className="inline-flex items-center gap-0.5 text-[#0E4660] font-bold underline"><PenLine size={11} /> Cambiar</button>
              </p>
            ))}
          </Panel>
        )}

        {esDesinst && (
          <Panel icono={<FileText size={18} className="panel__summary-icon" />} titulo={`${np()}. Textos del informe`} resumen={lineas(desinst.conclusiones).length ? 'Con conclusiones' : 'Faltan las conclusiones'}>
            <p className="text-[11px] text-gray-500 mb-3">La introducción y el alcance se escriben solos con el equipo y la ubicación. Una viñeta por línea.</p>
            <div className="space-y-3">
              {textoDesinst('pasosEnclosure', 'Desinstalación de soporte barandal enclosure', 3, 'Pasos y herramienta usada.')}
              {textoDesinst('pasosAntena', 'Desinstalación del soporte de antena', 3, 'Pasos y herramienta usada.')}
              {textoDesinst('observaciones', 'Observaciones', 2, 'Una viñeta por línea (vacío: no sale la sección).')}
              {textoDesinst('conclusiones', 'Conclusiones', 4, 'Un párrafo por línea.')}
            </div>
            <button type="button" onClick={() => setDesinst(TEXTOS_DESINSTALACION_DEFECTO)} className={`${btnSec} mt-3`}><RotateCcw size={13} /> Volver a los textos del formato</button>
          </Panel>
        )}

        {esFalla && (
          <Panel icono={<FileText size={18} className="panel__summary-icon" />} titulo={`${np()}. Textos del informe`} resumen={lineas(falla.conclusion).length ? 'Con conclusión' : 'Falta la conclusión'}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <div>
                <label className={claseEtiqueta} htmlFor="cpe-aviso">Notificado por</label>
                <input id="cpe-aviso" type="text" value={falla.notificadoPor} onChange={e => cambiarFalla({ notificadoPor: e.target.value })} placeholder="Ej: Jareb Garces encargado personal Komatsu" className={campo} />
              </div>
              <div>
                <label className={claseEtiqueta} htmlFor="cpe-sitio">Sitio LTE al que quedó conectado</label>
                <SelectConOtro id="cpe-sitio" value={falla.sitioLte} opciones={sitiosLte} onChange={v => cambiarFalla({ sitioLte: v })} className={campo}
                  textoOtro="Otro sitio…" textoVacio="Elige el sitio LTE…" placeholder="Ej: LTE_CMF_02-1" mayusculas
                  etiqueta={c => (cfg.ubicacionPorCarro[c] ? `${c} — ${cfg.ubicacionPorCarro[c]}` : c)} />
              </div>
            </div>
            <div className="flex gap-2 flex-wrap mb-3">
              <button type="button" onClick={usarEjemplo} className={btnSec}><Wand2 size={13} /> Completar con el ejemplo del formato</button>
              {otrasFallas.length > 0 && (
                <select value="" onChange={e => { if (e.target.value) copiarDe(e.target.value); }} aria-label="Copiar textos de otro reporte de falla"
                  className="border border-[#DCE1E6] rounded-md text-xs p-1.5 bg-white text-[#0E4660] font-bold">
                  <option value="">Copiar textos de otra falla…</option>
                  {otrasFallas.map(a => {
                    const d = a.datos as Partial<DatosCPE>;
                    return <option key={a.id} value={a.id}>{d.equipo?.interno || 'Sin equipo'} · {ddmmaaaa(a.fecha)}</option>;
                  })}
                </select>
              )}
            </div>
            <div className="space-y-3">
              {textoAuto('introduccion', '1. Introducción', 3)}
              {textoAuto('descripcionEquipo', '2. Descripción del equipo y soportes', 4, 'Una viñeta por línea (Etiqueta: texto). Agrega los antecedentes si aplican.')}
              {textoAuto('diagnosticoIntro', '3. Diagnóstico inicial', 3)}
              {textoLibre('diagnostico', 'Lo que se constató', 5, 'Un punto por línea (ej: "Ausencia de energía: …").', 'Ausencia de energía: El equipo SAR-HM se encontraba completamente apagado…')}
              <div>
                <p className="text-xs text-[#6B6B6B] font-bold mb-1">4. Procedimiento de reparación</p>
                <p className="text-[11px] text-gray-500 mb-1">Primera viñeta (fija): “{INTRO_PROCEDIMIENTO}”</p>
                {textoLibre('acciones', 'Acciones correctivas', 5, 'Una viñeta por línea.', 'Normalización de línea positiva: Instalación de un fusible de 5 A…')}
              </div>
              {textoAuto('resultados', '5. Resultados', 3)}
              {textoLibre('conclusion', '6. Conclusión', 4, 'Un párrafo por línea.', 'La falta de energización del equipo SAR-HM se debió a…')}
            </div>
          </Panel>
        )}

        {conPersonal && (
          <Panel icono={<Users size={18} className="panel__summary-icon" />} titulo={`${np()}. Personal`}
            resumen={`${personal.length} en turno · ${personal.filter(p => p.ejecutante).length} ejecutaron`}>
            <p className="text-xs text-gray-500 mb-2">Marca <strong>Ejecutó</strong> a quienes hicieron {esFalla ? 'la reparación' : 'la instalación'}{formato === 'instalacion' ? ' (salen en “Personal Ejecutante”)' : ''}.</p>
            <div className="space-y-1.5">
              {personal.map(p => (
                <div key={p.id} className="grid grid-cols-[1fr_auto_auto] sm:grid-cols-[1.3fr_1fr_auto_auto] gap-1.5 items-center">
                  <input type="text" value={p.nombre} list="cpe-personas" placeholder="Nombre" aria-label="Nombre"
                    onChange={e => cambiarPersona(p.id, { nombre: e.target.value })}
                    onBlur={e => { if (!p.cargo.trim()) { const c = cargoDe(e.target.value); if (c) cambiarPersona(p.id, { cargo: c }); } }} className={campo} />
                  <input type="text" value={p.cargo} placeholder="Cargo" aria-label="Cargo" onChange={e => cambiarPersona(p.id, { cargo: e.target.value })} className={`${campo} hidden sm:block`} />
                  <label className={`flex items-center gap-1 text-xs font-bold px-2 py-2 rounded-md border cursor-pointer select-none ${p.ejecutante ? 'bg-[#e6f4ea] border-[#b9dfb9] text-[#1e6b34]' : 'border-[#DCE1E6] text-gray-500'}`}>
                    <input type="checkbox" checked={p.ejecutante} onChange={e => cambiarPersona(p.id, { ejecutante: e.target.checked })} className="accent-[#1e8e3e]" /> Ejecutó
                  </label>
                  <button type="button" aria-label="Quitar persona" onClick={() => quitarPersona(p.id)} className="bg-red-50 text-red-700 px-2 py-2 rounded-md hover:bg-red-100"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
            <datalist id="cpe-personas">{nombresSugeridos.map(n => <option key={n} value={n} />)}</datalist>
            <div className="flex gap-2 flex-wrap mt-2">
              <button type="button" onClick={() => setPersonal(prev => [...prev, { id: uid(), nombre: '', cargo: '', ejecutante: true }])} className={btnSec}><Plus size={13} /> Agregar persona</button>
              <button type="button" onClick={() => setPersonal(personalDelTurno(fecha, division))} className={btnSec}><RefreshCw size={13} /> Cargar personal del Turno {letraDeFecha(fecha)}</button>
            </div>
          </Panel>
        )}

        {conFotos && (
          <Panel icono={<Camera size={18} className="panel__summary-icon" />} titulo={`${np()}. Fotos`} resumen={`${fotosListas}/${totalFotos}`}>
            <p className="text-xs text-gray-500 mb-3">Toca una casilla y toma la foto, elígela de la galería o pégala con Ctrl+V (pasa sola a la siguiente vacía). Las casillas sin foto no salen en el Word.</p>
            <div className="space-y-3">
              {secciones.map(s => {
                const listas = s.fotos.filter(f => f.photo).length;
                return (
                  <details key={s.id} open={s.activa} className={`rounded-lg border ${s.activa ? 'border-[#cfdbe3] bg-[#f7fafc]' : 'border-dashed border-[#DCE1E6] bg-white opacity-70'}`}>
                    <summary className="flex items-center gap-2 p-2.5 cursor-pointer list-none">
                      <ChevronDown size={15} className="text-gray-400 flex-none" />
                      <span className="font-bold text-sm text-[#0E4660] flex-1 min-w-0 truncate">{s.titulo}</span>
                      <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${listas === s.fotos.length && listas ? 'bg-[#e6f4ea] text-[#1e6b34]' : 'bg-gray-100 text-gray-500'}`}>{listas}/{s.fotos.length}</span>
                      <label className="flex items-center gap-1 text-[11px] font-bold text-gray-600" onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={s.activa} onChange={e => cambiarSeccion(s.id, x => ({ ...x, activa: e.target.checked }))} /> Incluir
                      </label>
                    </summary>
                    {s.activa && (
                      <div className="px-2.5 pb-2.5 space-y-2">
                        {!s.mostrarTitulo && <p className="text-[11px] text-gray-500">Va dentro de “Registro fotográfico del equipo minero.”, sin título propio (como en el original).</p>}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {s.fotos.map(f => fotoCasilla(s, f))}
                        </div>
                        <button type="button" onClick={() => cambiarSeccion(s.id, x => ({ ...x, fotos: [...x.fotos, casillaNueva(x.clave === 'documentacion' ? 'doc' : x.clave === 'validacion' ? 'consola' : x.clave === 'alcance' ? 'libre' : 'par')] }))} className={btnSec}>
                          <Plus size={13} /> Agregar foto
                        </button>
                      </div>
                    )}
                  </details>
                );
              })}
            </div>
          </Panel>
        )}

        {conPersonal && (
          <Panel icono={<Clock size={18} className="panel__summary-icon" />} titulo={`${np()}. Bitácora`} resumen={filasBitacora.map(f => `${f.inicio}–${f.termino}`).join(' · ')}>
            <div className="space-y-3">
              {filasBitacora.map((f, i) => (
                <div key={f.id} className="rounded-lg border border-[#DCE1E6] bg-white p-2.5 space-y-2">
                  <div className="flex items-end gap-2 flex-wrap">
                    <div>
                      <label className={claseEtiqueta} htmlFor={`cpe-ini-${f.id}`}>Inicio</label>
                      <input id={`cpe-ini-${f.id}`} type="time" value={f.inicio} onChange={e => cambiarFila(f.id, { inicio: e.target.value })} className={`${campo} w-[110px]`} />
                    </div>
                    <div>
                      <label className={claseEtiqueta} htmlFor={`cpe-fin-${f.id}`}>Término</label>
                      <input id={`cpe-fin-${f.id}`} type="time" value={f.termino} onChange={e => cambiarFila(f.id, { termino: e.target.value })} className={`${campo} w-[110px]`} />
                    </div>
                    <div className="flex-1 min-w-[160px]">
                      <label className={claseEtiqueta} htmlFor={`cpe-per-${f.id}`}>Personal</label>
                      <select id={`cpe-per-${f.id}`} value={f.modoPersonal} onChange={e => cambiarFila(f.id, { modoPersonal: e.target.value as FilaBitacora['modoPersonal'] })} className={campo}>
                        <option value="turno">Todo el personal</option>
                        <option value="ejecutantes">Solo quienes ejecutaron</option>
                        <option value="manual">Escribir nombres</option>
                      </select>
                    </div>
                    <button type="button" aria-label={`Quitar fila ${i + 1} de la bitácora`} onClick={() => setBitacora(prev => (prev ?? filasBitacora).filter(x => x.id !== f.id))}
                      className="bg-red-50 text-red-700 px-2 py-2 rounded-md hover:bg-red-100"><Trash2 size={14} /></button>
                  </div>
                  <div>
                    <label className={claseEtiqueta} htmlFor={`cpe-act-${f.id}`}>Actividades (una por línea)</label>
                    <textarea id={`cpe-act-${f.id}`} rows={Math.max(3, f.actividades.length)} value={f.actividades.join('\n')}
                      onChange={e => cambiarFila(f.id, { actividades: e.target.value.split('\n') })} className={campo} />
                  </div>
                  {f.modoPersonal === 'manual' && (
                    <textarea rows={3} value={f.personalManual} onChange={e => cambiarFila(f.id, { personalManual: e.target.value })} placeholder="Un nombre por línea" aria-label="Personal de la fila" className={campo} />
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2 flex-wrap mt-2">
              <button type="button" onClick={() => setBitacora(prev => [...(prev ?? filasBitacora), { id: uid(), inicio: '', termino: '', actividades: [''], modoPersonal: 'ejecutantes', personalManual: '' }])} className={btnSec}><Plus size={13} /> Agregar fila</button>
              {bitacora && <button type="button" onClick={() => setBitacora(null)} className={btnSec}><RotateCcw size={13} /> Volver a la bitácora por defecto</button>}
            </div>
          </Panel>
        )}

        <Panel icono={<PenLine size={18} className="panel__summary-icon" />} titulo={`${np()}. ${formato === 'preinstalacion' ? 'Aprobación' : 'Revisión y aprobación'}`} abierto={false}
          resumen={[...revisados.map(r => sinPunto(r.nombre)), sinPunto(aprobado.nombre)].filter(Boolean).join(' · ')}>
          <p className="text-xs text-gray-500 mb-2">Como en el informe de referencia. Cámbialos solo si otra persona revisa o aprueba.</p>
          <p className={claseEtiqueta}>Revisado por</p>
          <div className="space-y-1.5">
            {revisados.map((r, i) => firmante(r, nuevo => setRevisados(prev => prev.map((x, j) => (j === i ? nuevo : x))), `Revisor ${i + 1}`,
              revisados.length > 1 ? () => setRevisados(prev => prev.filter((_, j) => j !== i)) : undefined))}
          </div>
          {revisados.length < (formato === 'preinstalacion' ? 2 : 3) && (
            <button type="button" onClick={() => setRevisados(prev => [...prev, { nombre: '', cargo: '' }])} className={`${btnSec} mt-2`}><Plus size={13} /> Agregar revisor</button>
          )}
          <p className={`${claseEtiqueta} mt-3`}>Aprobado por</p>
          {firmante(aprobado, setAprobado, 'Aprobado por')}
        </Panel>

        </fieldset>

        <div className="action-zone">
          <button type="button" onClick={() => void generar()} disabled={generando}
            className="btn-primary-field w-full text-white py-3.5 px-6 font-bold text-base rounded-md disabled:!bg-[#9fb3bd] disabled:cursor-not-allowed flex items-center justify-center gap-2">
            {generando ? <><Loader2 size={18} className="animate-spin" /> Generando informe…</> : conFotos ? `Generar Word (${fotosListas} fotos)` : 'Generar Word'}
          </button>
        </div>
        <div className="h-24" aria-hidden="true" />
      </main>

      <BotonAccionesInforme
        fotos={conFotos ? contarFotosGenerico(datos) : null}
        onExportar={() => void generar()}
        exportando={generando}
        finalizado={Boolean(finalizadoEn) || fotosCompletas}
        finalizadoAMano={Boolean(finalizadoEn)}
        enNube={Boolean(guardadoEn)}
        onAlternarFinalizado={() => void alternarFinalizado()}
        soloLectura={soloLectura}
      />

      {toast && (
        <div role="status" className={`toast-anim fixed bottom-5 left-1/2 -translate-x-1/2 ${toast.error ? 'bg-red-800' : 'bg-[#0E4660]'} text-white py-3 px-5 rounded-lg text-sm shadow-lg z-50 max-w-[92vw]`}>{toast.text}</div>
      )}
      {fotoAmpliada && <VisorFoto {...fotoAmpliada} onClose={() => setFotoAmpliada(null)} />}
      {escanear && (
        <EscanerDocumento onCancelar={() => setEscanear(null)}
          onUsar={doc => { cambiarFoto(escanear.seccion, escanear.foto, { photo: doc }); setEscanear(null); }} />
      )}
    </div>
  );
}
