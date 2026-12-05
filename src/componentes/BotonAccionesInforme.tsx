import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileDown, Loader2, RotateCcw, X } from 'lucide-react';
import { casiCompleto } from '../lib/fotos';

interface Props {
  /** Genera el Word: la misma acción del botón de generar del formulario. */
  onExportar: () => void;
  /** Mientras se genera el Word. */
  exportando: boolean;
  /** Ya finalizado: a mano, o porque tiene todas las fotos cargadas. */
  finalizado: boolean;
  /** Finalizado a mano: solo así se puede reabrir desde aquí. */
  finalizadoAMano: boolean;
  /** El informe ya está guardado en la nube; sin eso no se puede finalizar. */
  enNube: boolean;
  onAlternarFinalizado: () => void;
  /** Informe en solo lectura: solo se puede exportar. */
  soloLectura?: boolean;
  /** Fotos cargadas y casillas: cuando faltan pocas se avisa que ya se puede finalizar. */
  fotos?: { llenas: number; total: number } | null;
}


/**
 * Botón flotante de cierre del informe: exportar a Word y finalizar (o reabrir).
 * Va abajo a la derecha, encima del botón de subir (BotonSubir). Se abre con un toque.
 */
export default function BotonAccionesInforme({
  onExportar, exportando, finalizado, finalizadoAMano, enNube, onAlternarFinalizado, soloLectura = false, fotos = null,
}: Props) {
  const [abierto, setAbierto] = useState(false);
  // Aviso de "se puede finalizar": solo si falta poco, ya está en la nube y se puede editar.
  const avisar = !soloLectura && !finalizado && enNube && casiCompleto(fotos);
  // El aviso aparece unos segundos cada vez que se cumple la condición, y luego se oculta.
  const [avisoExpirado, setAvisoExpirado] = useState(false);
  useEffect(() => {
    if (!avisar) return;
    const temporizador = setTimeout(() => setAvisoExpirado(true), 6000);
    return () => {
      clearTimeout(temporizador);
      setAvisoExpirado(false);
    };
  }, [avisar]);
  const avisoVisible = avisar && !avisoExpirado;
  const faltan = fotos ? fotos.total - fotos.llenas : 0;
  const textoFaltan = `${faltan === 1 ? 'Falta 1 foto' : `Faltan ${faltan} fotos`} (${fotos?.llenas ?? 0} de ${fotos?.total ?? 0})`;
  const contenedorRef = useRef<HTMLDivElement>(null);

  // Se cierra al tocar fuera del botón o al presionar Escape.
  useEffect(() => {
    if (!abierto) return;
    const alTocarFuera = (evento: MouseEvent | TouchEvent) => {
      if (!contenedorRef.current?.contains(evento.target as Node)) setAbierto(false);
    };
    const alPresionarTecla = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') setAbierto(false);
    };
    document.addEventListener('mousedown', alTocarFuera);
    document.addEventListener('touchstart', alTocarFuera);
    document.addEventListener('keydown', alPresionarTecla);
    return () => {
      document.removeEventListener('mousedown', alTocarFuera);
      document.removeEventListener('touchstart', alTocarFuera);
      document.removeEventListener('keydown', alPresionarTecla);
    };
  }, [abierto]);

  const ejecutar = (accion: () => void) => {
    setAbierto(false);
    accion();
  };

  return (
    <div ref={contenedorRef} className="fixed bottom-20 right-4 z-40 flex flex-col items-end gap-2">
      {abierto && (
        <div className="flex flex-col gap-2 rounded-xl border border-[#DCE1E6] bg-white p-2 shadow-xl">
          <button
            type="button"
            onClick={() => ejecutar(onExportar)}
            disabled={exportando}
            className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#0E4660] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0a3549] disabled:cursor-not-allowed disabled:bg-[#9fb3bd]"
          >
            {exportando ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
            {exportando ? 'Generando Word…' : 'Exportar Word'}
          </button>

          {soloLectura ? null : finalizado ? (
            finalizadoAMano && (
              <button
                type="button"
                onClick={() => ejecutar(onAlternarFinalizado)}
                className="flex items-center gap-2 whitespace-nowrap rounded-lg border-2 border-[#0E4660] px-4 py-2.5 text-sm font-bold text-[#0E4660] hover:bg-[#d5e7f8]"
              >
                <RotateCcw size={16} /> Reabrir informe
              </button>
            )
          ) : enNube ? (
            <div className="flex flex-col gap-2 border-t border-[#DCE1E6] pt-2">
              {avisar && (
                <p className="max-w-[230px] px-2 text-[11px] leading-snug text-green-800">
                  <strong>{textoFaltan}.</strong> Si esas no aplican, ya puedes finalizar el informe.
                </p>
              )}
              <button
                type="button"
                onClick={() => ejecutar(onAlternarFinalizado)}
                className={`flex items-center gap-2 whitespace-nowrap rounded-lg border-2 border-green-600 px-4 py-2.5 text-sm font-bold ${avisar ? 'bg-green-600 text-white hover:bg-green-700' : 'text-green-700 hover:bg-green-50'}`}
              >
                <CheckCircle2 size={16} /> Finalizar informe
              </button>
            </div>
          ) : (
            <p className="max-w-[220px] px-2 pb-1 text-[11px] text-gray-500">
              Para finalizar, primero guarda el informe cargando la primera foto.
            </p>
          )}

          {finalizado && !finalizadoAMano && (
            <p className="max-w-[220px] px-2 pb-1 text-[11px] text-gray-500">
              Ya está finalizado: tiene todas las fotos cargadas.
            </p>
          )}
        </div>
      )}

      {avisoVisible && !abierto && (
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="max-w-[240px] rounded-xl border border-green-600 bg-white px-3 py-2 text-left text-xs font-bold text-green-800 shadow-lg hover:bg-green-50"
        >
          <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="shrink-0" /> {textoFaltan}</span>
          <span className="block font-normal text-gray-600">¿Ya está listo? Toca para finalizar.</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => setAbierto(a => !a)}
        aria-label="Exportar o finalizar el informe"
        aria-expanded={abierto}
        title="Exportar o finalizar el informe"
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[#0E4660] text-white shadow-lg hover:bg-[#0a3549] active:scale-95"
      >
        {avisoVisible && !abierto && <span className="absolute -right-0.5 -top-0.5 h-4 w-4 rounded-full border-2 border-white bg-green-500 animate-pulse" aria-hidden="true" />}
        {exportando ? <Loader2 size={22} className="animate-spin" /> : abierto ? <X size={22} /> : <FileDown size={22} />}
      </button>
    </div>
  );
}
