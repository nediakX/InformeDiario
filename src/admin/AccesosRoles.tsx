// Pestaña "Accesos": el administrador elige los accesos directos de cada rol. Cada casilla se guarda al marcarla.
// Los cambios se aplican a todas las personas con ese rol en la división seleccionada.
import { useEffect, useState } from 'react';
import { useSesion } from '../auth/sesion';
import { ETIQUETA_ROL, ETIQUETA_TAREA, IDS_TAREA, ROLES_INICIO, type IdTarea, type Rol } from '../datos/roles';
import { accesosRolDefecto, accesosRolVigentes, guardarAccesosRol, restaurarAccesosRol, suscribirAjustes } from '../datos/ajustes';
import { TarjetaGrafico } from './graficos';

export default function AccesosRoles() {
  const { division } = useSesion();
  const [, setVersion] = useState(0);
  useEffect(() => suscribirAjustes(() => setVersion(v => v + 1)), []);
  const [rol, setRol] = useState<Rol>('tecnico');
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');

  const elegidos = accesosRolVigentes(division, rol);

  /** Guarda la lista de un rol (con los demás roles tal como están) y la aplica de inmediato. */
  const guardarRol = async (r: Rol, lista: IdTarea[], texto: string) => {
    const completo = {} as Record<Rol, IdTarea[]>;
    for (const x of ROLES_INICIO) completo[x] = accesosRolVigentes(division, x);
    completo[r] = lista;
    setGuardando(true);
    setMensaje('');
    try {
      await guardarAccesosRol(division, completo);
      setMensaje(texto);
    } catch (e) {
      console.error(e);
      setMensaje('No se pudo guardar. Revisa que la base de datos esté al día.');
    } finally {
      setGuardando(false);
    }
  };

  const alternar = (id: IdTarea) => {
    const nuevo = elegidos.includes(id) ? elegidos.filter(x => x !== id) : [...elegidos, id];
    void guardarRol(rol, nuevo, `Guardado: ${ETIQUETA_ROL[rol]}. Se aplica la próxima vez que la persona abra la app.`);
  };

  const restaurarRol = () => {
    void guardarRol(rol, accesosRolDefecto(division, rol), `${ETIQUETA_ROL[rol]} volvió a los accesos de fábrica.`);
  };

  const restaurarTodos = async () => {
    if (!window.confirm('¿Volver los accesos de todos los roles a los de fábrica?')) return;
    setGuardando(true);
    setMensaje('');
    try {
      await restaurarAccesosRol(division);
      setMensaje('Accesos de todos los roles restaurados a los de fábrica.');
    } catch (e) {
      console.error(e);
      setMensaje('No se pudieron restaurar los accesos.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <TarjetaGrafico
      titulo="Accesos por rol"
      subtitulo="Cada casilla se guarda al marcarla y se aplica a todas las personas con ese rol, en El Salvador y en Andina. Las cuentas de administrador ven todo."
    >
      <label className="block mb-3">
        <span className="text-sm font-semibold">Rol</span>
        <select className="select-division w-full mt-1" value={rol} onChange={e => { setRol(e.target.value as Rol); setMensaje(''); }}>
          {ROLES_INICIO.map(r => <option key={r} value={r}>{ETIQUETA_ROL[r]}</option>)}
        </select>
      </label>

      <p className="text-xs text-gray-600 mb-2">
        Cada casilla marcada da acceso directo a ese rol. Mientras se guarda un cambio, todas las casillas y botones de esta pestaña quedan bloqueados.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {IDS_TAREA.map(id => (
          <label key={id} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={elegidos.includes(id)}
              disabled={guardando}
              onChange={() => alternar(id)}
              title={`${elegidos.includes(id) ? 'Quitar' : 'Dar'} el acceso a ${ETIQUETA_TAREA[id]} para ${ETIQUETA_ROL[rol]}`}
            />
            <span>{ETIQUETA_TAREA[id]}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 mt-4">
        <button
          type="button"
          className="text-sm underline disabled:opacity-50"
          disabled={guardando}
          onClick={restaurarRol}
          title={`Vuelve la lista de ${ETIQUETA_ROL[rol]} a la de fábrica, en El Salvador y Andina. Se guarda de inmediato.`}
        >
          Volver {ETIQUETA_ROL[rol]} a los accesos de fábrica
        </button>
        <button
          type="button"
          className="text-sm underline disabled:opacity-50"
          disabled={guardando}
          onClick={() => void restaurarTodos()}
          title="Vuelve los accesos de todos los roles a los de fábrica, en El Salvador y Andina. Pide confirmación antes."
        >
          Volver todos los roles a los accesos de fábrica
        </button>
      </div>
      {guardando && <p className="text-sm mt-3" role="status">Guardando… las casillas y los botones quedan bloqueados hasta terminar.</p>}
      {mensaje && <p className="text-sm mt-3" role="status">{mensaje}</p>}
    </TarjetaGrafico>
  );
}
