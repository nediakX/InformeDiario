// Pantalla de borradores: lista los informes en curso y finalizados por tipo, con búsqueda, y permite abrir,
// descargar o eliminar cada uno.

import CuentaCabecera from '../componentes/CuentaCabecera';
import { useState } from 'react';
import { ArrowLeft, ChevronDown, Trash2, FolderOpen, CalendarDays, Users, Camera, Plus, Cloud, Sun, Moon, History, Download, Loader2, Wrench, AlertTriangle, FileText, FileUp, Lock, Router, Search, X } from 'lucide-react';
import SelectorDivision from '../componentes/SelectorDivision';
import logoPsinet from "../assets/logo_psinet.png";
import logoEdificio from "../assets/LogoEdificio.png";
import { type BorradorEntry, compararInformes, contarFotos, deleteBorradores, esSemillaSinEditar, estadoBorrador, informeDelTurno } from '../datos/borradoresDiario';
import { type BorradorOtroEntry, contarFotosGenerico, deleteBorradorOtro, estadoBorradorOtro } from '../datos/borradoresOtros';
import { formatDiaMes, formatFechaLarga, hoyLocalISO, nombreDiaSemana, sumarDias } from '../datos/fechas';
import { type SemanaTurno, DIAS_POR_TURNO, semanaDeFecha, turnosDeDivision } from '../datos/turnos';
import { useSesion } from '../auth/sesion';
import { casiCompleto } from '../lib/fotos';
import { MOTIVO_CPE, MOTIVO_SOLO_LECTURA, editaInformesAnteriores, esEncargadoCPE, puedeEditarCPE, puedeEditarDiario } from '../datos/permisosInforme';
import { esPreventiva } from '../informes/preventiva/modelo';
import { FORMATOS_CPE, NOMBRE_FORMATO_CPE, formatoDe } from '../informes/cpe/modelo';

type TipoBorradorTab = 'diario' | 'mantenimiento' | 'falla' | 'cpe';

interface BorradoresProps {
  /** Tipo de informe que se está mostrando (Diario / Mantenimiento / Falla): los tres viven en esta misma pantalla. */
  tipoTab: TipoBorradorTab;
  onTipoTabChange: (tipo: TipoBorradorTab) => void;
  borradores: BorradorEntry[];
  /** Pestaña activa (Día / Noche); la controla App para poder volver a la del informe que se estaba editando. */
  tab: 'dia' | 'noche';
  onTabChange: (tab: 'dia' | 'noche') => void;
  onOpen: (entry: BorradorEntry) => void;
  /** Marca (o desmarca) como no realizados TODOS los turnos noche de la semana de turno actual. */
  onSemanaNocheNoRealizada?: (valor: boolean, motivo: string | null) => Promise<void>;
  onDelete: (id: string) => void;
  onBack: () => void;
  /** Crea un informe nuevo con el turno (Día o Noche) que elija la persona. */
  onNew: (turno: 'dia' | 'noche') => void;
  /** Descarga el Word de un informe finalizado. */
  onDownload: (entry: BorradorEntry) => void;
  /** Descarga el Word de un borrador de Mantenimiento o Falla finalizado (el mismo que genera el informe). */
  onDownloadOtro?: (entry: BorradorOtroEntry) => void;
  /** Informe cuyo Word se está generando (Diario, Mantenimiento o Falla). */
  descargandoId: string | null;
  /** Mantenimiento e Falla: borradores en la nube, sin calendario de turno (uno por carro/generador). */
  borradoresMantenimiento?: BorradorOtroEntry[];
  borradoresFalla?: BorradorOtroEntry[];
  onNuevoMantenimiento: () => void;
  onAbrirMantenimiento: (entry: BorradorOtroEntry) => void;
  onNuevaFalla: () => void;
  onAbrirFalla: (entry: BorradorOtroEntry) => void;
  /** Informes CPE (pre-instalación, instalación y falla de CPE). Se crean desde el panel principal. */
  borradoresCPE?: BorradorOtroEntry[];
  onAbrirCPE?: (entry: BorradorOtroEntry) => void;
  onDeleteOtro: (id: string) => void;
  /** Abre "Importar informe desde Word" (recuperar un informe borrado). */
  onImportar: () => void;
}

// Por fecha; si un día tiene más de un informe, primero el que vale (el más completo).
const porFechaAsc = (a: BorradorEntry, b: BorradorEntry) => a.fecha.localeCompare(b.fecha) || compararInformes(a, b);

/** Filtro de la lista de Informe Diario. Se recuerda en este dispositivo. */
type FiltroBorrador = 'todos' | 'pendientes' | 'finalizados' | 'no_realizados';
const FILTROS_BORRADOR: { valor: FiltroBorrador; etiqueta: string }[] = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'pendientes', etiqueta: 'Pendientes' },
  { valor: 'finalizados', etiqueta: 'Finalizados' },
  { valor: 'no_realizados', etiqueta: 'No realizados' },
];
const CLAVE_FILTRO = 'psinet-filtro-borradores';
const leerFiltro = (): FiltroBorrador => {
  try {
    const v = localStorage.getItem(CLAVE_FILTRO);
    return FILTROS_BORRADOR.some(f => f.valor === v) ? (v as FiltroBorrador) : 'todos';
  } catch {
    return 'todos';
  }
};
const porGuardadoDesc = (a: BorradorOtroEntry, b: BorradorOtroEntry) => b.savedAt.localeCompare(a.savedAt);
const rangoSemana = (s: SemanaTurno) => `${formatDiaMes(s.inicio)} – ${formatDiaMes(s.fin)}`;

const ESTADOS = {
  pendiente: { etiqueta: 'Pendiente', clase: 'bg-gray-100 text-gray-500', boton: 'Comenzar' },
  iniciado: { etiqueta: 'Iniciado', clase: 'bg-[#FFF3CD] text-[#856404]', boton: 'Continuar' },
  finalizado: { etiqueta: 'Finalizado', clase: 'bg-green-100 text-green-700', boton: 'Abrir' },
} as const;

