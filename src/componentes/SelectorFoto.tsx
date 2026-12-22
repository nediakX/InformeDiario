import { useId } from 'react';
import { Camera, Image as ImagenIcono } from 'lucide-react';

interface SelectorFotoProps {
  /** Se llama con la foto elegida (de la cámara o de la galería). */
  onElegir: (archivo: File) => void;
}

/**
 * Dos botones para subir una foto: "Cámara" abre la cámara del celular (Android y iOS) y "Galería" abre
 * las fotos guardadas. El mismo patrón de Preventiva y CPE.
 */
export default function SelectorFoto({ onElegir }: SelectorFotoProps) {
  const id = useId();
  const elegido = (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = ''; // permite volver a elegir el mismo archivo
    if (archivo) onElegir(archivo);
  };
  const claseBoton = 'inline-flex items-center gap-1 px-2 py-1 rounded border border-[#0E4660] text-[#0E4660] text-[11px] font-bold hover:bg-[#d5e7f8] cursor-pointer';
  return (
    <div className="flex gap-1 justify-center flex-wrap">
      <label htmlFor={`${id}-cam`} className={claseBoton}>
        <Camera size={12} /> Cámara
      </label>
      <input id={`${id}-cam`} type="file" accept="image/*" capture="environment" className="sr-only" onChange={elegido} />
      <label htmlFor={`${id}-gal`} className={claseBoton}>
        <ImagenIcono size={12} /> Galería
      </label>
      <input id={`${id}-gal`} type="file" accept="image/*" className="sr-only" onChange={elegido} />
    </div>
  );
}
