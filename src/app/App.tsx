// Armado de la app: elige la pantalla según la ruta y mantiene las listas compartidas de borradores.
import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate, useNavigationType } from 'react-router';

import { Loader2 } from 'lucide-react';
import './App.css';

import Dashboard from '../pantallas/Dashboard';
import Borradores from '../pantallas/Borradores';

import { useSesion } from '../auth/sesion';
import { MOTIVO_CPE, MOTIVO_FECHA, MOTIVO_SOLO_LECTURA, editaInformesAnteriores, esEncargadoCPE, puedeEditarCPE, puedeEditarDiario } from '../datos/permisosInforme';
import { borrandose, cerrarDeshacer, registrarDeshacer, sinBorrandose } from '../lib/deshacer';
import { leerRuta, rutaDe, esTipoBorradores, esPestanaAdmin, NOMBRE_PANTALLA, type Vista, type TipoBorradores } from './rutas';
import { fijarPantallaTitulo } from './titulo';
import { usePresencia } from '../lib/presencia';

import { type BorradorEntry, contarFotos, fetchBorradores, subscribeBorradores, deleteBorrador, deleteBorradores, esSemillaSinEditar, estadoBorrador, informeDelTurno, unoPorTurno, upsertBorrador } from '../datos/borradoresDiario';
import { esPreventiva } from '../informes/preventiva/modelo';
import { FORMATOS_CPE, type FormatoCPE } from '../informes/cpe/modelo';
import { type BorradorOtroEntry, fetchBorradoresOtros, subscribeBorradoresOtros, deleteBorradorOtro, upsertBorradorOtro } from '../datos/borradoresOtros';
import type { DocumentoArchivo } from '../datos/archivoDocumentos';
import { formatFechaLarga, hoyLocalISO } from '../datos/fechas';
import { configDivision } from '../datos/divisiones';
import { cargarCarros, suscribirCarros } from '../datos/carrosMapa';
import { cargarAjustes, suscribirAjustes } from '../datos/ajustes';
import type { ResultadoImportacion } from '../importar';
import type { DescripcionImportacion } from '../componentes/ImportadorWord';
import { DIAS_CHECKLIST, duenoDelChecklist, fechasChecklist, idChecklistDeCuenta } from '../informes/checklist/catalogo';

import { fechaDelTurno, semanaDeFecha, letraDeFecha, turnosDeDivision } from '../datos/turnos';

import { crearBorradorAutomatico, heredadoDelTurno, idBorradorDelDia, seguirPersonalDeLosInformes } from '../informes/diario/constantes';
import { marcarSinTurno } from '../datos/finalizarInforme';
import { useInformeDiario } from '../informes/diario/useInformeDiario';
import InformeDiario from '../informes/diario/InformeDiario';
import BotonSubir from '../componentes/BotonSubir';

// Pantallas que no se usan al abrir la app: se descargan recién cuando se entra a ellas.
import ErrorPantalla from '../componentes/ErrorPantalla';
const InformeCierre = lazy(() => import('../informes/InformeCierre'));
const PresentacionTurno = lazy(() => import('../informes/presentacion/PresentacionTurno'));
const InformeMantenimiento = lazy(() => import('../informes/InformeMantenimiento'));
const InformePreventiva = lazy(() => import('../informes/preventiva/InformePreventiva'));
const InformeCPE = lazy(() => import('../informes/cpe/InformeCPE'));
const MapaSitios = lazy(() => import('../pantallas/MapaSitios'));
const InformeFallaCarro = lazy(() => import('../informes/InformeFallaCarro'));
const ImpresionRapida = lazy(() => import('../pantallas/ImpresionRapida'));
const ReportabilidadGG = lazy(() => import('../pantallas/ReportabilidadGG'));
const TablaMantenimientoGG = lazy(() => import('../pantallas/TablaMantenimientoGG'));
const MedicionBaterias = lazy(() => import('../pantallas/MedicionBaterias'));
const ArchivoDocumentos = lazy(() => import('../pantallas/ArchivoDocumentos'));
const ChecklistCamioneta = lazy(() => import('../informes/checklist/ChecklistCamioneta'));
const PanelAdmin = lazy(() => import('../admin/PanelAdmin'));
const ImportadorWord = lazy(() => import('../componentes/ImportadorWord'));
const Perfil = lazy(() => import('../pantallas/Perfil'));

const CargandoPantalla = ({ children }: { children: ReactNode }) => (
  <ErrorPantalla>
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="animate-spin" size={18} /> Cargando…
      </div>
    }>
      {children}
    </Suspense>
  </ErrorPantalla>
);

