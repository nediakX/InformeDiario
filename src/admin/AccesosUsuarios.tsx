// Pestaña "Accesos": el administrador elige, por persona, los accesos directos extra (además de los de su rol).
import { useMemo, useState } from 'react';
import { useSesion, type Perfil } from '../auth/sesion';
import { DISENO_INICIO, ETIQUETA_ROL, IDS_TAREA, ETIQUETA_TAREA, esIdTarea, rolDePersona, type IdTarea } from '../datos/roles';
import { divisionDeFaena } from '../datos/divisiones';
import { guardarAccesosExtra } from './datos';
import { TarjetaGrafico } from './graficos';

export default function AccesosUsuarios({ perfiles }: { perfiles: Perfil[] }) {
  const { perfil: yo } = useSesion();
  const aprobados = useMemo(
    () => perfiles.filter(p => p.estado === 'aprobado')
      .sort((a, b) => (a.nombre || a.email).localeCompare(b.nombre || b.email, 'es')),
    [perfiles],
  );
  const [idSeleccionado, setIdSeleccionado] = useState<string>('');
  const persona = aprobados.find(p => p.id === idSeleccionado) ?? null;
  const [borrador, setBorrador] = useState<IdTarea[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');

  const seleccionar = (id: string) => { setIdSeleccionado(id); setBorrador(null); setMensaje(''); };

  const actuales: IdTarea[] = useMemo(
    () => (persona?.accesos_extra ?? []).filter(esIdTarea),
    [persona],
  );
  const elegidos = borrador ?? actuales;
  const cambiado = borrador !== null && (borrador.length !== actuales.length || borrador.some(x => !actuales.includes(x)));
  const rolInfo = persona ? rolDePersona(persona, persona.nombre || persona.email, divisionDeFaena(persona.faena)) : null;
  // Los administradores tienen acceso a todo: todas las casillas van marcadas y bloqueadas.
  const esAdmin = Boolean(persona?.es_admin);
  const delRol = esAdmin
    ? new Set<IdTarea>(IDS_TAREA)
    : rolInfo ? new Set<IdTarea>(DISENO_INICIO[rolInfo.rol].accesos) : new Set<IdTarea>();

  const alternar = (id: IdTarea) => {
    setMensaje('');
    setBorrador(prev => {
      const base = prev ?? actuales;
      return base.includes(id) ? base.filter(x => x !== id) : [...base, id];
    });
  };

  const guardar = async () => {
    if (!persona || !borrador) return;
    setGuardando(true);
    setMensaje('');
    try {
      await guardarAccesosExtra(persona.id, IDS_TAREA.filter(id => borrador.includes(id)));
      setMensaje('Accesos guardados. Se aplican la próxima vez que la persona abra la app.');
      setBorrador(null);
    } catch (e) {
      console.error(e);
      setMensaje('No se pudieron guardar los accesos. Revisa que se haya ejecutado supabase/accesos_extra.sql.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <TarjetaGrafico
      titulo="Accesos por persona"
      subtitulo="Agrega accesos directos a una persona, además de los que trae su rol. Quitar un acceso del rol no está disponible aquí."
    >
      <label className="block mb-3">
        <span className="text-sm font-semibold">Persona</span>
        <select className="select-division w-full mt-1" value={idSeleccionado} onChange={e => seleccionar(e.target.value)}>
          <option value="">Selecciona una persona…</option>
          {aprobados.map(p => (
            <option key={p.id} value={p.id}>{p.nombre || p.email}{p.id === yo.id ? ' (tú)' : ''}</option>
          ))}
        </select>
      </label>

      {persona && rolInfo && (
        <>
          <p className="text-sm text-gray-600 mb-2">
            {esAdmin
              ? <>Cuenta de <b>administrador</b>: tiene acceso a todo.</>
              : <>Rol: <b>{ETIQUETA_ROL[rolInfo.rol]}</b>. Los accesos del rol aparecen marcados y bloqueados.</>}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {IDS_TAREA.map(id => {
              const enRol = delRol.has(id);
              const marcado = enRol || elegidos.includes(id);
              return (
                <label key={id} className={`flex items-center gap-2 text-sm ${enRol ? 'opacity-70' : ''}`}>
                  <input
                    type="checkbox"
                    checked={marcado}
                    disabled={enRol || guardando}
                    onChange={() => alternar(id)}
                  />
                  <span>{ETIQUETA_TAREA[id]}{enRol ? (esAdmin ? ' (administrador)' : ' (del rol)') : ''}</span>
                </label>
              );
            })}
          </div>
          <div className="flex items-center gap-3 mt-4">
            <button type="button" className="btn-primary" disabled={!cambiado || guardando} onClick={() => void guardar()}>
              {guardando ? 'Guardando…' : 'Guardar accesos'}
            </button>
            {cambiado && (
              <button type="button" className="text-sm underline" disabled={guardando} onClick={() => setBorrador(null)}>
                Descartar cambios
              </button>
            )}
          </div>
        </>
      )}
      {mensaje && <p className="text-sm mt-3">{mensaje}</p>}
    </TarjetaGrafico>
  );
}
