// Informe Diario: formulario del informe de turno (datos generales, actividades, personal, fotos y evidencias).
// Guarda el borrador en la nube y en un respaldo local, y genera el Word con el formato de PSINet.


import CuentaCabecera from '../../componentes/CuentaCabecera';
import { MOTIVO_FECHA, MOTIVO_SOLO_LECTURA } from '../../datos/permisosInforme';
import { useState } from 'react';
import { ACTIVIDAD_CHECKLIST } from '../checklist/enviarDiario';
import { checklistHojasComoPdf } from '../checklist/checklistPdf';
import { hojasDelChecklist } from './mezclaFotos';
import { descargarPdf, urlDePdf } from '../../lib/imprimir';
import { FileDown, ChevronDown, Trash2, ClipboardList, Users, ListChecks, BatteryCharging, MessageSquare, Camera, Loader2, ArrowLeft, Plus, GripVertical, Copy, LayoutGrid, X as Cerrar, CheckCircle2, RotateCcw, Lock } from 'lucide-react';
import logoPsinet from "../../assets/logo_psinet.png";
import logoEdificio from "../../assets/LogoEdificio.png";
import BotonAccionesInforme from '../../componentes/BotonAccionesInforme';

import VisorFoto from '../../componentes/VisorFoto';
import { fotoConBloque } from '../../componentes/fotosDelVisor';
import { gruposTareas } from '../../datos/catalogos';
import EscanerDocumento from '../../componentes/EscanerDocumento';
import TextoQueCrece from '../../componentes/TextoQueCrece';

import { VERTIV_CARROS_FLAT, VERTIV_ITEMS, CUADRO_VERTIV_SITIOS, leyendaCuadroVertiv } from '../../datos/plantillaWord';

import { ACTIVIDAD_SUGERIDA_MANTENCION, getDefaultPersonal } from './constantes';
import { creadoPorDiario } from '../../datos/divisiones';
import type { InformeDiarioEstado } from './useInformeDiario';
import { esRegistroGG, esReportabilidadGG, tieneReportabilidadGG } from '../estadoGeneradores';
import { esSemillaSinEditar } from '../../datos/borradoresDiario';
import { formatFechaLarga, nombreDiaSemana } from '../../datos/fechas';
import { useImagenGG } from '../useImagenEstadoGG';
import DecoracionTemporada from '../../componentes/DecoracionTemporada';

/** Quitar una fila: con texto en pantallas anchas y como papelero en el celular (deja más espacio al campo). */
function BotonQuitar({ onClick, etiqueta }: { onClick: () => void; etiqueta: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={etiqueta} title={etiqueta}
      className="inline-flex h-9 w-9 items-center justify-center rounded bg-red-50 text-xs font-bold text-red-700 hover:bg-red-100 sm:h-auto sm:w-auto sm:px-2 sm:py-1">
      <Trash2 size={15} className="sm:hidden" aria-hidden="true" />
      <span className="hidden sm:inline">Quitar</span>
    </button>
  );
}

interface InformeDiarioProps {
  d: InformeDiarioEstado;
  volverABorradores: () => void;
  goToNewInforme: (turnoElegido?: 'dia' | 'noche') => void;
}