const normalizarBusqueda = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Cada palabra buscada debe aparecer en alguno de los datos del informe (sin distinguir tildes ni mayúsculas). */
const coincideBusqueda = (consulta: string, partes: (string | null | undefined)[]) => {
  const palabras = normalizarBusqueda(consulta).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return true;
  const texto = normalizarBusqueda(partes.filter(Boolean).join(' '));
  return palabras.every(p => texto.includes(p));
};

const textosDiario = (b: BorradorEntry): string[] => [
  b.fecha, formatFechaLarga(b.fecha), nombreDiaSemana(b.fecha), b.turno === 'dia' ? 'dia' : 'noche',
  `turno ${b.letraTurno}`, b.creadoNombre, ...b.personal.map(p => p.nombre), b.sinTurno ? 'no realizado' : '',
];

const textosOtro = (e: BorradorOtroEntry): string[] => [
  e.titulo, e.fecha, formatFechaLarga(e.fecha), String(e.datos?.sitio ?? ''), ESTADOS[estadoBorradorOtro(e)].etiqueta,
];

export default function Borradores({
  borradores, tab, onTabChange, onOpen, onSemanaNocheNoRealizada, onDelete, onBack, onNew, onDownload, onDownloadOtro, descargandoId,
  tipoTab, onTipoTabChange,
  borradoresMantenimiento = [], borradoresFalla = [],
  onNuevoMantenimiento, onAbrirMantenimiento, onNuevaFalla, onAbrirFalla, onDeleteOtro, onImportar,
  borradoresCPE = [], onAbrirCPE,
}: BorradoresProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroBorrador>(() => leerFiltro());
  const elegirFiltro = (f: FiltroBorrador) => {
    setFiltro(f);
    try { localStorage.setItem(CLAVE_FILTRO, f); } catch { /* sin almacenamiento: vale solo esta sesión */ }
  };
  const [confirmDeleteOtro, setConfirmDeleteOtro] = useState<{ id: string; onConfirm: () => void } | null>(null);
  const [nuevoOpen, setNuevoOpen] = useState(false);
  const [pidiendoMotivo, setPidiendoMotivo] = useState(false);
  const [motivoSemana, setMotivoSemana] = useState('');
  const [guardandoSemana, setGuardandoSemana] = useState(false);
  // Semanas anteriores es una opción de la barra superior, como Informe Diario, Mantenimiento o Falla.
  const [verAnteriores, setVerAnteriores] = useState(false);
  // Búsqueda por fecha, persona, sitio o turno. Filtra la pestaña que se está viendo.
  const [busqueda, setBusqueda] = useState('');
  const buscando = busqueda.trim() !== '';
  const { division, perfil, esAdmin } = useSesion();
  // Informes de otro turno o de días anteriores: solo supervisor, jefe de turno y administración los modifican.
  const editaAnteriores = editaInformesAnteriores(perfil, esAdmin, division);
  // Andina trabaja solo el Turno Día: la pestaña Noche y la opción de crear uno de noche aparecen
  // únicamente si quedó algún informe de noche guardado.
  const mostrarNoche = turnosDeDivision(division).includes('noche') || borradores.some(b => b.turno === 'noche');
  const tabVisible: 'dia' | 'noche' = mostrarNoche ? tab : 'dia';

  // Calendario 7x7: solo se muestran los 7 días del turno que está trabajando hoy (A o B).
  // Cuando empieza la semana del otro turno, aquí aparecen sus 7 días y la semana anterior pasa a "Semanas anteriores".
  const hoy = hoyLocalISO();
  const semana = semanaDeFecha(hoy);
  const proxima = semanaDeFecha(sumarDias(semana.fin, 1));

  const delTurnoActual = (turno: 'dia' | 'noche') =>
    borradores.filter(b => b.turno === turno && b.fecha >= semana.inicio && b.fecha <= semana.fin);
  // Al buscar se revisan todos los informes del turno, no solo los 7 días de esta semana.
  const lista = (buscando ? borradores.filter(b => b.turno === tabVisible) : delTurnoActual(tabVisible)).sort(porFechaAsc);
  const listaFiltrada = lista.filter(b => {
    if (buscando && !coincideBusqueda(busqueda, textosDiario(b))) return false;
    if (filtro === 'pendientes') return !b.sinTurno && estadoBorrador(b) !== 'finalizado';
    if (filtro === 'finalizados') return !b.sinTurno && estadoBorrador(b) === 'finalizado';
    if (filtro === 'no_realizados') return Boolean(b.sinTurno);
    return true;
  });
  // Cada informe cuenta una sola vez: uno marcado como no realizado no suma como finalizado ni en curso.
  const finalizados = lista.filter(b => !b.sinTurno && estadoBorrador(b) === 'finalizado').length;
  const enCurso = lista.filter(b => !b.sinTurno && estadoBorrador(b) === 'iniciado').length;
  const noRealizados = lista.filter(b => b.sinTurno).length;
  const semanaNocheNoRealizada = lista.length > 0 && lista.every(b => b.sinTurno);

  // Semanas ya terminadas: siguen guardadas en la base de datos y se muestran agrupadas, de la más reciente a la más antigua.
  const mapaAnteriores = new Map<string, { semana: SemanaTurno; entries: BorradorEntry[] }>();
  borradores.filter(b => b.turno === tabVisible && b.fecha < semana.inicio && coincideBusqueda(busqueda, textosDiario(b))).sort(porFechaAsc).forEach(entry => {
    const sem = semanaDeFecha(entry.fecha);
    const grupo = mapaAnteriores.get(sem.inicio) ?? { semana: sem, entries: [] };
    grupo.entries.push(entry);
    mapaAnteriores.set(sem.inicio, grupo);
  });
  const gruposAnteriores = [...mapaAnteriores.values()].sort((a, c) => c.semana.inicio.localeCompare(a.semana.inicio));
  const totalAnteriores = gruposAnteriores.reduce((total, g) => total + g.entries.length, 0);

  const turnos = [
    { key: 'dia', titulo: 'Turno Día', icono: <Sun size={16} /> },
    { key: 'noche', titulo: 'Turno Noche', icono: <Moon size={16} /> },
  ] as const;
  const pestanas: readonly (typeof turnos)[number][] = mostrarNoche ? turnos : turnos.filter(t => t.key === 'dia');
  const tituloTab = tabVisible === 'dia' ? 'Turno Día' : 'Turno Noche';

  const explicacionTurno = (
    <>
      Aquí aparecen los 7 días del turno según el calendario 7x7. Cada informe queda <b>Pendiente</b> hasta que adjuntas su primera foto:
      entonces se guarda en Supabase como <b>Iniciado</b>, y pasa a <b>Finalizado</b> cuando están todas las fotos o cuando lo finalizas a mano desde el informe. El {formatDiaMes(proxima.inicio)} empieza
      el Turno {proxima.letra} y aquí aparecerán sus 7 días; esta semana pasará a "Semanas anteriores".
    </>
  );

  const explicacionOtros = (
    <>
      Estos borradores no dependen del calendario de turno: cada uno es un carro o un generador distinto, y quedan guardados
      hasta que los termines o los elimines. Se guardan en la nube apenas tienen la primera foto. Los finalizados dejan de aparecer para continuar, pero siguen aquí.
    </>
  );

  const chipEnTurno = (
    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F5B300] text-white">En turno</span>
  );

  // Solo administración: se marcan borradores y se eliminan juntos (con sus fotos).
  const [seleccionados, setSeleccionados] = useState<Set<string>>(() => new Set());
  const [confirmarEliminarSel, setConfirmarEliminarSel] = useState(false);
  const [eliminandoSel, setEliminandoSel] = useState(false);
  const seleccionableDiario = (b: BorradorEntry) => !esSemillaSinEditar(b) && puedeEditarDiario(b, editaAnteriores);
  const seleccionableOtro = (e: BorradorOtroEntry) => !(e.tipo === 'cpe' && !puedeEditarCPE(e, esEncargadoCPE(perfil, esAdmin, division), esAdmin));
  const alternarSeleccion = (id: string) => setSeleccionados(prev => {
    const nuevo = new Set(prev);
    if (nuevo.has(id)) nuevo.delete(id); else nuevo.add(id);
    return nuevo;
  });
  const marcarVisibles = (ids: string[], marcar: boolean) => setSeleccionados(prev => {
    const nuevo = new Set(prev);
    ids.forEach(id => { if (marcar) nuevo.add(id); else nuevo.delete(id); });
    return nuevo;
  });
  const eliminarSeleccionados = async () => {
    const ids = [...seleccionados];
    const diario = ids.filter(id => borradores.some(b => b.id === id));
    const otros = ids.filter(id => !diario.includes(id));
    setEliminandoSel(true);
    try {
      if (diario.length) await deleteBorradores(diario);
      for (const id of otros) await deleteBorradorOtro(id);
      setSeleccionados(new Set());
      setConfirmarEliminarSel(false);
    } catch (error) {
      console.error('No se pudieron eliminar los borradores seleccionados:', error);
      window.alert('No se pudo completar la eliminación. Revisa la conexión y vuelve a intentar.');
    } finally {
      setEliminandoSel(false);
    }
  };
  const casillaSeleccion = (id: string, seleccionable: boolean) => {
    if (!esAdmin || !seleccionable) return null;
    return (
      <input
        type="checkbox"
        checked={seleccionados.has(id)}
        onChange={() => alternarSeleccion(id)}
        aria-label="Seleccionar borrador para eliminar"
        className="h-4 w-4 shrink-0 accent-[#0E4660] cursor-pointer"
      />
    );
  };
  const barraSeleccion = (ids: string[]) => {
    if (!esAdmin || ids.length === 0) return null;
    const todosMarcados = ids.every(id => seleccionados.has(id));
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DCE1E6] bg-white px-4 py-2.5 text-sm">
        <label className="flex items-center gap-2 font-bold text-[#0E4660] cursor-pointer">
          <input type="checkbox" checked={todosMarcados} onChange={() => marcarVisibles(ids, !todosMarcados)} className="h-4 w-4 accent-[#0E4660]" />
          Seleccionar todos ({ids.length})
        </label>
        {seleccionados.size > 0 && (
          <button type="button" onClick={() => setConfirmarEliminarSel(true)} className="bg-red-700 text-white rounded-md px-3 py-1.5 text-xs font-bold hover:bg-red-800 flex items-center gap-1.5">
            <Trash2 size={13} /> Eliminar {seleccionados.size} seleccionado{seleccionados.size === 1 ? '' : 's'}
          </button>
        )}
      </div>
    );
  };

  const renderEntry = (entry: BorradorEntry) => {
    const estado = ESTADOS[estadoBorrador(entry)];
    const fotos = contarFotos(entry);
    const soloEnPantalla = esSemillaSinEditar(entry); // aún no existe en Supabase: no hay nada que eliminar
    const esHoy = entry.fecha === hoy;
    const finalizado = estadoBorrador(entry) === 'finalizado';
    const descargando = descargandoId === entry.id;
    const bloqueado = !puedeEditarDiario(entry, editaAnteriores);
    // Otro informe del mismo día y turno: queda aparte y no cuenta (vale el más completo).
    const valido = informeDelTurno(borradores.filter(b => b.division === entry.division), entry.fecha, entry.turno);
    const copia = !soloEnPantalla && valido !== null && valido.id !== entry.id;
    return (
      <div key={entry.id} className={`panel p-4 flex flex-col sm:flex-row sm:items-center gap-3 ${esHoy ? 'ring-2 ring-[#F5B300]' : ''}`}>
        {casillaSeleccion(entry.id, seleccionableDiario(entry))}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display font-bold text-base text-[#0E4660]">
              <span className="capitalize">{nombreDiaSemana(entry.fecha)}</span> {formatFechaLarga(entry.fecha)}
            </span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${entry.turno === 'noche' ? 'bg-[#0E4660] text-white' : 'bg-[#FFF3CD] text-[#856404]'}`}>
              Turno {entry.letraTurno} · {entry.turno === 'noche' ? 'Noche' : 'Día'}
            </span>
            {esHoy && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F5B300] text-white">Hoy</span>}
            {!bloqueado && estadoBorrador(entry) === 'iniciado' && casiCompleto(contarFotos(entry)) && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-800"
                title="Le faltan pocas fotos: si esas no aplican, ábrelo y finalízalo.">
                Casi listo · se puede finalizar
              </span>
            )}
            {copia && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-200 text-gray-600"
                title="Hay otro informe de este día y turno más completo: ese es el que cuenta en el cierre, la presentación y los indicadores.">
                Copia aparte · no cuenta
              </span>
            )}
            {entry.sinTurno ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e6f4ea] text-[#1e6b34]">Turno no realizado</span>
            ) : (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${estado.clase}`}>{estado.etiqueta}</span>
            )}
          </div>
          {entry.sinTurno ? (
            <p className="text-xs text-[#1e6b34] mt-1.5"><strong>Motivo:</strong> {entry.sinTurnoMotivo || 'Sin motivo registrado.'}</p>
          ) : (
            <div className="flex items-center gap-4 mt-1.5 text-xs text-gray-500">
              <span className="flex items-center gap-1"><Users size={12} /> {entry.personal.filter(p => p.nombre.trim()).length} personas</span>
              <span className="flex items-center gap-1">
                <Camera size={12} /> {fotos.total > 0 ? `${fotos.llenas} de ${fotos.total} fotos` : `${fotos.llenas} fotos`}
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {finalizado && (
            <button
              type="button"
              onClick={() => onDownload(entry)}
              disabled={descargandoId !== null}
              className="bg-green-600 text-white px-3 py-1.5 rounded-md text-xs font-bold hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-1.5"
              title="Descargar el informe en Word"
            >
              {descargando ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {descargando ? 'Generando…' : 'Descargar'}
            </button>
          )}
          {entry.sinTurno ? (
            <button type="button" disabled className="bg-gray-200 text-gray-500 px-3 py-1.5 rounded-md text-xs font-bold cursor-not-allowed flex items-center gap-1.5" title="Turno noche no realizado: se bloquea con el switch de Turno Noche">
              <Lock size={13} aria-hidden="true" /> Bloqueado
            </button>
          ) : (
            <button type="button" onClick={() => onOpen(entry)} title={bloqueado ? MOTIVO_SOLO_LECTURA : undefined}
              className={`${bloqueado ? 'btn-outline text-[#0E4660] hover:bg-[#d5e7f8]' : 'bg-[#0E4660] text-white hover:bg-[#0a3549]'} px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5`}>
              {bloqueado && <Lock size={13} aria-hidden="true" />}
              {bloqueado ? 'Ver' : estado.boton}
            </button>
          )}
          {!soloEnPantalla && !bloqueado && (
            <button type="button" onClick={() => setConfirmDeleteId(entry.id)} className="bg-red-50 text-red-700 p-2 rounded-md hover:bg-red-100" aria-label="Eliminar borrador" title="Eliminar borrador">
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>
    );
  };

  // --- Mantenimiento / Falla: sin calendario de turno, un borrador por carro/generador ---
  const configOtro = tipoTab === 'mantenimiento'
    ? {
        titulo: 'Mantenimiento de generador y mantención preventiva',
        icono: <Wrench size={16} />,
        lista: [...borradoresMantenimiento].sort(porGuardadoDesc),
        onAbrir: onAbrirMantenimiento,
        onNuevo: onNuevoMantenimiento,
        vacio: 'Aún no hay borradores de Mantenimiento. Se crean solos al usar "Nuevo informe" y guardar la primera foto.',
      }
    : tipoTab === 'falla'
    ? {
        titulo: 'Informe de Falla — Carro',
        icono: <AlertTriangle size={16} />,
        lista: [...borradoresFalla].sort(porGuardadoDesc),
        onAbrir: onAbrirFalla,
        onNuevo: onNuevaFalla,
        vacio: 'Aún no hay borradores de Falla. Se crean solos al usar "Nuevo informe" y guardar la primera foto.',
      }
    : tipoTab === 'cpe'
    ? {
        titulo: 'Informes CPE',
        icono: <Router size={16} />,
        lista: [...borradoresCPE].sort(porGuardadoDesc),
        onAbrir: (entry: BorradorOtroEntry) => onAbrirCPE?.(entry),
        onNuevo: undefined,
        vacio: 'Aún no hay informes CPE. Se crean desde el panel principal (Todas las opciones → CPE) y se guardan solos al indicar el equipo.',
      }
    : null;

  const buscarOtro = (e: BorradorOtroEntry) => coincideBusqueda(busqueda, textosOtro(e));

  // Mantenimiento: la mantención preventiva y el mantenimiento de generador son informes distintos, cada uno con su lista.
  const gruposOtro = tipoTab === 'mantenimiento' && configOtro
    ? [
        { clave: 'preventiva', titulo: 'Mantención preventiva', vacio: 'Aún no hay borradores de mantención preventiva.', lista: configOtro.lista.filter(e => esPreventiva(e.datos) && buscarOtro(e)) },
        { clave: 'generador', titulo: 'Mantenimiento de generador', vacio: 'Aún no hay borradores de mantenimiento de generador.', lista: configOtro.lista.filter(e => !esPreventiva(e.datos) && buscarOtro(e)) },
      ]
    : tipoTab === 'cpe' && configOtro
    ? FORMATOS_CPE.map(f => ({ clave: f, titulo: NOMBRE_FORMATO_CPE[f], vacio: `Aún no hay borradores de ${NOMBRE_FORMATO_CPE[f].replace(/^./, c => c.toLowerCase())}.`, lista: configOtro.lista.filter(e => formatoDe(e.datos) === f && buscarOtro(e)) }))
    : null;

  const visiblesOtros = (gruposOtro ? gruposOtro.flatMap(g => g.lista) : (configOtro?.lista.filter(buscarOtro) ?? [])).filter(seleccionableOtro);

  // Los pendientes quedan a la vista; los finalizados se pliegan para no amontonar la lista.
  const listaConFinalizados = (items: BorradorOtroEntry[]) => {
    const activos = items.filter(e => estadoBorradorOtro(e) !== 'finalizado');
    const terminados = items.filter(e => estadoBorradorOtro(e) === 'finalizado');
    return (
      <div className="space-y-3">
        {activos.map(renderEntryOtro)}
        {terminados.length > 0 && (
          <details open={buscando} className="group rounded-lg border border-[#dce1e6] bg-white">
            <summary className="flex items-center justify-between gap-2 px-4 py-3 cursor-pointer select-none">
              <span className="flex items-center gap-2 text-sm font-bold text-[#0E4660]">
                <ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden="true" />
                Finalizados
              </span>
              <span className="rounded-full bg-green-50 px-3 py-0.5 text-xs font-bold text-green-700">{terminados.length}</span>
            </summary>
            <div className="space-y-3 border-t border-[#eef1f2] px-4 pb-4 pt-3">{terminados.map(renderEntryOtro)}</div>
          </details>
        )}
      </div>
    );
  };

  const renderEntryOtro = (entry: BorradorOtroEntry) => {
    const estado = ESTADOS[estadoBorradorOtro(entry)];
    const fotos = contarFotosGenerico(entry.datos);
    const descargando = descargandoId === entry.id;
    // CPE: solo el líder técnico, jefe de turno o supervisor de ese turno (o un admin) lo modifica o elimina.
    const bloqueado = entry.tipo === 'cpe' && !puedeEditarCPE(entry, esEncargadoCPE(perfil, esAdmin, division), esAdmin);
    return (
      <div key={entry.id} className="panel p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        {casillaSeleccion(entry.id, seleccionableOtro(entry))}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display font-bold text-base text-[#0E4660] truncate">{entry.titulo || 'Sin título'}</span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${estado.clase}`}>{estado.etiqueta}</span>
          </div>
          <div className="flex items-center gap-4 mt-1.5 text-xs text-gray-500">
            <span className="flex items-center gap-1"><CalendarDays size={12} /> {formatFechaLarga(entry.fecha)}</span>
            <span className="flex items-center gap-1">
              <Camera size={12} /> {fotos.total > 0 ? `${fotos.llenas} de ${fotos.total} fotos` : `${fotos.llenas} fotos`}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {/* Igual que en Informe Diario: los finalizados se descargan desde la lista, sin abrirlos. */}
          {estadoBorradorOtro(entry) === 'finalizado' && onDownloadOtro && (
            <button
              type="button"
              onClick={() => onDownloadOtro(entry)}
              disabled={descargandoId !== null}
              className="bg-green-600 text-white px-3 py-1.5 rounded-md text-xs font-bold hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-1.5"
              title="Descargar el informe en Word"
            >
              {descargando ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {descargando ? 'Generando…' : 'Descargar'}
            </button>
          )}
          <button type="button" onClick={() => configOtro?.onAbrir(entry)} title={bloqueado ? MOTIVO_CPE : undefined}
            className={`${bloqueado ? 'btn-outline text-[#0E4660] hover:bg-[#d5e7f8]' : 'bg-[#0E4660] text-white hover:bg-[#0a3549]'} px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5`}>
            {bloqueado && <Lock size={13} aria-hidden="true" />}
            {bloqueado ? 'Ver' : estado.boton}
          </button>
          {!bloqueado && <button
            type="button"
            onClick={() => setConfirmDeleteOtro({ id: entry.id, onConfirm: () => onDeleteOtro(entry.id) })}
            className="bg-red-50 text-red-700 p-2 rounded-md hover:bg-red-100"
            aria-label="Eliminar borrador"
            title="Eliminar borrador"
          >
            <Trash2 size={15} />
          </button>}
        </div>
      </div>
    );
  };

  const TIPOS_TAB = [
    { key: 'diario' as const, titulo: 'Informe Diario', icono: <FileText size={15} />, count: borradores.filter(b => !esSemillaSinEditar(b)).length },
    { key: 'mantenimiento' as const, titulo: 'Mantenimiento', icono: <Wrench size={15} />, count: borradoresMantenimiento.length },
    { key: 'falla' as const, titulo: 'Falla — Carro', icono: <AlertTriangle size={15} />, count: borradoresFalla.length },
    ...(division === 'el_salvador' || borradoresCPE.length ? [{ key: 'cpe' as const, titulo: 'CPE', icono: <Router size={15} />, count: borradoresCPE.length }] : []),
  ];

  return (
    <div className="min-h-screen text-[#222] font-sans pb-20">
      <header className="site-header">
        <div className="site-header__inner">
          <div className="flex items-center gap-4 py-3 px-5 flex-1 min-w-0">
            <div className="site-header__plate">
              <img src={logoPsinet} alt="PSINet" />
            </div>
            <div className="min-w-0">
              <div className="site-header__title font-display font-bold text-xl leading-tight truncate">
                Borradores
              </div>
              <div className="site-header__meta text-xs truncate flex items-center gap-1">
                <Cloud size={12} /> Sincronizados en la nube · visibles en todos los dispositivos
              </div>
            </div>
          </div>
          <CuentaCabecera />
          <div className="site-header__photo">
            <img src={logoEdificio} alt="" aria-hidden="true" />
          </div>
        </div>
        <div className="site-header__rule" />
      </header>

      <main className="max-w-[900px] mx-auto p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onBack} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8] flex items-center justify-center gap-1.5 whitespace-nowrap">
            <ArrowLeft size={14} /> <span className="sm:hidden">Volver</span><span className="hidden sm:inline">Volver</span>
          </button>
          <SelectorDivision className="ml-auto sm:ml-0 sm:mr-auto" />
          <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto">
            <button type="button" onClick={onImportar} className="btn-outline text-[#0E4660] px-3 py-2 sm:py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8] flex items-center justify-center gap-1.5 whitespace-nowrap" title="Recuperar un informe borrado desde su Word">
              <FileUp size={14} /> <span className="sm:hidden">Importar Word</span><span className="hidden sm:inline">Importar desde Word</span>
            </button>
            {tipoTab === 'diario' ? (
              <button type="button" onClick={() => setNuevoOpen(true)} className="bg-[#0E4660] text-white px-3 py-2 sm:py-1.5 rounded-md text-xs font-bold hover:bg-[#0a3549] flex items-center justify-center gap-1.5 whitespace-nowrap">
                <Plus size={14} /> <span className="sm:hidden">Nuevo informe</span><span className="hidden sm:inline">Nuevo informe diario</span>
              </button>
            ) : configOtro?.onNuevo ? (
              <button type="button" onClick={configOtro.onNuevo} className="bg-[#0E4660] text-white px-3 py-2 sm:py-1.5 rounded-md text-xs font-bold hover:bg-[#0a3549] flex items-center justify-center gap-1.5 whitespace-nowrap">
                <Plus size={14} /> Nuevo informe
              </button>
            ) : null}
          </div>
        </div>

        <div role="tablist" aria-label="Tipo de informe" className="scroll-x-oculto -mx-5 px-5 pb-1 flex gap-2 overflow-x-auto">
          {TIPOS_TAB.map(t => {
            const activo = !verAnteriores && tipoTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={activo}
                onClick={() => { setVerAnteriores(false); onTipoTabChange(t.key); }}
                className={`shrink-0 whitespace-nowrap flex items-center justify-center gap-2 px-3 lg:px-4 py-2 rounded-lg text-sm font-bold border transition-colors ${
                  activo ? 'bg-[#0E4660] text-white border-[#0E4660]' : 'bg-white text-[#0E4660] border-[#DCE1E6] hover:bg-[#f0f6fb]'
                }`}
              >
                <span className="sm:max-lg:hidden">{t.icono}</span> {t.titulo}
                <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${activo ? 'bg-white/20' : 'bg-gray-100 text-gray-500'}`}>{t.count}</span>
              </button>
            );
          })}
          <button type="button" role="tab" aria-selected={verAnteriores} onClick={() => setVerAnteriores(true)}
            className={`shrink-0 whitespace-nowrap flex items-center justify-center gap-2 px-3 lg:px-4 py-2 rounded-lg text-sm font-bold border transition-colors ${
              verAnteriores ? 'bg-[#0E4660] text-white border-[#0E4660]' : 'bg-white text-[#0E4660] border-[#DCE1E6] hover:bg-[#f0f6fb]'
            }`}>
            <span className="sm:max-lg:hidden"><History size={15} /></span> Semanas anteriores
            <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${verAnteriores ? 'bg-white/20' : 'bg-gray-100 text-gray-500'}`}>{totalAnteriores}</span>
          </button>
        </div>

        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar por fecha, persona, sitio o turno"
            aria-label="Buscar borradores"
            className="w-full rounded-lg border border-[#DCE1E6] bg-white py-2.5 pl-10 pr-10 text-sm text-[#222] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0E4660]/30"
          />
          {buscando && (
            <button type="button" onClick={() => setBusqueda('')} aria-label="Limpiar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-[#0E4660]">
              <X size={15} />
            </button>
          )}
        </div>

        {verAnteriores ? (
          <div className="space-y-4">
            <div className="panel p-5">
              <h2 className="font-display font-bold text-lg text-[#0E4660]">Semanas anteriores · {tituloTab}</h2>
              <p className="text-xs text-gray-500">Semanas ya terminadas, de la más reciente a la más antigua. Abre una para ver sus informes.</p>
            </div>
            {totalAnteriores === 0 ? (
              <div className="panel p-8 text-center text-sm text-gray-500">No hay semanas anteriores guardadas para {tituloTab}.</div>
            ) : (
              <div className="space-y-3">
                {gruposAnteriores.map(({ semana: sem, entries }, indice) => (
                    <details key={sem.inicio} open={indice === 0} className="group rounded-lg border border-[#dce1e6] bg-white">
                      <summary className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 cursor-pointer select-none">
                        <span className="flex items-center gap-2 text-sm font-bold text-[#0E4660]">
                          <ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden="true" />
                          Turno {sem.letra} · {rangoSemana(sem)}
                        </span>
                        <span className="rounded-full bg-[#eef5fb] px-3 py-0.5 text-xs font-bold text-[#0E4660]">
                          {entries.length} informe{entries.length === 1 ? '' : 's'}
                        </span>
                      </summary>
                      <div className="space-y-3 border-t border-[#eef1f2] px-4 pb-4 pt-3">
                        {entries.map(renderEntry)}
                      </div>
                    </details>
                ))}
              </div>
            )}
          </div>
        ) : tipoTab === 'diario' ? (
          <>
            <div className="panel p-5">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <CalendarDays size={18} className="text-[#0E4660]" />
                <h2 className="font-display font-bold text-lg text-[#0E4660]">Turno {semana.letra} · {rangoSemana(semana)}</h2>
                {chipEnTurno}
              </div>
              <p className="hidden sm:block text-xs text-gray-500">{explicacionTurno}</p>
              <details className="sm:hidden text-xs text-gray-500">
                <summary className="cursor-pointer font-bold text-[#0E4660]">¿Cómo cambia el estado de cada informe?</summary>
                <p className="mt-1.5">{explicacionTurno}</p>
              </details>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm text-gray-500 mt-3">
                <span className="font-bold text-[#0E4660] whitespace-nowrap">{tituloTab}</span>
                <span>{finalizados} finalizado{finalizados === 1 ? '' : 's'} · {enCurso} en curso{noRealizados ? ` · ${noRealizados} no realizado${noRealizados === 1 ? '' : 's'}` : ''} · de {DIAS_POR_TURNO} días</span>
              </div>
              {tabVisible === 'noche' && onSemanaNocheNoRealizada && (
                <div className="mt-3 p-3 rounded-md border border-[#EEF1F3] bg-[#F6F8FA] space-y-2">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span id="switch-noche-titulo" className="font-bold text-[#0E4660]">Turno noche no realizado esta semana</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={semanaNocheNoRealizada}
                      aria-labelledby="switch-noche-titulo"
                      disabled={guardandoSemana || lista.length === 0}
                      onClick={() => {
                        if (!semanaNocheNoRealizada) { setPidiendoMotivo(true); return; }
                        setGuardandoSemana(true);
                        void onSemanaNocheNoRealizada(false, null)
                          .catch(() => window.alert('No se pudo reactivar el turno noche. Revisa la conexión e inténtalo de nuevo.'))
                          .finally(() => setGuardandoSemana(false));
                      }}
                      className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${semanaNocheNoRealizada ? 'bg-[#1e8e3e]' : 'bg-gray-300'}`}
                    >
                      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${semanaNocheNoRealizada ? 'translate-x-5' : 'translate-x-0.5'}`} />
                    </button>
                  </div>
                  {semanaNocheNoRealizada && (
                    <p className="text-xs text-[#1e6b34]"><strong>Motivo:</strong> {lista.find(b => b.sinTurnoMotivo)?.sinTurnoMotivo || 'sin motivo'}. Los informes de noche de esta semana están bloqueados.</p>
                  )}
                  {pidiendoMotivo && (
                    <div className="space-y-2">
                      <textarea
                        value={motivoSemana}
                        onChange={e => setMotivoSemana(e.target.value)}
                        rows={2}
                        autoFocus
                        placeholder="¿Por qué no se hará turno noche esta semana? Ej.: sin personal, feriado…"
                        className="w-full p-2 border border-[#DCE1E6] rounded-md text-sm bg-white"
                      />
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => { setPidiendoMotivo(false); setMotivoSemana(''); }} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold">Cancelar</button>
                        <button
                          type="button"
                          disabled={!motivoSemana.trim() || guardandoSemana}
                          onClick={() => {
                            const m = motivoSemana.trim();
                            setGuardandoSemana(true);
                            void onSemanaNocheNoRealizada(true, m)
                              .then(() => { setPidiendoMotivo(false); setMotivoSemana(''); })
                              .catch(error => window.alert(error instanceof Error ? error.message : 'No se pudo marcar el turno noche.'))
                              .finally(() => setGuardandoSemana(false));
                          }}
                          className="bg-[#a32626] text-white px-3 py-1.5 rounded-md text-xs font-bold disabled:opacity-50"
                        >
                          Marcar semana no realizada
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className="w-full h-2 bg-gray-100 rounded-full mt-1.5 overflow-hidden flex">
                {/* Verde: finalizados y no realizados (resueltos); amarillo: en curso. */}
                <div className="h-full bg-green-500 transition-all" style={{ width: `${Math.min(100, ((finalizados + noRealizados) / DIAS_POR_TURNO) * 100)}%` }} />
                <div className="h-full bg-[#F5B300] transition-all" style={{ width: `${Math.min(100 - ((finalizados + noRealizados) / DIAS_POR_TURNO) * 100, (enCurso / DIAS_POR_TURNO) * 100)}%` }} />
              </div>
            </div>

            <div role="tablist" aria-label="Turno" className="flex gap-2">
              {pestanas.map(t => {
                const activo = tabVisible === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={activo}
                    onClick={() => onTabChange(t.key)}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-lg text-sm font-bold border whitespace-nowrap transition-colors ${
                      activo
                        ? 'bg-[#0E4660] text-white border-[#0E4660]'
                        : 'bg-white text-[#0E4660] border-[#DCE1E6] hover:bg-[#f0f6fb]'
                    }`}
                  >
                    {t.icono} <span><span className="hidden sm:inline">Turno </span>{t.titulo.replace(/^Turno /, '')}</span>
                    <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${activo ? 'bg-white/20' : 'bg-gray-100 text-gray-500'}`}>
                      {delTurnoActual(t.key).length}
                    </span>
                  </button>
                );
              })}
            </div>

            <div role="radiogroup" aria-label="Filtrar informes" className="scroll-x-oculto -mx-5 px-5 flex gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible">
              {FILTROS_BORRADOR.map(f => (
                <button key={f.valor} type="button" role="radio" aria-checked={filtro === f.valor} onClick={() => elegirFiltro(f.valor)}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold ${filtro === f.valor ? 'bg-[#0E4660] text-white border-[#0E4660]' : 'bg-white text-[#0E4660] border-[#DCE1E6] hover:bg-[#f0f6fb]'}`}>
                  {f.etiqueta}
                </button>
              ))}
            </div>

            {barraSeleccion(listaFiltrada.filter(seleccionableDiario).map(b => b.id))}
            {lista.length === 0 ? (
              <div className="panel p-8 text-center text-gray-500">
                <FolderOpen size={32} className="mx-auto mb-2 text-gray-300" />
                <p className="text-sm">
                  {borradores.length === 0
                    ? 'Aún no hay borradores. Los informes del turno aparecerán aquí automáticamente; también puedes crear uno con "Nuevo informe diario".'
                    : `No hay informes de ${tituloTab} en esta semana del Turno ${semana.letra}.`}
                </p>
              </div>
            ) : (
              listaFiltrada.length === 0 ? (
                <div className="panel p-6 text-center text-sm text-gray-500">No hay informes con este filtro en esta semana.</div>
              ) : (
                <div className="space-y-3">{listaFiltrada.map(renderEntry)}</div>
              )
            )}

          </>
        ) : (
          <>
            <div className="panel p-5">
              <div className="flex items-start gap-2 mb-1">
                <span className="mt-1 shrink-0">{configOtro?.icono}</span>
                <h2 className="font-display font-bold text-lg leading-tight text-[#0E4660]">{configOtro?.titulo}</h2>
              </div>
              <p className="hidden sm:block text-xs text-gray-500">{explicacionOtros}</p>
              <details className="sm:hidden text-xs text-gray-500">
                <summary className="cursor-pointer font-bold text-[#0E4660]">¿Cómo se guardan estos borradores?</summary>
                <p className="mt-1.5">{explicacionOtros}</p>
              </details>
            </div>

            {barraSeleccion(visiblesOtros.map(e => e.id))}
            {(configOtro?.lista.length ?? 0) === 0 ? (
              <div className="panel p-8 text-center text-gray-500">
                <FolderOpen size={32} className="mx-auto mb-2 text-gray-300" />
                <p className="text-sm">{configOtro?.vacio}</p>
              </div>
            ) : gruposOtro ? (
              <div className="space-y-5">
                {gruposOtro.map(grupo => (
                  <section key={grupo.clave} className="space-y-3">
                    <div className="text-sm font-bold text-[#0E4660]">
                      {grupo.titulo}
                      <span className="ml-2 text-xs font-normal text-gray-500">
                        {grupo.lista.length} borrador{grupo.lista.length === 1 ? '' : 'es'}
                      </span>
                    </div>
                    {grupo.lista.length === 0 ? (
                      <p className="panel p-4 text-center text-sm text-gray-500">{grupo.vacio}</p>
                    ) : (
                      listaConFinalizados(grupo.lista)
                    )}
                  </section>
                ))}
              </div>
            ) : (
              configOtro?.lista.filter(buscarOtro).length === 0 ? (
                <div className="panel p-6 text-center text-sm text-gray-500">No hay borradores que coincidan con la búsqueda.</div>
              ) : (
                listaConFinalizados(configOtro?.lista.filter(buscarOtro) ?? [])
              )
            )}
          </>
        )}
      </main>

      {nuevoOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center" onClick={() => setNuevoOpen(false)}>
          <div className="modal-anim w-full max-w-md bg-white rounded-xl p-6 shadow-xl space-y-4" onClick={event => event.stopPropagation()}>
            <h2 className="text-lg font-bold text-[#0E4660]">Nuevo informe diario</h2>
            <p className="text-sm text-gray-600">{mostrarNoche ? 'Parte en blanco con la fecha de hoy. ¿De qué turno?' : 'Parte en blanco con la fecha de hoy.'}</p>
            <div className={mostrarNoche ? 'grid grid-cols-2 gap-2' : undefined}>
              <button
                type="button"
                onClick={() => { setNuevoOpen(false); onNew('dia'); }}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-md text-sm font-bold border border-[#DCE1E6] text-[#0E4660] hover:bg-[#f0f6fb]"
              >
                <Sun size={15} /> Turno Día
              </button>
              {mostrarNoche && (
                <button
                  type="button"
                  onClick={() => { setNuevoOpen(false); onNew('noche'); }}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-md text-sm font-bold bg-[#0E4660] text-white hover:bg-[#0a3549]"
                >
                  <Moon size={15} /> Turno Noche
                </button>
              )}
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setNuevoOpen(false)} className="border border-[#DCE1E6] text-[#333] rounded-md px-3 py-2 text-sm font-bold hover:bg-gray-50">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmarEliminarSel && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center">
          <div className="modal-anim w-full max-w-md bg-white rounded-xl p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-red-700">Eliminar {seleccionados.size} borrador{seleccionados.size === 1 ? '' : 'es'}</h2>
            <p className="text-sm text-gray-600">Se eliminan de la nube junto con sus fotos. Esta acción no se puede deshacer.</p>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={eliminandoSel} onClick={() => setConfirmarEliminarSel(false)} className="border border-[#DCE1E6] text-[#333] rounded-md px-3 py-2 text-sm font-bold hover:bg-gray-50 disabled:opacity-40">
                Cancelar
              </button>
              <button type="button" disabled={eliminandoSel} onClick={() => void eliminarSeleccionados()} className="bg-red-700 text-white rounded-md px-3 py-2 text-sm font-bold hover:bg-red-800 disabled:opacity-40">
                {eliminandoSel ? 'Eliminando…' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center">
          <div className="modal-anim w-full max-w-md bg-white rounded-xl p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-[#0E4660]">Eliminar borrador</h2>
            <p className="text-sm text-gray-600">Esta acción no se puede deshacer. ¿Deseas eliminar este borrador?</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteId(null)} className="border border-[#DCE1E6] text-[#333] rounded-md px-3 py-2 text-sm font-bold hover:bg-gray-50">
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => { onDelete(confirmDeleteId); setConfirmDeleteId(null); }}
                className="bg-red-700 text-white rounded-md px-3 py-2 text-sm font-bold hover:bg-red-800"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteOtro && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center">
          <div className="modal-anim w-full max-w-md bg-white rounded-xl p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-[#0E4660]">Eliminar borrador</h2>
            <p className="text-sm text-gray-600">Esta acción no se puede deshacer. ¿Deseas eliminar este borrador?</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteOtro(null)} className="border border-[#DCE1E6] text-[#333] rounded-md px-3 py-2 text-sm font-bold hover:bg-gray-50">
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => { confirmDeleteOtro.onConfirm(); setConfirmDeleteOtro(null); }}
                className="bg-red-700 text-white rounded-md px-3 py-2 text-sm font-bold hover:bg-red-800"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}