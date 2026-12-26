import { useEffect, useMemo, useRef, useState } from 'react';
import ModalHistoriaIG from './HistoriaIG';
import { AdminDonacionesPanel, AdminRendicionesPanel } from './AdminTransparencia';
import L from './leaflet-setup';
import RioClima from './RioClima';
import DonarExterior from './DonarExterior';
import ModalCompartirMapa from './CompartirMapaIG';
import 'leaflet.markercluster';
import { createClient } from '@supabase/supabase-js';

const ALIAS_DONACION = 'closolidaria';
const TITULAR_DONACION = 'CVU: 0000003100086507225942';
const CLORINDA = [-25.2914, -57.7186];

const ZONAS = [
  { nombre: 'Toda Clorinda', coords: [-25.2914, -57.7186], zoom: 13 },
  { nombre: 'Centro', coords: [-25.2914, -57.7186], zoom: 15 },
  { nombre: 'Zona Norte', coords: [-25.2740, -57.7200], zoom: 14 },
  { nombre: 'Zona Sur', coords: [-25.3080, -57.7180], zoom: 14 },
  { nombre: 'Zona Este', coords: [-25.2910, -57.6980], zoom: 14 },
  { nombre: 'Zona Oeste / RN11', coords: [-25.2960, -57.7420], zoom: 14 },
];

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

const estaVigente = () => true;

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