/** Pantalla del Informe Diario: formulario, evidencias fotográficas y botón para generar el Word. */
export default function InformeDiario({ d, volverABorradores, goToNewInforme }: InformeDiarioProps) {
  const {
    division,
    config,
    actividades,
    actividadesDrag,
    assignFileToSlot,
    assignVertivCarroPhoto,
    assignVertivItemPhoto,
    carroMantencion,
    cerrarModalMantencion,
    clearVertivCarroPhoto,
    clearVertivItemPhoto,
    handleRemoveObservacion,
    closeDocumentScanner,
    confirmRemovePhotoSlot,
    confirmScannedDocument,
    confirmarMantencionCarro,
    continueDraft,
    creadoCargo,
    creadoNombre,
    draftPromptOpen,
    evidenceBlocks,
    fecha,
    fotoAmpliada,
    generarDocumento,
    handleAddActividad,
    handleAddGenericBlock,
    indiceCuadroVertiv,
    asegurarCuadroVertiv,
    limpiarFotoCuadroVertiv,
    handleAddPersonal,
    handleAddPhotoSlot,
    handleCopiarFoto,
    handleLetraTurnoChange,
    handleRemoveActividad,
    handleRemovePersonal,
    handleSelectEvidenceSlot,
    handleSelectVertivSlot,
    handleUpdateActividad,
    handleUpdatePersonal,
    isGenerating,
    letraTurno,
    mantencionModalOpen,
    observaciones,
    openDocumentScanner,
    personal,
    personalDrag,
    photoRemovalRequest,
    requestRemovePhotoSlot,
    resetActividades,
    resetPersonal,
    scannerTarget,
    selectedActividadSugerida,
    selectedEvidenceSlot,
    selectedPersonalSugerido,
    selectedVertivSlot,
    setCarroMantencion,
    setCreadoCargo,
    setCreadoNombre,
    setEvidenceBlocks,
    setFecha,
    setFotoAmpliada,
    setMantencionModalOpen,
    setObservaciones,
    setPhotoRemovalRequest,
    setSelectedActividadSugerida,
    setSelectedPersonalSugerido,
    startNewReport,
    toastMessage,
    turno,
    vertivCarroPhotos,
    vertivItemPhotos,
  } = d;

  // Bloques de GG sin foto cargada: el Word lleva una imagen automática a la fecha del informe (aquí, su vista previa).
  // "Reportabilidad de GG": el estado de los generadores. "Registro de mantenimiento de GG.": la tabla de mantenimiento.
  // Si se carga una foto, va la foto.
  const conGG = tieneReportabilidadGG(division);
  const bloqueSinFoto = (b?: (typeof evidenceBlocks)[number]) => !!b && !b.sinImagenAutomatica && b.photos.length > 0 && !b.photos.some(Boolean);
  const bloqueReportabilidadGG = conGG ? evidenceBlocks.find(b => !b.cuadroVertiv && esReportabilidadGG(b.title)) : undefined;
  const bloqueRegistroGG = conGG ? evidenceBlocks.find(b => !b.cuadroVertiv && esRegistroGG(b.title)) : undefined;
  const vistaEstadoGG = useImagenGG('estado', division, fecha || null, bloqueSinFoto(bloqueReportabilidadGG));
  const vistaTablaGG = useImagenGG('tabla', division, fecha || null, bloqueSinFoto(bloqueRegistroGG));
  const automaticaDe = (block: (typeof evidenceBlocks)[number]) =>
    block.id === bloqueReportabilidadGG?.id && bloqueSinFoto(bloqueReportabilidadGG)
      ? { vista: vistaEstadoGG, que: 'el estado de los generadores', donde: '', sinDatos: 'No hay reportes de GG para armar la imagen automática' }
      : block.id === bloqueRegistroGG?.id && bloqueSinFoto(bloqueRegistroGG)
        ? { vista: vistaTablaGG, que: 'la tabla de mantenimiento de GG', donde: ', en una hoja horizontal al final del informe', sinDatos: 'No se pudo leer la tabla de mantenimiento para la imagen automática' }
        : null;

  // Fecha del turno: en un informe con fotos (o finalizado), cambiarla mueve el informe entero a otro día y el día
  // original queda sin informe. Por eso no se cambia escribiendo en el campo: se confirma en una ventana.
  const informeConTrabajo = d.estadoEnLista === 'finalizado' || Boolean(d.finalizadoEn)
    || evidenceBlocks.some(b => b.photos.some(Boolean)) || vertivCarroPhotos.some(Boolean) || vertivItemPhotos.some(Boolean);
  const [fechaNueva, setFechaNueva] = useState<string | null>(null);
  const fechaPermitida = (f: string) => !d.fechasPermitidas || (f >= d.fechasPermitidas.min && f <= d.fechasPermitidas.max);
  const diaConFecha = (iso: string) => `${nombreDiaSemana(iso)} ${formatFechaLarga(iso)}`;
  const otroInformeEnFechaNueva = fechaNueva !== null && fechaNueva !== fecha && d.borradores.some(b =>
    b.id !== d.currentDraftId && b.fecha === fechaNueva && b.turno === turno && !esSemillaSinEditar(b));

  // Turno noche que no se realizó: pide el motivo antes de marcarlo.
  const { sinTurno, sinTurnoMotivo, alternarSinTurno } = d;
  const [modalSinTurno, setModalSinTurno] = useState(false);
  const [motivoSinTurno, setMotivoSinTurno] = useState('');

  // Exporta a PDF las hojas del checklist de camioneta que hay en el bloque.
  const exportarChecklistPdf = async (block: (typeof evidenceBlocks)[number]) => {
    try {
      const urls = hojasDelChecklist(block).map(h => block.photos[h.indice]).filter((u): u is string => !!u);
      const bytes = await checklistHojasComoPdf(urls);
      descargarPdf(urlDePdf(bytes), `Checklist_camioneta_${fecha}.pdf`);
    } catch (error) {
      console.error('No se pudo exportar el checklist a PDF:', error);
      window.alert('No se pudo exportar el checklist a PDF. Revisa la conexión e inténtalo de nuevo.');
    }
  };

  return (
    <div className="min-h-screen text-[#222] font-sans pb-20">
      {/* Header */}
      <header className="site-header">
        <div className="site-header__inner">
          <div className="flex items-center gap-4 py-3 px-5 flex-1 min-w-0">
            <div className="site-header__plate">
              <img src={logoPsinet} alt="PSINet" />
            </div>
            <div className="min-w-0">
              <div className="site-header__title font-display font-bold text-xl leading-tight truncate">
                Reporte diario de actividades
              </div>
              <div className="site-header__meta text-xs truncate">
                {config.sigla} / Turno {letraTurno} · 2026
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

      <DecoracionTemporada fecha={fecha} />

      {/* Turno noche no realizado: solo el motivo, sin campos vacíos. */}
      {sinTurno ? (
        <main className="max-w-[900px] mx-auto p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={volverABorradores} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8] flex items-center gap-1.5">
              <ArrowLeft size={14} /> Volver a borradores
            </button>
            {!d.soloLectura && (
              <button type="button" onClick={() => void alternarSinTurno(null)} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8]">
                Reactivar turno
              </button>
            )}
          </div>
          <section className="panel p-5 space-y-3 border-l-4 border-[#1e8e3e]">
            <h2 className="font-display font-bold text-lg text-[#1e6b34]">Turno noche no realizado</h2>
            <p className="text-sm"><strong>Motivo:</strong> {sinTurnoMotivo || 'Sin motivo registrado.'}</p>
            <p className="text-xs text-gray-500">Este turno no aparece como faltante y no cuenta en los KPI. Si se realizó, reactívalo con el botón de arriba.</p>
          </section>
        </main>
      ) : (
      /* Main Container */
      <main className="max-w-[900px] mx-auto p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={volverABorradores} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8] flex items-center gap-1.5">
            <ArrowLeft size={14} /> Volver a borradores
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {d.estadoEnLista === 'finalizado' && (
              <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-md bg-green-100 text-green-700"><CheckCircle2 size={14} /> Finalizado</span>
            )}
            {!d.soloLectura && turno === 'noche' && (
              sinTurno ? (
                <button type="button" onClick={() => void alternarSinTurno(null)} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8]">
                  Reactivar turno
                </button>
              ) : (
                <button type="button" onClick={() => setModalSinTurno(true)} className="btn-outline text-[#a32626] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#fbe9e9]">
                  Turno no realizado
                </button>
              )
            )}
            {d.soloLectura ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-md bg-[#fff4d6] text-[#7a5600]"><Lock size={13} /> Solo lectura</span>
            ) : d.finalizadoEn ? (
              <button type="button" onClick={() => void d.alternarFinalizado()} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8] flex items-center gap-1.5">
                <RotateCcw size={14} /> Reabrir informe
              </button>
            ) : d.estadoEnLista ? (
              <button type="button" onClick={() => void d.alternarFinalizado()} className="btn-outline text-green-700 px-3 py-1.5 rounded-md text-xs font-bold hover:bg-green-50 flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Finalizar informe
              </button>
            ) : null}
            <button type="button" onClick={() => goToNewInforme()} className="bg-[#0E4660] text-white px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#0a3549] flex items-center gap-1.5">
              <Plus size={14} /> Nuevo informe
            </button>
          </div>
        </div>

        {d.soloLectura && (
          <div role="status" className="panel p-4 border-l-4 border-[#d39b00] flex items-start gap-3">
            <Lock size={18} className="text-[#9a6c00] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm">
              <p className="font-bold text-[#0E4660]">Solo lectura</p>
              <p className="text-gray-600 text-xs mt-0.5">{MOTIVO_SOLO_LECTURA} Puedes revisarlo y generar el Word.</p>
            </div>
          </div>
        )}

        {/* Informe de otro turno o de un día anterior sin permiso: todos los campos quedan bloqueados. */}
        <fieldset disabled={d.soloLectura} className={`space-y-4 min-w-0 border-0 p-0 m-0${d.soloLectura ? ' solo-lectura' : ''}`}>
        {/* Section 1: Datos Generales */}
        <details open className="panel p-5">
          <summary className="panel__summary font-display font-bold text-lg">
            <ClipboardList size={18} className="panel__summary-icon" strokeWidth={2.2} />
            1. Datos generales
            <ChevronDown size={16} className="panel__summary-chevron" />
          </summary>
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#6B6B6B] font-bold mb-1">Tipo de turno</label>
                {/* El turno (Día o Noche) se elige al crear o abrir el informe desde el Panel o Borradores; aquí solo se muestra. */}
                <p className="inline-block text-sm font-bold text-[#0E4660] bg-[#F4F6F8] border border-[#DCE1E6] rounded-md px-3 py-1.5 mt-1">
                  {turno === 'noche' ? 'Turno Noche' : 'Turno Día'}
                </p>
                {turno === 'noche' && (
                  <p className="text-[11px] text-[#0E4660] bg-[#E8F1FB] border border-[#cfe1f5] rounded-md px-2 py-1 mt-2">
                    Turno Noche: la plantilla de "Actividades Diarias" cambia a la lista fija de noche, y se agregará automáticamente {config.vertiv ? 'el bloque "Verificación de la Gestión en Planta Rectificadora Vertiv" junto con ' : ''}la hoja final de Indicadores Técnicos / Observaciones.
                  </p>
                )}
              </div>
              <div>
                <label htmlFor={informeConTrabajo ? undefined : 'fecha-turno'} className="block text-xs text-[#6B6B6B] font-bold mb-1">Fecha del turno</label>
                {informeConTrabajo ? (
                  <div className="flex items-center gap-2">
                    <p className="flex-1 min-w-0 p-2 border border-[#DCE1E6] rounded-md text-sm bg-[#F4F6F8] first-letter:uppercase">{diaConFecha(fecha)}</p>
                    <button type="button" onClick={() => setFechaNueva(fecha)} className="btn-outline text-[#0E4660] px-3 py-2 rounded-md text-xs font-bold hover:bg-[#d5e7f8] shrink-0">
                      Cambiar fecha
                    </button>
                  </div>
                ) : (
                  <>
                    <input id="fecha-turno" type="date" value={fecha} min={d.fechasPermitidas?.min} max={d.fechasPermitidas?.max}
                      onChange={e => { if (fechaPermitida(e.target.value)) setFecha(e.target.value); else d.showToast(MOTIVO_FECHA, true); }}
                      className="w-full p-2 border border-[#DCE1E6] rounded-md text-sm" />
                    {d.fechasPermitidas && <p className="text-[11px] text-gray-500 mt-1">Solo fechas de tu turno en curso (los 7 días de esta semana).</p>}
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#6B6B6B] font-bold mb-1">Creado por (Supervisor a cargo)</label>
                <select
                  value={creadoNombre}
                  onChange={e => {
                    const selected = creadoPorDiario(division).find(option => option.nombre === e.target.value);
                    if (selected) {
                      setCreadoNombre(selected.nombre);
                      setCreadoCargo(selected.cargo);
                    }
                  }}
                  className="w-full p-2 border border-[#DCE1E6] rounded-md text-sm"
                >
                  {/* Supervisor que no está en la lista (de un informe importado o antiguo): se muestra tal cual,
                      en vez de que la lista muestre a otro mientras el Word lleva este. */}
                  {creadoNombre && !creadoPorDiario(division).some(option => option.nombre === creadoNombre) && (
                    <option value={creadoNombre}>{creadoNombre}</option>
                  )}
                  {creadoPorDiario(division).map(option => (
                    <option key={option.nombre} value={option.nombre}>{option.nombre}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#6B6B6B] font-bold mb-1">Cargo</label>
                <input type="text" value={creadoCargo} readOnly className="w-full p-2 border border-[#DCE1E6] rounded-md text-sm bg-gray-50" />
              </div>
            </div>
          </div>
        </details>

        {/* Section 2: Personal en Turno */}
        <details open className="panel p-5">
          <summary className="panel__summary font-display font-bold text-lg">
            <Users size={18} className="panel__summary-icon" strokeWidth={2.2} />
            2. Personal en Turno
            <ChevronDown size={16} className="panel__summary-chevron" />
          </summary>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-3 p-2 rounded-md bg-[#E8F1FB] border border-[#cfe1f5]">
            <span className="text-xs text-[#0E4660] font-bold">Personal predeterminado:</span>
            <label className="text-sm flex items-center gap-1.5 cursor-pointer">
              <input type="radio" name="letraTurno" checked={letraTurno === 'A'} onChange={() => handleLetraTurnoChange('A')} /> Turno A
            </label>
            <label className="text-sm flex items-center gap-1.5 cursor-pointer">
              <input type="radio" name="letraTurno" checked={letraTurno === 'B'} onChange={() => handleLetraTurnoChange('B')} /> Turno B
            </label>
            <span className="text-[11px] text-gray-500">Mostrando {personal.length} personas del Turno {letraTurno}</span>
          </div>

          <p className="text-xs text-gray-400 mb-1.5 flex items-center gap-1"><GripVertical size={12} /> Arrastra <GripVertical size={12} className="inline -ml-1" /> para reordenar el personal.</p>
          <table className="w-full border-collapse mb-3 text-sm">
            <tbody>
              {personal.map((p, i) => (
                <tr key={i} ref={personalDrag.setRowRef(i)} className={`border-b border-gray-100 ${personalDrag.dragIndex === i ? 'bg-[#E8F1FB]' : ''}`}>
                  <td className="w-8 p-1 text-center">
                    <button
                      type="button"
                      {...personalDrag.bind(i)}
                      className="cursor-grab active:cursor-grabbing text-gray-400 hover:text-[#0E4660] p-1 touch-none select-none"
                      aria-label="Arrastrar para reordenar esta persona"
                      title="Arrastrar para reordenar"
                    >
                      <GripVertical size={16} />
                    </button>
                  </td>
                  <td className="p-1">
                    <div className="grid gap-1 sm:grid-cols-[minmax(0,52fr)_minmax(0,48fr)] sm:gap-2">
                      <input type="text" value={p.nombre} onChange={e => handleUpdatePersonal(i, 'nombre', e.target.value)} placeholder="Nombre" aria-label={`Nombre de la persona ${i + 1}`} className="w-full p-1.5 border border-[#DCE1E6] rounded" />
                      <input type="text" value={p.cargo} onChange={e => handleUpdatePersonal(i, 'cargo', e.target.value)} placeholder="Cargo" aria-label={`Cargo de la persona ${i + 1}`} className="w-full px-1.5 py-1 sm:py-1.5 border border-[#DCE1E6] rounded text-[13px] sm:text-sm" />
                    </div>
                  </td>
                  <td className="w-px p-1 text-right">
                    <BotonQuitar onClick={() => handleRemovePersonal(i)} etiqueta={`Quitar a ${p.nombre || `la persona ${i + 1}`}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-wrap gap-2.5 mt-2.5">
            <select value={selectedPersonalSugerido} onChange={e => setSelectedPersonalSugerido(e.target.value)} className="flex-1 min-w-[220px] p-2 border border-[#DCE1E6] rounded-md text-sm">
              <option value="">-- Seleccionar integrante del equipo --</option>
              <optgroup label={`Turno ${letraTurno}`}>
                {getDefaultPersonal(letraTurno, division).map(p => (
                  <option key={p.nombre} value={`${p.nombre}|${p.cargo}`}>{p.nombre} - {p.cargo}</option>
                ))}
              </optgroup>
              <optgroup label="Otros">
                {config.personalSugerido.map(p => (
                  <option key={p.nombre} value={`${p.nombre}|${p.cargo}`}>{p.nombre} - {p.cargo}</option>
                ))}
              </optgroup>
            </select>
            <button onClick={() => {
              if (selectedPersonalSugerido) {
                const [n, c] = selectedPersonalSugerido.split('|');
                handleAddPersonal(n, c);
                setSelectedPersonalSugerido('');
              }
            }} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8]">
              + Insertar persona
            </button>
          </div>

          <div className="flex flex-wrap gap-2 mt-2">
            <button onClick={() => handleAddPersonal()} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8]">
              + Agregar persona en blanco
            </button>
            <button onClick={resetPersonal} className="bg-[#FFF3CD] text-[#856404] px-3 py-1.5 rounded-md text-xs font-bold border border-[#FFEEBA] hover:bg-[#ffe8a1]">
              ↺ Reiniciar a lista por defecto
            </button>
          </div>
        </details>

        {/* Section 3: Actividades Diarias */}
        <details open className="panel p-5">
          <summary className="panel__summary font-display font-bold text-lg">
            <ListChecks size={18} className="panel__summary-icon" strokeWidth={2.2} />
            3. Actividades Diarias
            <ChevronDown size={16} className="panel__summary-chevron" />
          </summary>

          <p className="text-xs text-gray-400 mb-1.5 flex items-center gap-1"><GripVertical size={12} /> Arrastra <GripVertical size={12} className="inline -ml-1" /> para reordenar las actividades.</p>
          <table className="w-full border-collapse mb-3 text-sm">
            <tbody>
              {actividades.map((act, i) => (
                <tr key={i} ref={actividadesDrag.setRowRef(i)} className={`border-b border-gray-100 ${actividadesDrag.dragIndex === i ? 'bg-[#E8F1FB]' : ''}`}>
                  <td className="w-8 p-1 text-center">
                    <button
                      type="button"
                      {...actividadesDrag.bind(i)}
                      className="cursor-grab active:cursor-grabbing text-gray-400 hover:text-[#0E4660] p-1 touch-none select-none"
                      aria-label="Arrastrar para reordenar esta actividad"
                      title="Arrastrar para reordenar"
                    >
                      <GripVertical size={16} />
                    </button>
                  </td>
                  <td className="p-1">
                    <TextoQueCrece value={act} onChange={v => handleUpdateActividad(i, v)} aria-label={`Actividad ${i + 1}`} className="block w-full p-1.5 border border-[#DCE1E6] rounded" />
                  </td>
                  <td className="w-px p-1 text-right whitespace-nowrap">
                    <BotonQuitar onClick={() => handleRemoveActividad(i)} etiqueta={`Quitar la actividad ${i + 1}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-wrap gap-2.5 mt-2.5">
            <select value={selectedActividadSugerida} onChange={e => setSelectedActividadSugerida(e.target.value)} className="flex-1 min-w-[220px] p-2 border border-[#DCE1E6] rounded-md text-sm">
              <option value="">-- Seleccionar actividad extra sugerida --</option>
              <optgroup label="Actividades frecuentes">
                <option value="Reunión de tronadura">Reunión de tronadura</option>
                <option value="Test de alcohol y drogas">Test de alcohol y drogas</option>
                <option value="Reunión de inicio de TDFS">Reunión de inicio de TDFS</option>
                <option value="Movimiento de carro">Movimiento de carro</option>
                <option value={ACTIVIDAD_SUGERIDA_MANTENCION}>Mantenimiento preventivo</option>
                <option value="Reunion de cierre TDFS">Reunion de cierre TDFS</option>
                <option value="Checklist de de carros LTE">Checklist de de carros LTE</option>
                <option value="Orden y Limpieza de Bodega">Orden y Limpieza de Bodega</option>
              </optgroup>
              {/* Tareas de la actividad (listado del cliente, en src/datos/catalogos.ts). Se muestra y se
                  inserta solo el nombre, sin numeración; las tareas repetidas en varios grupos aparecen una vez. */}
              <optgroup label="Tareas de la actividad">
                {[...new Set(gruposTareas(config).flatMap(grupo => grupo.tareas.map(t => t.tarea)))].map(tarea => (
                  <option key={tarea} value={tarea}>{tarea}</option>
                ))}
              </optgroup>
            </select>
            <button onClick={() => {
              if (!selectedActividadSugerida) return;
              if (selectedActividadSugerida === ACTIVIDAD_SUGERIDA_MANTENCION) {
                setMantencionModalOpen(true); // pide el carro antes de insertar
                return;
              }
              handleAddActividad(selectedActividadSugerida);
              setSelectedActividadSugerida('');
            }} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8]">
              + Insertar sugerida
            </button>
          </div>

          <div className="flex flex-wrap gap-2 mt-2">
            <button onClick={() => handleAddActividad('')} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8]">
              + Agregar actividad en blanco
            </button>
            <button onClick={resetActividades} className="bg-[#FFF3CD] text-[#856404] px-3 py-1.5 rounded-md text-xs font-bold border border-[#FFEEBA] hover:bg-[#ffe8a1]">
              ↺ Reiniciar a actividades por defecto
            </button>
          </div>
        </details>

        {/* Section 3b: Bloque fijo Vertiv (solo Turno Noche, en divisiones con planta Vertiv) */}
        {turno === 'noche' && config.vertiv && (
          <details open className="panel p-5">
            <summary className="panel__summary font-display font-bold text-lg">
              <BatteryCharging size={18} className="panel__summary-icon" strokeWidth={2.2} />
              Verificación Gestión Vertiv (fijo — solo Turno Noche)
              <ChevronDown size={16} className="panel__summary-chevron" />
            </summary>
            <p className="text-xs text-gray-500 mb-3">
              Los títulos de este bloque son fijos y no editables. Solo debes cargar la captura/foto de evidencia de cada Carro y de cada ítem de monitoreo; se incluirán automáticamente en el documento con el mismo formato de la plantilla (imagen + leyenda). Solo aparece en <strong>Turno Noche</strong>.
            </p>

            <p className="text-xs text-[#6B6B6B] font-bold mb-2 mt-4">Evidencia por Carro (van de a pares, imagen y leyenda debajo)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              {VERTIV_CARROS_FLAT.map((title, i) => (
                <div key={i} className="border border-dashed border-[#DCE1E6] rounded-lg p-2 bg-[#fafbfc] flex items-center gap-2.5">
                  <div
                    onClick={() => handleSelectVertivSlot('carro', i)}
                    className={`photo-slot w-[100px] text-center text-[10px] text-gray-500 relative border-2 border-dashed rounded-md p-1 bg-white flex-shrink-0 cursor-pointer ${selectedVertivSlot?.type === 'carro' && selectedVertivSlot.index === i ? 'border-[#0E4660] ring-2 ring-[#0E4660]/20' : 'border-gray-300'}`}
                    title="Haz clic aquí y luego pega una imagen con Ctrl+V"
                  >
                    {vertivCarroPhotos[i] && (
                      <>
                        <button onClick={() => clearVertivCarroPhoto(i)} className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full w-4 h-4 text-[10px] leading-3 z-10">
                          ×
                        </button>
                        <button
                          type="button"
                          onClick={e => { e.stopPropagation(); handleCopiarFoto(vertivCarroPhotos[i]); }}
                          className="absolute top-0.5 left-0.5 bg-black/55 hover:bg-black/70 text-white rounded-full w-4 h-4 flex items-center justify-center z-10"
                          aria-label="Copiar imagen al portapapeles"
                          title="Copiar imagen al portapapeles"
                        >
                          <Copy size={10} />
                        </button>
                      </>
                    )}
                    <img
                      src={vertivCarroPhotos[i] || "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='75'%3E%3Crect width='100%25' height='100%25' fill='%23eee'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23aaa' font-size='9'%3ESin foto%3C/text%3E%3C/svg%3E"}
                      alt={title}
                      onClick={e => { if (vertivCarroPhotos[i]) { e.stopPropagation(); setFotoAmpliada(fotoConBloque(vertivCarroPhotos, i, 'Vertiv · evidencia por carro', VERTIV_CARROS_FLAT)); } }}
                      className={`w-[92px] h-[70px] object-cover rounded mx-auto mb-1 bg-gray-100 ${vertivCarroPhotos[i] ? 'cursor-zoom-in' : ''}`}
                    />
                    <span className="block text-[9px] text-gray-500">Imagen, cámara o app de escaneo:</span>
                    <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && assignVertivCarroPhoto(e.target.files[0], i)} className="text-[9px] w-full" />
                  </div>
                  <span className="text-sm font-bold text-[#0E4660]">{title}</span>
                </div>
              ))}
            </div>

            <p className="text-xs text-[#6B6B6B] font-bold mb-2">Evidencia por ítem de monitoreo (cada uno va en su propia hoja del documento)</p>
            <div className="space-y-2.5">
              {VERTIV_ITEMS.map((item, i) => (
                <div key={i} className="border border-dashed border-[#DCE1E6] rounded-lg p-2 bg-[#fafbfc] flex items-center gap-2.5">
                  <div
                    onClick={() => handleSelectVertivSlot('item', i)}
                    className={`photo-slot w-[100px] text-center text-[10px] text-gray-500 relative border-2 border-dashed rounded-md p-1 bg-white flex-shrink-0 cursor-pointer ${selectedVertivSlot?.type === 'item' && selectedVertivSlot.index === i ? 'border-[#0E4660] ring-2 ring-[#0E4660]/20' : 'border-gray-300'}`}
                    title="Haz clic aquí y luego pega una imagen con Ctrl+V"
                  >
                    {vertivItemPhotos[i] && (
                      <>
                        <button onClick={() => clearVertivItemPhoto(i)} className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full w-4 h-4 text-[10px] leading-3 z-10">
                          ×
                        </button>
                        <button
                          type="button"
                          onClick={e => { e.stopPropagation(); handleCopiarFoto(vertivItemPhotos[i]); }}
                          className="absolute top-0.5 left-0.5 bg-black/55 hover:bg-black/70 text-white rounded-full w-4 h-4 flex items-center justify-center z-10"
                          aria-label="Copiar imagen al portapapeles"
                          title="Copiar imagen al portapapeles"
                        >
                          <Copy size={10} />
                        </button>
                      </>
                    )}
                    <img
                      src={vertivItemPhotos[i] || "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='75'%3E%3Crect width='100%25' height='100%25' fill='%23eee'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23aaa' font-size='9'%3ESin foto%3C/text%3E%3C/svg%3E"}
                      alt={item}
                      onClick={e => { if (vertivItemPhotos[i]) { e.stopPropagation(); setFotoAmpliada(fotoConBloque(vertivItemPhotos, i, 'Vertiv · ítems de monitoreo', VERTIV_ITEMS)); } }}
                      className={`w-[92px] h-[70px] object-cover rounded mx-auto mb-1 bg-gray-100 ${vertivItemPhotos[i] ? 'cursor-zoom-in' : ''}`}
                    />
                    <span className="block text-[9px] text-gray-500">Imagen, cámara o app de escaneo:</span>
                    <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && assignVertivItemPhoto(e.target.files[0], i)} className="text-[9px] w-full" />
                  </div>
                  <span className="text-sm text-[#333]">{item}</span>
                </div>
              ))}
            </div>

            <p className="text-xs text-gray-500 mt-3">
              Además, se agregará automáticamente una hoja final con <strong>Indicadores Técnicos Relevantes</strong> y <strong>Observaciones</strong> de cierre.
            </p>
          </details>
        )}

        {/* Section 4: Observaciones */}
        <details open className="panel p-5">
          <summary className="panel__summary font-display font-bold text-lg">
            <MessageSquare size={18} className="panel__summary-icon" strokeWidth={2.2} />
            4. Observaciones
            <ChevronDown size={16} className="panel__summary-chevron" />
          </summary>
          <table className="w-full border-collapse mb-3 text-sm">
            <tbody>
              {observaciones.map((obs, i) => (
                <tr key={i} className="border-b border-gray-100">
                  <td className="p-1">
                    <input type="text" value={obs} onChange={e => {
                      const updated = [...observaciones];
                      updated[i] = e.target.value;
                      setObservaciones(updated);
                    }} className="w-full p-1.5 border border-[#DCE1E6] rounded" />
                  </td>
                  <td className="w-px p-1 text-right">
                    <BotonQuitar onClick={() => handleRemoveObservacion(i)} etiqueta={`Quitar la observación ${i + 1}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button onClick={() => setObservaciones([...observaciones, ''])} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8]">
            + Agregar observación
          </button>
          <p className="text-xs text-gray-500 mt-2">Si no hay observaciones, deja la lista vacía.</p>
        </details>

        {/* Section 5: Evidencia Fotográfica */}
        <details open className="panel p-5">
          <summary className="panel__summary font-display font-bold text-lg">
            <Camera size={18} className="panel__summary-icon" strokeWidth={2.2} />
            5. Evidencia fotográfica
            <ChevronDown size={16} className="panel__summary-chevron" />
          </summary>
          <p className="text-xs text-gray-500 mb-3">
            {turno === 'noche'
              ? <><strong>Bloques fijos de Turno Noche.</strong> Esta plantilla incluye siempre las evidencias nocturnas, incluida REPORTABILIDAD GG.<br /></>
              : <><strong>Bloques de Turno Día.</strong> Se sincronizan dinámicamente con la sección de Actividades y no incluyen los bloques exclusivos de Noche.<br /></>}
            En Android y iPhone puedes usar la cámara del dispositivo para fotografiar o escanear el documento, o seleccionar una imagen de la galería. También soporta <strong>Ctrl + V</strong> en computador. Si un bloque no tiene fotos, se omitirá en el documento generado.
          </p>

          <div className="space-y-3">
            {evidenceBlocks.map((block, bi) => block.cuadroVertiv ? null : (
              <div key={block.id} className="border border-dashed border-[#DCE1E6] rounded-lg p-3 bg-[#fafbfc]">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 mb-2">
                  <TextoQueCrece
                    value={block.title}
                    onChange={val => {
                      setEvidenceBlocks(prev => prev.map((b, i) => i === bi ? { ...b, title: val } : b));
                      // El bloque de una actividad lleva el mismo nombre que la actividad: se corrige en ambos lados.
                      if (block.isActivity && block.actIndex !== undefined && actividades[block.actIndex] === block.title) {
                        handleUpdateActividad(block.actIndex, val);
                      }
                    }}
                    aria-label="Nombre del bloque de evidencia"
                    className="w-full sm:flex-1 min-w-0 font-bold text-sm p-1.5 border border-[#DCE1E6] rounded text-[#0E4660]"
                  />
                  {block.isActivity ? (
                    <span className="text-[11px] text-gray-400 shrink-0">
                      ({turno === 'dia' ? 'fijo turno día' : `Vinc. a Actividad ${(block.actIndex ?? 0) + 1}`})
                    </span>
                  ) : (
                    <span className="text-[11px] text-gray-400 shrink-0">(fijo turno {turno === 'noche' ? 'noche' : 'día'})</span>
                  )}
                  {block.title === ACTIVIDAD_CHECKLIST && hojasDelChecklist(block).length > 0 && (
                    <button
                      type="button"
                      onClick={() => void exportarChecklistPdf(block)}
                      className="btn-outline text-[#0E4660] px-2.5 py-1 rounded-md text-xs font-bold hover:bg-[#d5e7f8] flex items-center gap-1.5 shrink-0"
                    >
                      <FileDown size={13} /> Exportar PDF
                    </button>
                  )}
                </div>

                {(() => {
                  const auto = automaticaDe(block);
                  if (!auto) return null;
                  return (
                    <p className="text-[11px] text-gray-500 mb-2" role="status">
                      {auto.vista
                        ? <>Sin foto cargada, el Word lleva esta <strong>imagen automática</strong> con {auto.que} al <span className="whitespace-nowrap">{auto.vista.fecha.split('-').reverse().join('-')}</span>{auto.donde} (se arma de nuevo al generar el Word, con los últimos datos). Si cargas una foto, va la foto.{auto.vista.sinConexion && ' Sin señal: por ahora es con lo guardado en este equipo.'}</>
                        : auto.vista === undefined
                          ? `Armando la imagen automática con ${auto.que}…`
                          : `${auto.sinDatos}: si quieres, carga una foto.`}
                    </p>
                  );
                })()}

                <div className="sm:overflow-x-auto pb-2">
                  {/* En el celular, dos casillas por fila (se ven completas); en pantallas grandes, en una fila. */}
                  <div className="grid grid-cols-2 gap-2 items-start sm:flex sm:flex-nowrap sm:gap-2.5 sm:items-center sm:min-w-max">
                    {block.photos.map((src, pi) => {
                    // Registro de mantenimiento de GG sin foto: se ve la imagen automática (va al Word si no se carga otra).
                    const auto = !src && pi === 0 ? automaticaDe(block) : null;
                    const automatica = auto?.vista?.dataUrl ?? null;
                    const visible = src || automatica;
                    return (
                    <div
                      key={pi}
                      onClick={() => handleSelectEvidenceSlot(bi, pi)}
                      className={`photo-slot w-full min-w-0 overflow-hidden sm:w-[180px] sm:min-w-[180px] text-center text-[11px] text-gray-500 relative border-2 border-dashed rounded-md p-1 bg-white cursor-pointer ${selectedEvidenceSlot?.blockIndex === bi && selectedEvidenceSlot.photoIndex === pi ? 'border-[#0E4660] ring-2 ring-[#0E4660]/20' : 'border-gray-300'}`}
                      title="Haz clic aquí y luego pega una imagen con Ctrl+V"
                    >
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          // Casilla con solo la imagen automática: se quita la imagen (el bloque fijo no se puede borrar).
                          if (!src && automatica) {
                            setEvidenceBlocks(prev => prev.map((b, i) => i === bi ? { ...b, sinImagenAutomatica: true } : b));
                            return;
                          }
                          requestRemovePhotoSlot(bi, pi);
                        }}
                        title={!src && automatica ? 'Quitar la imagen automática' : 'Eliminar esta casilla de foto'}
                        aria-label="Eliminar esta casilla de foto"
                        className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full w-5 h-5 flex items-center justify-center hover:bg-red-700"
                      >
                        <Trash2 size={12} />
                      </button>
                      {visible && (
                        <button
                          type="button"
                          onClick={e => { e.stopPropagation(); handleCopiarFoto(visible); }}
                          className="absolute top-0.5 left-0.5 bg-black/55 hover:bg-black/70 text-white rounded-full w-5 h-5 flex items-center justify-center z-10"
                          aria-label="Copiar imagen al portapapeles"
                          title="Copiar imagen al portapapeles"
                        >
                          <Copy size={12} />
                        </button>
                      )}
                      <img
                        src={visible || "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='130' height='98'%3E%3Crect width='100%25' height='100%25' fill='%23eee'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23aaa' font-size='10'%3EArrastra o pega%3C/text%3E%3C/svg%3E"}
                        alt={automatica && auto ? `Imagen automática: ${auto.que}` : 'Evidencia'}
                        onClick={e => {
                          if (src) { e.stopPropagation(); setFotoAmpliada(fotoConBloque(block.photos, pi, block.title)); }
                          else if (automatica) { e.stopPropagation(); setFotoAmpliada({ src: automatica, titulo: block.title }); }
                        }}
                        className={`w-full aspect-[4/3] sm:w-[120px] sm:h-[90px] sm:aspect-auto max-w-full ${automatica ? 'object-cover object-top bg-white' : 'object-cover bg-gray-100'} rounded mx-auto mb-1 ${visible ? 'cursor-zoom-in' : ''}`}
                      />
                      {automatica && (
                        <span className="absolute left-1/2 -translate-x-1/2 top-1 rounded-full bg-[#0E4660] text-white text-[9px] font-bold px-1.5 py-px pointer-events-none">Automática</span>
                      )}
                      {block.sinImagenAutomatica && pi === 0 && !src && (
                        <button type="button" onClick={e => { e.stopPropagation(); setEvidenceBlocks(prev => prev.map((b, i) => i === bi ? { ...b, sinImagenAutomatica: false } : b)); }} className="w-full border border-[#0E4660] text-[#0E4660] rounded px-1.5 py-1 mb-1 text-[10px] font-bold hover:bg-[#d5e7f8]">Volver a la imagen automática</button>
                      )}
                      <button type="button" onClick={() => openDocumentScanner({ type: 'evidence', blockIndex: bi, photoIndex: pi })} className="w-full bg-[#0E4660] text-white rounded px-1.5 py-1 mb-1 text-[10px] font-bold">Escanear documento</button>
                      <span className="block text-[10px] text-gray-500">Imagen, cámara o app de escaneo:</span>
                      <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && assignFileToSlot(e.target.files[0], bi, pi)} className="text-[10px] w-full max-w-full sm:min-w-[168px]" />
                    </div>
                    );
                    })}
                    <button type="button" onClick={() => handleAddPhotoSlot(bi)} className="btn-outline text-[#0E4660] px-2.5 py-1.5 rounded text-xs font-bold hover:bg-[#d5e7f8] self-center justify-self-start">
                      + Foto
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button onClick={handleAddGenericBlock} className="mt-3 btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold hover:bg-[#d5e7f8]">
            + Agregar bloque extra de evidencia
          </button>
        </details>

        {/* Cuadro Vertiv (opcional, solo Turno Día): queda cerrado hasta que se necesite */}
        {turno === 'dia' && config.vertiv && (
          <details className="panel p-5" onToggle={e => { if ((e.currentTarget as HTMLDetailsElement).open) asegurarCuadroVertiv(); }}>
            <summary className="panel__summary font-display font-bold text-lg">
              <LayoutGrid size={18} className="panel__summary-icon" strokeWidth={2.2} />
              6. Cuadro Vertiv <span className="text-xs font-sans font-normal text-gray-500 ml-1">(opcional)</span>
              {indiceCuadroVertiv >= 0 && evidenceBlocks[indiceCuadroVertiv].photos.some(Boolean) && (
                <span className="ml-2 text-[11px] font-sans font-bold px-2 py-0.5 rounded-full bg-[#e6f6e6] text-[#006300]">
                  {evidenceBlocks[indiceCuadroVertiv].photos.filter(Boolean).length} de {CUADRO_VERTIV_SITIOS.length}
                </span>
              )}
              <ChevronDown size={16} className="panel__summary-chevron" />
            </summary>
            <p className="text-xs text-gray-500 mb-3">
              Captura del estado de la planta Vertiv de cada sitio. En el Word va en una hoja horizontal aparte (4 × 3), con la leyenda
              «Status Vertiv …» bajo cada captura. Si no cargas ninguna, el cuadro no se incluye. También soporta <strong>Ctrl + V</strong>.
            </p>
            {indiceCuadroVertiv >= 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {CUADRO_VERTIV_SITIOS.map((sitio, i) => {
                  const src = evidenceBlocks[indiceCuadroVertiv].photos[i] ?? null;
                  const seleccionada = selectedEvidenceSlot?.blockIndex === indiceCuadroVertiv && selectedEvidenceSlot.photoIndex === i;
                  return (
                    <div
                      key={sitio}
                      onClick={() => handleSelectEvidenceSlot(indiceCuadroVertiv, i)}
                      className={`photo-slot relative border-2 border-dashed rounded-md p-1.5 bg-white cursor-pointer text-center ${seleccionada ? 'border-[#0E4660] ring-2 ring-[#0E4660]/20' : 'border-gray-300'}`}
                      title="Haz clic aquí y luego pega una imagen con Ctrl+V"
                    >
                      {src && (
                        <button type="button" onClick={e => { e.stopPropagation(); limpiarFotoCuadroVertiv(i); }}
                          className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full w-5 h-5 flex items-center justify-center z-10" aria-label={`Quitar captura de ${sitio}`}>
                          <Cerrar size={12} />
                        </button>
                      )}
                      <div className="aspect-[16/10] rounded bg-gray-100 overflow-hidden mb-1 flex items-center justify-center">
                        {src
                          ? <img src={src} alt={leyendaCuadroVertiv(sitio)} className="w-full h-full object-contain cursor-zoom-in" onClick={e => { e.stopPropagation(); setFotoAmpliada(fotoConBloque(evidenceBlocks[indiceCuadroVertiv].photos, i, 'Cuadro Vertiv', CUADRO_VERTIV_SITIOS.map(leyendaCuadroVertiv))); }} />
                          : <span className="text-[10px] text-gray-400">Pega o carga la captura</span>}
                      </div>
                      <span className="block text-[11px] font-bold text-[#0E4660] mb-1">{leyendaCuadroVertiv(sitio)}</span>
                      <input type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; if (f) assignFileToSlot(f, indiceCuadroVertiv, i); e.target.value = ''; }} className="text-[10px] w-full" aria-label={`Cargar captura de ${sitio}`} />
                    </div>
                  );
                })}
              </div>
            )}
          </details>
        )}

        </fieldset>

        {/* Action Button */}
        <div className="action-zone flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => void generarDocumento()}
            disabled={isGenerating}
            className="btn-primary-field w-full flex-1 text-white py-3.5 px-6 font-bold text-base rounded-md disabled:!bg-[#9fb3bd] disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isGenerating ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                Generando Word Exacto...
              </>
            ) : "Generar documento Word"}
          </button>
          {!d.soloLectura && (d.finalizadoEn ? (
            <button type="button" onClick={() => void d.alternarFinalizado()} className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-md border-2 border-[#0E4660] px-6 py-3.5 text-base font-bold text-[#0E4660] hover:bg-[#d5e7f8]">
              <RotateCcw size={18} /> Reabrir informe
            </button>
          ) : d.estadoEnLista ? (
            <button type="button" onClick={() => void d.alternarFinalizado()} className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-md border-2 border-green-600 bg-white px-6 py-3.5 text-base font-bold text-green-700 hover:bg-green-50">
              <CheckCircle2 size={18} /> Finalizar informe
            </button>
          ) : null)}
        </div>

        <p className="text-center text-gray-500 text-xs mt-4">
          El archivo .docx mantendrá fielmente el formato, proporciones, imágenes y portada original de PSINet.
        </p>
        <div className="h-24" aria-hidden="true" />
      </main>
      )}

      <div className="fixed bottom-1 left-1/2 -translate-x-1/2 text-[#F4F6F8] text-[10px] italic cursor-text whitespace-nowrap z-10 select-text">
      </div>

      {modalSinTurno && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center">
          <div className="w-full max-w-md bg-white rounded-xl p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-[#0E4660]">¿Por qué no se realizó el turno noche?</h2>
            <textarea
              value={motivoSinTurno}
              onChange={e => setMotivoSinTurno(e.target.value)}
              rows={3}
              placeholder="Ej.: sin personal, faena detenida, feriado…"
              className="w-full p-2 border border-[#DCE1E6] rounded-md text-sm"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setModalSinTurno(false); setMotivoSinTurno(''); }} className="btn-outline text-[#0E4660] px-3 py-1.5 rounded-md text-xs font-bold">Cancelar</button>
              <button
                type="button"
                disabled={!motivoSinTurno.trim()}
                onClick={() => { const m = motivoSinTurno.trim(); setModalSinTurno(false); setMotivoSinTurno(''); void alternarSinTurno(m); }}
                className="bg-[#a32626] text-white px-3 py-1.5 rounded-md text-xs font-bold disabled:opacity-50"
              >
                Marcar turno no realizado
              </button>
            </div>
          </div>
        </div>
      )}

      {fechaNueva !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="cambiar-fecha-titulo">
          <div className="modal-anim w-full max-w-md bg-white rounded-xl p-6 shadow-xl space-y-4">
            <h2 id="cambiar-fecha-titulo" className="text-lg font-bold text-[#0E4660]">Cambiar la fecha del informe</h2>
            <p className="text-sm text-gray-600">
              Este informe es del <strong>{diaConFecha(fecha)}</strong> (Turno {turno === 'noche' ? 'Noche' : 'Día'}). Si cambias la fecha, el
              informe completo —personal, actividades y fotos— pasa al día que elijas y el {nombreDiaSemana(fecha)} {fecha.split('-').reverse().join('/')} queda sin informe.
            </p>
            <div>
              <label htmlFor="fecha-nueva" className="block text-xs text-[#6B6B6B] font-bold mb-1">Nueva fecha</label>
              <input id="fecha-nueva" type="date" value={fechaNueva} min={d.fechasPermitidas?.min} max={d.fechasPermitidas?.max} onChange={e => setFechaNueva(e.target.value)} className="w-full p-2 border border-[#DCE1E6] rounded-md text-sm" />
              {fechaNueva && !fechaPermitida(fechaNueva) && <p className="text-xs text-[#a32626]">{MOTIVO_FECHA}</p>}
            </div>
            {otroInformeEnFechaNueva && (
              <p className="text-xs text-[#856404] bg-[#FFF3CD] border border-[#FFEEBA] rounded-md px-2 py-1.5" role="alert">
                Ya hay un informe del {diaConFecha(fechaNueva)} (Turno {turno === 'noche' ? 'Noche' : 'Día'}): ese día quedarían dos informes.
              </p>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button type="button" onClick={() => setFechaNueva(null)} className="border border-[#DCE1E6] text-[#333] rounded-md px-3 py-2 text-sm font-bold hover:bg-gray-50">
                Cancelar
              </button>
              <button
                type="button"
                disabled={!fechaNueva || fechaNueva === fecha || !fechaPermitida(fechaNueva)}
                onClick={() => { if (fechaNueva) setFecha(fechaNueva); setFechaNueva(null); }}
                className="bg-[#0E4660] text-white rounded-md px-3 py-2 text-sm font-bold hover:bg-[#0a3549] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Mover el informe
              </button>
            </div>
          </div>
        </div>
      )}

      {draftPromptOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center">
          <div className="modal-anim w-full max-w-md bg-white rounded-xl p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-[#0E4660]">Borrador encontrado</h2>
            <p className="text-sm text-gray-600">
              Encontramos contenido guardado de una sesión anterior. ¿Quieres continuar con ese borrador o comenzar un informe nuevo?
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button type="button" onClick={continueDraft} className="flex-1 bg-[#0E4660] text-white rounded-md px-3 py-2 text-sm font-bold hover:bg-[#0a3549]">
                Continuar borrador
              </button>
              <button type="button" onClick={() => startNewReport()} className="flex-1 border border-[#DCE1E6] text-[#333] rounded-md px-3 py-2 text-sm font-bold hover:bg-gray-50">
                Empezar de nuevo
              </button>
            </div>
          </div>
        </div>
      )}

      {photoRemovalRequest && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="photo-removal-title">
          <div className="modal-anim w-full max-w-md bg-white rounded-xl p-6 shadow-xl space-y-4">
            <h2 id="photo-removal-title" className="text-lg font-bold text-[#0E4660]">Eliminar bloque completo</h2>
            <p className="text-sm text-gray-600">
              Este bloque solo tiene una casilla. Si la eliminas, también se borrará el bloque completo y no solo la imagen.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPhotoRemovalRequest(null)} className="border border-[#DCE1E6] text-[#333] rounded-md px-3 py-2 text-sm font-bold hover:bg-gray-50">
                Cancelar
              </button>
              <button type="button" onClick={confirmRemovePhotoSlot} className="bg-red-700 text-white rounded-md px-3 py-2 text-sm font-bold hover:bg-red-800">
                Eliminar bloque
              </button>
            </div>
          </div>
        </div>
      )}

      {scannerTarget && (
        <EscanerDocumento onUsar={confirmScannedDocument} onCancelar={closeDocumentScanner} />
      )}

      {mantencionModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="mantencion-title">
          <div className="modal-anim w-full max-w-md bg-white rounded-xl p-6 shadow-xl space-y-4">
            <h2 id="mantencion-title" className="text-lg font-bold text-[#0E4660]">Mantenimiento preventivo</h2>
            <p className="text-sm text-gray-600">Selecciona el carro al que se le realizará la mantención.</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {config.carros.map(carro => (
                <button
                  key={carro}
                  type="button"
                  onClick={() => setCarroMantencion(carro)}
                  className={`rounded-md border px-2 py-2 text-xs font-bold ${
                    carroMantencion === carro
                      ? 'bg-[#0E4660] text-white border-[#0E4660]'
                      : 'border-[#DCE1E6] text-[#0E4660] hover:bg-[#E8F1FB]'
                  }`}
                >
                  {carro}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={cerrarModalMantencion} className="border border-[#DCE1E6] text-[#333] rounded-md px-3 py-2 text-sm font-bold hover:bg-gray-50">
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarMantencionCarro}
                disabled={!carroMantencion}
                className="bg-[#0E4660] text-white rounded-md px-3 py-2 text-sm font-bold hover:bg-[#0a3549] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Insertar
              </button>
            </div>
          </div>
        </div>
      )}

      <BotonAccionesInforme
        onExportar={() => void generarDocumento()}
        exportando={isGenerating}
        finalizado={d.estadoEnLista === 'finalizado'}
        finalizadoAMano={Boolean(d.finalizadoEn)}
        enNube={d.estadoEnLista !== null}
        onAlternarFinalizado={() => void d.alternarFinalizado()}
        soloLectura={d.soloLectura}
        fotos={d.fotosEnLista}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className={`toast-anim fixed bottom-5 left-1/2 -translate-x-1/2 ${toastMessage.isError ? 'bg-red-800' : 'bg-[#0E4660]'} text-white py-3 px-5 rounded-lg text-sm shadow-lg z-50`}>
          {toastMessage.text}
        </div>
      )}

      {fotoAmpliada && <VisorFoto {...fotoAmpliada} onClose={() => setFotoAmpliada(null)} />}
    </div>
  );
}
