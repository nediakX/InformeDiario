// Lista desplegable de la app (como "Creado por" o el carro en los otros informes) con la opción de escribir
// otro valor a mano. Reemplaza a <datalist>, que cada navegador dibuja distinto (en Edge, una caja negra).
import { useState } from 'react';

interface Props {
  id: string;
  value: string;
  opciones: string[];
  onChange: (valor: string) => void;
  /** Texto de la opción para escribir a mano (ej: "Otra ubicación…"). */
  textoOtro: string;
  /** Primera opción cuando no hay nada elegido. */
  textoVacio?: string;
  placeholder?: string;
  className: string;
  /** Al salir del campo escrito a mano (por ejemplo, para normalizar el texto). */
  onBlurOtro?: (valor: string) => void;
  mayusculas?: boolean;
  /** Muestra la etiqueta de cada opción distinta a su valor (ej: "LTE_CMF_02 — Truck Shop"). */
  etiqueta?: (opcion: string) => string;
}

const OTRO = '__otro';

export default function SelectConOtro({ id, value, opciones, onChange, textoOtro, textoVacio = 'Elige una opción…', placeholder, className, onBlurOtro, mayusculas, etiqueta }: Props) {
  const [aMano, setAMano] = useState(false);
  const enLista = opciones.includes(value);
  const escribiendo = aMano || opciones.length === 0 || (value.trim() !== '' && !enLista);
  return (
    <>
      {opciones.length > 0 && (
        <select id={id} value={escribiendo ? OTRO : value} className={className} onChange={e => {
          const v = e.target.value;
          if (v === OTRO) { setAMano(true); if (enLista) onChange(''); return; }
          setAMano(false);
          onChange(v);
        }}>
          {!escribiendo && !value && <option value="">{textoVacio}</option>}
          {opciones.map(o => <option key={o} value={o}>{etiqueta ? etiqueta(o) : o}</option>)}
          <option value={OTRO}>{textoOtro}</option>
        </select>
      )}
      {escribiendo && (
        <input id={opciones.length ? `${id}-mano` : id} type="text" value={value} placeholder={placeholder} autoFocus={aMano}
          autoCapitalize={mayusculas ? 'characters' : undefined} aria-label={placeholder ?? textoOtro}
          onChange={e => onChange(e.target.value)} onBlur={e => { onBlurOtro?.(e.target.value); if (e.target.value.trim()) setAMano(false); }}
          className={`${className} ${opciones.length ? 'mt-1.5' : ''}`} />
      )}
    </>
  );
}