function AppContenido() {
  // Navegación del panel: menú principal, generador diario, borradores guardados e informe de cierre semanal.
  // La pantalla actual sale de la URL (ver src/rutas.ts): así funcionan "Atrás", recargar y los enlaces directos.
  const location = useLocation();

  const navigate = useNavigate();

  const ruta = useMemo(() => leerRuta(location.pathname), [location.pathname]);

  const view = ruta.vista;
  // Presencia: el Panel de administración ve quién está conectado y en qué pantalla.
  usePresencia(view ? NOMBRE_PANTALLA[view] : 'Panel principal');
  useEffect(() => { fijarPantallaTitulo(view ? NOMBRE_PANTALLA[view] : 'Panel principal'); }, [view]);

  const vistaActualRef = useRef(view);

  useEffect(() => { vistaActualRef.current = view; }, [view]);
  // Al cambiar de pantalla, lo borrado en la anterior ya no se puede deshacer (los borrados en la nube pendientes se completan).
  useEffect(() => () => cerrarDeshacer(), [view, ruta.param]);

  const { esAdmin, division, perfil } = useSesion();
  // Carros (nombre y coordenadas) desde la base de datos: al cambiar, la app se vuelve a pintar con los nuevos
  // datos en el mapa y en todos los informes que listan carros.
  const [, setVersionCarros] = useState(0);
  useEffect(() => suscribirCarros(() => setVersionCarros(v => v + 1)), []);
  useEffect(() => suscribirAjustes(() => setVersionCarros(v => v + 1)), []);
  useEffect(() => { void cargarCarros(division).catch(() => { /* sin señal: se usan los carros de la app */ }); }, [division]);
  useEffect(() => { void cargarAjustes(division).catch(() => { /* sin señal: se usan las listas de fábrica */ }); }, [division]);

  // Pestaña (Día / Noche) que muestra la lista de Borradores; al volver desde un informe se deja la del turno de ese informe.
  const [borradoresTab, setBorradoresTab] = useState<'dia' | 'noche'>('dia');

  // Tipo de informe que muestra la pantalla de Borradores (Diario / Mantenimiento / Falla).
  const borradoresTipoTab: TipoBorradores = view === 'borradores' && esTipoBorradores(ruta.param) ? ruta.param : 'diario';

  const [borradores, setBorradores] = useState<BorradorEntry[]>([]);

  const borradoresRef = useRef<BorradorEntry[]>([]);

  useEffect(() => { borradoresRef.current = borradores; }, [borradores]);

  // Estado y lógica del Informe Diario (ver src/informes/diario/useInformeDiario.tsx).
  // Supervisor, jefe de turno y administración modifican cualquier informe; el resto, solo los del turno en curso.
  const editaAnteriores = editaInformesAnteriores(perfil, esAdmin, division);
  const diario = useInformeDiario({ view, setBorradores, borradoresRef, division, borradores, editaAnteriores });
  const { turno, currentDraftId, setCurrentDraftId, flushSyncRef, generarDocumento, showToast, startNewReport, cargarBorrador } = diario;

  /** Cambia de pantalla. Si se sale del Informe Diario, primero guarda lo pendiente. */
  const setView = useCallback((destino: Vista, param?: string | null) => {
    if (vistaActualRef.current === 'diario' && destino !== 'diario') flushSyncRef.current?.();
    // Ir a la pantalla en la que ya se está no agrega otra entrada al historial: así el botón Atrás del
    // navegador o del teléfono nunca se "queda pegado" en la misma pantalla.
    const destinoRuta = rutaDe(destino, param);
    navigate(destinoRuta, { replace: destinoRuta === window.location.pathname });
  }, [navigate, flushSyncRef]);

  // Historial propio de la app (rutas en orden). El del navegador puede traer páginas de antes de abrir la app
  // o la misma pantalla repetida: con esto "Volver" nunca sale de la app ni se queda en la misma pantalla.
  const pilaRef = useRef<string[]>([]);
  const tipoNavegacion = useNavigationType();
  useEffect(() => {
    const pila = pilaRef.current;
    const ruta = location.pathname;
    if (tipoNavegacion === 'PUSH') pila.push(ruta);
    else if (tipoNavegacion === 'REPLACE') { if (pila.length) pila[pila.length - 1] = ruta; else pila.push(ruta); }
    else {
      const i = pila.lastIndexOf(ruta);
      if (i >= 0) pila.length = i + 1; else pilaRef.current = [ruta];
    }
  }, [location.key, location.pathname, tipoNavegacion]);

  /**
   * Botones "Volver": regresan a la pantalla anterior, como el botón Atrás del teléfono. Si se entró directo
   * a esta pantalla (enlace, recarga o app recién abierta), no hay pantalla anterior y va a la de respaldo.
   */
  const volver = useCallback((respaldo: Vista = 'dashboard', param?: string | null, soloAlRespaldo = false) => {
    // Pantallas recorridas en esta sesión de la app (sin repetir la actual): se vuelve a la última distinta.
    // Con soloAlRespaldo (Borradores → menú) se vuelve atrás solo si esa pantalla es el respaldo; si no, se va a él.
    const pila = pilaRef.current;
    const actual = pila[pila.length - 1];
    let pasos = 1;
    while (pila.length - 1 - pasos >= 0 && pila[pila.length - 1 - pasos] === actual) pasos += 1;
    const anterior = pila[pila.length - 1 - pasos];
    if (vistaActualRef.current === 'diario') flushSyncRef.current?.();
    if (anterior !== undefined && (!soloAlRespaldo || anterior === rutaDe(respaldo, param))) navigate(-pasos);
    else setView(respaldo, param);
  }, [navigate, flushSyncRef, setView]);

  // Botones flotantes (Mi perfil) piden ir a una pantalla sin recibir setView por props.
  useEffect(() => {
    const irA = (e: Event) => { const destino = (e as CustomEvent<Vista>).detail; if (destino) setView(destino); };
    window.addEventListener('psinet:ir', irA);
    return () => window.removeEventListener('psinet:ir', irA);
  }, [setView]);

  const [descargandoId, setDescargandoId] = useState<string | null>(null);

  // Borradores de Mantenimiento e Informe de Falla: mismo esquema de sincronización en la nube que Informe Diario.
  const [borradoresMantenimiento, setBorradoresMantenimiento] = useState<BorradorOtroEntry[]>([]);

  const [borradoresFalla, setBorradoresFalla] = useState<BorradorOtroEntry[]>([]);
  const [checklistsCamioneta, setChecklistsCamioneta] = useState<BorradorOtroEntry[]>([]);

  // Borrador puntual que se debe abrir al entrar a Mantenimiento/Falla (desde "Continuar" o desde Borradores). null = informe nuevo.
  const [mantenimientoAAbrir, setMantenimientoAAbrir] = useState<BorradorOtroEntry | null>(null);

  const [fallaAAbrir, setFallaAAbrir] = useState<BorradorOtroEntry | null>(null);

  // Cambia en cada "Nuevo informe" para forzar a Mantenimiento/Falla a remontarse con estado en blanco.
  const [mantenimientoInstancia, setMantenimientoInstancia] = useState(0);

  const [fallaInstancia, setFallaInstancia] = useState(0);

  // Informes CPE (pre-instalación, instalación y falla de CPE): una sola lista, el formato va en sus datos.
  const [borradoresCPE, setBorradoresCPE] = useState<BorradorOtroEntry[]>([]);
  const [cpeCargados, setCpeCargados] = useState(false);
  const [cpeAAbrir, setCpeAAbrir] = useState<BorradorOtroEntry | null>(null);
  const [cpeInstancia, setCpeInstancia] = useState(0);

  // Carga los borradores compartidos desde la nube y se suscribe a cambios de otros dispositivos.
  // Si otro equipo guardó el Informe Diario que está abierto aquí, sus fotos se suman al formulario.
  const recibirListaRemotaRef = useRef(diario.recibirListaRemota);
  // true cuando ya llegó la lista de informes guardados (de la nube, o la copia del equipo sin señal).
  const [listaCargada, setListaCargada] = useState(false);
  useEffect(() => { recibirListaRemotaRef.current = diario.recibirListaRemota; });
  useEffect(() => {
    const aplicar = (lista: BorradorEntry[]) => { setBorradores(sinBorrandose(lista)); setListaCargada(true); recibirListaRemotaRef.current(lista); };
    void fetchBorradores(division).then(aplicar);
    return subscribeBorradores(division, aplicar);
  }, [division]);

  useEffect(() => {
    const aplicar = (lista: BorradorOtroEntry[]) => setBorradoresMantenimiento(sinBorrandose(lista));
    void fetchBorradoresOtros('mantenimiento', division).then(aplicar);
    return subscribeBorradoresOtros('mantenimiento', division, aplicar);
  }, [division]);

  useEffect(() => {
    const aplicar = (lista: BorradorOtroEntry[]) => setBorradoresFalla(sinBorrandose(lista));
    void fetchBorradoresOtros('falla', division).then(aplicar);
    return subscribeBorradoresOtros('falla', division, aplicar);
  }, [division]);

  useEffect(() => {
    const aplicar = (lista: BorradorOtroEntry[]) => { setBorradoresCPE(sinBorrandose(lista)); setCpeCargados(true); };
    void fetchBorradoresOtros('cpe', division).then(aplicar);
    return subscribeBorradoresOtros('cpe', division, aplicar);
  }, [division]);

  useEffect(() => {
    return subscribeBorradoresOtros('checklist_camioneta', division, setChecklistsCamioneta);
  }, [division]);
  // Al volver al panel principal se vuelve a leer, para mostrar al tiro el estado del checklist de hoy.
  const enPanel = view === 'dashboard';
  useEffect(() => {
    if (enPanel) void fetchBorradoresOtros('checklist_camioneta', division).then(setChecklistsCamioneta);
  }, [division, enPanel]);

  // Navegación: Mantenimiento / Falla — "Nuevo informe" o "Continuar" un borrador guardado.
  const goToNuevoMantenimiento = () => {
    setMantenimientoAAbrir(null);
    setMantenimientoInstancia(n => n + 1);
    setView('mantenimiento');
  };

  // La Mantención preventiva de sitio se guarda en la misma lista (tipo mantenimiento, clase "preventiva").
  const goToNuevaPreventiva = () => {
    setMantenimientoAAbrir(null);
    setMantenimientoInstancia(n => n + 1);
    setView('preventiva');
  };

  const goToAbrirMantenimiento = (entry: BorradorOtroEntry) => {
    if (esPreventiva(entry.datos)) {
      setMantenimientoAAbrir(entry);
      setMantenimientoInstancia(n => n + 1);
      setView('preventiva', entry.id);
      return;
    }
    setMantenimientoAAbrir(entry);
    setMantenimientoInstancia(n => n + 1);
    setView('mantenimiento', entry.id);
  };

  const goToNuevaFalla = () => {
    setFallaAAbrir(null);
    setFallaInstancia(n => n + 1);
    setView('falla-carro');
  };

  const goToAbrirFalla = (entry: BorradorOtroEntry) => {
    setFallaAAbrir(entry);
    setFallaInstancia(n => n + 1);
    setView('falla-carro', entry.id);
  };

  // Informes CPE: /cpe/<formato> abre uno nuevo; /cpe/<id> continúa un borrador.
  const goToNuevoCPE = (formato: FormatoCPE) => {
    if (!esEncargadoCPE(perfil, esAdmin, division)) { showToast(MOTIVO_CPE, true); return; }
    setCpeAAbrir(null);
    setCpeInstancia(n => n + 1);
    setView('cpe', formato);
  };

  const goToAbrirCPE = (entry: BorradorOtroEntry) => {
    setCpeAAbrir(entry);
    setCpeInstancia(n => n + 1);
    setView('cpe', entry.id);
  };

  // Borrador indicado en la URL (/mantenimiento/:id, /falla/:id). Si se entró por enlace directo o se
  // recargó la página, se busca en la lista apenas llega de la nube.
  const borradorOtroDeRuta = (lista: BorradorOtroEntry[], abierto: BorradorOtroEntry | null) => {
    if (!ruta.param) return null;
    if (abierto?.id === ruta.param) return abierto;
    return lista.find(b => b.id === ruta.param) ?? null;
  };

  const mantenimientoDeRuta = view === 'mantenimiento' || view === 'preventiva' ? borradorOtroDeRuta(borradoresMantenimiento, mantenimientoAAbrir) : null;

  const fallaDeRuta = view === 'falla-carro' ? borradorOtroDeRuta(borradoresFalla, fallaAAbrir) : null;

  const formatoCPENuevo = view === 'cpe' && FORMATOS_CPE.includes(ruta.param as FormatoCPE) ? (ruta.param as FormatoCPE) : null;
  const cpeDeRuta = view === 'cpe' && !formatoCPENuevo ? borradorOtroDeRuta(borradoresCPE, cpeAAbrir) : null;

  // Se quita de la lista al tiro, pero el borrado en la nube espera unos segundos: así se puede deshacer.
  const handleDeleteBorradorOtro = (id: string) => {
    const mant = borradoresMantenimiento.find(b => b.id === id);
    const falla = borradoresFalla.find(b => b.id === id);
    const cpe = borradoresCPE.find(b => b.id === id);
    if (cpe && !puedeEditarCPE(cpe, esEncargadoCPE(perfil, esAdmin, division), esAdmin)) { showToast(MOTIVO_CPE, true); return; }
    borrandose.add(id);
    setBorradoresMantenimiento(prev => prev.filter(b => b.id !== id));
    setBorradoresFalla(prev => prev.filter(b => b.id !== id));
    setBorradoresCPE(prev => prev.filter(b => b.id !== id));
    const reponer = (lista: BorradorOtroEntry[], entry: BorradorOtroEntry | undefined) =>
      entry && !lista.some(b => b.id === entry.id) ? [entry, ...lista].sort((a, b) => b.savedAt.localeCompare(a.savedAt)) : lista;
    registrarDeshacer(
      `Se eliminó el borrador${(mant ?? falla ?? cpe)?.titulo ? ` «${(mant ?? falla ?? cpe)?.titulo}»` : ''}`,
      () => {
        borrandose.delete(id);
        setBorradoresMantenimiento(prev => reponer(prev, mant));
        setBorradoresFalla(prev => reponer(prev, falla));
        setBorradoresCPE(prev => reponer(prev, cpe));
      },
      () => {
        deleteBorradorOtro(id)
          .catch(error => {
            console.error("No se pudo eliminar el borrador en la nube:", error);
            showToast("No se pudo eliminar el borrador en la nube.", true);
          })
          .finally(() => borrandose.delete(id));
      },
    );
  };

  // Limpieza única: una versión anterior guardó en Supabase borradores vacíos por cada día del turno.
  // Ahora esos días se muestran como pendientes sin ocupar la base de datos, así que se eliminan los vacíos sin editar.
  useEffect(() => {
    fetchBorradores(division)
      .then(lista => {
        const sobrantes = lista.filter(esSemillaSinEditar).map(b => b.id);
        if (!sobrantes.length) return undefined;
        return deleteBorradores(sobrantes).then(() => fetchBorradores(division).then(setBorradores));
      })
      .catch(error => console.error("No se pudieron limpiar los borradores vacíos:", error));
  }, [division]);

  // Lista que ve el usuario: lo guardado en Supabase + los 7 días del turno que toca hoy (Día y Noche; Andina solo Día) que aún no tienen fotos.
  const hoy = hoyLocalISO();
  // Entre las 00:00 y las 08:00 la noche en curso es la que empezó ayer (puede ser de la semana de turno anterior).
  const nocheEnCurso = fechaDelTurno('noche');

  // La lista de personal de este equipo sigue al último informe de cada turno (impresión, preventiva, etc.).
  useEffect(() => { seguirPersonalDeLosInformes(borradores, division); }, [borradores, division]);

  const borradoresVisibles = useMemo(() => {
    const semana = semanaDeFecha(hoy);
    const guardados = borradores.filter(b => !esSemillaSinEditar(b));
    const existentes = new Set(guardados.map(b => `${b.fecha}|${b.letraTurno}|${b.turno}`));
    const virtuales: BorradorEntry[] = [];
    const agregarVirtual = (fecha: string, letra: 'A' | 'B', turno: 'dia' | 'noche') => {
      if (existentes.has(`${fecha}|${letra}|${turno}`)) return;
      // Personal, supervisor y actividades del último informe realizado de ese turno: el día siguiente sale igual.
      // El id no puede ser el de un informe al que se le cambió la fecha (abrir el día pendiente lo pisaría).
      const virtual = crearBorradorAutomatico(fecha, letra, turno, division, heredadoDelTurno(guardados, fecha, letra, turno));
      virtuales.push({ ...virtual, id: idBorradorDelDia(guardados, fecha, letra, turno, division) });
    };
    semana.dias.forEach(fecha => turnosDeDivision(division).forEach(turno => agregarVirtual(fecha, semana.letra, turno)));
    // Miércoles de madrugada: la última noche de la semana anterior sigue en curso.
    if (turnosDeDivision(division).includes('noche') && nocheEnCurso < semana.inicio) agregarVirtual(nocheEnCurso, letraDeFecha(nocheEnCurso), 'noche');
    return [...guardados, ...virtuales];
  }, [borradores, hoy, nocheEnCurso, division]);

  // Informes de hoy (Día y Noche) del turno de trabajo (A o B) que corresponde; sirven para "Continuar" en el Panel.
  // No se asume Día o Noche según la hora: cada persona elige con cuál trabajar. El de Noche, de madrugada, es el de
  // la noche que empezó ayer.
  // Si hay varios del mismo turno, vale el más completo (finalizado primero); los demás quedan como copias aparte.
  const informesHoy = useMemo(() => {
    return turnosDeDivision(division)
      .map(t => {
        const fechaT = t === 'noche' ? nocheEnCurso : hoy;
        const delTurno = borradoresVisibles.filter(b => b.fecha === fechaT && b.letraTurno === letraDeFecha(fechaT) && b.turno === t);
        return informeDelTurno(delTurno, fechaT, t);
      })
      .filter((b): b is BorradorEntry => Boolean(b));
  }, [borradoresVisibles, hoy, nocheEnCurso, division]);

  // Informes de esta semana de turno que ya les toca (hasta hoy, Día y Noche) y todavía no están finalizados (aviso del Panel).
  const informesPorCompletar = useMemo(() => {
    const semana = semanaDeFecha(hoy);
    return unoPorTurno(borradoresVisibles).filter(b => {
      const yaLeToca = b.fecha <= hoy;
      // Un turno noche no realizado ya no está pendiente.
      return b.fecha >= semana.inicio && yaLeToca && !b.sinTurno && estadoBorrador(b) !== 'finalizado';
    }).length;
  }, [borradoresVisibles, hoy]);

  // Turno noche de hoy que no se realizará: queda marcado con su motivo (sin fotos, sin pendiente).
  const marcarNocheNoRealizada = async (motivo: string) => {
    const fecha = fechaDelTurno('noche');
    const letra = letraDeFecha(fecha);
    const entry = crearBorradorAutomatico(fecha, letra, 'noche', division, heredadoDelTurno(borradores, fecha, letra, 'noche'));
    const saved = await upsertBorrador({ ...entry, id: idBorradorDelDia(borradores, fecha, letra, 'noche', division), savedAt: new Date().toISOString() });
    await marcarSinTurno(saved.id, true, motivo);
    setBorradores(prev => [...prev.filter(b => b.id !== saved.id), { ...saved, sinTurno: true, sinTurnoMotivo: motivo }]);
  };

  // Switch de Borradores: marca o desmarca TODOS los turnos noche de la semana de turno actual.
  // No se puede marcar si algún turno noche de esa semana ya tiene fotos (un informe con trabajo hecho no se bloquea).
  const marcarSemanaNoche = async (valor: boolean, motivo: string | null) => {
    const semanaActual = semanaDeFecha(hoy);
    const existentes = borradores.filter(b => b.turno === 'noche' && b.fecha >= semanaActual.inicio && b.fecha <= semanaActual.fin);
    if (valor && existentes.some(b => !esSemillaSinEditar(b) && contarFotos(b).llenas > 0)) {
      throw new Error('Hay informes de noche de esta semana con fotos: no se pueden bloquear.');
    }
    const cambios: BorradorEntry[] = [];
    for (const fecha of semanaActual.dias) {
      const actual = existentes.find(b => b.fecha === fecha);
      if (valor) {
        const letra = letraDeFecha(fecha);
        const base = actual ?? {
          ...crearBorradorAutomatico(fecha, letra, 'noche', division, heredadoDelTurno(borradores, fecha, letra, 'noche')),
          id: idBorradorDelDia(borradores, fecha, letra, 'noche', division),
        };
        const saved = await upsertBorrador({ ...base, savedAt: new Date().toISOString() });
        await marcarSinTurno(saved.id, true, motivo);
        cambios.push({ ...saved, sinTurno: true, sinTurnoMotivo: motivo });
      } else if (actual) {
        await marcarSinTurno(actual.id, false, null);
        cambios.push({ ...actual, sinTurno: false, sinTurnoMotivo: null });
      }
    }
    setBorradores(prev => [...prev.filter(b => !cambios.some(c => c.id === b.id)), ...cambios]);
  };

  // Al salir del Informe Diario (con un botón o con "Atrás" del navegador/teléfono) se guarda al
  // instante lo pendiente, antes de que la pantalla cambie.
  useEffect(() => {
    const onPopState = () => { if (vistaActualRef.current === 'diario') flushSyncRef.current?.(); };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [flushSyncRef]);

  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  // Enlace directo o recarga en /informe-diario/:id: abre ese informe apenas llega la lista de borradores.
  const rutaDiarioAplicadaRef = useRef<string | null>(null);

  // Navegación: abre un borrador existente (de otro día) para revisarlo o continuarlo.
  const openBorradorEntry = (entrySeleccionada: BorradorEntry, navegar = true) => {
    // Recién abierta la app todavía no llega la lista de la nube: un informe de hoy aparece "vacío"
    // (sin fotos) aunque ya esté guardado. Se espera la lista para abrir el guardado, no el vacío.
    if (!listaCargada && esSemillaSinEditar(entrySeleccionada)) {
      rutaDiarioAplicadaRef.current = null;
      if (navegar) setView('diario', entrySeleccionada.id);
      return;
    }
    rutaDiarioAplicadaRef.current = entrySeleccionada.id;
    cargarBorrador(entrySeleccionada);
    if (navegar) setView('diario', entrySeleccionada.id);
  };

  // El buscador de la barra superior abre un informe diario guardado.
  useEffect(() => {
    const abrir = (e: Event) => { const entry = (e as CustomEvent<BorradorEntry>).detail; if (entry) openBorradorEntry(entry); };
    window.addEventListener('psinet:abrir-diario', abrir);
    return () => window.removeEventListener('psinet:abrir-diario', abrir);
  });

  useEffect(() => {
    if (view !== 'diario' || !ruta.param || ruta.param === currentDraftId || !listaCargada) return;
    if (rutaDiarioAplicadaRef.current === ruta.param) return;
    const entry = borradoresVisibles.find(b => b.id === ruta.param);
    if (!entry) return;
    rutaDiarioAplicadaRef.current = entry.id;
    // El formulario del Informe Diario vive en el estado de App: cargarlo desde la URL es sincronizar
    // con algo externo (la lista que llega de la nube), por eso se hace en un efecto.
    openBorradorEntry(entry, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, ruta.param, borradoresVisibles, listaCargada]);

  // Navegación: entra a "Generar Informe Diario" comenzando desde cero, con un nuevo borrador.
  const goToNewInforme = (turnoElegido?: 'dia' | 'noche') => {
    startNewReport(turnoElegido);
    const nuevoId = crypto.randomUUID();
    rutaDiarioAplicadaRef.current = nuevoId;
    setCurrentDraftId(nuevoId);
    setView('diario', nuevoId);
  };

  // Volver desde el Informe Diario: guarda lo pendiente y regresa a la lista de Borradores.
  const volverABorradores = () => {
    setBorradoresTab(turno);
    volver('borradores', 'diario');
  };

  // Se quita de la lista al tiro, pero el borrado en la nube espera unos segundos: así se puede deshacer.
  const handleDeleteBorrador = (id: string) => {
    const borrado = borradores.find(b => b.id === id);
    if (borrado && !puedeEditarDiario(borrado, editaAnteriores)) { showToast(MOTIVO_SOLO_LECTURA, true); return; }
    borrandose.add(id);
    setBorradores(prev => prev.filter(b => b.id !== id));
    registrarDeshacer(
      borrado ? `Se eliminó el informe del ${borrado.fecha.split('-').reverse().join('/')} (${borrado.turno === 'dia' ? 'Día' : 'Noche'})` : 'Se eliminó el informe',
      () => {
        borrandose.delete(id);
        if (borrado) setBorradores(prev => prev.some(b => b.id === id) ? prev : [...prev, borrado].sort((a, b) => a.fecha.localeCompare(b.fecha)));
      },
      () => {
        deleteBorrador(id)
          .catch(error => {
            console.error("No se pudo eliminar el borrador en la nube:", error);
            showToast("No se pudo eliminar el borrador en la nube.", true);
          })
          .finally(() => borrandose.delete(id));
      },
    );
  };

  // Descarga el Word de un informe finalizado directamente desde la lista de Borradores.
  const descargarInforme = async (entry: BorradorEntry) => {
    if (descargandoId) return;
    setDescargandoId(entry.id);
    const ok = await generarDocumento(entry);
    setDescargandoId(null);
    if (!ok) window.alert("No se pudo generar el documento. Intenta nuevamente.");
  };

  // Mantenimiento, mantención preventiva y falla: el mismo Word que genera cada informe, sin abrirlo.
  const descargarBorradorOtro = async (entry: BorradorOtroEntry) => {
    if (descargandoId) return;
    setDescargandoId(entry.id);
    try {
      const { descargarWordDeBorrador } = await import('../informes/descargarBorrador');
      await descargarWordDeBorrador(entry);
    } catch (error) {
      console.error('No se pudo generar el Word del borrador:', error);
      window.alert(error instanceof Error && error.name === 'FaltanDatos'
        ? `No se pudo descargar: ${error.message} Ábrelo para completarlo.`
        : 'No se pudo generar el documento. Revisa la conexión e intenta nuevamente.');
    } finally {
      setDescargandoId(null);
    }
  };

  // --- Importar informe desde Word (recuperar un informe borrado) -------------------------------
  const [importadorAbierto, setImportadorAbierto] = useState(false);
  const [checklistFechaInicial, setChecklistFechaInicial] = useState<string | null>(null);
  const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

  /** Informe Diario ya guardado para el mismo día, turno (A/B) y jornada (Día/Noche). */
  const diarioExistente = (e: BorradorEntry) =>
    borradores.find(b => b.fecha === e.fecha && b.letraTurno === e.letraTurno && b.turno === e.turno && !esSemillaSinEditar(b));

  const describirImportacion = (r: ResultadoImportacion): DescripcionImportacion => {
    switch (r.tipo) {
      case 'diario': {
        const e = r.entry;
        return {
          detalles: [
            `${formatFechaLarga(e.fecha)} · ${e.turno === 'dia' ? 'Turno Día' : 'Turno Noche'} · Turno ${e.letraTurno}`,
            `${e.personal.length} personas · ${e.actividades.filter(a => a.trim()).length} actividades · ${e.observaciones.length} ${e.observaciones.length === 1 ? 'observación' : 'observaciones'}`,
          ],
          aviso: !puedeEditarDiario(e, editaAnteriores) ? MOTIVO_FECHA
            : diarioExistente(e) ? 'Ya hay un informe guardado para ese día y turno: se reemplazará por el contenido del Word.' : undefined,
        };
      }
      case 'cierre':
        return {
          detalles: [`Creado por: ${r.datos.creadoNombre || '—'}`, `${r.datos.seccionesImagenes.length} secciones de imágenes · ${r.datos.actividadesPendientes.filter(a => a.trim()).length} actividades pendientes`],
          aviso: 'Reemplazará el cierre en curso de la división (las actividades de cada día se toman de los Informes Diarios).',
        };
      case 'mantenimiento':
      case 'preventiva':
      case 'falla':
        return { detalles: [r.titulo, formatFechaLarga(r.fecha)] };
      case 'checklist': {
        const fechas = fechasChecklist(r.datos.semanaInicio);
        const id = idChecklistDeCuenta(checklistsCamioneta, perfil.id, division, r.datos.semanaInicio, r.datos.patente);
        return {
          detalles: [`Camioneta ${r.datos.patente}${r.datos.marca ? ` · ${r.datos.marca} ${r.datos.modelo}` : ''}`, `Semana del ${ddmm(fechas[0])} al ${ddmm(fechas[DIAS_CHECKLIST - 1])} · Turno ${r.datos.letra}`, `Conductor: ${r.datos.conductor || '—'}`],
          aviso: checklistsCamioneta.some(c => c.id === id) ? 'Ya hay un checklist de esa camioneta para esa semana: se reemplazará por el del Word.' : undefined,
        };
      }
    }
  };

  const guardarImportacion = async (r: ResultadoImportacion) => {
    const savedAt = new Date().toISOString();
    switch (r.tipo) {
      case 'diario': {
        if (!puedeEditarDiario(r.entry, editaAnteriores)) throw new Error(MOTIVO_FECHA);
        const existente = diarioExistente(r.entry);
        const id = existente?.id ?? idBorradorDelDia(borradores, r.entry.fecha, r.entry.letraTurno, r.entry.turno, division);
        const guardado = await upsertBorrador({ ...r.entry, id, savedAt });
        setBorradores(prev => [...prev.filter(b => b.id !== guardado.id), guardado].sort((a, b) => a.fecha.localeCompare(b.fecha)));
        openBorradorEntry(guardado);
        showToast('Informe importado desde el Word.');
        return;
      }
      case 'mantenimiento':
      case 'preventiva':
      case 'falla': {
        // La mantención preventiva se guarda en la lista de Mantenimiento (como la crea su formulario).
        const tipo = r.tipo === 'falla' ? 'falla' : 'mantenimiento';
        const guardado = await upsertBorradorOtro({ id: crypto.randomUUID(), tipo, division, titulo: r.titulo, fecha: r.fecha, savedAt, datos: r.datos });
        if (tipo === 'mantenimiento') {
          setBorradoresMantenimiento(prev => [guardado, ...prev.filter(b => b.id !== guardado.id)]);
          goToAbrirMantenimiento(guardado);
        } else {
          setBorradoresFalla(prev => [guardado, ...prev.filter(b => b.id !== guardado.id)]);
          goToAbrirFalla(guardado);
        }
        return;
      }
      case 'cierre': {
        await upsertBorradorOtro({
          id: configDivision(division).cierre.borradorId, tipo: 'cierre', division,
          titulo: `Informe de Cierre — ${r.datos.creadoNombre}`, fecha: savedAt.slice(0, 10), savedAt,
          datos: r.datos as unknown as Record<string, unknown>,
        });
        setView('cierre');
        return;
      }
      case 'checklist': {
        const d = r.datos;
        const fechas = fechasChecklist(d.semanaInicio);
        const guardado = await upsertBorradorOtro({
          id: idChecklistDeCuenta(checklistsCamioneta, perfil.id, division, d.semanaInicio, d.patente),
          tipo: 'checklist_camioneta', division,
          titulo: `Camioneta ${d.patente.toUpperCase()} · Turno ${d.letra} · ${ddmm(fechas[0])} al ${ddmm(fechas[DIAS_CHECKLIST - 1])}`,
          fecha: d.semanaInicio, savedAt, datos: { ...d, propietarioId: perfil.id } as unknown as Record<string, unknown>,
        });
        setChecklistsCamioneta(prev => [guardado, ...prev.filter(c => c.id !== guardado.id)]);
        // El checklist se abre en esa camioneta y esa semana.
        try { localStorage.setItem(`psinet_checklist_patente${configDivision(division).sufijoLocal}`, d.patente.toUpperCase()); } catch { /* sin almacenamiento */ }
        setChecklistFechaInicial(d.semanaInicio);
        setView('checklist');
        return;
      }
    }
  };

  const modalImportar = importadorAbierto ? (
    <Suspense fallback={null}>
      <ImportadorWord
        division={division}
        esAdmin={esAdmin}
        describir={describirImportacion}
        guardar={guardarImportacion}
        onCerrar={() => setImportadorAbierto(false)}
      />
    </Suspense>
  ) : null;

  if (view === 'dashboard') {
    return (
      <>
      <Dashboard
        borradorCount={borradores.filter(b => !esSemillaSinEditar(b)).length}
        pendientesCount={informesPorCompletar}
        onMarcarNocheNoRealizada={marcarNocheNoRealizada}
        informesHoy={informesHoy}
        borradoresSemana={borradoresVisibles}
        onAbrirInforme={openBorradorEntry}
        onNuevoInforme={goToNewInforme}
        onNavigate={setView}
        borradoresMantenimiento={borradoresMantenimiento}
        borradoresFalla={borradoresFalla}
        checklistsCamioneta={checklistsCamioneta.filter(c => duenoDelChecklist(c) === perfil.id)}
        onNuevoMantenimiento={goToNuevoMantenimiento}
        onAbrirMantenimiento={goToAbrirMantenimiento}
        onNuevaPreventiva={goToNuevaPreventiva}
        onNuevaFalla={goToNuevaFalla}
        onAbrirFalla={goToAbrirFalla}
        borradoresCPE={borradoresCPE}
        onNuevoCPE={goToNuevoCPE}
        onAbrirCPE={goToAbrirCPE}
        onVerBorradores={tipo => setView('borradores', tipo)}
        onImportar={() => setImportadorAbierto(true)}
      />
      {modalImportar}
      </>
    );
  }

  if (view === 'borradores') {
    return (
      <>
      <Borradores
        tipoTab={borradoresTipoTab}
        onTipoTabChange={tipo => navigate(rutaDe('borradores', tipo), { replace: true })}
        tab={borradoresTab}
        onTabChange={setBorradoresTab}
        borradores={borradoresVisibles}
        onOpen={openBorradorEntry}
        onSemanaNocheNoRealizada={marcarSemanaNoche}
        onDelete={handleDeleteBorrador}
        onBack={() => volver('dashboard', null, true)}
        onNew={goToNewInforme}
        onDownload={descargarInforme}
        onDownloadOtro={descargarBorradorOtro}
        descargandoId={descargandoId}
        borradoresMantenimiento={borradoresMantenimiento}
        borradoresFalla={borradoresFalla}
        onNuevoMantenimiento={goToNuevoMantenimiento}
        onAbrirMantenimiento={goToAbrirMantenimiento}
        onNuevaFalla={goToNuevaFalla}
        onAbrirFalla={goToAbrirFalla}
        borradoresCPE={borradoresCPE}
        onAbrirCPE={goToAbrirCPE}
        onDeleteOtro={handleDeleteBorradorOtro}
        onImportar={() => setImportadorAbierto(true)}
      />
      {modalImportar}
      </>
    );
  }

  if (view === 'cierre') {
    return <CargandoPantalla><InformeCierre onBack={() => volver()} /></CargandoPantalla>;
  }

  if ((view === 'presentacion' || view === 'presentacion-fds') && division === 'el_salvador') {
    // La clave por pantalla hace que al cambiar entre turno completo y fin de semana se vuelva a montar en el modo correcto.
    return (
      <CargandoPantalla>
        <PresentacionTurno
          key={view}
          modoInicial={view === 'presentacion-fds' ? 'fds' : 'completo'}
          borradoresMantenimiento={borradoresMantenimiento}
          onBack={() => volver()}
        />
      </CargandoPantalla>
    );
  }

  if (view === 'mantenimiento') {
    // Un enlace /mantenimiento/<id> de una mantención preventiva abre su propio formulario (si se abriera
    // en el de generador, el autoguardado reemplazaría sus datos).
    if (mantenimientoDeRuta && esPreventiva(mantenimientoDeRuta.datos)) {
      return <CargandoPantalla><InformePreventiva key={`${mantenimientoInstancia}-${mantenimientoDeRuta.id}`} onBack={() => volver()} borradorInicial={mantenimientoDeRuta} /></CargandoPantalla>;
    }
    return <CargandoPantalla><InformeMantenimiento key={`${mantenimientoInstancia}-${mantenimientoDeRuta?.id ?? 'nuevo'}`} onBack={() => volver()} borradorInicial={mantenimientoDeRuta} /></CargandoPantalla>;
  }

  if (view === 'preventiva') {
    return <CargandoPantalla><InformePreventiva key={`${mantenimientoInstancia}-${mantenimientoDeRuta?.id ?? 'nuevo'}`} onBack={() => volver()} borradorInicial={mantenimientoDeRuta} /></CargandoPantalla>;
  }

  if (view === 'cpe') {
    // Un borrador por enlace directo (o al recargar) se espera hasta que llegue la lista; si no existe, al panel.
    if (!formatoCPENuevo && !cpeDeRuta) {
      if (cpeCargados) return <Navigate to="/" replace />;
      return <div className="min-h-screen flex items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="animate-spin" size={18} /> Cargando…</div>;
    }
    return (
      <CargandoPantalla>
        <InformeCPE key={`${cpeInstancia}-${cpeDeRuta?.id ?? formatoCPENuevo}`} formato={formatoCPENuevo ?? 'preinstalacion'}
          onBack={() => volver()} borradorInicial={cpeDeRuta} anteriores={borradoresCPE} />
      </CargandoPantalla>
    );
  }

  if (view === 'falla-carro') {
    return <CargandoPantalla><InformeFallaCarro key={`${fallaInstancia}-${fallaDeRuta?.id ?? 'nuevo'}`} onBack={() => volver()} borradorInicial={fallaDeRuta} /></CargandoPantalla>;
  }

  if (view === 'checklist') {
    return <CargandoPantalla><ChecklistCamioneta onBack={() => volver()} fechaInicial={checklistFechaInicial} /></CargandoPantalla>;
  }

  if (view === 'perfil') {
    return <CargandoPantalla><Perfil onBack={() => volver()} /></CargandoPantalla>;
  }

  if (view === 'reportabilidad-gg') {
    return <CargandoPantalla><ReportabilidadGG onBack={() => volver()} /></CargandoPantalla>;
  }

  if (view === 'tabla-mantenimiento') {
    return <CargandoPantalla><TablaMantenimientoGG onBack={() => volver()} /></CargandoPantalla>;
  }

  if (view === 'baterias') {
    return <CargandoPantalla><MedicionBaterias carro={ruta.param} onCarro={c => (c ? setView('baterias', c) : volver('baterias'))} onBack={() => volver()} /></CargandoPantalla>;
  }

  if (view === 'mapa') {
    return <CargandoPantalla><MapaSitios onBack={() => volver()} /></CargandoPantalla>;
  }

  if (view === 'archivo') {
    // Desde un documento se abre el informe del que sale.
    const abrirInformeDeDocumento = (doc: DocumentoArchivo) => {
      if (doc.origen === 'diario') {
        const entry = borradores.find(b => b.id === doc.informeId);
        if (entry) openBorradorEntry(entry);
        return;
      }
      if (doc.origen === 'cierre') { setView('cierre'); return; }
      const lista = doc.origen === 'falla' ? borradoresFalla : borradoresMantenimiento;
      const entry = lista.find(e => e.id === doc.informeId);
      if (!entry) return;
      if (doc.origen === 'falla') goToAbrirFalla(entry);
      else goToAbrirMantenimiento(entry);
    };
    return (
      <CargandoPantalla>
        <ArchivoDocumentos onBack={() => volver()} diarios={borradores} mantenimientos={borradoresMantenimiento}
          fallas={borradoresFalla} onAbrirInforme={abrirInformeDeDocumento} />
      </CargandoPantalla>
    );
  }

  if (view === 'impresion') {
    return <CargandoPantalla><ImpresionRapida onBack={() => volver()} /></CargandoPantalla>;
  }

  if (view === 'admin' && esAdmin) {
    return (
      <CargandoPantalla>
        <PanelAdmin
          onBack={() => volver()}
          pestana={esPestanaAdmin(ruta.param) ? ruta.param : 'resumen'}
          onPestanaChange={p => navigate(rutaDe('admin', p === 'resumen' ? null : p), { replace: true })}
        />
      </CargandoPantalla>
    );
  }

  // URL desconocida (o /admin sin permiso, o /login y /registro con la sesión ya iniciada): al panel principal.
  if (view !== 'diario') return <Navigate to="/" replace />;

  // Esperando la lista de la nube para abrir el informe del enlace (así no se muestra vacío al recargar).
  if (!listaCargada && ruta.param && ruta.param !== currentDraftId) {
    return (
      <div className="min-h-screen flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="animate-spin" size={18} /> Cargando informe…
      </div>
    );
  }

  return <InformeDiario d={diario} volverABorradores={volverABorradores} goToNewInforme={goToNewInforme} />;
}

export default function App() {
  return (
    <>
      <AppContenido />
      <BotonSubir />
    </>
  );
}