const distanciaKm = (lat1, lng1, lat2, lng2) => {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const formatearDistancia = (km) => {
  if (km == null || Number.isNaN(km)) return '';
  return km < 1 ? `A ${Math.round(km * 1000)} m` : `A ${km.toFixed(1)} km`;
};

const comprimirImagen = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la foto'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagen no válida'));
      img.onload = () => {
        const maxW = 960;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

export default function App() {
  const mapDivRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(null);
  const userMarkerRef = useRef(null);
  const eligiendoRef = useRef(false);
  const pendingPuntoIdRef = useRef(null);

  const [puntos, setPuntos] = useState([]);
  const [donaciones, setDonaciones] = useState([]);
  const [rendiciones, setRendiciones] = useState([]);
  const [avisoUrgente, setAvisoUrgente] = useState('');
  const [cargandoDatos, setCargandoDatos] = useState(true);

  // Navegación y filtros
  const [vista, setVista] = useState('mapa'); // 'mapa' | 'lista'
  const [filtro, setFiltro] = useState('todos');
  const [soloSinAtender, setSoloSinAtender] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [ordenLista, setOrdenLista] = useState('recientes');
  const [miUbicacion, setMiUbicacion] = useState(null);
  const [buscandoMiUbic, setBuscandoMiUbic] = useState(false);

  // Banner post-donación, PWA y bienvenida 1ra vez
  const [avisoDonacion, setAvisoDonacion] = useState('');
  const [installPrompt, setInstallPrompt] = useState(null);
  const [modalBienvenida, setModalBienvenida] = useState(false);

  // Tarjeta del punto seleccionado
  const [puntoActivo, setPuntoActivo] = useState(null);
  const [captcha, setCaptcha] = useState(null);
  const [captchaResp, setCaptchaResp] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const cargarCaptcha = async () => {
    try {
      const r = await fetch('/api/crear-punto', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      setCaptcha(d);
      setCaptchaResp('');
    } catch {}
  };
  const [puntoHistoriaIG, setPuntoHistoriaIG] = useState(null);
  const [fotoAmpliada, setFotoAmpliada] = useState(null);
  const [mostrandoCierre, setMostrandoCierre] = useState(false);
  const [ultimos4, setUltimos4] = useState('');
  const [cerrandoPunto, setCerrandoPunto] = useState(false);
  const [reportando, setReportando] = useState(false);

  // Modales
  const [modalForm, setModalForm] = useState(false);
  const [modalDonar, setModalDonar] = useState(false);
  const [modalEmerg, setModalEmerg] = useState(false);
  const [modalTransparencia, setModalTransparencia] = useState(false);
  const [modalAdmin, setModalAdmin] = useState(false);
  const [modalCompartir, setModalCompartir] = useState(false);
  const [eligiendoMapa, setEligiendoMapa] = useState(false);

  // Form publicar y donar
  const [guardando, setGuardando] = useState(false);
  const [cargandoGps, setCargandoGps] = useState(false);
  const [fotoFile, setFotoFile] = useState(null);
  const [fotoPreview, setFotoPreview] = useState('');
  const [montoDonar, setMontoDonar] = useState('5000');
  const [pagando, setPagando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  // Panel Admin
  const [pinInput, setPinInput] = useState('');
  const [adminOk, setAdminOk] = useState(false);
  const [adminTab, setAdminTab] = useState('puntos'); // 'puntos' | 'aviso' | 'donaciones' | 'rendiciones'
  const [adminCargando, setAdminCargando] = useState(false);
  const [avisoInput, setAvisoInput] = useState('');
  const [parteCopiado, setParteCopiado] = useState(false);
  const [aliasMonto, setAliasMonto] = useState('');
  const [aliasDonante, setAliasDonante] = useState('');
  const [rendTitulo, setRendTitulo] = useState('');
  const [rendDetalle, setRendDetalle] = useState('');
  const [rendMonto, setRendMonto] = useState('');
  const [rendUrl, setRendUrl] = useState('');
  const [rendFotoFile, setRendFotoFile] = useState(null);

  const [form, setForm] = useState({
    categoria: 'ayuda',
    titulo: '',
    descripcion: '',
    telefono: '',
    lat: null,
    lng: null,
  });

  const totalDonado = useMemo(
    () => donaciones.reduce((acc, d) => acc + Number(d.monto || 0), 0),
    [donaciones]
  );

  const totalRendido = useMemo(
    () => rendiciones.reduce((acc, r) => acc + Number(r.monto || 0), 0),
    [rendiciones]
  );

  const puntosOrdenadosAdmin = useMemo(() => {
    return [...puntos].sort(
      (a, b) => (Number(b.reportes) || 0) - (Number(a.reportes) || 0)
    );
  }, [puntos]);

  const cargarDatos = async () => {
    try {
      const [{ data: pts }, { data: dons }, { data: rends }, { data: cfg }] = await Promise.all([
        supabase
          .from('puntos_ayuda')
          .select('*')
          .eq('estado', 'pendiente')
          .order('created_at', { ascending: false }),
        supabase
          .from('donaciones')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('rendiciones')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('configuracion')
          .select('valor')
          .eq('clave', 'aviso_urgente')
          .maybeSingle(),
      ]);

      if (pts) {
        const vigentes = pts.filter(estaVigente);
        setPuntos(vigentes);

        if (pendingPuntoIdRef.current) {
          const match = vigentes.find((p) => String(p.id) === String(pendingPuntoIdRef.current));
          pendingPuntoIdRef.current = null;
          if (match) {
            setVista('mapa');
            setPuntoActivo(match);
            setTimeout(() => {
              mapRef.current?.setView([match.lat, match.lng], 17);
            }, 250);
          }
        }
      }
      if (dons) setDonaciones(dons);
      if (rends) setRendiciones(rends);
      if (cfg && typeof cfg.valor === 'string') {
        setAvisoUrgente(cfg.valor.trim());
        setAvisoInput((prev) => (prev === '' ? cfg.valor.trim() : prev));
      }
    } finally {
      setCargandoDatos(false);
    }
  };


  useEffect(() => {
    if (modalForm && !captcha) {
      cargarCaptcha();
    }
  }, [modalForm]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const est = params.get('donacion');
    const puntoParam = params.get('punto');

    if (puntoParam) {
      pendingPuntoIdRef.current = puntoParam;
    } else if (!localStorage.getItem('clo_bienvenida_v1')) {
      setModalBienvenida(true);
    }

    if (est === 'ok') {
      setAvisoDonacion('¡Gracias por tu donación! En unos segundos se suma al contador.');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (est === 'pendiente') {
      setAvisoDonacion('Tu donación quedó pendiente; se sumará apenas se acredite.');
      window.history.replaceState({}, '', window.location.pathname);
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    cargarDatos();
    const timer = setInterval(cargarDatos, 30000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  // Botón Atrás de Android
  const hayOverlayAbierto =
    modalForm ||
    modalDonar ||
    modalEmerg ||
    modalTransparencia ||
    modalAdmin ||
    modalBienvenida ||
    eligiendoMapa ||
    Boolean(puntoActivo);

  useEffect(() => {
    if (hayOverlayAbierto && !window.history.state?.overlay) {
      window.history.pushState({ overlay: true }, '');
    }
  }, [hayOverlayAbierto]);

  useEffect(() => {
    const onPopState = () => {
      if (eligiendoRef.current) {
        eligiendoRef.current = false;
        setEligiendoMapa(false);
        setModalForm(true);
        return;
      }
      setCaptcha(null);
    setCaptchaResp('');
    setHoneypot('');
    setModalForm(false);
      setModalDonar(false);
      setModalEmerg(false);
      setModalTransparencia(false);
      setModalAdmin(false);
      setModalBienvenida(false);
      setPuntoActivo(null);
      setMostrandoCierre(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Inicializar mapa Leaflet con clustering
  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return;
    const map = L.map(mapDivRef.current, { zoomControl: false }).setView(CLORINDA, 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const clusterLayer =
      typeof L.markerClusterGroup === 'function'
        ? L.markerClusterGroup({
            maxClusterRadius: 45,
            spiderfyOnMaxZoom: true,
            showCoverageOnHover: false,
            zoomToBoundsOnClick: true,
            iconCreateFunction: (cluster) =>
              L.divIcon({
                html: `<div style="background:#0f172a;color:#fff;width:38px;height:38px;border-radius:50%;border:3px solid #38bdf8;box-shadow:0 2px 8px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;">${cluster.getChildCount()}</div>`,
                className: '',
                iconSize: [38, 38],
              }),
          })
        : L.layerGroup();

    markersRef.current = clusterLayer.addTo(map);
    mapRef.current = map;

    map.on('click', (e) => {
      if (eligiendoRef.current) {
        map.panTo(e.latlng);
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
    if (vista === 'mapa') {
      setTimeout(() => mapRef.current?.invalidateSize(), 100);
    }
  }, [vista]);

  const puntosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    let res = puntos.filter((p) => {
      if (filtro !== 'todos' && p.categoria !== filtro) return false;
      if (soloSinAtender && (Number(p.contactos) || 0) > 0) return false;
      if (q) {
        const texto = `${p.titulo || ''} ${p.descripcion || ''}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });

    if (ordenLista === 'cercanos' && miUbicacion) {
      res = [...res].sort(
        (a, b) =>
          distanciaKm(miUbicacion.lat, miUbicacion.lng, a.lat, a.lng) -
          distanciaKm(miUbicacion.lat, miUbicacion.lng, b.lat, b.lng)
      );
    }
    return res;
  }, [puntos, filtro, soloSinAtender, busqueda, ordenLista, miUbicacion]);

  // Dibujar pines en el mapa
  useEffect(() => {
    if (!markersRef.current) return;
    markersRef.current.clearLayers();

    puntosFiltrados.forEach((p) => {
      const cat = CATEGORIAS[p.categoria] || CATEGORIAS.ayuda;
      const contactos = Number(p.contactos) || 0;
      const yaContactado = contactos > 0;
      const borde = p.categoria === 'ayuda' && yaContactado ? '#facc15' : '#ffffff';

      const icon = L.divIcon({
        className: '',
        html: `<div style="position:relative;background:${cat.color};width:36px;height:36px;border-radius:50%;border:3px solid ${borde};box-shadow:0 2px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-size:17px;">${cat.emoji}${
          yaContactado
            ? '<span style="position:absolute;top:-5px;right:-5px;background:#facc15;color:#0f172a;font-size:10px;font-weight:800;min-width:16px;height:16px;border-radius:999px;display:flex;align-items:center;justify-content:center;padding:0 3px;border:1px solid #fff;">' +
              contactos +
              '</span>'
            : ''
        }</div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      const marker = L.marker([p.lat, p.lng], { icon });
      marker.on('click', () => {
        if (eligiendoRef.current) return;
        setMostrandoCierre(false);
        setUltimos4('');
        setPuntoActivo(p);
      });
      markersRef.current.addLayer(marker);
    });
  }, [puntosFiltrados]);

  useEffect(() => {
    if (!mapRef.current || !miUbicacion) return;
    if (userMarkerRef.current) userMarkerRef.current.remove();

    const dot = L.divIcon({
      className: '',
      html: '<div style="width:16px;height:16px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,0.28);"></div>',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    userMarkerRef.current = L.marker([miUbicacion.lat, miUbicacion.lng], {
      icon: dot,
      interactive: false,
    }).addTo(mapRef.current);
  }, [miUbicacion]);

  const cerrarBienvenida = () => {
    localStorage.setItem('clo_bienvenida_v1', '1');
    setModalBienvenida(false);
  };

  const irAMiUbicacion = (ordenarPorCercania = false) => {
    if (!navigator.geolocation) {
      alert('Tu navegador no permite usar GPS aquí.');
      return;
    }
    setBuscandoMiUbic(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const ubic = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMiUbicacion(ubic);
        setBuscandoMiUbic(false);
        if (ordenarPorCercania) {
          setOrdenLista('cercanos');
        } else {
          setVista('mapa');
          mapRef.current?.setView([ubic.lat, ubic.lng], 15);
        }
      },
      () => {
        setBuscandoMiUbic(false);
        alert('No pudimos obtener tu ubicación. Revisá el permiso de GPS en Chrome.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const obtenerGPSForm = () => {
    if (!navigator.geolocation) {
      alert('Tu celular no permite GPS aquí. Elegí el punto moviendo el mapa.');
      return;
    }
    setCargandoGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setForm((prev) => ({ ...prev, lat, lng }));
        setMiUbicacion({ lat, lng });
        setCargandoGps(false);
      },
      () => {
        setCargandoGps(false);
        alert('No pudimos leer tu GPS. Tocá "Elegir en mapa" para marcar la esquina.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const activarSeleccionMapa = () => {
    eligiendoRef.current = true;
    setEligiendoMapa(true);
    setModalForm(false);
    setPuntoActivo(null);
    setVista('mapa');
    setTimeout(() => {
      mapRef.current?.invalidateSize();
      if (form.lat && form.lng) {
        mapRef.current?.setView([form.lat, form.lng], 16);
      }
    }, 100);
  };

  const confirmarUbicacionMira = () => {
    if (!mapRef.current) return;
    const c = mapRef.current.getCenter();
    setForm((prev) => ({ ...prev, lat: c.lat, lng: c.lng }));
    eligiendoRef.current = false;
    setEligiendoMapa(false);
    setModalForm(true);
  };

  const seleccionarFotoForm = (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      setFotoFile(null);
      setFotoPreview('');
      return;
    }
    setFotoFile(file);
    setFotoPreview(URL.createObjectURL(file));
  };

  const subirFotoServidor = async (file, folder, pin = '') => {
    const imageBase64 = await comprimirImagen(file);
    const res = await fetch('/api/subir-foto', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64, folder, pin }),
    });
    const data = await res.json();
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'No se pudo subir la foto');
    }
    return data.url;
  };

  const guardarPunto = async (e) => {
    e.preventDefault();
    if (guardando) return;

    const lastTs = Number(localStorage.getItem('clo_last_pub') || 0);
    if (Date.now() - lastTs < 30000) {
      alert('Esperá 30 segundos antes de cargar otra publicación para evitar duplicados.');
      return;
    }

    if (!form.lat || !form.lng) {
      alert('Primero marcá tu ubicación con GPS o eligiendo en el mapa.');
      return;
    }
    if (form.titulo.trim().length < 4) {
      alert('Escribí un título un poco más descriptivo.');
      return;
    }
    if (form.telefono.replace(/\D/g, '').length < 7) {
      alert('Ingresá un número de WhatsApp válido (con característica, ej: 3718...).');
      return;
    }
    if (!captcha || !captchaResp.trim()) {
      alert('Resolvé la suma de verificación anti-bots antes de publicar.');
      if (!captcha) cargarCaptcha();
      return;
    }

    setGuardando(true);
    let foto_url = null;
    try {
      if (fotoFile) {
        foto_url = await subirFotoServidor(fotoFile, 'puntos');
      }
    } catch (err) {
      setGuardando(false);
      alert(err.message || 'Error al subir la foto. Podés reintentar o publicar sin foto.');
      return;
    }

    let errorMsg = '';
    try {
      const resp = await fetch('/api/crear-punto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoria: form.categoria,
          titulo: form.titulo.trim(),
          descripcion: form.descripcion.trim(),
          telefono: form.telefono.trim(),
          lat: form.lat,
          lng: form.lng,
          foto_url,
          captcha,
          captchaResp: captchaResp.trim(),
          empresa: honeypot,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        errorMsg = data.error || 'No se pudo guardar la publicación.';
      }
    } catch {
      errorMsg = 'Error de conexión. Intentá de nuevo.';
    }
    setGuardando(false);

    if (errorMsg) {
      alert(errorMsg);
      cargarCaptcha();
      return;
    }

    localStorage.setItem('clo_last_pub', String(Date.now()));
    const { lat, lng } = form;
    setForm({ categoria: 'ayuda', titulo: '', descripcion: '', telefono: '', lat: null, lng: null });
    setFotoFile(null);
    setFotoPreview('');
    setModalForm(false);
    setVista('mapa');
    await cargarDatos();
    setTimeout(() => mapRef.current?.setView([lat, lng], 16), 150);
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

  const reportarPunto = async (p) => {
    const key = 'clo_reportados';
    const prevList = JSON.parse(localStorage.getItem(key) || '[]');
    if (prevList.includes(p.id)) {
      alert('Ya enviaste un aviso sobre esta publicación.');
      return;
    }
    if (!confirm('¿Avisar al administrador que este pedido ya se solucionó o es incorrecto?')) {
      return;
    }
    setReportando(true);
    try {
      const res = await fetch('/api/punto-accion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reportar', puntoId: p.id }),
      });
      if (res.ok) {
        localStorage.setItem(key, JSON.stringify([...prevList, p.id]));
        const nuevo = (Number(p.reportes) || 0) + 1;
        setPuntoActivo((prev) => (prev && prev.id === p.id ? { ...prev, reportes: nuevo } : prev));
        setPuntos((prev) => prev.map((x) => (x.id === p.id ? { ...x, reportes: nuevo } : x)));
        alert('¡Gracias! Quedó marcado para revisión del administrador.');
      }
    } finally {
      setReportando(false);
    }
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

  const compartirPunto = (p) => {
    const cat = CATEGORIAS[p.categoria] || CATEGORIAS.ayuda;
    const url = `${window.location.origin}/?punto=${p.id}`;
    const texto = encodeURIComponent(
      `${cat.emoji} *${cat.label} — Clorinda Solidaria*\n` +
      `*${p.titulo}*\n` +
      `${p.descripcion}\n\n` +
      `📍 Ver ubicación y WhatsApp directo acá 👉 ${url}`
    );
    window.open(`https://wa.me/?text=${texto}`, '_blank');
  };

  const compartirMapaGeneral = () => {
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

  const instalarApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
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
    if (ok) {
      setAdminOk(true);
      setAvisoInput(avisoUrgente);
    }
  };

  const guardarAvisoAdmin = async (textoNuevo) => {
    const ok = await llamarAdmin({ action: 'guardar_aviso', valor: textoNuevo });
    if (ok) {
      setAvisoUrgente(textoNuevo.trim());
      setAvisoInput(textoNuevo.trim());
      alert(textoNuevo.trim() ? '¡Aviso urgente publicado arriba del mapa!' : 'Aviso desactivado.');
    }
  };

  const copiarParteDelDia = () => {
    const ahora = formatearFechaHora(new Date().toISOString());
    const contar = (cat) => puntos.filter((p) => p.categoria === cat).length;
    const sinAtender = puntos.filter((p) => p.categoria === 'ayuda' && (Number(p.contactos) || 0) === 0).length;
    const texto =
      `🌊 *PARTE SOLIDARIO CLORINDA* (${ahora})\n\n` +
      `📍 *En el mapa en vivo ahora:*\n` +
      `🆘 Pedidos de ayuda: ${contar('ayuda')}${sinAtender > 0 ? ` (${sinAtender} sin atender todavía)` : ''}\n` +
      `🚚 Fletes solidarios: ${contar('flete')}\n` +
      `🏠 Alquileres / techo: ${contar('alquiler')}\n` +
      `🐾 Mascotas / tránsito: ${contar('mascotas')}\n` +
      `🏥 Salud y acopios: ${contar('salud')}\n\n` +
      `💙 *Recaudado transparente:* $${totalDonado.toLocaleString('es-AR')}\n` +
      (totalRendido > 0 ? `📦 *Rendido en insumos:* $${totalRendido.toLocaleString('es-AR')}\n` : '') +
      `💳 Alias para donar: *${ALIAS_DONACION}*\n\n` +
      `👉 Entrá al mapa y compartí: https://clorindasolidaria.com.ar`;

    navigator.clipboard.writeText(texto);
    setParteCopiado(true);
    setTimeout(() => setParteCopiado(false), 3000);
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

  const eliminarDonacionAdmin = async (id) => {
    if (!confirm('¿Borrar esta donación del contador?')) return;
    const ok = await llamarAdmin({ action: 'eliminar_donacion', donacionId: id });
    if (ok) await cargarDatos();
  };

  const registrarRendicion = async (e) => {
    e.preventDefault();
    setAdminCargando(true);
    let urlFinal = rendUrl.trim();
    try {
      if (rendFotoFile) {
        urlFinal = await subirFotoServidor(rendFotoFile, 'rendiciones', pinInput);
      }
    } catch (err) {
      setAdminCargando(false);
      alert(err.message || 'No se pudo subir la foto del comprobante.');
      return;
    }

    const ok = await llamarAdmin({
      action: 'agregar_rendicion',
      titulo: rendTitulo,
      detalle: rendDetalle,
      monto: Number(rendMonto) || 0,
      comprobante_url: urlFinal,
    });
    if (ok) {
      setRendTitulo('');
      setRendDetalle('');
      setRendMonto('');
      setRendUrl('');
      setRendFotoFile(null);
      await cargarDatos();
      alert('¡Rendición publicada en Transparencia!');
    }
  };

  const eliminarRendicionAdmin = async (id) => {
    if (!confirm('¿Borrar esta rendición?')) return;
    const ok = await llamarAdmin({ action: 'eliminar_rendicion', rendicionId: id });
    if (ok) await cargarDatos();
  };

  const marcarResueltoAdmin = async (id) => {
    const ok = await llamarAdmin({ action: 'resolver_punto', puntoId: id });
    if (ok) {
      if (puntoActivo?.id === id) setPuntoActivo(null);
      await cargarDatos();
    }
  };

  const abrirEnMapa = (p) => {
    setVista('mapa');
    setMostrandoCierre(false);
    setUltimos4('');
    setPuntoActivo(p);
    setTimeout(() => {
      mapRef.current?.invalidateSize();
      mapRef.current?.setView([p.lat, p.lng], 17);
    }, 120);
  };

  const catActiva = puntoActivo ? CATEGORIAS[puntoActivo.categoria] || CATEGORIAS.ayuda : null;
  const telActivo = puntoActivo ? limpiarTel(puntoActivo.telefono) : '';
  const msgWaActivo = puntoActivo
    ? encodeURIComponent(`Hola, te escribo desde el mapa Clorinda Solidaria por: ${puntoActivo.titulo}`)
    : '';
  const distActiva =
    puntoActivo && miUbicacion
      ? formatearDistancia(distanciaKm(miUbicacion.lat, miUbicacion.lng, puntoActivo.lat, puntoActivo.lng))
      : '';

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-slate-100">
      {/* Barra superior */}
      <header className="bg-slate-900 text-white px-3 py-2 flex items-center justify-between gap-2 shadow z-[1000] shrink-0">
        <button
          onClick={() => setModalTransparencia(true)}
          className="min-w-0 text-left"
          title="Ver transparencia y donaciones"
        >
          <h1 className="font-bold text-sm sm:text-base leading-tight truncate">🌊 Clorinda Solidaria</h1>
          <p className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
            <span>Recaudado: ${totalDonado.toLocaleString('es-AR')}</span>
            <span className="underline text-[10px] text-emerald-200">ver detalle</span>
          </p>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setModalDonar(true)}
            className="bg-sky-500 active:bg-sky-600 text-white text-xs font-bold px-2.5 py-2 rounded-lg"
          >
            💙 Donar
          </button>
          <button
            onClick={() => { setPuntoActivo(null); setModalForm(true); }}
            className="bg-red-600 active:bg-red-700 text-white text-xs font-bold px-2.5 py-2 rounded-lg"
          >
            + Publicar
          </button>
          <button
            onClick={() => setModalAdmin(true)}
            title="Panel administrador"
            className="bg-slate-800 active:bg-slate-700 text-slate-300 text-xs px-2 py-2 rounded-lg"
          >
            ⚙️
          </button>
        </div>
      </header>

      {/* Banner de aviso urgente editable desde Admin */}
      {avisoUrgente && (
        <div className="bg-amber-400 text-slate-950 text-xs font-bold px-3 py-1.5 flex items-center gap-2 z-[1500] shrink-0 border-b border-amber-500">
          <span>📢</span>
          <span className="leading-snug">{avisoUrgente}</span>
        </div>
      )}

      {/* Banner instalar PWA en Android Chrome */}
      {installPrompt && (
        <div className="bg-sky-950 text-sky-100 text-xs px-3 py-1.5 flex items-center justify-between gap-2 z-[1500] shrink-0">
          <span>📲 Instalá el mapa en tu inicio para abrirlo en 1 toque</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={instalarApp}
              className="bg-sky-500 text-white font-bold px-2.5 py-1 rounded-md text-[11px]"
            >
              Instalar
            </button>
            <button onClick={() => setInstallPrompt(null)} className="px-1 text-sky-300">✕</button>
          </div>
        </div>
      )}

      {/* Banner post-donación */}
      {avisoDonacion && (
        <div className="bg-emerald-600 text-white text-xs font-semibold px-3 py-2 flex justify-between items-center z-[1500] shrink-0">
          <span>✅ {avisoDonacion}</span>
          <button onClick={() => setAvisoDonacion('')} className="ml-2 font-bold">✕</button>
        </div>
      )}

      {/* Barra de vista (Mapa / Lista) + Filtros */}
      <div className="bg-white border-b px-2 py-2 space-y-2 z-[1000] shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="flex bg-slate-100 p-0.5 rounded-lg border shrink-0">
            <button
              onClick={() => setVista('mapa')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                vista === 'mapa' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              🗺️ Mapa
            </button>
            <button
              onClick={() => { setPuntoActivo(null); setVista('lista'); }}
              className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                vista === 'lista' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              📋 Lista ({puntosFiltrados.length})
            </button>
          </div>

          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar barrio, flete, remedio..."
            className="flex-1 min-w-0 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:bg-white focus:border-slate-400 select-text"
          />

          <button
            onClick={() => setSoloSinAtender((v) => !v)}
            className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
              soloSinAtender
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            🔴 Sin atender
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setFiltro('todos')}
            className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold border ${
              filtro === 'todos' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-100 text-slate-700'
            }`}
          >
            Todos ({puntos.length})
          </button>
          {Object.entries(CATEGORIAS).map(([key, c]) => (
            <button
              key={key}
              onClick={() => setFiltro(key)}
              className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold border ${
                filtro === key ? 'text-white border-transparent' : 'bg-slate-100 text-slate-700'
              }`}
              style={filtro === key ? { backgroundColor: c.color } : {}}
            >
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Aviso superior de mira fija al centro */}
      {eligiendoMapa && (
        <div className="bg-amber-400 text-slate-950 text-center py-2 px-3 text-xs font-bold z-[1500] shrink-0">
          🎯 Mové el mapa hasta que el pin rojo quede en tu esquina y tocá Confirmar
        </div>
      )}

      {/* Área principal */}
      <div className="relative flex-1 overflow-hidden">
        {/* Vista Mapa */}
        <div className={`w-full h-full relative ${vista === 'mapa' ? 'block' : 'hidden'}`}>
          <div ref={mapDivRef} className="w-full h-full" />

          {/* Salto rápido por zonas de Clorinda */}
          {!eligiendoMapa && !puntoActivo && (
            <div className="absolute top-2.5 left-2 right-14 flex gap-1 overflow-x-auto no-scrollbar z-[1000]">
              {ZONAS.map((z) => (
                <button
                  key={z.nombre}
                  onClick={() => mapRef.current?.setView(z.coords, z.zoom)}
                  className="shrink-0 bg-white/95 text-slate-800 border border-slate-300 text-[11px] font-bold px-2.5 py-1 rounded-full shadow-sm active:bg-slate-900 active:text-white"
                >
                  {z.nombre}
                </button>
              ))}
            </div>
          )}

          {/* Mira fija al centro cuando se elige ubicación */}
          {eligiendoMapa && (
            <>
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-[1200]">
                <div className="-translate-y-4 flex flex-col items-center">
                  <div className="bg-red-600 text-white w-10 h-10 rounded-full border-4 border-white shadow-xl flex items-center justify-center text-lg">
                    📍
                  </div>
                  <div className="w-2.5 h-2.5 rounded-full bg-slate-900/50 mt-1" />
                </div>
              </div>

              <div className="absolute bottom-5 left-3 right-3 flex gap-2 z-[1500]">
                <button
                  onClick={() => {
                    eligiendoRef.current = false;
                    setEligiendoMapa(false);
                    setModalForm(true);
                  }}
                  className="bg-white text-slate-800 border border-slate-300 font-bold text-xs py-3 px-4 rounded-xl shadow-lg"
                >
                  Cancelar
                </button>
                <button
                  onClick={confirmarUbicacionMira}
                  className="flex-1 bg-slate-900 text-white font-bold text-xs py-3 px-4 rounded-xl shadow-lg"
                >
                  ✅ Confirmar esta ubicación
                </button>
              </div>
            </>
          )}

          {/* Controles flotantes del mapa */}
          {!eligiendoMapa && !puntoActivo && (
            <>
              <div className="absolute top-2.5 right-2.5 flex flex-col gap-2 z-[1000]">
                <button
                  onClick={() => irAMiUbicacion(false)}
                  title="Centrar en mi ubicación"
                  className="bg-white text-slate-800 border border-slate-300 w-10 h-10 rounded-full shadow-md flex items-center justify-center text-base font-bold active:scale-95"
                >
                  {buscandoMiUbic ? '⏳' : '🎯'}
                </button>
              </div>

              <div className="absolute bottom-4 left-3 right-3 flex justify-between items-center gap-2 pointer-events-none z-[1000]">
                <div className="flex gap-1.5 pointer-events-auto">
                  <button
                    onClick={() => setModalEmerg(true)}
                    className="bg-slate-900/95 text-white text-xs font-bold px-3 py-2.5 rounded-full shadow-lg border border-slate-700"
                  >
                    🚨 Emergencias
                  </button>
                  <RioClima mapRef={mapRef} />
                  <button
                    onClick={() => setModalTransparencia(true)}
                    className="bg-white/95 text-slate-900 text-xs font-bold px-3 py-2.5 rounded-full shadow-lg border border-slate-300"
                  >
                    📊 Cuentas
                  </button>
                </div>
                <button
                  onClick={() => setModalCompartir(true)}
                  className="pointer-events-auto bg-emerald-600 text-white text-xs font-bold px-3.5 py-2.5 rounded-full shadow-lg"
                >
                  📲 Compartir
                </button>
              </div>
            </>
          )}

          {/* Tarjeta inferior al tocar un pin */}
          {puntoActivo && catActiva && !eligiendoMapa && (
            <div className="absolute bottom-3 left-2 right-2 sm:left-auto sm:right-3 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 z-[1400] space-y-2.5 max-h-[75dvh] overflow-y-auto">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full text-white"
                      style={{ backgroundColor: catActiva.color }}
                    >
                      {catActiva.emoji} {catActiva.label}
                    </span>
                    {distActiva && (
                      <span className="text-[11px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">
                        {distActiva}
                      </span>
                    )}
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

              {puntoActivo.foto_url && (
                <button
                  type="button"
                  onClick={() => setFotoAmpliada({ url: puntoActivo.foto_url, titulo: puntoActivo.titulo })}
                  className="block w-full relative overflow-hidden rounded-xl border bg-slate-900"
                >
                  <img
                    src={puntoActivo.foto_url}
                    alt={puntoActivo.titulo}
                    className="w-full max-h-56 object-contain mx-auto"
                  />
                  <span className="absolute bottom-1.5 right-1.5 bg-black/65 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">
                    🔍 Ampliar
                  </span>
                </button>
              )}

              <p className="text-sm text-slate-700 leading-snug select-text">{puntoActivo.descripcion}</p>

              {(Number(puntoActivo.contactos) || 0) > 0 && (
                <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold px-2.5 py-1.5 rounded-lg">
                  🟡 {puntoActivo.contactos}{' '}
                  {Number(puntoActivo.contactos) === 1 ? 'persona ya contactó' : 'personas ya contactaron'}
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5">
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${puntoActivo.lat},${puntoActivo.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="bg-blue-700 text-white text-center py-2.5 px-1.5 rounded-xl font-bold text-xs"
                >
                  📍 Maps
                </a>
                {telActivo && (
                  <a
                    href={`https://wa.me/${telActivo}?text=${msgWaActivo}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => registrarContacto(puntoActivo)}
                    className="bg-emerald-600 text-white text-center py-2.5 px-1.5 rounded-xl font-bold text-xs"
                  >
                    💬 WhatsApp
                  </a>
                )}
                <button
                  onClick={() => compartirPunto(puntoActivo)}
                  className="bg-slate-800 text-white text-center py-2.5 px-1.5 rounded-xl font-bold text-xs"
                >
                  📲 Enviar
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPuntoHistoriaIG(puntoActivo)}
                className="w-full bg-gradient-to-r from-fuchsia-600 via-pink-600 to-amber-500 text-white text-center py-2.5 px-3 rounded-xl font-bold text-xs shadow-sm active:opacity-85"
              >
                📸 Compartir en Historia de Instagram
              </button>

              <div className="border-t pt-2 space-y-1.5">
                {!mostrandoCierre ? (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={() => setMostrandoCierre(true)}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 py-1"
                    >
                      🗑️ Borrar mi publicación
                    </button>
                    <button
                      onClick={() => reportarPunto(puntoActivo)}
                      disabled={reportando}
                      className="text-[11px] font-semibold text-amber-700 hover:text-amber-900 py-1"
                    >
                      ⚠️ Reportar
                    </button>
                  </div>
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
                        className="flex-1 border rounded-lg px-3 py-1.5 text-sm font-mono tracking-widest select-text"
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

        {/* Vista Lista */}
        {vista === 'lista' && (
          <div className="w-full h-full overflow-y-auto p-3 pb-20 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <button
                  onClick={() => setOrdenLista('recientes')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                    ordenLista === 'recientes' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  🕒 Más recientes
                </button>
                <button
                  onClick={() => {
                    if (miUbicacion) setOrdenLista('cercanos');
                    else irAMiUbicacion(true);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                    ordenLista === 'cercanos' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700'
                  }`}
                >
                  {buscandoMiUbic ? '⏳ GPS...' : '🎯 Más cercanos'}
                </button>
              </div>
              <button
                onClick={cargarDatos}
                className="text-xs font-bold text-slate-600 bg-white border px-2.5 py-1 rounded-lg"
              >
                🔄 Actualizar
              </button>
            </div>

            {cargandoDatos && (
              <p className="text-center text-xs text-slate-500 py-8">Cargando publicaciones...</p>
            )}

            {!cargandoDatos && puntosFiltrados.length === 0 && (
              <div className="bg-white rounded-2xl border p-6 text-center space-y-2">
                <p className="text-sm font-bold text-slate-700">No hay publicaciones con este filtro</p>
                <p className="text-xs text-slate-500">
                  Probá limpiar el buscador o tocá <strong>+ Publicar</strong> para cargar el primer punto.
                </p>
              </div>
            )}

            {puntosFiltrados.map((p) => {
              const cat = CATEGORIAS[p.categoria] || CATEGORIAS.ayuda;
              const tel = limpiarTel(p.telefono);
              const msg = encodeURIComponent(`Hola, te escribo desde Clorinda Solidaria por: ${p.titulo}`);
              const dist = miUbicacion
                ? formatearDistancia(distanciaKm(miUbicacion.lat, miUbicacion.lng, p.lat, p.lng))
                : '';

              return (
                <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full text-white"
                      style={{ backgroundColor: cat.color }}
                    >
                      {cat.emoji} {cat.label}
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
                      {dist && <span className="text-blue-700 font-bold">{dist} •</span>}
                      <span>{formatearFechaHora(p.created_at)}</span>
                    </div>
                  </div>

                  {p.foto_url && (
                    <button
                      type="button"
                      onClick={() => setFotoAmpliada({ url: p.foto_url, titulo: p.titulo })}
                      className="block w-full relative overflow-hidden rounded-xl border bg-slate-900"
                    >
                      <img
                        src={p.foto_url}
                        alt={p.titulo}
                        className="w-full max-h-56 object-contain mx-auto"
                      />
                      <span className="absolute bottom-1.5 right-1.5 bg-black/65 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">
                        🔍 Ampliar
                      </span>
                    </button>
                  )}

                  <div>
                    <h3 className="font-bold text-sm text-slate-900">{p.titulo}</h3>
                    <p className="text-xs text-slate-600 mt-0.5 select-text">{p.descripcion}</p>
                  </div>

                  {(Number(p.contactos) || 0) > 0 && (
                    <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg">
                      🟡 {p.contactos} {Number(p.contactos) === 1 ? 'persona ya contactó' : 'personas ya contactaron'}
                    </p>
                  )}

                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <button
                      onClick={() => abrirEnMapa(p)}
                      className="bg-slate-100 text-slate-800 font-bold text-xs py-2 rounded-xl border"
                    >
                      🗺️ Ver pin
                    </button>
                    {tel && (
                      <a
                        href={`https://wa.me/${tel}?text=${msg}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => registrarContacto(p)}
                        className="bg-emerald-600 text-white text-center font-bold text-xs py-2 rounded-xl"
                      >
                        💬 WhatsApp
                      </a>
                    )}
                    <button
                      onClick={() => compartirPunto(p)}
                      className="bg-slate-800 text-white font-bold text-xs py-2 rounded-xl"
                    >
                      📲 Enviar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal: Bienvenida 1ra vez */}
      {modalBienvenida && (
        <div className="fixed inset-0 bg-black/70 z-[2500] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="text-center space-y-1">
              <p className="text-2xl">🌊</p>
              <h2 className="font-black text-lg text-slate-900">Clorinda Solidaria</h2>
              <p className="text-xs text-slate-600">
                Mapa gratuito entre vecinos para coordinar ayuda en tiempo real:
              </p>
            </div>
            <div className="space-y-2.5 text-xs text-slate-700">
              <div className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl border">
                <span className="text-base">📍</span>
                <p><strong>Tocá un ícono</strong> (o pasá a <strong>📋 Lista</strong>) para abrir Google Maps y escribir directo por WhatsApp.</p>
              </div>
              <div className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl border">
                <span className="text-base">🆘</span>
                <p><strong>Tocá + Publicar</strong> para pedir ayuda, ofrecer fletes, techo, tránsito para mascotas o cargar un punto de acopio.</p>
              </div>
              <div className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl border">
                <span className="text-base">💙</span>
                <p><strong>Tocá Donar</strong> para aportar por Mercado Pago o Alias (<strong>closolidaria</strong>) con cuentas transparentes.</p>
              </div>
            </div>
            <button
              onClick={cerrarBienvenida}
              className="w-full bg-slate-900 text-white font-bold py-3 rounded-xl text-sm"
            >
              Entendido, entrar al mapa
            </button>
          </div>
        </div>
      )}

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
                <button type="button" onClick={obtenerGPSForm} className="bg-blue-600 text-white text-xs font-bold py-2.5 px-2 rounded-lg">
                  {cargandoGps ? 'Buscando...' : '📍 Usar mi GPS'}
                </button>
                <button type="button" onClick={activarSeleccionMapa} className="bg-slate-800 text-white text-xs font-bold py-2.5 px-2 rounded-lg">
                  🎯 Elegir en mapa
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Por seguridad, podés marcar la esquina aproximada y pasar la casa exacta por WhatsApp.
              </p>
            </div>

            <input
              required
              placeholder="Título corto (ej: Flete gratis / Perrito encontrado / Familia necesita evacuar)"
              value={form.titulo}
              onChange={(e) => setForm({ ...form, titulo: e.target.value })}
              className="w-full border rounded-lg p-2.5 text-sm select-text"
            />

            <textarea
              required
              rows={3}
              placeholder="Detalles: barrio, horarios, cantidad de personas o mascotas, qué se necesita..."
              value={form.descripcion}
              onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
              className="w-full border rounded-lg p-2.5 text-sm select-text"
            />

            <input
              required
              type="tel"
              placeholder="WhatsApp (ej: 3718554433)"
              value={form.telefono}
              onChange={(e) => setForm({ ...form, telefono: e.target.value })}
              className="w-full border rounded-lg p-2.5 text-sm select-text"
            />

            {/* Foto opcional (destacada para mascotas) */}
            <div className="bg-slate-50 border rounded-xl p-2.5 space-y-2">
              <label className="text-xs font-semibold text-slate-700 block">
                📷 {form.categoria === 'mascotas' ? 'Foto de la mascota (recomendado)' : 'Foto (opcional)'}
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={seleccionarFotoForm}
                className="w-full text-xs text-slate-600"
              />
              {fotoPreview && (
                <div className="relative">
                  <img src={fotoPreview} alt="Vista previa" className="w-full h-32 object-cover rounded-lg border" />
                  <button
                    type="button"
                    onClick={() => { setFotoFile(null); setFotoPreview(''); }}
                    className="absolute top-1.5 right-1.5 bg-slate-900/80 text-white text-[11px] font-bold px-2 py-0.5 rounded-md"
                  >
                    Quitar
                  </button>
                </div>
              )}
            </div>

            <input
              type="text"
              name="empresa"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              className="hidden"
              aria-hidden="true"
            />

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-amber-950">
                  🛡️ Verificación anti-bots:{' '}
                  {captcha ? `¿Cuánto es ${captcha.a} + ${captcha.b}?` : 'Cargando cálculo...'}
                </label>
                <button
                  type="button"
                  onClick={cargarCaptcha}
                  className="text-[11px] font-bold text-amber-800 underline shrink-0"
                >
                  Cambiar
                </button>
              </div>
              <input
                required
                type="number"
                inputMode="numeric"
                placeholder="Escribí el resultado en números"
                value={captchaResp}
                onChange={(e) => setCaptchaResp(e.target.value)}
                className="w-full border border-amber-300 rounded-lg p-2 text-sm bg-white select-text"
              />
            </div>

            <p className="text-[11px] text-slate-500">
              Cuando se solucione, podrás sacar tu punto del mapa usando los últimos 4 números de este WhatsApp.
            </p>

            <button type="submit" disabled={guardando} className="w-full bg-red-600 text-white font-bold py-3 rounded-xl text-sm">
              {guardando ? 'Subiendo y publicando...' : 'Publicar en el mapa'}
            </button>
          </form>
        </div>
      )}

      {/* Modal: Donaciones */}
      {modalDonar && (
        <div className="fixed inset-0 bg-black/60 z-[2000] flex items-end sm:items-center justify-center p-2">
          <div className="bg-white w-full max-w-md rounded-2xl p-4 space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-base">💙 Donar para la emergencia</h2>
              <button onClick={() => setModalDonar(false)} className="text-slate-500 font-bold px-2">✕</button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
              <p className="text-xs text-emerald-800 font-semibold">Total recaudado hasta ahora</p>
              <p className="text-2xl font-black text-emerald-700">${totalDonado.toLocaleString('es-AR')}</p>
              <button
                onClick={() => { setModalDonar(false); setModalTransparencia(true); }}
                className="mt-1 text-[11px] font-bold text-emerald-800 underline"
              >
                Ver últimas donaciones y rendición de cuentas →
              </button>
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
                className="w-full border rounded-lg p-2.5 text-sm select-text"
              />
              <button
                onClick={iniciarDonacionMP}
                disabled={pagando}
                className="w-full bg-sky-500 active:bg-sky-600 text-white font-bold py-3 rounded-xl text-sm"
              >
                {pagando ? 'Abriendo Mercado Pago...' : `Donar $${Number(montoDonar || 0).toLocaleString('es-AR')} con Mercado Pago`}
              </button>
            </div>

            <div className="border-t pt-3 space-y-2">
              <p className="text-xs font-bold text-slate-700">Opción 2: Transferencia por Alias (sin comisión)</p>
              <div className="bg-slate-100 rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="text-xs select-text">
                  <p className="font-mono font-bold text-sm">{ALIAS_DONACION}</p>
                  <p className="text-slate-500">{TITULAR_DONACION}</p>
                </div>
                <button onClick={copiarAlias} className="bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0">
                  {copiado ? '¡Copiado!' : 'Copiar'}
                </button>
              </div>
            </div>

            <DonarExterior />
          </div>
        </div>
      )}

      {/* Modal: Transparencia y Rendición de Cuentas */}
      {modalTransparencia && (
        <div className="fixed inset-0 bg-black/60 z-[2000] flex items-end sm:items-center justify-center p-2">
          <div className="bg-white w-full max-w-md rounded-2xl p-4 space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-base">📊 Transparencia y Cuentas</h2>
              <button onClick={() => setModalTransparencia(false)} className="text-slate-500 font-bold px-2">✕</button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2">
                <p className="text-[10px] font-bold text-emerald-800 uppercase">Recaudado</p>
                <p className="text-sm font-black text-emerald-700">${totalDonado.toLocaleString('es-AR')}</p>
              </div>
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-2">
                <p className="text-[10px] font-bold text-sky-800 uppercase">Rendido</p>
                <p className="text-sm font-black text-sky-700">${totalRendido.toLocaleString('es-AR')}</p>
              </div>
              <div className="bg-slate-100 border border-slate-200 rounded-xl p-2">
                <p className="text-[10px] font-bold text-slate-600 uppercase">Disponible</p>
                <p className="text-sm font-black text-slate-900">
                  ${Math.max(0, totalDonado - totalRendido).toLocaleString('es-AR')}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-800">📦 En qué se usó lo recaudado ({rendiciones.length})</p>
              {rendiciones.length === 0 ? (
                <p className="text-xs text-slate-500 bg-slate-50 border rounded-xl p-3">
                  A medida que se realicen compras y entregas de insumos, se publicará acá el detalle y los comprobantes.
                </p>
              ) : (
                rendiciones.map((r) => (
                  <div key={r.id} className="border rounded-xl p-3 bg-slate-50 space-y-1.5">
                    <div className="flex justify-between items-start gap-2">
                      <p className="text-xs font-bold text-slate-900">{r.titulo}</p>
                      {Number(r.monto) > 0 && (
                        <span className="text-xs font-black text-sky-700 shrink-0">
                          ${Number(r.monto).toLocaleString('es-AR')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">{r.detalle}</p>
                    {r.comprobante_url && /\.(jpg|jpeg|png|webp)(\?|$)/i.test(r.comprobante_url) && (
                      <a href={r.comprobante_url} target="_blank" rel="noreferrer" className="block">
                        <img
                          src={r.comprobante_url}
                          alt={r.titulo}
                          className="w-full h-36 object-cover rounded-lg border"
                        />
                      </a>
                    )}
                    <div className="flex justify-between items-center pt-0.5">
                      <span className="text-[10px] text-slate-400">🕒 {formatearFechaHora(r.created_at)}</span>
                      {r.comprobante_url && (
                        <a
                          href={r.comprobante_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-bold text-blue-600 underline"
                        >
                          Abrir comprobante
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-800">💙 Últimos aportes recibidos ({donaciones.length})</p>
              {donaciones.length === 0 ? (
                <p className="text-xs text-slate-500">Todavía no se registraron aportes.</p>
              ) : (
                <div className="divide-y border rounded-xl overflow-hidden">
                  {donaciones.slice(0, 20).map((d) => (
                    <div key={d.id} className="px-3 py-2 flex justify-between items-center bg-white">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 truncate">
                          {d.donante || 'Aporte solidario'}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {d.origen === 'mercadopago' ? 'Mercado Pago' : 'Transferencia Alias'}
                          {d.created_at ? ` • ${formatearFechaHora(d.created_at)}` : ''}
                        </p>
                      </div>
                      <span className="text-xs font-black text-emerald-700 shrink-0 ml-2">
                        +${Number(d.monto || 0).toLocaleString('es-AR')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => { setModalTransparencia(false); setModalDonar(true); }}
              className="w-full bg-sky-500 text-white font-bold py-2.5 rounded-xl text-sm"
            >
              💙 Hacer un aporte
            </button>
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
      <ModalHistoriaIG
        punto={puntoHistoriaIG}
        categorias={CATEGORIAS}
        formatearFechaHora={formatearFechaHora}
        linkParam="donacion"
        onClose={() => setPuntoHistoriaIG(null)}
      />

      {fotoAmpliada && (
        <div
          className="fixed inset-0 bg-black/90 z-[2600] flex flex-col items-center justify-center p-3 backdrop-blur-sm"
          onClick={() => setFotoAmpliada(null)}
        >
          <div className="w-full max-w-2xl flex items-center justify-between gap-2 pb-2 text-white">
            <p className="text-xs font-semibold truncate">{fotoAmpliada.titulo || 'Foto'}</p>
            <button
              type="button"
              onClick={() => setFotoAmpliada(null)}
              className="bg-white/15 active:bg-white/25 text-white font-bold text-xs px-3 py-1.5 rounded-full shrink-0"
            >
              ✕ Cerrar
            </button>
          </div>
          <img
            src={fotoAmpliada.url}
            alt={fotoAmpliada.titulo || 'Foto ampliada'}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82dvh] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}

      <ModalCompartirMapa
        abierto={modalCompartir}
        onClose={() => setModalCompartir(false)}
        puntos={puntos}
        categorias={CATEGORIAS}
        totalDonado={totalDonado}
        rendicionesCount={rendiciones.length}
        onCompartirWhatsApp={compartirMapaGeneral}
      />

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
                  className="w-full border rounded-lg p-2.5 text-sm select-text"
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
                {/* Botón Copiar Parte del Día */}
                <button
                  onClick={copiarParteDelDia}
                  className="w-full bg-emerald-600 text-white font-bold py-2.5 rounded-xl text-xs"
                >
                  {parteCopiado ? '✅ ¡Parte del día copiado! Pegalo en WhatsApp' : '📋 Copiar parte del día para WhatsApp / Facebook'}
                </button>

                <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    onClick={() => setAdminTab('puntos')}
                    className={`py-1.5 rounded-lg text-[11px] font-bold ${
                      adminTab === 'puntos' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    📍 Puntos
                  </button>
                  <button
                    onClick={() => setAdminTab('aviso')}
                    className={`py-1.5 rounded-lg text-[11px] font-bold ${
                      adminTab === 'aviso' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    📢 Aviso
                  </button>
                  <button
                    onClick={() => setAdminTab('donaciones')}
                    className={`py-1.5 rounded-lg text-[11px] font-bold ${
                      adminTab === 'donaciones' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    💰 Alias
                  </button>
                  <button
                    onClick={() => setAdminTab('rendiciones')}
                    className={`py-1.5 rounded-lg text-[11px] font-bold ${
                      adminTab === 'rendiciones' ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    📊 Rendir
                  </button>
                </div>

                {adminTab === 'puntos' && (
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <p className="text-xs font-bold text-slate-700">Puntos activos ({puntos.length})</p>
                      <button onClick={cargarDatos} className="text-xs font-bold text-blue-600">🔄 Actualizar</button>
                    </div>
                    {puntosOrdenadosAdmin.length === 0 && (
                      <p className="text-xs text-slate-500">No hay puntos activos todavía.</p>
                    )}
                    {puntosOrdenadosAdmin.map((p) => {
                      const cat = CATEGORIAS[p.categoria] || CATEGORIAS.ayuda;
                      const reps = Number(p.reportes) || 0;
                      return (
                        <div
                          key={p.id}
                          className={`border rounded-xl p-2.5 flex items-center justify-between gap-2 ${
                            reps > 0 ? 'bg-amber-50 border-amber-300' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setModalAdmin(false);
                              setFiltro('todos');
                              abrirEnMapa(p);
                            }}
                            className="min-w-0 flex-1 text-left active:opacity-70"
                          >
                            <p className="text-xs font-bold truncate text-slate-900">
                              {cat.emoji} {p.titulo}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              🕒 {formatearFechaHora(p.created_at)} • {p.contactos || 0} contactos
                              {reps > 0 ? ` • ⚠️ ${reps} rep.` : ''} • <span className="text-blue-600 font-semibold">📍 Ver pin</span>
                            </p>
                          </button>
                          <button
                            onClick={() => marcarResueltoAdmin(p.id)}
                            disabled={adminCargando}
                            className="shrink-0 bg-slate-900 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg"
                          >
                            ✅ Baja
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {adminTab === 'aviso' && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2.5">
                    <p className="text-xs font-bold text-amber-950">📢 Banner de aviso urgente (arriba del mapa)</p>
                    <textarea
                      rows={3}
                      placeholder="Ej: Acopio abierto hasta las 20 hs en Av. San Martín 1255. Se necesita agua potable y lavandina."
                      value={avisoInput}
                      onChange={(e) => setAvisoInput(e.target.value)}
                      className="w-full border rounded-lg p-2 text-sm bg-white select-text"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={adminCargando}
                        onClick={() => guardarAvisoAdmin(avisoInput)}
                        className="bg-slate-900 text-white font-bold py-2 rounded-lg text-xs"
                      >
                        Guardar aviso
                      </button>
                      <button
                        type="button"
                        disabled={adminCargando}
                        onClick={() => guardarAvisoAdmin('')}
                        className="bg-white border border-slate-300 text-slate-700 font-bold py-2 rounded-lg text-xs"
                      >
                        Apagar aviso
                      </button>
                    </div>
                  </div>
                )}

                {adminTab === 'donaciones' && (
                  <AdminDonacionesPanel
                    donaciones={donaciones}
                    adminCargando={adminCargando}
                    llamarAdmin={llamarAdmin}
                    eliminarDonacionAdmin={eliminarDonacionAdmin}
                    formatearFechaHora={formatearFechaHora}
                  />
                )}

                {adminTab === 'rendiciones' && (
                  <AdminRendicionesPanel
                    rendiciones={rendiciones}
                    adminCargando={adminCargando}
                    llamarAdmin={llamarAdmin}
                    subirFotoServidor={subirFotoServidor}
                    pinInput={pinInput}
                    eliminarRendicionAdmin={eliminarRendicionAdmin}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
