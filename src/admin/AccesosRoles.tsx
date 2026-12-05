// Pestaña "Accesos": el administrador elige los accesos directos de cada rol. Se aplican a todas las personas
// con ese rol en la división seleccionada.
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
  const [borrador, setBorrador] = useState<Partial<Record<Rol, IdTarea[]>>>({});
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');

  const vigente = (r: Rol): IdTarea[] => borrador[r] ?? accesosRolVigentes(division, r);
  const elegidos = vigente(rol);
  const hayCambios = Object.keys(borrador).length > 0;

  const alternar = (id: IdTarea) => {
    setMensaje('');
    setBorrador(prev => {
      const base = prev[rol] ?? accesosRolVigentes(division, rol);
      const nuevo = base.includes(id) ? base.filter(x => x !== id) : [...base, id];
      return { ...prev, [rol]: nuevo };
    });
  };

  const restaurarRol = () => {
    setMensaje('');
    setBorrador(prev => ({ ...prev, [rol]: accesosRolDefecto(division, rol) }));
  };

  const guardar = async () => {
    const completo = {} as Record<Rol, IdTarea[]>;
    for (const r of ROLES_INICIO) completo[r] = vigente(r);
    setGuardando(true);
    setMensaje('');
    try {
      await guardarAccesosRol(division, completo);
      setBorrador({});
      setMensaje('Accesos guardados. Se aplican a cada persona de ese rol la próxima vez que abra la app.');
    } catch (e) {
      console.error(e);
      setMensaje('No se pudieron guardar los accesos. Revisa que la base de datos esté al día.');
    } finally {
      setGuardando(false);
    }
  };

  const restaurarTodos = async () => {
    if (!window.confirm('¿Volver los accesos de todos los roles a los de fábrica?')) return;
    setGuardando(true);
    setMensaje('');
    try {
      await restaurarAccesosRol(division);
      setBorrador({});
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
      subtitulo="Los accesos directos de cada rol. Se aplican a todas las personas con ese rol. Las cuentas de administrador ven todo."
    >
      <label className="block mb-3">
        <span className="text-sm font-semibold">Rol</span>
        <select className="select-division w-full mt-1" value={rol} onChange={e => { setRol(e.target.value as Rol); setMensaje(''); }}>
          {ROLES_INICIO.map(r => <option key={r} value={r}>{ETIQUETA_ROL[r]}</option>)}
        </select>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {IDS_TAREA.map(id => (
          <label key={id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={elegidos.includes(id)} disabled={guardando} onChange={() => alternar(id)} />
            <span>{ETIQUETA_TAREA[id]}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 mt-4">
        <button type="button" className="btn-primary" disabled={!hayCambios || guardando} onClick={() => void guardar()}>
          {guardando ? 'Guardando…' : 'Guardar accesos'}
        </button>
        {hayCambios && (
          <button type="button" className="text-sm underline" disabled={guardando} onClick={() => { setBorrador({}); setMensaje(''); }}>
            Descartar cambios
          </button>
        )}
        <button type="button" className="text-sm underline" disabled={guardando} onClick={restaurarRol}>
          Usar los de fábrica para este rol
        </button>
        <button type="button" className="text-sm underline" disabled={guardando} onClick={() => void restaurarTodos()}>
          Restaurar todos los roles
        </button>
      </div>
      {mensaje && <p className="text-sm mt-3">{mensaje}</p>}
    </TarjetaGrafico>
  );
}
