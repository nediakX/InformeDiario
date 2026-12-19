// Título de la pestaña del navegador: "<detalle> · <pantalla> · Psinet".
// La pantalla pone su nombre (App.tsx) y una pantalla puede agregar un detalle, por ejemplo el sitio.
const BASE = 'Psinet';
let pantalla = '';
let detalle = '';

const aplicar = () => {
  document.title = [detalle, pantalla, BASE].filter(Boolean).join(' · ');
};

export const fijarPantallaTitulo = (nombre: string) => { pantalla = nombre; aplicar(); };
export const fijarDetalleTitulo = (texto: string) => { detalle = texto; aplicar(); };
