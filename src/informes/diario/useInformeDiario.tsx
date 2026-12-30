import { MOTIVO_SOLO_LECTURA, fechasDelTurnoEnCurso, puedeEditarDiario } from '../../datos/permisosInforme';
import { useState, useEffect, useRef } from 'react';

import type * as docx from 'docx';
import { saveAs } from 'file-saver';
import { registrarActividad } from '../../lib/actividad';

import logoPsinet from "../../assets/logo_psinet.png";
import logoEdificio from "../../assets/LogoEdificio.png";

import { copiarImagenAlPortapapel } from '../../lib/copiarImagen';
import { N_CONTRATO, LINEA_SERVICIO } from '../../datos/catalogos';
import { comprimirImagen, MENSAJE_FOTO_ILEGIBLE } from '../../lib/fotos';
import { leerLocal, guardarLocal, borrarLocal } from '../../lib/almacenLocal';

import { type Vista } from '../../app/rutas';

import { type BorradorEntry, type EvidenceBlockLike, upsertBorrador, contarFotos, obtenerBorradorNube, estadoBorrador } from '../../datos/borradoresDiario';
import { marcarFinalizado, marcarSinTurno, mensajeErrorFinalizar } from '../../datos/finalizarInforme';
import { esErrorDeRed } from '../../lib/conexion';
import { mezclarBloques, mezclarFotos, mismasCasillas, mismasFotos, mismosBloques, soloUnRegistroChecklist } from './mezclaFotos';
import { type CampoTexto, type TextosInforme, campoMezclado, mezclarTextos, mismoContenido, textosDe } from './mezclaTextos';

import { hoyLocalISO } from '../../datos/fechas';
import { VERTIV_TITLE, VERTIV_CARROS, VERTIV_ITEMS, CUADRO_VERTIV_ID, CUADRO_VERTIV_SITIOS, leyendaCuadroVertiv } from '../../datos/plantillaWord';
import { fechaDelTurno, letraDeFecha } from '../../datos/turnos';
import { resolveImageBytes } from '../../lib/imagenes';
import { ajustarImagenes, encajarSinDeformar, medirImagen } from '../../lib/ajusteImagenes';
import { registrarDeshacer, reinsertar } from '../../lib/deshacer';
import { mapaFotosSubidas, aplicarFotosSubidas } from '../../lib/storage';

import type { Dispatch, SetStateAction, RefObject } from 'react';
import { BLUE, type BorradorLocal, DECORACIONES_MENSUALES, DEFAULT_ACTIVIDADES_DIA, DEFAULT_ACTIVIDADES_NOCHE, DEFAULT_EVIDENCIAS_NOCHE, EVIDENCIAS_CON_TAMANO_FOTOGRAFICO_SOLICITADO, EVIDENCIAS_EXCLUIDAS_DIA, type EvidenceBlock, INDICADORES_BULLETS, indicadoresIntro, actividadesNoche, MESES, OBS_FINAL_BULLETS, ORANGE, PREFIJO_MANTENCION_CARRO, type PersonalItem, type ScannerTarget, formatFechaEvidencia, getActividadesGuardadas, getCreadorPorDefecto, getDefaultPersonal, getPersonalGuardado, completarPersonalTurno, heredadoDelTurno, lsKeyActividades, lsKeyBorradorLocal, lsKeyPersonal, urlToBase64, vertivVacio, actividadesSinEvidencia, esActividadPredeterminada } from './constantes';
import { cargarSinEvidencia, desmarcarSinEvidencia, marcarSinEvidencia, suscribirSinEvidencia } from '../../datos/sinEvidencia';
import { CONFIG_DIVISION, type Division } from '../../datos/divisiones';
import { useDragReorder } from './useDragReorder';
import { esRegistroGG, esReportabilidadGG, imagenEstadoGeneradores, tamanoEnHoja, tieneReportabilidadGG, type ImagenEstadoGG } from '../estadoGeneradores';
import { imagenTablaMantenimiento, seccionTablaMantenimiento } from '../tablaMantenimientoImagen';
import type { FotoAmpliada } from '../../componentes/fotosDelVisor';

export interface OpcionesInformeDiario {
  /** Pantalla actual: el autoguardado y la sincronización solo corren mientras se está en el Informe Diario. */
  view: Vista | null;
  setBorradores: Dispatch<SetStateAction<BorradorEntry[]>>;
  borradoresRef: RefObject<BorradorEntry[]>;
  /** Lista de borradores de la app: de ahí sale si el informe abierto ya está finalizado. */
  borradores: BorradorEntry[];
  /** División con la que se trabaja: define faena, firmas, personal y si existe el bloque Vertiv. */
  division: Division;
  /** Puede modificar informes de otro turno o de días anteriores (supervisor, jefe de turno, administración). */
  editaAnteriores: boolean;
}

/**
 * Estado y lógica del Informe Diario (formulario, fotos, respaldo local, sincronización en la nube
 * y generación del Word). Vive en App —no en la pantalla— para que el informe en curso se conserve
 * al ir y volver de otras pantallas, y para que el Panel/Borradores puedan abrir o descargar informes.
 */
