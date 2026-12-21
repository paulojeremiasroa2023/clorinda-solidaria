import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { createClient } from '@supabase/supabase-js';

const ALIAS_DONACION = 'closolidaria';
const TITULAR_DONACION = 'CVU: 0000003100086507225942';
const CLORINDA = [-25.2914, -57.7186];

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

const CATEGORIAS = {
  ayuda: { label: 'Pedir Ayuda', color: '#dc2626', emoji: '🆘', horas: 48 },
  flete: { label: 'Fletes', color: '#2563eb', emoji: '🚚', horas: 48 },
  alquiler: { label: 'Alquiler / Techo', color: '#16a34a', emoji: '🏠', horas: 48 },
  mascotas: { label: 'Mascotas', color: '#ea580c', emoji: '🐾', horas: 48 },
  salud: { label: 'Salud / Acopio', color: '#0891b2', emoji: '🏥', horas: 168 },
};

const EMERGENCIAS = [
  { nombre: 'Defensa Civil', tel: '103', desc: 'Evacuaciones y emergencia hídrica' },
  { nombre: 'Bomberos', tel: '100', desc: 'Rescates y urgencias' },
  { nombre: 'Emergencias Médicas', tel: '107', desc: 'Ambulancia y salud' },
  { nombre: 'Policía', tel: '911', desc: 'Seguridad y asistencia' },
];

const limpiarTel = (t) => {
  const n = (t || '').replace(/\D/g, '');
  if (!n) return '';
  return n.startsWith('54') ? n : `549${n}`;
};

const estaVigente = (p) => {
  if (!p.created_at) return true;
  const maxHoras = CATEGORIAS[p.categoria]?.horas || 48;
  const diffHoras = (Date.now() - new Date(p.created_at).getTime()) / 3600000;
  return diffHoras <= maxHoras;
};

const tiempoAtras = (fecha) => {
  if (!fecha) return '';
  const mins = Math.max(1, Math.floor((Date.now() - new Date(fecha).getTime()) / 60000));
  if (mins < 60) return `Hace ${mins} min`;
  const hs = Math.floor(mins / 60);
  if (hs < 24) return `Hace ${hs} h`;
  return `Hace ${Math.floor(hs / 24)} d`;
};

const formatearFechaHora = (fecha) => {
  if (!fecha) return '';
  try {
    const f = new Date(fecha);
    const fechaStr = f.toLocaleDateString('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      day: '2-digit',
      month: '2-digit',
    });
    const horaStr = f.toLocaleTimeString('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${fechaStr} ${horaStr} hs`;
  } catch {
    return '';
  }
};

