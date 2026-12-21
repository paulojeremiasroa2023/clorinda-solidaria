import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { createClient } from '@supabase/supabase-js';

// EDITAR CON TU ALIAS REAL DESPUÉS
const ALIAS_DONACION = 'closolidaria';
const TITULAR_DONACION = 'CVU: 0000003100086507225942';

const CLORINDA = [-25.2914, -57.7186];

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

const CATEGORIAS = {
  ayuda: { label: 'Pedir Ayuda', color: '#dc2626', emoji: '🆘' },
  flete: { label: 'Fletes', color: '#2563eb', emoji: '🚚' },
  alquiler: { label: 'Alquiler / Techo', color: '#16a34a', emoji: '🏠' },
  mascotas: { label: 'Mascotas', color: '#ea580c', emoji: '🐾' },
  salud: { label: 'Salud / Acopio', color: '#0891b2', emoji: '🏥' },
};

const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]));

const limpiarTel = (t) => {
  const n = (t || '').replace(/\D/g, '');
  if (!n) return '';
  return n.startsWith('54') ? n : `549${n}`;
};

export default function App() {
  const mapDivRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(null);
  const eligiendoRef = useRef(false);

  const [puntos, setPuntos] = useState([]);
  const [filtro, setFiltro] = useState('todos');
  const [totalDonado, setTotalDonado] = useState(0);

  const [modalForm, setModalForm] = useState(false);
  const [modalDonar, setModalDonar] = useState(false);
  const [eligiendoMapa, setEligiendoMapa] = useState(false);

  const [guardando, setGuardando] = useState(false);
  const [cargandoGps, setCargandoGps] = useState(false);
  const [montoDonar, setMontoDonar] = useState('5000');
  const [pagando, setPagando] = useState(false);
  const [copiado, setCopiado] = useState(false);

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
    if (pts) setPuntos(pts);
    if (dons) {
      const suma = dons.reduce((acc, d) => acc + Number(d.monto || 0), 0);
      setTotalDonado(suma);
    }
  };

  useEffect(() => {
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
      const icon = L.divIcon({
        className: '',
        html: `<div style="background:${cat.color};width:34px;height:34px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-size:16px;">${cat.emoji}</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });

      const tel = limpiarTel(p.telefono);
      const msgWa = encodeURIComponent(
        `Hola, te escribo desde el mapa Clorinda Solidaria por: ${p.titulo}`
      );
      const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

      const htmlPopup = `
        <div style="min-width:210px;font-family:sans-serif;">
          <div style="font-size:11px;font-weight:700;color:${cat.color};text-transform:uppercase;">${cat.emoji} ${cat.label}</div>
          <div style="font-size:15px;font-weight:700;margin:2px 0;">${esc(p.titulo)}</div>
          <div style="font-size:13px;color:#334155;margin-bottom:8px;">${esc(p.descripcion)}</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            <a href="${mapsUrl}" target="_blank" rel="noreferrer"
               style="background:#1d4ed8;color:#fff;text-align:center;padding:8px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;">
               📍 Cómo llegar (Google Maps)
            </a>
            ${tel ? `<a href="https://wa.me/${tel}?text=${msgWa}" target="_blank" rel="noreferrer"
               style="background:#16a34a;color:#fff;text-align:center;padding:8px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;">
               💬 Contactar por WhatsApp
            </a>` : ''}
          </div>
        </div>
      `;

      L.marker([p.lat, p.lng], { icon })
        .bindPopup(htmlPopup)
        .addTo(markersRef.current);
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
      alert('Error al guardar. Intentá de nuevo.');
      return;
    }
    const { lat, lng } = form;
    setForm({ categoria: 'ayuda', titulo: '', descripcion: '', telefono: '', lat: null, lng: null });
    setModalForm(false);
    await cargarDatos();
    mapRef.current?.setView([lat, lng], 15);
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

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden">
      <header className="bg-slate-900 text-white px-3 py-2 flex items-center justify-between gap-2 shadow z-[1000]">
        <div>
          <h1 className="font-bold text-sm sm:text-base leading-tight">🌊 Clorinda Solidaria</h1>
          <p className="text-[11px] text-emerald-400 font-semibold">
            Recaudado: ${totalDonado.toLocaleString('es-AR')}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setModalDonar(true)}
            className="bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold px-3 py-2 rounded-lg"
          >
            💙 Donar
          </button>
          <button
            onClick={() => setModalForm(true)}
            className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-3 py-2 rounded-lg"
          >
            + Publicar
          </button>
        </div>
      </header>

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

      <div className="relative flex-1">
        <div ref={mapDivRef} className="w-full h-full" />
      </div>

      {modalForm && (
        <div className="fixed inset-0 bg-black/60 z-[2000] flex items-end sm:items-center justify-center p-2">
          <form
            onSubmit={guardarPunto}
            className="bg-white w-full max-w-md rounded-2xl p-4 space-y-3 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-base">Publicar en el mapa</h2>
              <button
                type="button"
                onClick={() => setModalForm(false)}
                className="text-slate-500 font-bold px-2"
              >
                ✕
              </button>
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
                <button
                  type="button"
                  onClick={obtenerGPS}
                  className="bg-blue-600 text-white text-xs font-bold py-2 px-2 rounded-lg"
                >
                  {cargandoGps ? 'Buscando...' : '📍 Usar mi GPS'}
                </button>
                <button
                  type="button"
                  onClick={activarSeleccionMapa}
                  className="bg-slate-800 text-white text-xs font-bold py-2 px-2 rounded-lg"
                >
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

            <button
              type="submit"
              disabled={guardando}
              className="w-full bg-red-600 text-white font-bold py-3 rounded-xl text-sm"
            >
              {guardando ? 'Publicando...' : 'Publicar en el mapa'}
            </button>
          </form>
        </div>
      )}

      {modalDonar && (
        <div className="fixed inset-0 bg-black/60 z-[2000] flex items-end sm:items-center justify-center p-2">
          <div className="bg-white w-full max-w-md rounded-2xl p-4 space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-base">💙 Donar para la emergencia</h2>
              <button
                onClick={() => setModalDonar(false)}
                className="text-slate-500 font-bold px-2"
              >
                ✕
              </button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
              <p className="text-xs text-emerald-800 font-semibold">Total recaudado hasta ahora</p>
              <p className="text-2xl font-black text-emerald-700">
                ${totalDonado.toLocaleString('es-AR')}
              </p>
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
                <button
                  onClick={copiarAlias}
                  className="bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0"
                >
                  {copiado ? '¡Copiado!' : 'Copiar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