export function useInformeDiario({ view, setBorradores, borradoresRef, division, borradores, editaAnteriores }: OpcionesInformeDiario) {
  const config = CONFIG_DIVISION[division];
  // Estados de datos generales
  const [turno, setTurno] = useState<'dia' | 'noche'>('dia');

  const [fecha, setFecha] = useState<string>(() => hoyLocalISO());
  // Informe de otro turno o de un día anterior: solo lectura para quien no es supervisor, jefe de turno o administrador.
  const soloLectura = !puedeEditarDiario({ fecha, turno }, editaAnteriores);
  /** Fechas que puede elegir la persona para este informe (null: cualquiera, por su cargo). */
  const fechasPermitidas = editaAnteriores ? null : fechasDelTurnoEnCurso(turno);

  const [faena, setFaena] = useState<string>(config.faena);

  const [letraTurno, setLetraTurno] = useState<string>('A');

  const [contrato, setContrato] = useState<string>(N_CONTRATO);

  const [version, setVersion] = useState<string>('1.1');

  const [servicio, setServicio] = useState<string>(LINEA_SERVICIO);

  const [creadoNombre, setCreadoNombre] = useState<string>(config.diario.creadorPorDefecto.A.nombre);

  const [creadoCargo, setCreadoCargo] = useState<string>(config.diario.creadorPorDefecto.A.cargo);

  const [revisadoText, setRevisadoText] = useState<string>(config.diario.revisadoText);

  const [autorizadoNombre, setAutorizadoNombre] = useState<string>(config.diario.autorizado.nombre);

  const [autorizadoCargo, setAutorizadoCargo] = useState<string>(config.diario.autorizado.cargo);

  // Imagen / Logos
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);

  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(null);

  // Listados principales
  const [personal, setPersonal] = useState<PersonalItem[]>([]);

  const [actividades, setActividades] = useState<string[]>([]);

  const [observaciones, setObservaciones] = useState<string[]>([]);

  const [evidenceBlocks, setEvidenceBlocks] = useState<EvidenceBlock[]>([]);

  // Evidencia fotográfica del bloque fijo "Verificación de la Gestión en Planta Rectificadora Vertiv" (solo Turno Noche).
  // Cada Carro y cada ítem de monitoreo tiene su propia foto, igual que en la plantilla de referencia.
  const [vertivCarroPhotos, setVertivCarroPhotos] = useState<(string | null)[]>(() => vertivVacio(division).carros);

  const [vertivItemPhotos, setVertivItemPhotos] = useState<(string | null)[]>(() => vertivVacio(division).items);
  

  // UI States
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  const [toastMessage, setToastMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  const [selectedPersonalSugerido, setSelectedPersonalSugerido] = useState<string>('');

  const [selectedActividadSugerida, setSelectedActividadSugerida] = useState<string>('');

  const [mantencionModalOpen, setMantencionModalOpen] = useState(false);

  const [carroMantencion, setCarroMantencion] = useState<string>('');

  const [genericCounter, setGenericCounter] = useState<number>(0);

  const [selectedEvidenceSlot, setSelectedEvidenceSlot] = useState<{ blockIndex: number; photoIndex: number } | null>(null);

  const selectedEvidenceSlotRef = useRef<{ blockIndex: number; photoIndex: number } | null>(null);

  const [selectedVertivSlot, setSelectedVertivSlot] = useState<{ type: 'carro' | 'item'; index: number } | null>(null);

  const [scannerTarget, setScannerTarget] = useState<ScannerTarget | null>(null);






  const [draftPromptOpen, setDraftPromptOpen] = useState(false);

  const [photoRemovalRequest, setPhotoRemovalRequest] = useState<{ blockIndex: number; photoIndex: number } | null>(null);

  const draftDecisionMadeRef = useRef(false);

  // Borrador guardado en este dispositivo al abrir la app (se lee de IndexedDB de forma asíncrona).
  const draftLocalRef = useRef<BorradorLocal | null>(null);

  const avisoRespaldoRef = useRef(false);

  const [currentDraftId, setCurrentDraftId] = useState<string>(() => crypto.randomUUID());

  // --- Mismo informe abierto en dos equipos --------------------------------------------------
  // Versión de la nube sobre la que se está trabajando y versiones que guardó este equipo. Si llega
  // (o se encuentra al guardar) una versión de otro equipo, sus cambios se suman a los de aquí: sus
  // fotos, y los textos que cambió y aquí no se tocaron (ver mezclaTextos.ts).
  const versionBaseRef = useRef(0);
  const versionesPropiasRef = useRef(new Set<number>());
  // Textos de la última versión de la nube que este equipo conoce (base de la mezcla) y esa versión
  // completa: si lo de aquí es igual, no hay nada propio que guardar (y no se devuelve una versión vieja).
  const baseTextosRef = useRef<TextosInforme | null>(null);
  const nubeRef = useRef<BorradorEntry | null>(null);
  // Bloques de evidencia de la última versión de otro equipo: si se tomaron sus actividades, las que
  // aquí no tenían bloque usan el suyo, con sus fotos (ver el armado de los bloques más abajo).
  const [bloquesOtroEquipo, setBloquesOtroEquipo] = useState<EvidenceBlockLike[]>([]);
  const tiempo = (iso: string) => new Date(iso).getTime() || 0;
  const esDeOtroEquipo = (remoto: BorradorEntry) => {
    // Lo que está en la nube es siempre lo último guardado: si no es la versión que se abrió ni una
    // guardada aquí, la guardó otro equipo (no se comparan horas: los relojes de los equipos difieren).
    const t = tiempo(remoto.savedAt);
    return t !== versionBaseRef.current && !versionesPropiasRef.current.has(t);
  };
  const traerCambiosDe = (remoto: BorradorEntry) => {
    versionBaseRef.current = tiempo(remoto.savedAt);
    const base = baseTextosRef.current;
    baseTextosRef.current = textosDe(remoto);
    nubeRef.current = remoto;
    if (base) {
      // Cada campo con su valor más reciente (si no cambia, el setter recibe el mismo valor y no redibuja).
      const mezclar = <K extends CampoTexto>(campo: K) => (local: TextosInforme[K]) => campoMezclado(campo, local, base, remoto);
      setFaena(mezclar('faena'));
      setLetraTurno(mezclar('letraTurno'));
      setContrato(mezclar('contrato'));
      setVersion(mezclar('version'));
      setServicio(mezclar('servicio'));
      setCreadoNombre(mezclar('creadoNombre'));
      setCreadoCargo(mezclar('creadoCargo'));
      setRevisadoText(mezclar('revisadoText'));
      setAutorizadoNombre(mezclar('autorizadoNombre'));
      setAutorizadoCargo(mezclar('autorizadoCargo'));
      setPersonal(mezclar('personal'));
      setActividades(mezclar('actividades'));
      setObservaciones(mezclar('observaciones'));
    }
    setBloquesOtroEquipo(remoto.evidenceBlocks);
    setEvidenceBlocks(prev => { const m = mezclarBloques(prev, remoto.evidenceBlocks as EvidenceBlock[]); return mismasFotos(m, prev) ? prev : m; });
    setVertivCarroPhotos(prev => { const m = mezclarFotos(prev, remoto.vertivCarroPhotos); return mismasCasillas(m, prev) ? prev : m; });
    setVertivItemPhotos(prev => { const m = mezclarFotos(prev, remoto.vertivItemPhotos); return mismasCasillas(m, prev) ? prev : m; });
  };
  const vistaActualRef = useRef(view);
  const idActualRef = useRef(currentDraftId);
  useEffect(() => { vistaActualRef.current = view; idActualRef.current = currentDraftId; }, [view, currentDraftId]);
  /** Lista que llegó de la nube (otro equipo guardó): si trae el informe abierto, se suman sus cambios. */
  const recibirListaRemota = (lista: BorradorEntry[]) => {
    if (vistaActualRef.current !== 'diario') return;
    const remoto = lista.find(b => b.id === idActualRef.current);
    if (remoto && esDeOtroEquipo(remoto)) traerCambiosDe(remoto);
  };

  const [fotoAmpliada, setFotoAmpliada] = useState<FotoAmpliada | null>(null);

  // Al cambiar de división se carga su personal y su plantilla de actividades (se ajusta al renderizar, no en un efecto).
  const [divisionCargada, setDivisionCargada] = useState<string | null>(null);
  if (divisionCargada !== division) {
    setDivisionCargada(division);
    setPersonal(getPersonalGuardado('A', division));
    // El turno inicial es 'dia', así que cargamos su plantilla de actividades correspondiente.
    setActividades(getActividadesGuardadas('dia', division));
  }

  // Carga inicial y conversión de imágenes por defecto
  useEffect(() => {
    // Cargar o inicializar Logo y Portada predeterminados
    const initImages = async () => {
      try {
        const storedLogo = localStorage.getItem("psinet_logo_v2");
        if (storedLogo) {
          setLogoDataUrl(storedLogo);
        } else {
          const logoBase64 = await urlToBase64(logoPsinet);
          setLogoDataUrl(logoBase64);
        }

        const storedCover = localStorage.getItem("psinet_cover_v2");
        if (storedCover) {
          setCoverDataUrl(storedCover);
        } else {
          const coverBase64 = await urlToBase64(logoEdificio);
          setCoverDataUrl(coverBase64);
        }
      } catch (err) {
        console.error("Error al cargar las imágenes de marca:", err);
      }
    };

    initImages();
    void leerLocal<BorradorLocal>(lsKeyBorradorLocal(division)).then(draft => {
      draftLocalRef.current = draft;
      // Si ya se abrió un informe por enlace directo (/informe-diario/:id), no se pregunta por el respaldo local.
      if (draftDecisionMadeRef.current) return;
      const hasEvidenceImages = Boolean(
        draft?.evidenceBlocks?.some((block: EvidenceBlock) => block.photos?.some(Boolean))
        || draft?.vertivCarroPhotos?.some(Boolean)
        || draft?.vertivItemPhotos?.some(Boolean)
      );
      if (hasEvidenceImages) {
        setDraftPromptOpen(true);
      } else {
        draftDecisionMadeRef.current = true;
      }
    }).catch(error => {
      console.error("No se pudo comprobar el contenido del borrador:", error);
      draftDecisionMadeRef.current = true;
    });
  }, [division]);

  const continueDraft = () => {
    baseTextosRef.current = null;
    nubeRef.current = null;
    try {
      const draft = draftLocalRef.current;
      if (!draft) return startNewReport();
      if (draft.turno === 'dia' || draft.turno === 'noche') setTurno(draft.turno);
      if (typeof draft.fecha === 'string') setFecha(draft.fecha);
      if (typeof draft.faena === 'string') setFaena(draft.faena);
      if (typeof draft.letraTurno === 'string') setLetraTurno(draft.letraTurno);
      if (typeof draft.contrato === 'string') setContrato(draft.contrato);
      if (typeof draft.version === 'string') setVersion(draft.version);
      if (typeof draft.servicio === 'string') setServicio(draft.servicio);
      if (typeof draft.creadoNombre === 'string') setCreadoNombre(draft.creadoNombre);
      if (typeof draft.creadoCargo === 'string') setCreadoCargo(draft.creadoCargo);
      if (typeof draft.revisadoText === 'string') setRevisadoText(draft.revisadoText);
      if (typeof draft.autorizadoNombre === 'string') setAutorizadoNombre(draft.autorizadoNombre);
      if (typeof draft.autorizadoCargo === 'string') setAutorizadoCargo(draft.autorizadoCargo);
      if (Array.isArray(draft.personal)) setPersonal(draft.personal);
      if (Array.isArray(draft.actividades)) setActividades(draft.actividades);
      if (Array.isArray(draft.observaciones)) setObservaciones(draft.observaciones);
      if (Array.isArray(draft.evidenceBlocks)) setEvidenceBlocks(soloUnRegistroChecklist(draft.evidenceBlocks));
      if (Array.isArray(draft.vertivCarroPhotos)) setVertivCarroPhotos(draft.vertivCarroPhotos);
      if (Array.isArray(draft.vertivItemPhotos)) setVertivItemPhotos(draft.vertivItemPhotos);
    } catch (error) {
      console.error("No se pudo restaurar el borrador:", error);
    }
    draftDecisionMadeRef.current = true;
    setDraftPromptOpen(false);
  };

  function startNewReport(turnoElegido?: 'dia' | 'noche') {
    draftLocalRef.current = null;
    baseTextosRef.current = null;
    nubeRef.current = null;
    void borrarLocal(lsKeyBorradorLocal(division));
    // El informe nuevo parte con la fecha de hoy y el turno de trabajo (A o B) que corresponde según el calendario 7x7
    // (el de Noche, de madrugada, con la fecha de la noche que empezó ayer).
    // Día o Noche no se deduce de la hora: si la persona lo eligió (Panel / Borradores) se usa ese; si no, se mantiene el turno que ya tenía seleccionado.
    const turnoInicial: 'dia' | 'noche' = turnoElegido ?? turno;
    const fechaTurno = fechaDelTurno(turnoInicial);
    const letraHoy = letraDeFecha(fechaTurno);
    // Personal, supervisor y actividades: los del último informe de ese turno (como los días del Panel); si no hay, lo de este equipo.
    const heredado = heredadoDelTurno(borradores, fechaTurno, letraHoy, turnoInicial);
    const creador = heredado.creador ?? getCreadorPorDefecto(letraHoy, division);
    setTurno(turnoInicial);
    setFecha(fechaTurno);
    setFaena(config.faena);
    setLetraTurno(letraHoy);
    setContrato(N_CONTRATO);
    setVersion('1.1');
    setServicio(LINEA_SERVICIO);
    setCreadoNombre(creador.nombre);
    setCreadoCargo(creador.cargo);
    setRevisadoText(config.diario.revisadoText);
    setAutorizadoNombre(config.diario.autorizado.nombre);
    setAutorizadoCargo(config.diario.autorizado.cargo);
    setPersonal(completarPersonalTurno(getPersonalGuardado(letraHoy, division), heredado.personal));
    setActividades(heredado.actividades ?? getActividadesGuardadas(turnoInicial, division));
    setObservaciones([]);
    setEvidenceBlocks([]);
    setVertivCarroPhotos(vertivVacio(division).carros);
    setVertivItemPhotos(vertivVacio(division).items);
    draftDecisionMadeRef.current = true;
    setDraftPromptOpen(false);
  }

  useEffect(() => {
    // Solo autoguardamos mientras el usuario está efectivamente en la pantalla
    // de "Generar Informe Diario"; si no, esto se dispara con datos por defecto
    // apenas se abre la app (aunque el usuario esté en el Dashboard) y termina
    // creando un borrador nuevo en cada recarga.
    if (view !== 'diario' || !draftDecisionMadeRef.current || !personal.length || !actividades.length) return;

    // Respaldo en este dispositivo (IndexedDB): si se cae la señal antes de subir a la nube, el informe no se pierde.
    const timeout = setTimeout(() => {
      void guardarLocal(lsKeyBorradorLocal(division), {
        turno,
        fecha,
        faena,
        letraTurno,
        contrato,
        version,
        servicio,
        creadoNombre,
        creadoCargo,
        revisadoText,
        autorizadoNombre,
        autorizadoCargo,
        personal,
        actividades,
        observaciones,
        evidenceBlocks,
        vertivCarroPhotos,
        vertivItemPhotos,
        savedAt: new Date().toISOString(),
      }).then(ok => {
        if (!ok && !avisoRespaldoRef.current) {
          avisoRespaldoRef.current = true;
          showToast("No se pudo guardar el respaldo local en este dispositivo.", true);
        }
      });
    }, 400);
    return () => clearTimeout(timeout);
  }, [
    division,
    turno,
    fecha,
    faena,
    letraTurno,
    contrato,
    version,
    servicio,
    creadoNombre,
    creadoCargo,
    revisadoText,
    autorizadoNombre,
    autorizadoCargo,
    personal,
    actividades,
    observaciones,
    evidenceBlocks,
    vertivCarroPhotos,
    vertivItemPhotos,
    view,
  ]);

  // Guarda/actualiza el borrador actual en la nube (compartido con todos los dispositivos), con un pequeño debounce.
  // Igual que arriba: solo mientras el usuario está en la pantalla de Informe Diario,
  // para no crear/subir un borrador nuevo apenas se abre la app.
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Guardado pendiente (dentro del debounce) que se puede ejecutar al instante, p. ej. al volver a Borradores.
  const flushSyncRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    flushSyncRef.current = null;
    if (view !== 'diario' || !draftDecisionMadeRef.current || !personal.length || !actividades.length) return;
    // Informe de otro turno o de un día anterior sin permiso: se ve, pero no se guarda nada.
    if (soloLectura) return;

    const entry: BorradorEntry = {
      id: currentDraftId,
      turno,
      fecha,
      faena,
      letraTurno,
      contrato,
      version,
      servicio,
      creadoNombre,
      creadoCargo,
      revisadoText,
      autorizadoNombre,
      autorizadoCargo,
      personal,
      actividades,
      observaciones,
      evidenceBlocks,
      vertivCarroPhotos,
      vertivItemPhotos,
      savedAt: new Date().toISOString(),
      division,
    };

    // Se guarda en Supabase recién cuando el informe tiene al menos una foto (o si ya estaba guardado, para no dejarlo desactualizado).
    const yaEstaEnLaNube = borradoresRef.current.some(b => b.id === currentDraftId);
    if (contarFotos(entry).llenas === 0 && !yaEstaEnLaNube) return;

    // Al guardar el contenido se conserva la marca de finalizado que ya tiene la lista (solo la cambia el botón).
    const mezclar = (prev: BorradorEntry[], item: BorradorEntry) => {
      const idx = prev.findIndex(b => b.id === item.id);
      if (idx >= 0) { const next = [...prev]; next[idx] = { ...item, finalizadoEn: prev[idx].finalizadoEn }; return next; }
      return [...prev, item];
    };

    // Si falla (sin señal), se reintenta cada 20 s mientras no haya cambios nuevos; el aviso se muestra una sola vez.
    let fallos = 0;
    let cancelado = false; // hubo cambios nuevos: este guardado quedó viejo y no debe reintentarse
    const guardarEnNube = () => {
      // Igual a la versión de la nube (p. ej. solo se recibieron los cambios de otro equipo): no hay nada
      // propio que guardar. Guardarlo igual devolvía a la nube una versión vieja y los equipos se
      // quedaban guardando uno encima del otro.
      if (mismoContenido(entry, nubeRef.current)) return;
      // Antes de guardar se revisa si otro equipo guardó este informe mientras tanto: sus cambios se
      // suman a los de aquí (si no, al guardar se borrarían las fotos o los textos que cambió el otro).
      obtenerBorradorNube(entry.id)
        .then(remoto => {
          if (!remoto || !esDeOtroEquipo(remoto)) return entry;
          const base = baseTextosRef.current;
          traerCambiosDe(remoto);
          const mezclado = mezclarTextos(entry, base, remoto);
          // Cambiaron las actividades: sus bloques de evidencia se arman en el formulario y ese cambio se guarda solo.
          if (mezclado.actividades !== entry.actividades) return null;
          return {
            ...mezclado,
            evidenceBlocks: mezclarBloques(entry.evidenceBlocks, remoto.evidenceBlocks),
            vertivCarroPhotos: mezclarFotos(entry.vertivCarroPhotos, remoto.vertivCarroPhotos),
            vertivItemPhotos: mezclarFotos(entry.vertivItemPhotos, remoto.vertivItemPhotos),
          };
        })
        .then(aGuardar => {
          if (!aGuardar) return null;
          versionesPropiasRef.current.add(tiempo(aGuardar.savedAt));
          return upsertBorrador(aGuardar);
        })
        .then(saved => {
          if (!saved) return;
          baseTextosRef.current = textosDe(saved);
          nubeRef.current = saved;
          if (fallos > 0) showToast("Informe sincronizado con la nube.");
          setBorradores(prev => mezclar(prev, saved));
          // Las fotos recién subidas pasan a ser URL en el formulario: así el próximo autoguardado no las vuelve a subir.
          const subidas = mapaFotosSubidas(entry, saved);
          if (subidas.size) {
            setEvidenceBlocks(prev => aplicarFotosSubidas(prev, subidas));
            setVertivCarroPhotos(prev => aplicarFotosSubidas(prev, subidas));
            setVertivItemPhotos(prev => aplicarFotosSubidas(prev, subidas));
          }
        })
        .catch(error => {
          console.error("No se pudo sincronizar el borrador con la nube:", error);
          if (fallos === 0) showToast("Sin conexión: el informe quedó guardado en este dispositivo y se subirá al volver la señal.", true);
          fallos += 1;
          if (!cancelado) syncTimeoutRef.current = setTimeout(guardarEnNube, 20_000);
        });
    };

    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    syncTimeoutRef.current = setTimeout(() => {
      flushSyncRef.current = null;
      guardarEnNube();
    }, 800);

    // Si el usuario sale del informe antes de que pase el debounce, el cambio no se pierde: se guarda de inmediato
    // y la lista de Borradores se actualiza al instante (mientras terminan de subirse las fotos).
    flushSyncRef.current = () => {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      flushSyncRef.current = null;
      if (mismoContenido(entry, nubeRef.current)) return;
      setBorradores(prev => mezclar(prev, entry));
      guardarEnNube();
    };

    return () => {
      cancelado = true;
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    };
    // esDeOtroEquipo / traerCambiosDe solo usan refs y setters: no hace falta repetir el guardado por ellos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    soloLectura,
    division,
    currentDraftId,
    turno,
    fecha,
    faena,
    letraTurno,
    contrato,
    version,
    servicio,
    creadoNombre,
    creadoCargo,
    revisadoText,
    autorizadoNombre,
    autorizadoCargo,
    personal,
    actividades,
    observaciones,
    evidenceBlocks,
    vertivCarroPhotos,
    vertivItemPhotos,
    view,
    setBorradores,
    borradoresRef,
  ]);

  // Marcas "sin evidencia" compartidas: se cargan al abrir el informe y cuando cambian en otro equipo
  // (o al subir los cambios pendientes de este). Si cambian, los bloques de evidencia se vuelven a armar.
  const [versionSinEvidencia, setVersionSinEvidencia] = useState(0);
  useEffect(() => {
    let activo = true;
    const refrescar = () => {
      cargarSinEvidencia(division)
        .then(cambio => { if (activo && cambio) setVersionSinEvidencia(v => v + 1); })
        .catch(error => console.error('No se pudieron cargar las actividades sin evidencia:', error));
    };
    refrescar();
    const dejarDeEscuchar = suscribirSinEvidencia(division, refrescar);
    return () => { activo = false; dejarDeEscuchar(); };
  }, [division]);

  // En turno Noche la evidencia fotográfica usa una plantilla fija independiente.
  // Los bloques se vuelven a armar cuando cambian sus datos de entrada (se ajusta al renderizar, no en un efecto).
  const [entradasEvidencia, setEntradasEvidencia] = useState<{ actividades: string[]; fecha: string; turno: string; division: string; version: number; remotos: EvidenceBlockLike[] } | null>(null);
  if (
    !entradasEvidencia
    || entradasEvidencia.actividades !== actividades
    || entradasEvidencia.fecha !== fecha
    || entradasEvidencia.turno !== turno
    || entradasEvidencia.division !== division
    || entradasEvidencia.version !== versionSinEvidencia
    || entradasEvidencia.remotos !== bloquesOtroEquipo
  ) {
    // Bloques con fotos que trajo otro equipo desde el último armado: los usan las actividades que vinieron
    // de ese equipo y aquí aún no tienen bloque.
    const delOtroEquipo = entradasEvidencia && entradasEvidencia.remotos !== bloquesOtroEquipo
      ? bloquesOtroEquipo.filter(b => b.isActivity && b.photos?.some(Boolean)) as EvidenceBlock[]
      : [];
    setEntradasEvidencia({ actividades, fecha, turno, division, version: versionSinEvidencia, remotos: bloquesOtroEquipo });
    // Actividades a las que se les quitó su bloque de evidencia: no vuelven a tener bloque (ver handleRemovePhotoSlot).
    const omitidas = new Set(actividadesSinEvidencia(turno, division));
    setEvidenceBlocks(prevBlocks => {
      const mantenimientoTitle = `Registro de mantenimiento de GG. (${formatFechaEvidencia(fecha)})`;
      const existingMantenimiento = prevBlocks.find(block => block.isFixed && block.title.startsWith("Registro de mantenimiento de GG."));
      const mantenimientoBlock: EvidenceBlock = existingMantenimiento
        ? { ...existingMantenimiento, title: mantenimientoTitle }
        : {
            id: "evidence_mantenimiento_gg",
            title: mantenimientoTitle,
            photoCount: 1,
            photos: [null],
            isActivity: false,
            isFixed: true,
          };

      // Cada bloque de actividad se usa una sola vez: si hay actividades con el mismo nombre (ej: varias
      // agregadas en blanco), cada una conserva su propio bloque y sus fotos, sin copiarse entre ellas.
      const libres = prevBlocks.filter(b => b.isActivity);
      const asignados = new Map<number, EvidenceBlock>();
      const asignar = (coincide: (b: EvidenceBlock, titulo: string, indice: number) => boolean) => {
        actividades.forEach((titulo, indice) => {
          if (asignados.has(indice)) return;
          const k = libres.findIndex(b => coincide(b, titulo, indice));
          if (k >= 0) asignados.set(indice, libres.splice(k, 1)[0]);
        });
      };
      asignar((b, t, i) => b.title === t && b.actIndex === i); // mismo nombre y lugar
      asignar((b, t) => b.title === t);                        // se movió de lugar
      asignar((b, _t, i) => b.actIndex === i);                 // se le cambió el nombre
      const libresOtroEquipo = [...delOtroEquipo];
      const delOtro = (titulo: string) => {
        const k = libresOtroEquipo.findIndex(b => b.title === titulo);
        return k >= 0 ? libresOtroEquipo.splice(k, 1)[0] : undefined;
      };
      const idsUsados = new Set<string>();
      const tomarBloque = (titulo: string, indice: number): EvidenceBlock | undefined => {
        const bloque = asignados.get(indice) ?? delOtro(titulo);
        if (!bloque) return undefined;
        // Un id repetido (de un error anterior) se renueva para que cada bloque sea independiente.
        const id = idsUsados.has(bloque.id) ? `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}__${indice}` : bloque.id;
        idsUsados.add(id);
        return id === bloque.id ? bloque : { ...bloque, id };
      };

      if (turno === 'noche') {
        const fixedBlocks = DEFAULT_EVIDENCIAS_NOCHE.map((title, index) => {
          const existing = prevBlocks.find(block => block.isFixed && block.title === title);
          return existing ?? {
            id: `evidence_noche_${index}`,
            title,
            photoCount: 1,
            photos: [null],
            isActivity: false,
            isFixed: true,
          };
        });

        const extraActivityBlocks = actividades
          .map((actText, index) => ({ actText, index }))
          .filter(({ actText }) => actText.trim() && !DEFAULT_ACTIVIDADES_NOCHE.includes(actText) && !actividadesNoche(division).includes(actText))
          .flatMap(({ actText, index }) => {
            const existing = tomarBloque(actText, index);
            // Bloque quitado y sin fotos: no vuelve a tener bloque.
            if (omitidas.has(actText) && !existing?.photos.some(Boolean)) return [];
            return [existing
              ? { ...existing, title: actText, actIndex: index }
              : {
                  id: `act_noche_${Date.now()}__${index}`,
                  title: actText,
                  photoCount: 1,
                  photos: [null],
                  isActivity: true,
                  actIndex: index,
                }];
          });

        // Los bloques extra que agregó la persona ("+ Agregar bloque extra de evidencia") se mantienen
        // (antes se perdían, con sus fotos, al cambiar una actividad).
        const extraBlocks = prevBlocks.filter(b => !b.isActivity && !b.isFixed && !b.cuadroVertiv);
        const nocheBlocks = [...fixedBlocks, ...extraActivityBlocks, ...extraBlocks];
        return mismosBloques(nocheBlocks, prevBlocks) ? prevBlocks : nocheBlocks;
      }

      const newBlocks: EvidenceBlock[] = [];
      actividades.forEach((actText, idx) => {
        if (EVIDENCIAS_EXCLUIDAS_DIA.has(actText)) return;
        const existing = tomarBloque(actText, idx);
        // Bloque quitado y sin fotos: la actividad sigue en la lista, pero no vuelve a tener bloque.
        if (omitidas.has(actText) && !existing?.photos.some(Boolean)) return;
        if (existing) {
          newBlocks.push({ ...existing, title: actText, actIndex: idx });
        } else {
          newBlocks.push({
            id: `act_${Date.now()}__${idx}`,
            title: actText,
            photoCount: 1,
            photos: [null],
            isActivity: true,
            actIndex: idx
          });
        }
      });

      prevBlocks.filter(b => !b.isActivity && !b.isFixed).forEach(b => newBlocks.push(b));
      newBlocks.push(mantenimientoBlock);
      return mismosBloques(newBlocks, prevBlocks) ? prevBlocks : newBlocks;
    });
  }

  const showToast = (text: string, isError = false) => {
    setToastMessage({ text, isError });
    setTimeout(() => setToastMessage(null), 5000);
  };

  const handleCopiarFoto = async (src: string | null | undefined) => {
    if (!src) return;
    const ok = await copiarImagenAlPortapapel(src);
    showToast(ok ? "Imagen copiada al portapapeles." : "No se pudo copiar la imagen.", !ok);
  };

  const persistPersonal = (newPersonal: PersonalItem[]) => {
    try {
      localStorage.setItem(lsKeyPersonal(letraTurno, division), JSON.stringify(newPersonal));
    } catch (e) { console.error(e); }
  };

  // Guarda la lista de actividades bajo la clave del turno indicado (por defecto, el turno actual).
  // Las mantenciones por carro son solo de este informe, por eso no se guardan en la plantilla permanente.
  const persistActividades = (newActividades: string[], forTurno: 'dia' | 'noche' = turno) => {
    try {
      const key = lsKeyActividades(forTurno, division);
      const plantilla = newActividades.filter(a => !a.startsWith(PREFIJO_MANTENCION_CARRO));
      localStorage.setItem(key, JSON.stringify(plantilla));
    } catch (e) { console.error(e); }
  };

  // Cambia entre Turno A y Turno B: carga la lista de personal guardada de ese turno
  // (o la lista por defecto si aún no se ha editado). Las ediciones ya se guardan al instante por letra.
  const handleLetraTurnoChange = (nuevaLetra: string) => {
    if (nuevaLetra === letraTurno) return;

    let nextPersonal: PersonalItem[];
    try {
      const raw = localStorage.getItem(lsKeyPersonal(nuevaLetra, division));
      nextPersonal = raw ? JSON.parse(raw) : getDefaultPersonal(nuevaLetra, division);
    } catch {
      nextPersonal = getDefaultPersonal(nuevaLetra, division);
    }
    setPersonal(nextPersonal);
    setLetraTurno(nuevaLetra);
  };

  // Handlers para Personal
  const handleAddPersonal = (nombre = '', cargo = '') => {
    const updated = [...personal, { nombre, cargo }];
    setPersonal(updated);
    persistPersonal(updated);
  };

  const handleRemovePersonal = (index: number) => {
    const quitado = personal[index];
    const updated = personal.filter((_, i) => i !== index);
    setPersonal(updated);
    persistPersonal(updated);
    if (!quitado) return;
    registrarDeshacer(`Se quitó a ${quitado.nombre.trim() || 'una persona'} del personal`, () => {
      setPersonal(actual => {
        const restaurado = reinsertar(actual, index, quitado);
        persistPersonal(restaurado);
        return restaurado;
      });
    });
  };

  const handleUpdatePersonal = (index: number, field: 'nombre' | 'cargo', value: string) => {
    const updated = personal.map((item, i) => i === index ? { ...item, [field]: value } : item);
    setPersonal(updated);
    persistPersonal(updated);
  };

  const resetPersonal = () => {
    if (window.confirm(`¿Deseas restaurar la lista de personal por defecto del Turno ${letraTurno}?`)) {
      const anterior = personal;
      const defaults = getDefaultPersonal(letraTurno, division);
      setPersonal(defaults);
      persistPersonal(defaults);
      registrarDeshacer("Se restauró la lista de personal por defecto", () => {
        setPersonal(anterior);
        persistPersonal(anterior);
      });
    }
  };

  // Handlers para Actividades (la plantilla es independiente y permanente por turno: Día y Noche no se mezclan)
  const handleAddActividad = (text: string) => {
    const updated = [...actividades, text];
    setActividades(updated);
    persistActividades(updated);
  };

  const handleUpdateActividad = (index: number, value: string) => {
    const updated = actividades.map((act, i) => i === index ? value : act);
    setActividades(updated);
    persistActividades(updated);
  };

  const handleRemoveActividad = (index: number) => {
    const quitada = actividades[index];
    // Las fotos del bloque de esa actividad también se recuperan al deshacer.
    const bloqueAnterior = evidenceBlocks.find(b => b.isActivity && b.title === quitada);
    const updated = actividades.filter((_, i) => i !== index);
    setActividades(updated);
    persistActividades(updated);
    if (quitada === undefined) return;
    desmarcarSinEvidencia(turno, division, quitada);
    registrarDeshacer(`Se quitó la actividad «${quitada.trim() || 'sin texto'}»`, () => {
      setActividades(actual => {
        const restauradas = reinsertar(actual, index, quitada);
        persistActividades(restauradas);
        return restauradas;
      });
      if (bloqueAnterior?.photos.some(Boolean)) {
        // El bloque se vuelve a crear al reponer la actividad; luego se le devuelven sus fotos.
        setTimeout(() => setEvidenceBlocks(actual => actual.map(b => (
          b.isActivity && b.title === quitada && !b.photos.some(Boolean) ? { ...b, photos: bloqueAnterior.photos, photoCount: bloqueAnterior.photos.length } : b
        ))), 0);
      }
    });
  };

  const handleRemoveObservacion = (index: number) => {
    const quitada = observaciones[index];
    setObservaciones(actual => actual.filter((_, i) => i !== index));
    if (quitada === undefined) return;
    registrarDeshacer('Se quitó una observación', () => setObservaciones(actual => reinsertar(actual, index, quitada)));
  };

  // Reordenar arrastrando: Personal y Actividades se guardan solos (persistPersonal/persistActividades) al soltar.
  const personalDrag = useDragReorder(personal, setPersonal, persistPersonal);

  const actividadesDrag = useDragReorder(actividades, setActividades, persistActividades);

  const resetActividades = () => {
    const defaults = turno === 'dia' ? DEFAULT_ACTIVIDADES_DIA : actividadesNoche(division);
    const label = turno === 'dia' ? 'Turno Día' : 'Turno Noche';
    if (window.confirm(`¿Deseas restaurar la lista de actividades por defecto de ${label}?`)) {
      const anteriores = actividades;
      setActividades(defaults);
      persistActividades(defaults);
      registrarDeshacer("Se restauró la lista de actividades por defecto", () => {
        setActividades(anteriores);
        persistActividades(anteriores);
      });
    }
  };

  const cerrarModalMantencion = () => {
    setMantencionModalOpen(false);
    setCarroMantencion('');
  };

  // Agrega la mantención del carro elegido solo a este informe (sin tocar la plantilla permanente).
  const confirmarMantencionCarro = () => {
    if (!carroMantencion) return;
    setActividades(prev => [...prev, `${PREFIJO_MANTENCION_CARRO}${carroMantencion}`]);
    setSelectedActividadSugerida('');
    cerrarModalMantencion();
  };

  // Handlers Evidencias
  const assignFileToSlot = (file: File, blockIndex: number, photoIndex: number) => {
    if (!file || !file.type.startsWith("image/")) return;
    const bloque = evidenceBlocks[blockIndex];
    const anterior = bloque?.photos[photoIndex] ?? null;
    void comprimirImagen(file).then(sourceImage => {
      if (!sourceImage) { showToast(MENSAJE_FOTO_ILEGIBLE, true); return; }
      if (anterior && bloque) {
        registrarDeshacer('Se reemplazó una foto', () => setEvidenceBlocks(actual => actual.map(b => {
          if (b.id !== bloque.id) return b;
          const fotos = [...b.photos];
          fotos[photoIndex] = anterior;
          return { ...b, photos: fotos };
        })));
      }
      setEvidenceBlocks(prev => prev.map((b, bi) => {
        if (bi !== blockIndex) return b;
        const newPhotos = [...b.photos];
        newPhotos[photoIndex] = sourceImage;
        return { ...b, photos: newPhotos };
      }));
    });
  };

  const handleAddPhotoSlot = (blockIndex: number) => {
    setEvidenceBlocks(prev => prev.map((b, i) => i === blockIndex ? {
      ...b,
      photoCount: b.photoCount + 1,
      photos: [...b.photos, null]
    } : b));
  };

  const handleRemovePhotoSlot = (blockIndex: number, photoIndex: number) => {
    const bloque = evidenceBlocks[blockIndex];
    if (bloque) {
      const foto = bloque.photos[photoIndex] ?? null;
      // Quitar el último espacio de una actividad no predeterminada elimina su bloque: se recuerda para que no vuelva a crearse en ningún día.
      const quitaBloque = bloque.isActivity && bloque.photos.length === 1 && !esActividadPredeterminada(bloque.title, turno, division);
      registrarDeshacer(foto ? `Se eliminó una foto de «${bloque.title}»` : `Se quitó un espacio de foto de «${bloque.title}»`, () => {
        if (quitaBloque) desmarcarSinEvidencia(turno, division, bloque.title);
        setEvidenceBlocks(actual => {
          const i = actual.findIndex(b => b.id === bloque.id);
          if (i < 0) return reinsertar(actual, blockIndex, bloque);
          const photos = reinsertar(actual[i].photos, photoIndex, foto);
          return actual.map((b, k) => k === i ? { ...b, photos, photoCount: photos.length } : b);
        });
      });
      if (quitaBloque) marcarSinEvidencia(turno, division, bloque.title);
    }
    setEvidenceBlocks(prev => prev.flatMap((block, bi) => {
      if (bi !== blockIndex) return [block];

      const photos = block.photos.filter((_, pi) => pi !== photoIndex);
      if (photos.length === 0) return [];
      return [{ ...block, photoCount: photos.length, photos }];
    }));
  };

  const requestRemovePhotoSlot = (blockIndex: number, photoIndex: number) => {
    const block = evidenceBlocks[blockIndex];
    if (block?.photos.length === 1) {
      setPhotoRemovalRequest({ blockIndex, photoIndex });
      return;
    }
    handleRemovePhotoSlot(blockIndex, photoIndex);
  };

  const confirmRemovePhotoSlot = () => {
    if (!photoRemovalRequest) return;
    handleRemovePhotoSlot(photoRemovalRequest.blockIndex, photoRemovalRequest.photoIndex);
    setPhotoRemovalRequest(null);
  };

  // Handlers de fotos para el bloque fijo Vertiv: una foto por Carro y una por ítem de monitoreo.
  // Las capturas de Vertiv no son hojas de papel: se guardan tal cual (no se buscan bordes ni se endereza).
  const assignVertivCarroPhoto = (file: File, idx: number) => {
    if (!file || !file.type.startsWith("image/")) return;
    void comprimirImagen(file).then(comprimida => {
      if (!comprimida) { showToast(MENSAJE_FOTO_ILEGIBLE, true); return; }
      setVertivCarroPhotos(prev => {
        const updated = [...prev];
        updated[idx] = comprimida;
        return updated;
      });
    });
  };

  const clearVertivCarroPhoto = (idx: number) => {
    const anterior = vertivCarroPhotos[idx];
    if (anterior) registrarDeshacer('Se eliminó una foto de Vertiv (carro)', () => setVertivCarroPhotos(actual => actual.map((f, i) => i === idx ? anterior : f)));
    setVertivCarroPhotos(prev => {
      const updated = [...prev];
      updated[idx] = null;
      return updated;
    });
  };

  const handleSelectEvidenceSlot = (blockIndex: number, photoIndex: number) => {
    const slot = { blockIndex, photoIndex };
    selectedEvidenceSlotRef.current = slot;
    setSelectedEvidenceSlot(slot);
    setSelectedVertivSlot(null);
  };

  const clearSelectedEvidenceSlot = () => {
    selectedEvidenceSlotRef.current = null;
    setSelectedEvidenceSlot(null);
  };

  const handleSelectVertivSlot = (type: 'carro' | 'item', index: number) => {
    selectedEvidenceSlotRef.current = null;
    setSelectedVertivSlot({ type, index });
    setSelectedEvidenceSlot(null);
  };

  const assignEvidenceFromClipboard = (file: File, slot: { blockIndex: number; photoIndex: number }) => {
    assignFileToSlot(file, slot.blockIndex, slot.photoIndex);
  };

  const handlePaste = (e: { clipboardData: DataTransfer | null; preventDefault: () => void }) => {
    if (soloLectura) return;
    const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
    const activeEvidenceSlot = selectedEvidenceSlotRef.current;
    if (!activeEvidenceSlot && !selectedVertivSlot && (activeTag === 'input' || activeTag === 'textarea')) return;

    const items = e.clipboardData?.items;
    if (!items) return;

    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf("image") !== -1) {
        const file = items[i].getAsFile();
        if (file) imageFiles.push(file);
      }
    }

    if (imageFiles.length === 0) return;
    e.preventDefault();

    let imgIdx = 0;
    const updatedBlocks = [...evidenceBlocks];

    const assignEvidenceFrom = (startBlockIndex = 0, startPhotoIndex = 0) => {
      for (let bi = startBlockIndex; bi < updatedBlocks.length && imgIdx < imageFiles.length; bi++) {
        const firstPhotoIndex = bi === startBlockIndex ? startPhotoIndex : 0;
        for (let pi = firstPhotoIndex; pi < updatedBlocks[bi].photoCount && imgIdx < imageFiles.length; pi++) {
          if (!updatedBlocks[bi].photos[pi]) {
            assignFileToSlot(imageFiles[imgIdx], bi, pi);
            imgIdx++;
          }
        }
      }
    };

    const assignVertivFrom = (type: 'carro' | 'item', index: number) => {
      if (type === 'carro') {
        for (let pi = index; pi < vertivCarroPhotos.length && imgIdx < imageFiles.length; pi++) {
          if (!vertivCarroPhotos[pi]) {
            assignVertivCarroPhoto(imageFiles[imgIdx], pi);
            imgIdx++;
          }
        }
        for (let pi = 0; pi < vertivItemPhotos.length && imgIdx < imageFiles.length; pi++) {
          if (!vertivItemPhotos[pi]) {
            assignVertivItemPhoto(imageFiles[imgIdx], pi);
            imgIdx++;
          }
        }
      } else {
        for (let pi = index; pi < vertivItemPhotos.length && imgIdx < imageFiles.length; pi++) {
          if (!vertivItemPhotos[pi]) {
            assignVertivItemPhoto(imageFiles[imgIdx], pi);
            imgIdx++;
          }
        }
      }
    };

    if (activeEvidenceSlot) {
      assignEvidenceFromClipboard(imageFiles[imgIdx], activeEvidenceSlot);
      imgIdx++;
      assignEvidenceFrom(activeEvidenceSlot.blockIndex, activeEvidenceSlot.photoIndex + 1);
      clearSelectedEvidenceSlot();
    } else if (selectedVertivSlot) {
      const { type, index } = selectedVertivSlot;
      assignVertivFrom(type, index);

      if (type === 'carro') {
        setSelectedVertivSlot(
          index + 1 < vertivCarroPhotos.length
            ? { type: 'carro', index: index + 1 }
            : { type: 'item', index: 0 }
        );
      } else if (index + 1 < vertivItemPhotos.length) {
        setSelectedVertivSlot({ type: 'item', index: index + 1 });
      } else {
        setSelectedVertivSlot(null);
      }
    } else {
      assignEvidenceFrom();
      if (turno === 'noche' && imgIdx < imageFiles.length) {
        assignVertivFrom('carro', 0);
      }
    }

    if (imgIdx < imageFiles.length) {
      showToast("Imagen pegada desde el portapapeles.");
    }
  };

  useEffect(() => {
    const handleDocumentPaste = (event: globalThis.ClipboardEvent) => {
      handlePaste(event);
    };

    document.addEventListener('paste', handleDocumentPaste);
    return () => document.removeEventListener('paste', handleDocumentPaste);
  });

  const assignVertivItemPhoto = (file: File, idx: number) => {
    if (!file || !file.type.startsWith("image/")) return;
    void comprimirImagen(file).then(comprimida => {
      if (!comprimida) { showToast(MENSAJE_FOTO_ILEGIBLE, true); return; }
      setVertivItemPhotos(prev => {
        const updated = [...prev];
        updated[idx] = comprimida;
        return updated;
      });
    });
  };

  const clearVertivItemPhoto = (idx: number) => {
    const anterior = vertivItemPhotos[idx];
    if (anterior) registrarDeshacer('Se eliminó una foto de Vertiv', () => setVertivItemPhotos(actual => actual.map((f, i) => i === idx ? anterior : f)));
    setVertivItemPhotos(prev => {
      const updated = [...prev];
      updated[idx] = null;
      return updated;
    });
  };

  // Escáner de documentos (componentes/EscanerDocumento): se abre para un espacio de foto y,
  // al confirmar, deja ahí el documento ya recortado, enderezado y con aspecto de escaneo.
  const openDocumentScanner = (target: ScannerTarget) => setScannerTarget(target);
  const closeDocumentScanner = () => setScannerTarget(null);

  const confirmScannedDocument = (documento: string) => {
    const destino = scannerTarget;
    if (!destino) return;
    if (destino.type === 'evidence') {
      setEvidenceBlocks(prev => prev.map((block, blockIndex) => {
        if (blockIndex !== destino.blockIndex) return block;
        const photos = [...block.photos];
        photos[destino.photoIndex] = documento;
        return { ...block, photos };
      }));
    }
    closeDocumentScanner();
  };

  // --- Cuadro Vertiv (Turno Día, opcional) ------------------------------------------------------
  // Vive como un bloque especial dentro de evidenceBlocks (así se guarda, sincroniza y sube sus fotos
  // igual que el resto), pero no se muestra en "Evidencia fotográfica" ni cuenta para el avance.
  const indiceCuadroVertiv = evidenceBlocks.findIndex(b => b.cuadroVertiv);
  const asegurarCuadroVertiv = () => setEvidenceBlocks(prev => (prev.some(b => b.cuadroVertiv) ? prev : [
    ...prev,
    { id: CUADRO_VERTIV_ID, title: 'Cuadro Vertiv', photoCount: CUADRO_VERTIV_SITIOS.length, photos: CUADRO_VERTIV_SITIOS.map(() => null), isActivity: false, cuadroVertiv: true },
  ]));
  const limpiarFotoCuadroVertiv = (i: number) => {
    const anterior = evidenceBlocks[indiceCuadroVertiv]?.photos[i] ?? null;
    const poner = (valor: string | null) => setEvidenceBlocks(prev => prev.map(b => {
      if (!b.cuadroVertiv) return b;
      const photos = [...b.photos];
      photos[i] = valor;
      return { ...b, photos };
    }));
    poner(null);
    if (anterior) registrarDeshacer(`Se quitó la foto de ${leyendaCuadroVertiv(CUADRO_VERTIV_SITIOS[i])}`, () => poner(anterior));
  };

  const handleAddGenericBlock = () => {
    const count = genericCounter + 1;
    setGenericCounter(count);
    setEvidenceBlocks(prev => [
      ...prev,
      {
        id: `extra_${Date.now()}_${count}`,
        title: `Evidencia adicional ${count}`,
        photoCount: 1,
        photos: [null],
        isActivity: false
      }
    ]);
  };

  // Funciones de formato
  const formatFechaLarga = (iso: string) => {
    if (!iso) return "—";
    const [y, m, d] = iso.split("-").map(Number);
    return `${String(d).padStart(2, "0")} de ${MESES[m - 1]} del ${y}`;
  };

  const formatFechaPortada = (iso: string) => {
    if (!iso) return "—";
    const [y, m, d] = iso.split("-").map(Number);
    return `${d} de ${MESES[m - 1]} ${y}`;
  };

  const dataUrlToUint8Array = (dataUrl: string) => {
    const base64 = dataUrl.split(",")[1];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };

  const orientEvidencePhoto = (dataUrl: string, rotation: -90 | 90 | 180): Promise<string> => {

    return new Promise(resolve => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const isPortrait = (rotation === -90 || rotation === 90) && image.naturalWidth < image.naturalHeight;
        canvas.width = isPortrait ? image.naturalHeight : image.naturalWidth;
        canvas.height = isPortrait ? image.naturalWidth : image.naturalHeight;
        const context = canvas.getContext('2d');
        if (!context) {
          resolve(dataUrl);
          return;
        }

        if (rotation === 180) {
          context.translate(canvas.width / 2, canvas.height / 2);
          context.rotate(Math.PI);
          context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
        } else if (isPortrait) {
          context.translate(canvas.width / 2, canvas.height / 2);
          context.rotate(rotation === -90 ? -Math.PI / 2 : Math.PI / 2);
          context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
        } else {
          context.drawImage(image, 0, 0);
        }
        resolve(canvas.toDataURL('image/png'));
      };
      image.onerror = () => resolve(dataUrl);
      image.src = dataUrl;
    });
  };

  // Datos del informe que está abierto en el formulario (para generar el Word sin pasar un borrador).
  const informeActual: BorradorEntry = {
    id: currentDraftId,
    turno,
    fecha,
    faena,
    letraTurno,
    contrato,
    version,
    servicio,
    creadoNombre,
    creadoCargo,
    revisadoText,
    autorizadoNombre,
    autorizadoCargo,
    personal,
    actividades,
    observaciones,
    evidenceBlocks,
    vertivCarroPhotos,
    vertivItemPhotos,
    savedAt: '',
    division,
  };

  // Generador Word en React. Sin argumento genera el informe abierto en el formulario;
  // con un borrador guardado (p. ej. desde la lista de Borradores) genera ese informe.
  // Devuelve true si el archivo se descargó.
  const generarDocumento = async (datos?: BorradorEntry): Promise<boolean> => {
    // Estos datos "tapan" a los del formulario dentro de esta función.
    const informe = datos ?? informeActual;
    const {
      turno, fecha, faena, letraTurno, contrato, version, servicio,
      creadoNombre, creadoCargo, revisadoText, autorizadoNombre, autorizadoCargo,
      personal, actividades, observaciones, vertivCarroPhotos, vertivItemPhotos,
    } = informe;
    const evidenceBlocks = informe.evidenceBlocks as EvidenceBlock[];

    if (!fecha) {
      alert("Selecciona la fecha del turno.");
      return false;
    }

    setIsGenerating(true);

    try {
      const {
        Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
        Header, ImageRun, WidthType, BorderStyle, AlignmentType,
        HeadingLevel, VerticalAlign, TableLayoutType, PageOrientation, HeightRule,
      } = await import('docx'); // se descarga solo al generar el Word (la app abre más rápido)

      const cellBorders = (color?: string) => {
        const b = { style: BorderStyle.SINGLE, size: 4, color: color || "D9D9D9" };
        return { top: b, bottom: b, left: b, right: b };
      };
      
      const noBorders = () => {
        const n = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
        return { top: n, bottom: n, left: n, right: n, insideHorizontal: n, insideVertical: n };
      };

      const logoBytes = logoDataUrl ? dataUrlToUint8Array(logoDataUrl) : null;
      const logoType = logoDataUrl?.startsWith("data:image/png") ? "png" : "jpg";
      const coverBytes = coverDataUrl ? dataUrlToUint8Array(coverDataUrl) : null;
      const coverType = coverDataUrl?.startsWith("data:image/png") ? "png" : "jpg";
      const revisadoPor = revisadoText.split("\n").map(s => s.trim()).filter(Boolean);

      const headerCellMargins = { top: 160, bottom: 160, left: 220, right: 220 };

      const header = new Header({
        children: [
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            columnWidths: [2059, 4493, 2808],
            borders: cellBorders("000000"),
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 2059, type: WidthType.DXA },
                    rowSpan: 3,
                    borders: cellBorders("000000"),
                    margins: headerCellMargins,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: logoBytes
                        ? [new ImageRun({ data: logoBytes, transformation: { width: 120, height: 40 }, type: logoType })]
                        : [new TextRun({ text: "PSINet", bold: true, size: 24, font: "Arial" })],
                    })],
                  }),
                  new TableCell({
                    width: { size: 4493, type: WidthType.DXA },
                    borders: cellBorders("000000"),
                    margins: headerCellMargins,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [
                      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 60 }, children: [new TextRun({ text: "Reporte Diario", size: 20, font: "Arial", bold: true })] }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 2808, type: WidthType.DXA },
                    borders: cellBorders("000000"),
                    margins: headerCellMargins,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [
                      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [new TextRun({ text: "N° Contrato:", size: 15, font: "Arial" })] }),
                      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: contrato, size: 15, font: "Arial" })] }),
                    ],
                  }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 4493, type: WidthType.DXA },
                    rowSpan: 2,
                    borders: cellBorders("000000"),
                    margins: headerCellMargins,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [
                      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { line: 280 }, children: [new TextRun({ text: servicio, size: 15, bold: true, font: "Arial" })] }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 2808, type: WidthType.DXA },
                    borders: cellBorders("000000"),
                    margins: headerCellMargins,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [
                      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Versión:  " + version, size: 15, font: "Arial" })] }),
                    ],
                  }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 2808, type: WidthType.DXA },
                    borders: cellBorders("000000"),
                    margins: headerCellMargins,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [
                      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Fecha: " + formatFechaPortada(fecha), size: 15, font: "Arial" })] }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      });

      const coverLeftChildren: docx.Paragraph[] = [
        new Paragraph({
          children: logoBytes
            ? [new ImageRun({ data: logoBytes, transformation: { width: 200, height: 66 }, type: logoType })]
            : [new TextRun({ text: "PSINet", bold: true, size: 42, font: "Arial" })],
        }),
        new Paragraph({ text: "" }),
        new Paragraph({ text: "" }),
      ];

      if (coverBytes) {
        coverLeftChildren.push(new Paragraph({
          children: [new ImageRun({ data: coverBytes, transformation: { width: 496, height: 372 }, type: coverType })],
        }));
      }

      coverLeftChildren.push(
        new Paragraph({ text: "" }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "REPORTE DIARIO", size: 66, font: "Arial", bold: true, color: "000000" })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: turno === "dia" ? "TURNO DIA" : "TURNO NOCHE", size: 66, font: "Arial", bold: true, color: "000000" })] }),
        new Paragraph({ text: "" }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "De Actividades", bold: true, size: 40, font: "Arial" })] })
      );

      const coverTable = new Table({
        width: { size: 9360, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        columnWidths: [7000, 2360],
        borders: noBorders(),
        rows: [
          new TableRow({
            children: [
              new TableCell({ width: { size: 7000, type: WidthType.DXA }, borders: noBorders(), children: coverLeftChildren }),
              new TableCell({
                width: { size: 2360, type: WidthType.DXA },
                borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, left: { style: BorderStyle.SINGLE, size: 18, color: ORANGE } },
                margins: { left: 300, top: 100, bottom: 100 },
                children: [
                  new Paragraph({ children: [new TextRun({ text: formatFechaPortada(fecha), size: 40, font: "Arial", color: "000000" })] }),
                  new Paragraph({ children: [new TextRun({ text: "_______________________", size: 12, color: "CCCCCC" })] }),
                  new Paragraph({ text: "" }),
                  new Paragraph({ children: [new TextRun({ text: "Creado por:", size: 24, font: "Arial", color: "333333" })] }),
                  new Paragraph({ children: [new TextRun({ text: creadoNombre, size: 24, font: "Arial", bold: true })] }),
                  new Paragraph({ children: [new TextRun({ text: "Cargo: " + creadoCargo, size: 24, font: "Arial" })] }),
                  new Paragraph({ children: [new TextRun({ text: "_______________________", size: 12, color: "CCCCCC" })] }),
                  new Paragraph({ text: "" }),
                  new Paragraph({ children: [new TextRun({ text: "Revisado por:", size: 24, font: "Arial", color: "333333" })] }),
                  ...(revisadoPor.length ? revisadoPor.map(n => new Paragraph({ children: [new TextRun({ text: n, size: 24, font: "Arial", bold: true })] })) : [new Paragraph({ children: [new TextRun({ text: "—", size: 24, font: "Arial" })] })]),
                  new Paragraph({ children: [new TextRun({ text: "_______________________", size: 12, color: "CCCCCC" })] }),
                  new Paragraph({ text: "" }),
                  new Paragraph({ children: [new TextRun({ text: "Autorizado por:", size: 24, font: "Arial", color: "333333" })] }),
                  new Paragraph({ children: [new TextRun({ text: autorizadoNombre, size: 24, font: "Arial", bold: true })] }),
                  new Paragraph({ children: [new TextRun({ text: "Cargo: " + autorizadoCargo, size: 24, font: "Arial" })] }),
                ],
              })
            ]
          })
        ],
      });

      const descripcionParrafo = `Este documento detalla las actividades realizadas durante la jornada del ${formatFechaLarga(fecha)}, correspondientes al Turno ${letraTurno} en ${faena}.`;

      // Bloque fijo "Verificación de la Gestión en Planta Rectificadora Vertiv".
      // Solo se incluye si el turno es de NOCHE; en turno DÍA se omite por completo.
      // Formato igual a la plantilla de referencia:
      //  - Los 12 Carros van de a pares en una tabla continua: fila con las 2 imágenes, fila con las 2 leyendas.
      //  - Cada ítem de monitoreo va en su propia hoja: una imagen grande y, debajo, su leyenda en azul y negrita.
      const buildEvidenceImgParagraph = async (photo: string | null, width: number, height: number) => {
        if (!photo) {
          return new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "(Sin evidencia cargada)", italics: true, color: "999999", size: 18, font: "Arial" })] });
        }
        const { bytes, type } = await resolveImageBytes(photo);
        // Si la imagen no tiene la forma del recuadro, se ajusta a su forma real (no se estira).
        const t = encajarSinDeformar(await medirImagen(photo), { ancho: width, alto: height });
        return new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: bytes, transformation: { width: t.ancho, height: t.alto }, type })] });
      };

      const carroTableRows: docx.TableRow[] = [];
      for (const [pairIdx, [leftTitle, rightTitle]] of VERTIV_CARROS.entries()) {
        const leftPhoto = vertivCarroPhotos[pairIdx * 2] ?? null;
        const rightPhoto = vertivCarroPhotos[pairIdx * 2 + 1] ?? null;

        carroTableRows.push(new TableRow({
          cantSplit: false,
          children: [
            new TableCell({
              width: { size: 4680, type: WidthType.DXA },
              borders: cellBorders(),
              margins: { top: 100, bottom: 100, left: 100, right: 100 },
              children: [await buildEvidenceImgParagraph(leftPhoto, 280, 190)],
            }),
            new TableCell({
              width: { size: 4680, type: WidthType.DXA },
              borders: cellBorders(),
              margins: { top: 100, bottom: 100, left: 100, right: 100 },
              children: [await buildEvidenceImgParagraph(rightPhoto, 280, 190)],
            }),
          ],
        }));

        carroTableRows.push(new TableRow({
          cantSplit: false,
          children: [
            new TableCell({
              width: { size: 4680, type: WidthType.DXA },
              borders: cellBorders(),
              margins: { top: 60, bottom: 60, left: 80, right: 80 },
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: leftTitle, bold: true, size: 22, font: "Arial" })] })],
            }),
            new TableCell({
              width: { size: 4680, type: WidthType.DXA },
              borders: cellBorders(),
              margins: { top: 60, bottom: 60, left: 80, right: 80 },
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: rightTitle, bold: true, size: 22, font: "Arial" })] })],
            }),
          ],
        }));
      }

      const itemPages: (docx.Paragraph | docx.Table)[] = [];
      for (const [idx, item] of VERTIV_ITEMS.entries()) {
        const photo = vertivItemPhotos[idx] ?? null;
        itemPages.push(
          new Paragraph({ text: "", pageBreakBefore: true }),
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            columnWidths: [9360],
            rows: [
              new TableRow({
                cantSplit: false,
                children: [new TableCell({
                  borders: cellBorders(),
                  margins: { top: 120, bottom: 120, left: 120, right: 120 },
                  children: [await buildEvidenceImgParagraph(photo, 560, 330)],
                })],
              }),
              new TableRow({
                cantSplit: false,
                children: [new TableCell({
                  borders: cellBorders(),
                  margins: { top: 100, bottom: 100, left: 120, right: 120 },
                  children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: item, bold: true, size: 26, color: BLUE, font: "Arial" })] })],
                })],
              }),
            ],
          }),
        );
      }

      const vertivBlock: (docx.Paragraph | docx.Table)[] = turno === 'noche' && CONFIG_DIVISION[informe.division].vertiv ? [
        new Paragraph({ text: "", pageBreakBefore: true }),
        new Paragraph({
          keepNext: true,
          heading: HeadingLevel.HEADING_1,
          children: [new TextRun({ text: VERTIV_TITLE, color: BLUE, size: 26, font: "Arial", bold: true })],
        }),
        new Table({
          width: { size: 9360, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          columnWidths: [4680, 4680],
          rows: carroTableRows,
        }),
        ...itemPages,
      ] : [];

      // Cuadro Vertiv (Turno Día): hoja horizontal con una tabla de 4 × 3 (captura + "Status Vertiv …"),
      // igual al formato de referencia. Solo se agrega si tiene al menos una foto.
      const fotosCuadro = turno === 'dia' ? (evidenceBlocks.find(b => b.cuadroVertiv)?.photos ?? []) : [];
      const seccionCuadroVertiv = fotosCuadro.some(Boolean) ? await (async () => {
        const COLUMNAS = 4;
        const ANCHO_COL = 3483;
        const borde = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
        const bordes = { top: borde, bottom: borde, left: borde, right: borde };
        const celdaFoto = async (foto: string | null) => {
          if (!foto) return new TableCell({ width: { size: ANCHO_COL, type: WidthType.DXA }, borders: bordes, verticalAlign: VerticalAlign.CENTER, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "(Sin captura)", italics: true, color: "999999", size: 18, font: "Arial" })] })] });
          const { bytes, type } = await resolveImageBytes(foto);
          // Captura lo más grande posible dentro de la celda, sin deformarla (≈ 153 × 93 pt).
          const m = await medirImagen(foto);
          const escala = Math.min(204 / m.ancho, 124 / m.alto);
          const t = { ancho: Math.round(m.ancho * escala), alto: Math.round(m.alto * escala) };
          return new TableCell({
            width: { size: ANCHO_COL, type: WidthType.DXA }, borders: bordes, verticalAlign: VerticalAlign.CENTER,
            margins: { top: 60, bottom: 60, left: 60, right: 60 },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: bytes, transformation: { width: t.ancho, height: t.alto }, type })] })],
          });
        };
        const filas: docx.TableRow[] = [];
        for (let i = 0; i < CUADRO_VERTIV_SITIOS.length; i += COLUMNAS) {
          const sitios = CUADRO_VERTIV_SITIOS.slice(i, i + COLUMNAS);
          filas.push(new TableRow({ height: { value: 2095, rule: HeightRule.ATLEAST }, cantSplit: true, children: await Promise.all(sitios.map((_, k) => celdaFoto(fotosCuadro[i + k] ?? null))) }));
          filas.push(new TableRow({
            height: { value: 387, rule: HeightRule.ATLEAST }, cantSplit: true,
            children: sitios.map(sitio => new TableCell({ width: { size: ANCHO_COL, type: WidthType.DXA }, borders: bordes, children: [new Paragraph({ children: [new TextRun({ text: leyendaCuadroVertiv(sitio), font: "Arial", size: 22 })] })] })),
          }));
        }
        return {
          properties: {
            page: {
              size: { width: 12240, height: 15840, orientation: PageOrientation.LANDSCAPE },
              // Igual al cuadro de referencia: la tabla parte ~1,7 cm desde el borde superior.
              margin: { top: 975, right: 1417, bottom: 1701, left: 1417 },
            },
          },
          // Hoja sin el encabezado de las demás (igual que el cuadro de referencia).
          headers: { default: new Header({ children: [new Paragraph({ text: "" })] }) },
          children: [
            new Table({ width: { size: ANCHO_COL * COLUMNAS, type: WidthType.DXA }, layout: TableLayoutType.FIXED, alignment: AlignmentType.CENTER, columnWidths: Array(COLUMNAS).fill(ANCHO_COL), rows: filas }),
          ],
        };
      })() : null;

      // Imágenes automáticas de GG (divisiones con reportabilidad de GG), en los bloques sin foto cargada (si se le quitó
      // la casilla de foto al bloque, no lleva imagen):
      // - "Reportabilidad de GG" (Día) / "REPORTABILIDAD GG." (Noche): el estado de los generadores a la fecha del informe,
      //   con el formato de un bloque de una foto.
      // - "Registro de mantenimiento de GG.": la tabla de mantenimiento, en una hoja horizontal al final del informe.
      const conGG = tieneReportabilidadGG(informe.division);
      const bloqueSinFoto = (b?: EvidenceBlock) => !!b && !b.sinImagenAutomatica && b.photos.length > 0 && !b.photos.some(Boolean);
      const bloqueReportabilidadGG = conGG ? evidenceBlocks.find(b => !b.cuadroVertiv && esReportabilidadGG(b.title)) : undefined;
      const bloqueRegistroGG = conGG ? evidenceBlocks.find(b => !b.cuadroVertiv && esRegistroGG(b.title)) : undefined;
      const reportabilidadSinFoto = bloqueSinFoto(bloqueReportabilidadGG);
      const registroSinFoto = bloqueSinFoto(bloqueRegistroGG);
      const avisarError = (que: string) => (error: unknown) => {
        console.error(`No se pudo armar ${que}:`, error);
        return null;
      };
      const [estadoGG, tablaGG] = await Promise.all([
        reportabilidadSinFoto ? imagenEstadoGeneradores(informe.division, fecha).catch(avisarError('el estado de los generadores')) : null,
        registroSinFoto ? imagenTablaMantenimiento(informe.division, fecha).catch(avisarError('la tabla de mantenimiento de GG')) : null,
      ]);
      const seccionRegistroGG = tablaGG && bloqueRegistroGG ? await seccionTablaMantenimiento(tablaGG, bloqueRegistroGG.title) : null;
      const bloqueEstadoGG = (titulo: string, imagen: ImagenEstadoGG) => {
        const tam = tamanoEnHoja(imagen);
        return [
          new Paragraph({ text: "", pageBreakBefore: true }),
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            columnWidths: [9360],
            rows: [
              new TableRow({
                children: [new TableCell({
                  width: { size: 9360, type: WidthType.DXA },
                  borders: cellBorders(),
                  margins: { top: 100, bottom: 100, left: 100, right: 100 },
                  children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: imagen.bytes, transformation: { width: tam.ancho, height: tam.alto }, type: 'png' })] })],
                })],
              }),
              new TableRow({
                children: [new TableCell({
                  borders: cellBorders(),
                  children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: titulo, bold: true, size: 20, font: "Arial" })] })],
                })],
              }),
            ],
          }),
        ];
      };

      const evidenceContent = (await Promise.all(evidenceBlocks.filter(b => !b.cuadroVertiv).map(async block => {
        const usablePhotos = block.photos.filter((p): p is string => Boolean(p));
        if (usablePhotos.length === 0 && estadoGG && block === bloqueReportabilidadGG) return bloqueEstadoGG(block.title, estadoGG);
        // (La tabla de mantenimiento del Registro va en su hoja horizontal, al final.)
        if (usablePhotos.length === 0) return [];

        // Andina: cada imagen se dimensiona según su formato (vertical / horizontal), de a 2 por fila
        // y repartidas en las hojas que hagan falta. El Salvador mantiene su formato de siempre.
        if (informe.division === 'andina') {
          const hojas = await ajustarImagenes(usablePhotos);
          const leyenda = () => new TableRow({
            children: [new TableCell({
              columnSpan: 2,
              width: { size: 9360, type: WidthType.DXA },
              borders: cellBorders(),
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: block.title, bold: true, size: 20, font: "Arial" })] })],
            })],
          });
          return (await Promise.all(hojas.map(async hoja => {
            const filas = await Promise.all(hoja.filas.map(async fila => new TableRow({
              cantSplit: true,
              children: await Promise.all(fila.map(async img => {
                const { bytes, type } = await resolveImageBytes(img.src);
                return new TableCell({
                  width: { size: fila.length === 1 ? 9360 : 4680, type: WidthType.DXA },
                  ...(fila.length === 1 ? { columnSpan: 2 } : {}),
                  verticalAlign: VerticalAlign.CENTER,
                  borders: cellBorders(),
                  margins: { top: 100, bottom: 100, left: 100, right: 100 },
                  children: [new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new ImageRun({ data: bytes, transformation: { width: img.anchoPx, height: img.altoPx }, type })],
                  })],
                });
              })),
            })));
            return [
              new Paragraph({ text: "", pageBreakBefore: true }),
              new Table({
                width: { size: 9360, type: WidthType.DXA },
                layout: TableLayoutType.FIXED,
                columnWidths: [4680, 4680],
                rows: [...filas, leyenda()],
              }),
            ];
          }))).flat();
        }

        const colWidth = Math.floor(9360 / usablePhotos.length);
        const isMantenimiento = block.title.startsWith("Registro de mantenimiento de GG.");
        const hasRequestedPhotoSize = EVIDENCIAS_CON_TAMANO_FOTOGRAFICO_SOLICITADO.has(block.title.trim().toLocaleLowerCase());
        const normalizedTitle = block.title.trim().toLocaleLowerCase();
        const isNightSelfEvaluation = turno === 'noche' && normalizedTitle === "autoevaluación diaria y charla inicio de turno.";
        const isNightReportability = turno === 'noche' && normalizedTitle === "reportabilidad gg.";
        const imageWidth = isMantenimiento
          ? 614
          : isNightSelfEvaluation
            ? 206
            : isNightReportability
              ? 623
              : hasRequestedPhotoSize
                ? 618
                : 307;
        const imageHeight = isMantenimiento
          ? 246
          : isNightSelfEvaluation
            ? 306
            : isNightReportability
              ? 167
              : hasRequestedPhotoSize
                ? 432
                : 456;
        const orientedPhotos = hasRequestedPhotoSize
          ? await Promise.all(usablePhotos.map(dataUrl => orientEvidencePhoto(dataUrl, -90)))
          : usablePhotos;
        // 3 fotos: 2 arriba y la tercera abajo, centrada en todo el ancho (como se arma a mano en Word).
        if (orientedPhotos.length === 3 && imageWidth === 307 && !hasRequestedPhotoSize) {
          const celda = async (dataUrl: string, ancho: number, caja: { ancho: number; alto: number }, span?: number) => {
            const { bytes, type } = await resolveImageBytes(dataUrl);
            const medida = await medirImagen(dataUrl);
            const tam = span
              ? (() => { const e = Math.min(caja.ancho / medida.ancho, caja.alto / medida.alto); return { ancho: Math.round(medida.ancho * e), alto: Math.round(medida.alto * e) }; })()
              : encajarSinDeformar(medida, caja, { ancho: Math.floor((ancho / 20 - 10) / 0.75), alto: caja.alto });
            return new TableCell({
              width: { size: ancho, type: WidthType.DXA },
              ...(span ? { columnSpan: span } : {}),
              verticalAlign: VerticalAlign.CENTER,
              borders: cellBorders(),
              margins: { top: 100, bottom: 100, left: 100, right: 100 },
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: bytes, transformation: { width: tam.ancho, height: tam.alto }, type })] })],
            });
          };
          const arriba = await Promise.all(orientedPhotos.slice(0, 2).map(d => celda(d, 4680, { ancho: 268, alto: 400 })));
          const abajo = await celda(orientedPhotos[2], 9360, { ancho: 560, alto: 300 }, 2);
          return [
            new Paragraph({ text: "", pageBreakBefore: true }),
            new Table({
              width: { size: 9360, type: WidthType.DXA },
              layout: TableLayoutType.FIXED,
              columnWidths: [4680, 4680],
              rows: [
                new TableRow({ cantSplit: true, children: arriba }),
                new TableRow({ cantSplit: true, children: [abajo] }),
                new TableRow({ children: [new TableCell({ columnSpan: 2, borders: cellBorders(), children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: block.title, bold: true, size: 20, font: "Arial" })] })] })] }),
              ],
            }),
          ];
        }

        const cells = await Promise.all(orientedPhotos.map(async dataUrl => {
          const { bytes, type } = await resolveImageBytes(dataUrl);
          // Recuadro de siempre; si la foto no tiene esa forma (ej: horizontal en un recuadro vertical)
          // se ajusta a su forma real. Una foto sola en su bloque puede usar el ancho de la hoja.
          const espacio = orientedPhotos.length === 1
            ? { ancho: 610, alto: Math.max(imageHeight, 456) }
            : { ancho: Math.max(imageWidth, Math.floor((colWidth / 20 - 10) / 0.75)), alto: imageHeight };
          const tam = encajarSinDeformar(await medirImagen(dataUrl), { ancho: imageWidth, alto: imageHeight }, espacio);
          return new TableCell({
            width: { size: colWidth, type: WidthType.DXA },
            borders: cellBorders(),
            margins: { top: 100, bottom: 100, left: 100, right: 100 },
            children: [new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new ImageRun({ data: bytes, transformation: { width: tam.ancho, height: tam.alto }, type })],
            })],
          });
        }));

        const captionRow = new TableRow({
          children: [new TableCell({
            columnSpan: usablePhotos.length,
            borders: cellBorders(),
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: block.title, bold: true, size: 20, font: "Arial" })] })],
          })],
        });

        const evidenceColumnWidth = Math.floor(9360 / usablePhotos.length);

        return [
          new Paragraph({ text: "", pageBreakBefore: true }),
          new Table({
            width: { size: 9360, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            columnWidths: usablePhotos.map(() => evidenceColumnWidth),
            rows: [new TableRow({ children: cells }), captionRow],
          }),
        ];
      }))).flat();

      // Última hoja: "Indicadores Técnicos Relevantes" + "Observaciones" de cierre.
      // Igual que el bloque Vertiv, es texto fijo y solo aplica en turno NOCHE.
      const finalPageContent: docx.Paragraph[] = turno === 'noche' ? [
        new Paragraph({ text: "", pageBreakBefore: true }),
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: [new TextRun({ text: "Indicadores Técnicos Relevantes:", color: BLUE, size: 26, font: "Arial", bold: true })],
        }),
        new Paragraph({ children: [new TextRun({ text: indicadoresIntro(informe.division), font: "Arial" })] }),
        ...INDICADORES_BULLETS.map(b => new Paragraph({ text: b, bullet: { level: 0 } })),
        ...OBS_FINAL_BULLETS.map(b => new Paragraph({ text: b, bullet: { level: 0 } })),
        new Paragraph({ text: "" }),
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: [new TextRun({ text: "OBSERVACIONES", color: BLUE, size: 26, font: "Arial", bold: true })],
        }),
      ] : [];

      const personalTable = new Table({
        width: { size: 9360, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        columnWidths: [3900, 5460],
        borders: noBorders(),
        rows: personal
          .filter(p => p.nombre.trim())
          .map(p => new TableRow({
            children: [
              new TableCell({
                width: { size: 3900, type: WidthType.DXA },
                borders: noBorders(),
                children: [new Paragraph({ text: p.nombre, bullet: { level: 0 } })],
              }),
              new TableCell({
                width: { size: 5460, type: WidthType.DXA },
                borders: noBorders(),
                children: [new Paragraph({ text: p.cargo })],
              }),
            ],
          })),
      });

      const doc = new Document({
        styles: { default: { document: { run: { font: "Arial", size: 21 } } } },
        sections: [
          {
            properties: { page: { size: { width: 12240, height: 15840 } } },
            children: [coverTable],
          },
          {
            properties: { page: { size: { width: 12240, height: 15840 } } },
            headers: { default: header },
            children: [
              new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: "Descripción", color: BLUE, size: 26, font: "Arial", bold: true })] }),
              new Paragraph({ children: [new TextRun({ text: descripcionParrafo, font: "Arial" })] }),
              new Paragraph({ text: "" }),
              new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: `Personal en Turno ${letraTurno}`, color: BLUE, size: 26, font: "Arial", bold: true })] }),
              personalTable,
              new Paragraph({ text: "" }),
              new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: "Actividades Diarias.", color: BLUE, size: 26, font: "Arial", bold: true })] }),
              ...actividades.filter(a => a.trim()).map(a => new Paragraph({ text: a, bullet: { level: 0 } })),
              new Paragraph({ text: "" }),
              new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: "Observaciones.", color: BLUE, size: 26, font: "Arial", bold: true })] }),
              ...observaciones.filter(o => o.trim()).map(o => new Paragraph({ text: o, bullet: { level: 0 } })),
              ...evidenceContent,
              ...vertivBlock,
              ...finalPageContent,
            ],
          },
          ...(seccionCuadroVertiv ? [seccionCuadroVertiv] : []),
          ...(seccionRegistroGG ? [seccionRegistroGG] : []),
        ],
      });

      const blob = await Packer.toBlob(doc);
      const [year, month, day] = fecha.split("-");
      const fechaArchivo = `${day}-${month}-${year}`;
      const filename = `Reporte_Actividades_Turno${turno === "dia" ? "Dia" : "Noche"}_${fechaArchivo}.docx`;
      saveAs(blob, filename);
      void registrarActividad('word_generado', filename, informe.id);

      const faltan = [
        reportabilidadSinFoto && !estadoGG ? 'Reportabilidad de GG (no hay reportes de GG para mostrar)' : '',
        registroSinFoto && !tablaGG ? 'Registro de mantenimiento de GG (no se pudo leer la tabla de mantenimiento)' : '',
      ].filter(Boolean);
      const notaGG = faltan.length ? ` (sin imagen automática: ${faltan.join('; ')}).`
        : estadoGG?.sinConexion || tablaGG?.sinConexion ? ' (imágenes de GG con lo guardado en este equipo: sin señal).' : '';
      showToast(`Documento generado exitosamente: ${filename}${notaGG}`);
      return true;
    } catch (err) {
      console.error(err);
      showToast("Error al generar el archivo.", true);
      return false;
    } finally {
      setIsGenerating(false);
    }
  };

  // Carga en el formulario un borrador existente (de otro día) para revisarlo o continuarlo.
  const cargarBorrador = (entrySeleccionada: BorradorEntry) => {
    setTurno(entrySeleccionada.turno);
    setFecha(entrySeleccionada.fecha);
    setFaena(entrySeleccionada.faena);
    setLetraTurno(entrySeleccionada.letraTurno);
    setContrato(entrySeleccionada.contrato);
    setVersion(entrySeleccionada.version);
    setServicio(entrySeleccionada.servicio);
    setCreadoNombre(entrySeleccionada.creadoNombre);
    setCreadoCargo(entrySeleccionada.creadoCargo);
    setRevisadoText(entrySeleccionada.revisadoText);
    setAutorizadoNombre(entrySeleccionada.autorizadoNombre);
    setAutorizadoCargo(entrySeleccionada.autorizadoCargo);
    setPersonal(entrySeleccionada.personal);
    // Copia: así los bloques de evidencia se vuelven a armar desde las actividades aunque la lista sea la misma.
    setActividades([...entrySeleccionada.actividades]);
    setObservaciones(entrySeleccionada.observaciones);
    setEvidenceBlocks(soloUnRegistroChecklist(entrySeleccionada.evidenceBlocks as EvidenceBlock[]));
    setVertivCarroPhotos(entrySeleccionada.vertivCarroPhotos);
    setVertivItemPhotos(entrySeleccionada.vertivItemPhotos);
    setCurrentDraftId(entrySeleccionada.id);
    versionBaseRef.current = tiempo(entrySeleccionada.savedAt);
    baseTextosRef.current = textosDe(entrySeleccionada);
    // Los borradores automáticos de la semana que aún no se guardan no están en la nube.
    nubeRef.current = borradoresRef.current.some(b => b.id === entrySeleccionada.id) ? entrySeleccionada : null;
    draftDecisionMadeRef.current = true;
    setDraftPromptOpen(false);
  };

  // Finalizar o reabrir el informe abierto a mano. La marca la guarda la nube; el resto del informe no cambia.
  const entryEnLista = borradores.find(b => b.id === currentDraftId) ?? null;
  const finalizadoEn = entryEnLista?.finalizadoEn ?? null;
  const estadoEnLista = entryEnLista ? estadoBorrador(entryEnLista) : null;
  const fotosEnLista = entryEnLista ? contarFotos(entryEnLista) : null;
  const alternarFinalizado = async () => {
    if (soloLectura) { showToast(MOTIVO_SOLO_LECTURA); return; }
    const finalizar = finalizadoEn === null;
    // Reabierto a mano: no se vuelve a finalizar solo en esta sesión, aunque ya tenga todas sus fotos.
    if (finalizar) reabiertosRef.current.delete(currentDraftId); else reabiertosRef.current.add(currentDraftId);
    try {
      const valor = await marcarFinalizado('borradores', currentDraftId, finalizar);
      setBorradores(prev => prev.map(b => (b.id === currentDraftId ? { ...b, finalizadoEn: valor } : b)));
      showToast(finalizar ? 'Informe finalizado: ya no aparece en la lista para continuar.' : 'Informe reabierto.');
    } catch (error) {
      if (finalizar) reabiertosRef.current.add(currentDraftId); else reabiertosRef.current.delete(currentDraftId);
      showToast(mensajeErrorFinalizar(error, finalizar), true);
    }
  };

  // Con todas las fotos el informe queda finalizado solo: se guarda la marca en la nube (el botón sigue
  // disponible para finalizar o reabrir a mano). Si no hay conexión, se intenta de nuevo al volver a abrirlo.
  const reabiertosRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (soloLectura || estadoEnLista !== 'finalizado' || finalizadoEn !== null) return;
    if (reabiertosRef.current.has(currentDraftId)) return;
    marcarFinalizado('borradores', currentDraftId, true)
      .then(valor => setBorradores(prev => prev.map(b => (b.id === currentDraftId && !b.finalizadoEn ? { ...b, finalizadoEn: valor } : b))))
      .catch(() => { /* sin conexión o aún no está en la nube: queda como finalizado por sus fotos */ });
  }, [estadoEnLista, finalizadoEn, currentDraftId, soloLectura, setBorradores]);

  // Turno noche que no se realizó (solo para turno noche). No cuenta en los KPI y oculta los campos vacíos.
  const sinTurno = entryEnLista?.sinTurno ?? false;
  const sinTurnoMotivo = entryEnLista?.sinTurnoMotivo ?? null;
  const alternarSinTurno = async (motivo: string | null) => {
    if (soloLectura) { showToast(MOTIVO_SOLO_LECTURA); return; }
    const valor = !sinTurno;
    try {
      // Un turno no realizado normalmente no tiene fotos: el informe aún no está en la nube y hay que guardarlo antes.
      if (valor && !borradoresRef.current.some(b => b.id === currentDraftId)) {
        const entry: BorradorEntry = {
          id: currentDraftId, turno, fecha, faena, letraTurno, contrato, version, servicio,
          creadoNombre, creadoCargo, revisadoText, autorizadoNombre, autorizadoCargo,
          personal, actividades, observaciones, evidenceBlocks, vertivCarroPhotos, vertivItemPhotos,
          savedAt: new Date().toISOString(), division,
        };
        const saved = await upsertBorrador(entry);
        setBorradores(prev => [...prev.filter(b => b.id !== saved.id), saved]);
      }
      await marcarSinTurno(currentDraftId, valor, valor ? motivo : null);
      setBorradores(prev => prev.map(b => (b.id === currentDraftId ? { ...b, sinTurno: valor, sinTurnoMotivo: valor ? motivo : null } : b)));
      showToast(valor ? 'Turno no realizado: no cuenta en los KPI.' : 'Turno reactivado.');
    } catch (error) {
      console.error('No se pudo marcar el turno no realizado:', error);
      const detalle = (error as { message?: unknown } | null)?.message;
      showToast(esErrorDeRed(error)
        ? 'Sin conexión: el turno se puede marcar cuando vuelva la señal.'
        : `No se pudo marcar el turno.${typeof detalle === 'string' && detalle ? ` ${detalle}` : ''}`, true);
    }
  };

  const mesDeFecha = fecha ? Number(fecha.split("-")[1]) : 0;
  const decoracionMensual = DECORACIONES_MENSUALES[mesDeFecha];

  return {
    soloLectura,
    fechasPermitidas,
    alternarSinTurno,
    sinTurno,
    sinTurnoMotivo,
    alternarFinalizado,
    estadoEnLista,
    fotosEnLista,
    finalizadoEn,
    recibirListaRemota,
    division,
    config,
    actividades,
    actividadesDrag,
    assignEvidenceFromClipboard,
    assignFileToSlot,
    assignVertivCarroPhoto,
    assignVertivItemPhoto,
    autorizadoCargo,
    autorizadoNombre,
    avisoRespaldoRef,
    cargarBorrador,
    carroMantencion,
    cerrarModalMantencion,
    clearSelectedEvidenceSlot,
    clearVertivCarroPhoto,
    clearVertivItemPhoto,
    handleRemoveObservacion,
    closeDocumentScanner,
    confirmRemovePhotoSlot,
    confirmScannedDocument,
    confirmarMantencionCarro,
    continueDraft,
    contrato,
    coverDataUrl,
    creadoCargo,
    creadoNombre,
    borradores,
    currentDraftId,
    dataUrlToUint8Array,
    decoracionMensual,
    draftDecisionMadeRef,
    draftLocalRef,
    draftPromptOpen,
    evidenceBlocks,
    faena,
    fecha,
    flushSyncRef,
    formatFechaLarga,
    formatFechaPortada,
    fotoAmpliada,
    generarDocumento,
    genericCounter,
    handleAddActividad,
    handleAddGenericBlock,
    indiceCuadroVertiv,
    asegurarCuadroVertiv,
    limpiarFotoCuadroVertiv,
    handleAddPersonal,
    handleAddPhotoSlot,
    handleCopiarFoto,
    handleLetraTurnoChange,
    handlePaste,
    handleRemoveActividad,
    handleRemovePersonal,
    handleRemovePhotoSlot,
    handleSelectEvidenceSlot,
    handleSelectVertivSlot,
    handleUpdateActividad,
    handleUpdatePersonal,
    informeActual,
    isGenerating,
    letraTurno,
    logoDataUrl,
    mantencionModalOpen,
    mesDeFecha,
    observaciones,
    openDocumentScanner,
    orientEvidencePhoto,
    persistActividades,
    persistPersonal,
    personal,
    personalDrag,
    photoRemovalRequest,
    requestRemovePhotoSlot,
    resetActividades,
    resetPersonal,
    revisadoText,
    scannerTarget,
    selectedActividadSugerida,
    selectedEvidenceSlot,
    selectedEvidenceSlotRef,
    selectedPersonalSugerido,
    selectedVertivSlot,
    servicio,
    setActividades,
    setAutorizadoCargo,
    setAutorizadoNombre,
    setCarroMantencion,
    setContrato,
    setCoverDataUrl,
    setCreadoCargo,
    setCreadoNombre,
    setCurrentDraftId,
    setDraftPromptOpen,
    setEvidenceBlocks,
    setFaena,
    setFecha,
    setFotoAmpliada,
    setGenericCounter,
    setIsGenerating,
    setLetraTurno,
    setLogoDataUrl,
    setMantencionModalOpen,
    setObservaciones,
    setPersonal,
    setPhotoRemovalRequest,
    setRevisadoText,
    setScannerTarget,
    setSelectedActividadSugerida,
    setSelectedEvidenceSlot,
    setSelectedPersonalSugerido,
    setSelectedVertivSlot,
    setServicio,
    setToastMessage,
    setTurno,
    setVersion,
    setVertivCarroPhotos,
    setVertivItemPhotos,
    showToast,
    startNewReport,
    syncTimeoutRef,
    toastMessage,
    turno,
    version,
    vertivCarroPhotos,
    vertivItemPhotos,
  };
}

export type InformeDiarioEstado = ReturnType<typeof useInformeDiario>;