export default function App() {
  const mapDivRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(null);
  const eligiendoRef = useRef(false);

  const [puntos, setPuntos] = useState([]);
  const [filtro, setFiltro] = useState('todos');
  const [totalDonado, setTotalDonado] = useState(0);
  const [avisoDonacion, setAvisoDonacion] = useState('');

  // Tarjeta del punto seleccionado
  const [puntoActivo, setPuntoActivo] = useState(null);
  const [mostrandoCierre, setMostrandoCierre] = useState(false);
  const [ultimos4, setUltimos4] = useState('');
  const [cerrandoPunto, setCerrandoPunto] = useState(false);

  const [modalForm, setModalForm] = useState(false);
  const [modalDonar, setModalDonar] = useState(false);
  const [modalEmerg, setModalEmerg] = useState(false);
  const [modalAdmin, setModalAdmin] = useState(false);
  const [eligiendoMapa, setEligiendoMapa] = useState(false);

  const [guardando, setGuardando] = useState(false);
  const [cargandoGps, setCargandoGps] = useState(false);
  const [montoDonar, setMontoDonar] = useState('5000');
  const [pagando, setPagando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  // Panel Admin
  const [pinInput, setPinInput] = useState('');
  const [adminOk, setAdminOk] = useState(false);
  const [adminCargando, setAdminCargando] = useState(false);
  const [aliasMonto, setAliasMonto] = useState('');
  const [aliasDonante, setAliasDonante] = useState('');

  const [form, setForm] = useState({
    categoria: 'ayuda',
    titulo: '',
    descripcion: '',
    telefono: '',
    lat: null,
    lng: null,
  });

  const cargarDatos = async () => {
    const [{ data: pts }, { data: dons }] = await Promise.all([
      supabase
        .from('puntos_ayuda')
        .select('*')
        .eq('estado', 'pendiente')
        .order('created_at', { ascending: false }),
      supabase.from('donaciones').select('monto'),
    ]);
    if (pts) setPuntos(pts.filter(estaVigente));
    if (dons) {
      const suma = dons.reduce((acc, d) => acc + Number(d.monto || 0), 0);
      setTotalDonado(suma);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const est = params.get('donacion');
    if (est === 'ok') {
      setAvisoDonacion('¡Gracias por tu donación! En unos segundos se suma al contador.');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (est === 'pendiente') {
      setAvisoDonacion('Tu donación quedó pendiente; se sumará apenas se acredite.');
      window.history.replaceState({}, '', window.location.pathname);
    }

    cargarDatos();
    const timer = setInterval(cargarDatos, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return;
    const map = L.map(mapDivRef.current, { zoomControl: false }).setView(CLORINDA, 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('click', (e) => {
      if (eligiendoRef.current) {
        setForm((prev) => ({ ...prev, lat: e.latlng.lat, lng: e.latlng.lng }));
        eligiendoRef.current = false;
        setEligiendoMapa(false);
        setModalForm(true);
      } else {
        setPuntoActivo(null);
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!markersRef.current) return;
    markersRef.current.clearLayers();

    const filtrados =
      filtro === 'todos' ? puntos : puntos.filter((p) => p.categoria === filtro);

    filtrados.forEach((p) => {
      const cat = CATEGORIAS[p.categoria] || CATEGORIAS.ayuda;
      const yaContactado = (Number(p.contactos) || 0) > 0;
      const borde = p.categoria === 'ayuda' && yaContactado ? '#facc15' : '#ffffff';

      const icon = L.divIcon({
        className: '',
        html: `<div style="position:relative;background:${cat.color};width:36px;height:36px;border-radius:50%;border:3px solid ${borde};box-shadow:0 2px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-size:17px;">${cat.emoji}${
          yaContactado
            ? '<span style="position:absolute;top:-5px;right:-5px;background:#facc15;color:#0f172a;font-size:10px;font-weight:800;min-width:16px;height:16px;border-radius:999px;display:flex;align-items:center;justify-content:center;padding:0 3px;border:1px solid #fff;">' +
              p.contactos +
              '</span>'
            : ''
        }</div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      const marker = L.marker([p.lat, p.lng], { icon });
      marker.on('click', () => {
        setMostrandoCierre(false);
        setUltimos4('');
        setPuntoActivo(p);
      });
      marker.addTo(markersRef.current);
    });
  }, [puntos, filtro]);

  const obtenerGPS = () => {
    if (!navigator.geolocation) {
      alert('Tu celular no permite GPS aquí. Elegí el punto tocando el mapa.');
      return;
    }
    setCargandoGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }));
        setCargandoGps(false);
      },
      () => {
        setCargandoGps(false);
        alert('No pudimos leer tu GPS. Tocá "Tocar mapa" para marcar tu ubicación.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const activarSeleccionMapa = () => {
    eligiendoRef.current = true;
    setEligiendoMapa(true);
    setModalForm(false);
    setPuntoActivo(null);
  };

  const guardarPunto = async (e) => {
    e.preventDefault();
    if (!form.lat || !form.lng) {
      alert('Primero marcá tu ubicación con GPS o tocando el mapa.');
      return;
    }
    setGuardando(true);
    const { error } = await supabase.from('puntos_ayuda').insert([form]);
    setGuardando(false);
    if (error) {
      alert('Error al guardar: ' + (error.message || 'Intentá de nuevo.'));
      return;
    }
    const { lat, lng } = form;
    setForm({ categoria: 'ayuda', titulo: '', descripcion: '', telefono: '', lat: null, lng: null });
    setModalForm(false);
    await cargarDatos();
    mapRef.current?.setView([lat, lng], 15);
  };

  const registrarContacto = (p) => {
    const nuevo = (Number(p.contactos) || 0) + 1;
    setPuntoActivo((prev) => (prev && prev.id === p.id ? { ...prev, contactos: nuevo } : prev));
    setPuntos((prev) => prev.map((x) => (x.id === p.id ? { ...x, contactos: nuevo } : x)));

    fetch('/api/punto-accion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ action: 'contactar', puntoId: p.id }),
    }).catch(() => {});
  };

  const cerrarMiPunto = async (e) => {
    e.preventDefault();
    if (!puntoActivo) return;
    setCerrandoPunto(true);
    try {
      const res = await fetch('/api/punto-accion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resolver',
          puntoId: puntoActivo.id,
          ultimos4,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'No se pudo dar de baja.');
        return;
      }
      setPuntoActivo(null);
      setMostrandoCierre(false);
      setUltimos4('');
      await cargarDatos();
      alert('¡Listo! La publicación ya se quitó del mapa.');
    } catch {
      alert('Error de conexión.');
    } finally {
      setCerrandoPunto(false);
    }
  };

  const iniciarDonacionMP = async () => {
    const montoNum = Number(montoDonar);
    if (!montoNum || montoNum < 100) {
      alert('Ingresá un monto válido (mínimo $100).');
      return;
    }
    setPagando(true);
    try {
      const res = await fetch('/api/crear-donacion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ monto: montoNum }),
      });
      const data = await res.json();
      if (data.init_point) {
        window.location.href = data.init_point;
      } else {
        alert(data.error || 'No se pudo abrir Mercado Pago.');
      }
    } catch {
      alert('Error de conexión con Mercado Pago.');
    } finally {
      setPagando(false);
    }
  };

  const copiarAlias = () => {
    navigator.clipboard.writeText(ALIAS_DONACION);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  };

  const compartirWhatsApp = () => {
    const url = window.location.origin;
    const texto = encodeURIComponent(
      `🌊 *Mapa Solidario Clorinda — Emergencia Hídrica*\n\n` +
      `Acá podés ver y cargar en el mapa:\n` +
      `🆘 Pedidos de ayuda y evacuación\n` +
      `🚚 Fletes y mudanzas gratis\n` +
      `🏠 Alquileres / alojamiento\n` +
      `🐾 Refugios para animales\n` +
      `🏥 Atención médica gratis y puntos de acopio\n\n` +
      `Entrá acá y compartilo 👉 ${url}`
    );
    window.open(`https://wa.me/?text=${texto}`, '_blank');
  };

  const llamarAdmin = async (payload) => {
    setAdminCargando(true);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Error de administrador');
        return false;
      }
      return true;
    } catch {
      alert('Error de conexión');
      return false;
    } finally {
      setAdminCargando(false);
    }
  };

  const ingresarAdmin = async (e) => {
    e.preventDefault();
    const ok = await llamarAdmin({ action: 'verificar' });
    if (ok) setAdminOk(true);
  };

  const registrarAlias = async (e) => {
    e.preventDefault();
    const ok = await llamarAdmin({
      action: 'sumar_alias',
      monto: Number(aliasMonto),
      donante: aliasDonante,
    });
    if (ok) {
      setAliasMonto('');
      setAliasDonante('');
      await cargarDatos();
      alert('¡Transferencia sumada al contador!');
    }
  };

  const marcarResueltoAdmin = async (id) => {
    const ok = await llamarAdmin({ action: 'resolver_punto', puntoId: id });
    if (ok) {
      if (puntoActivo?.id === id) setPuntoActivo(null);
      await cargarDatos();
    }
  };

  const catActiva = puntoActivo ? CATEGORIAS[puntoActivo.categoria] || CATEGORIAS.ayuda : null;
  const telActivo = puntoActivo ? limpiarTel(puntoActivo.telefono) : '';
  const msgWaActivo = puntoActivo
    ? encodeURIComponent(`Hola, te escribo desde el mapa Clorinda Solidaria por: ${puntoActivo.titulo}`)
    : '';

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden">
      {/* Barra superior */}
      <header className="bg-slate-900 text-white px-3 py-2 flex items-center justify-between gap-2 shadow z-[1000]">
        <div className="min-w-0">
          <h1 className="font-bold text-sm sm:text-base leading-tight truncate">🌊 Clorinda Solidaria</h1>
          <p className="text-[11px] text-emerald-400 font-semibold">
            Recaudado: ${totalDonado.toLocaleString('es-AR')}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setModalDonar(true)}
            className="bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold px-2.5 py-2 rounded-lg"
          >
            💙 Donar
          </button>
          <button
            onClick={() => { setPuntoActivo(null); setModalForm(true); }}
            className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-2.5 py-2 rounded-lg"
          >
            + Publicar
          </button>
          <button
            onClick={() => setModalAdmin(true)}
            title="Panel administrador"
            className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs px-2 py-2 rounded-lg"
          >
            ⚙️
          </button>
        </div>
      </header>

      {/* Banner post-donación */}
      {avisoDonacion && (
        <div className="bg-emerald-600 text-white text-xs font-semibold px-3 py-2 flex justify-between items-center z-[1500]">
          <span>✅ {avisoDonacion}</span>
          <button onClick={() => setAvisoDonacion('')} className="ml-2 font-bold">✕</button>
        </div>
      )}

      {/* Filtros rápidos */}
      <div className="bg-white border-b px-2 py-2 flex gap-1.5 overflow-x-auto z-[1000]">
        <button
          onClick={() => setFiltro('todos')}
          className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold border ${
            filtro === 'todos' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Todos ({puntos.length})
        </button>
        {Object.entries(CATEGORIAS).map(([key, c]) => (
          <button
            key={key}
            onClick={() => setFiltro(key)}
            className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold border ${
              filtro === key ? 'text-white' : 'bg-slate-100 text-slate-700'
            }`}
            style={filtro === key ? { backgroundColor: c.color } : {}}
          >
            {c.emoji} {c.label}
          </button>
        ))}
      </div>

      {/* Aviso de selección en el mapa */}
      {eligiendoMapa && (
        <div className="bg-amber-400 text-slate-950 text-center py-2 px-3 text-xs font-bold z-[1500] flex justify-between items-center">
          <span>👆 Tocá en el mapa el lugar exacto o la esquina</span>
          <button
            onClick={() => {
              eligiendoRef.current = false;
              setEligiendoMapa(false);
              setModalForm(true);
            }}
            className="bg-slate-900 text-white px-2 py-1 rounded text-[11px]"
          >
            Cancelar
          </button>
        </div>
      )}

      {/* Contenedor del Mapa + Botones flotantes */}
      <div className="relative flex-1">
        <div ref={mapDivRef} className="w-full h-full" />

        {!puntoActivo && (
          <div className="absolute bottom-4 left-3 right-3 flex justify-between items-center pointer-events-none z-[1000]">
            <button
              onClick={() => setModalEmerg(true)}
              className="pointer-events-auto bg-slate-900/95 text-white text-xs font-bold px-3.5 py-2.5 rounded-full shadow-lg border border-slate-700"
            >
              🚨 Emergencias
            </button>
            <button
              onClick={compartirWhatsApp}
              className="pointer-events-auto bg-emerald-600 text-white text-xs font-bold px-3.5 py-2.5 rounded-full shadow-lg"
            >
              📲 Compartir mapa
            </button>
          </div>
        )}

        {/* Tarjeta inferior al tocar un pin */}
        {puntoActivo && catActiva && (
          <div className="absolute bottom-3 left-2 right-2 sm:left-auto sm:right-3 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 z-[1400] space-y-3">
            <div className="flex justify-between items-start gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full text-white"
                    style={{ backgroundColor: catActiva.color }}
                  >
                    {catActiva.emoji} {catActiva.label}
                  </span>
                </div>
                <h3 className="font-bold text-base mt-1 leading-snug">{puntoActivo.titulo}</h3>
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                  🕒 {formatearFechaHora(puntoActivo.created_at)} • {tiempoAtras(puntoActivo.created_at)}
                </p>
              </div>
              <button
                onClick={() => setPuntoActivo(null)}
                className="text-slate-400 hover:text-slate-700 font-bold px-1.5 py-0.5 text-base"
              >
                ✕
              </button>
            </div>

            <p className="text-sm text-slate-600 leading-snug">{puntoActivo.descripcion}</p>

            {(Number(puntoActivo.contactos) || 0) > 0 && (
              <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold px-2.5 py-1.5 rounded-lg">
                🟡 {puntoActivo.contactos}{' '}
                {Number(puntoActivo.contactos) === 1 ? 'persona ya contactó' : 'personas ya contactaron'}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${puntoActivo.lat},${puntoActivo.lng}`}
                target="_blank"
                rel="noreferrer"
                className="bg-blue-700 text-white text-center py-2.5 px-2 rounded-xl font-bold text-xs"
              >
                📍 Google Maps
              </a>
              {telActivo && (
                <a
                  href={`https://wa.me/${telActivo}?text=${msgWaActivo}`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => registrarContacto(puntoActivo)}
                  className="bg-emerald-600 text-white text-center py-2.5 px-2 rounded-xl font-bold text-xs"
                >
                  💬 WhatsApp
                </a>
              )}
            </div>

            <div className="border-t pt-2">
              {!mostrandoCierre ? (
                <button
                  onClick={() => setMostrandoCierre(true)}
                  className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-800 py-1"
                >
                  ✅ ¿Ya se solucionó? Sacar del mapa
                </button>
              ) : (
                <form onSubmit={cerrarMiPunto} className="space-y-2">
                  <p className="text-[11px] text-slate-600 font-medium">
                    Ingresá los <strong>últimos 4 números</strong> del WhatsApp publicado para darlo de baja:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      maxLength={4}
                      required
                      placeholder="Ej: 4433"
                      value={ultimos4}
                      onChange={(e) => setUltimos4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="flex-1 border rounded-lg px-3 py-1.5 text-sm font-mono tracking-widest"
                    />
                    <button
                      type="submit"
                      disabled={cerrandoPunto}
                      className="bg-slate-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                    >
                      {cerrandoPunto ? '...' : 'Confirmar'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal: Cargar punto */}
      {modalForm && (
        <div className="fixed inset-0 bg-black/60 z-[2000] flex items-end sm:items-center justify-center p-2">
          <form
            onSubmit={guardarPunto}
            className="bg-white w-full max-w-md rounded-2xl p-4 space-y-3 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-base">Publicar en el mapa</h2>
              <button type="button" onClick={() => setModalForm(false)} className="text-slate-500 font-bold px-2">✕</button>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600">¿Qué publicás?</label>
              <select
                value={form.categoria}
                onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                className="w-full mt-1 border rounded-lg p-2.5 text-sm bg-white"
              >
                {Object.entries(CATEGORIAS).map(([k, c]) => (
                  <option key={k} value={k}>{c.emoji} {c.label}</option>
                ))}
              </select>
            </div>

            <div className="bg-slate-50 p-2.5 rounded-xl border space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                Ubicación {form.lat ? '✅ Cargada' : '(Obligatoria)'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={obtenerGPS} className="bg-blue-600 text-white text-xs font-bold py-2 px-2 rounded-lg">
                  {cargandoGps ? 'Buscando...' : '📍 Usar mi GPS'}
                </button>
                <button type="button" onClick={activarSeleccionMapa} className="bg-slate-800 text-white text-xs font-bold py-2 px-2 rounded-lg">
                  🗺️ Tocar mapa
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Por seguridad, podés marcar la esquina aproximada y pasar la casa por WhatsApp.
              </p>
            </div>

            <input
              required
              placeholder="Título corto (ej: Flete gratis camioneta / Familia necesita evacuar)"
              value={form.titulo}
              onChange={(e) => setForm({ ...form, titulo: e.target.value })}
              className="w-full border rounded-lg p-2.5 text-sm"
            />

            <textarea
              required
              rows={3}
              placeholder="Detalles: barrio, horarios, cantidad de personas o animales, qué se necesita..."
              value={form.descripcion}
              onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
              className="w-full border rounded-lg p-2.5 text-sm"
            />

            <input
              required
              type="tel"
              placeholder="WhatsApp (ej: 3718554433)"
              value={form.telefono}
              onChange={(e) => setForm({ ...form, telefono: e.target.value })}
              className="w-full border rounded-lg p-2.5 text-sm"
            />

            <p className="text-[11px] text-slate-500">
              Cuando se solucione, podrás sacar tu punto del mapa usando los últimos 4 números de este WhatsApp.
            </p>

            <button type="submit" disabled={guardando} className="w-full bg-red-600 text-white font-bold py-3 rounded-xl text-sm">
              {guardando ? 'Publicando...' : 'Publicar en el mapa'}
            </button>
          </form>
        </div>
      )}

      {/* Modal: Donaciones */}
      {modalDonar && (
        <div className="fixed inset-0 bg-black/60 z-[2000] flex items-end sm:items-center justify-center p-2">
          <div className="bg-white w-full max-w-md rounded-2xl p-4 space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-base">💙 Donar para la emergencia</h2>
              <button onClick={() => setModalDonar(false)} className="text-slate-500 font-bold px-2">✕</button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
              <p className="text-xs text-emerald-800 font-semibold">Total recaudado hasta ahora</p>
              <p className="text-2xl font-black text-emerald-700">${totalDonado.toLocaleString('es-AR')}</p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Opción 1: Mercado Pago (suma automático)</p>
              <div className="grid grid-cols-4 gap-1.5">
                {['2000', '5000', '10000', '20000'].map((m) => (
                  <button
                    key={m}
                    onClick={() => setMontoDonar(m)}
                    className={`py-2 rounded-lg text-xs font-bold border ${
                      montoDonar === m ? 'bg-sky-600 text-white border-sky-600' : 'bg-slate-50'
                    }`}
                  >
                    ${Number(m).toLocaleString('es-AR')}
                  </button>
                ))}
              </div>
              <input
                type="number"
                value={montoDonar}
                onChange={(e) => setMontoDonar(e.target.value)}
                placeholder="Otro monto en $"
                className="w-full border rounded-lg p-2.5 text-sm"
              />
              <button
                onClick={iniciarDonacionMP}
                disabled={pagando}
                className="w-full bg-sky-500 hover:bg-sky-600 text-white font-bold py-3 rounded-xl text-sm"
              >
                {pagando ? 'Abriendo Mercado Pago...' : `Donar $${Number(montoDonar || 0).toLocaleString('es-AR')} con Mercado Pago`}
              </button>
            </div>

            <div className="border-t pt-3 space-y-2">
              <p className="text-xs font-bold text-slate-700">Opción 2: Transferencia por Alias (sin comisión)</p>
              <div className="bg-slate-100 rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="text-xs">
                  <p className="font-mono font-bold text-sm">{ALIAS_DONACION}</p>
                  <p className="text-slate-500">{TITULAR_DONACION}</p>
                </div>
                <button onClick={copiarAlias} className="bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0">
                  {copiado ? '¡Copiado!' : 'Copiar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Teléfonos de Emergencia e insumos */}
      {modalEmerg && (
        <div className="fixed inset-0 bg-black/60 z-[2000] flex items-end sm:items-center justify-center p-2">
          <div className="bg-white w-full max-w-md rounded-2xl p-4 space-y-3 max-h-[88dvh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-base">🚨 Emergencias Clorinda</h2>
              <button onClick={() => setModalEmerg(false)} className="text-slate-500 font-bold px-2">✕</button>
            </div>

            <div className="space-y-2">
              {EMERGENCIAS.map((e) => (
                <a
                  key={e.tel}
                  href={`tel:${e.tel}`}
                  className="flex items-center justify-between bg-slate-50 border rounded-xl p-3"
                >
                  <div>
                    <p className="font-bold text-sm">{e.nombre}</p>
                    <p className="text-xs text-slate-500">{e.desc}</p>
                  </div>
                  <span className="bg-red-600 text-white font-black text-sm px-3 py-1.5 rounded-lg">
                    📞 {e.tel}
                  </span>
                </a>
              ))}
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs space-y-1">
              <p className="font-bold text-amber-900">📦 Insumos más urgentes</p>
              <p className="text-amber-800">
                Agua potable, lavandina, repelente/espirales, pañales, alimentos no perecederos, lonas/nylon, botas de goma y alimento para mascotas.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Panel Administrador */}
      {modalAdmin && (
        <div className="fixed inset-0 bg-black/60 z-[2000] flex items-end sm:items-center justify-center p-2">
          <div className="bg-white w-full max-w-md rounded-2xl p-4 space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-base">⚙️ Panel Administrador</h2>
              <button onClick={() => setModalAdmin(false)} className="text-slate-500 font-bold px-2">✕</button>
            </div>

            {!adminOk ? (
              <form onSubmit={ingresarAdmin} className="space-y-3">
                <input
                  type="password"
                  required
                  placeholder="Ingresá tu PIN de administrador"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  className="w-full border rounded-lg p-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={adminCargando}
                  className="w-full bg-slate-900 text-white font-bold py-2.5 rounded-xl text-sm"
                >
                  {adminCargando ? 'Verificando...' : 'Entrar'}
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <form onSubmit={registrarAlias} className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2">
                  <p className="text-xs font-bold text-emerald-900">💰 Sumar transferencia por Alias</p>
                  <input
                    type="number"
                    required
                    placeholder="Monto recibido ($)"
                    value={aliasMonto}
                    onChange={(e) => setAliasMonto(e.target.value)}
                    className="w-full border rounded-lg p-2 text-sm bg-white"
                  />
                  <input
                    placeholder="Nombre del donante (opcional)"
                    value={aliasDonante}
                    onChange={(e) => setAliasDonante(e.target.value)}
                    className="w-full border rounded-lg p-2 text-sm bg-white"
                  />
                  <button
                    type="submit"
                    disabled={adminCargando}
                    className="w-full bg-emerald-600 text-white font-bold py-2 rounded-lg text-xs"
                  >
                    + Sumar al contador público
                  </button>
                </form>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">
                    📍 Puntos activos en el mapa ({puntos.length})
                  </p>
                  {puntos.length === 0 && (
                    <p className="text-xs text-slate-500">No hay puntos activos todavía.</p>
                  )}
                  {puntos.map((p) => {
                    const cat = CATEGORIAS[p.categoria] || CATEGORIAS.ayuda;
                    return (
                      <div key={p.id} className="border rounded-xl p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{cat.emoji} {p.titulo}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            🕒 {formatearFechaHora(p.created_at)} • {p.contactos || 0} contactos
                          </p>
                        </div>
                        <button
                          onClick={() => marcarResueltoAdmin(p.id)}
                          disabled={adminCargando}
                          className="shrink-0 bg-slate-900 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg"
                        >
                          ✅ Resuelto
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
