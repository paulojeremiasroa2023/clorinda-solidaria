import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from './leaflet-setup';
import { useRelieveMapa, PanelRelieve } from './RelieveMapa';

const CLORINDA_COORDS = [-25.2847, -57.7186];

function weatherIcon(code) {
  if (code >= 95) return '⛈️';
  if (code >= 61 || (code >= 80 && code <= 82)) return '🌧️';
  if (code >= 51 && code <= 57) return '🌦️';
  if (code >= 2 && code <= 3) return '⛅';
  if (code === 45 || code === 48) return '🌫️';
  return '☀️';
}

function formatHoraAr(unixSec) {
  if (!unixSec) return '';
  return new Date(unixSec * 1000).toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function fmtMetros(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '--';
  return n.toFixed(2).replace('.', ',');
}

export default function RioClima({ mapRef }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [radarOn, setRadarOn] = useState(false);
  const [vistaRegional, setVistaRegional] = useState(false);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const relieve = useRelieveMapa(mapRef);

  const radarLayerRef = useRef(null);
  const prevViewRef = useRef(null);

  const cargarDatos = async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/rio-clima');
      if (r.ok) {
        const j = await r.json();
        setData(j);
        const frames = j.radar?.frames || [];
        if (frames.length > 0) {
          const lastPast = frames.reduce((acc, f, i) => (f.tipo === 'pasado' ? i : acc), frames.length - 1);
          setFrameIdx(lastPast);
        }
      }
    } catch {
      // Silencioso: la UI mantiene accesos oficiales
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarDatos();
  }, []);

  const frames = data?.radar?.frames || [];
  const activeFrame = frames[frameIdx] || null;

  useEffect(() => {
    if (!radarOn || !playing || frames.length <= 1) return;
    const t = setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % frames.length);
    }, 1600);
    return () => clearInterval(t);
  }, [radarOn, playing, frames.length]);

  useEffect(() => {
    const map = mapRef?.current;
    if (!map) return;

    if (!radarOn || !activeFrame || !data?.radar?.host) {
      if (radarLayerRef.current) {
        map.removeLayer(radarLayerRef.current);
        radarLayerRef.current = null;
      }
      return;
    }

    const tileUrl = `${data.radar.host}${activeFrame.path}/256/{z}/{x}/{y}/2/1_1.png`;
    if (!radarLayerRef.current) {
      radarLayerRef.current = L.tileLayer(tileUrl, {
        opacity: 0.72,
        zIndex: 350,
        maxNativeZoom: 7,
        maxZoom: 19,
        attribution: 'Radar: RainViewer',
      }).addTo(map);
    } else {
      radarLayerRef.current.setUrl(tileUrl);
    }
  }, [radarOn, activeFrame, data?.radar?.host, mapRef]);

  useEffect(() => {
    return () => {
      const map = mapRef?.current;
      if (map && radarLayerRef.current) {
        map.removeLayer(radarLayerRef.current);
        radarLayerRef.current = null;
      }
    };
  }, [mapRef]);

  const activarRadar = async () => {
    if (!data) await cargarDatos();
    const map = mapRef?.current;
    if (map && !radarOn) {
      prevViewRef.current = { center: map.getCenter(), zoom: map.getZoom() };
      if (map.getZoom() > 10) {
        map.setView(CLORINDA_COORDS, 10, { animate: true });
      }
      setVistaRegional(false);
    }
    setPlaying(false);
    setRadarOn(true);
  };

  const desactivarRadar = () => {
    setRadarOn(false);
    setPlaying(false);
    setVistaRegional(false);
    const map = mapRef?.current;
    if (map && prevViewRef.current) {
      map.setView(prevViewRef.current.center, prevViewRef.current.zoom, { animate: true });
      prevViewRef.current = null;
    }
  };

  const toggleRadar = async () => {
    if (radarOn) {
      desactivarRadar();
    } else {
      await activarRadar();
    }
  };

  const toggleVistaMapa = () => {
    const map = mapRef?.current;
    if (!map) return;
    if (vistaRegional) {
      map.setView(CLORINDA_COORDS, 12, { animate: true });
      setVistaRegional(false);
    } else {
      map.setView(CLORINDA_COORDS, 8, { animate: true });
      setVistaRegional(true);
    }
  };

  const abrirModal = () => {
    setModalOpen(true);
    if (!data) cargarDatos();
  };

  const clima = data?.clima;
  const rio = data?.rio;
  const smn = data?.smn;

  const rioCrece = rio?.ok && (/crece/i.test(rio.estado || '') || (rio.variacion ?? 0) > 0);
  const rioBaja = rio?.ok && (/baja/i.test(rio.estado || '') || (rio.variacion ?? 0) < 0);
  const flechaRio = rioCrece ? '▲' : rioBaja ? '▼' : '';

  const rioBtnStyle =
    rio?.ok && rio.nivel === 'evacuacion'
      ? 'bg-red-600 text-white border-red-400'
      : rio?.ok && rio.nivel === 'alerta'
      ? 'bg-amber-500 text-slate-950 border-amber-300'
      : 'bg-white/95 text-slate-900 border-slate-200';

  const rioLabel = rio?.ok
    ? `🌊 ${fmtMetros(rio.altura)}m ${flechaRio}`.trim()
    : '🌊 Río y Clima';

  const escalaMax = rio?.ok ? Math.max(10, Math.ceil(rio.altura + 1)) : 10;
  const pctActual = rio?.ok ? Math.min(100, Math.max(4, (rio.altura / escalaMax) * 100)) : 0;
  const pctAlerta = rio?.ok ? Math.min(100, ((rio.alerta ?? 5.35) / escalaMax) * 100) : 53.5;
  const pctEvac = rio?.ok ? Math.min(100, ((rio.evacuacion ?? 6.0) / escalaMax) * 100) : 60;

  const cardRioStyle =
    rio?.nivel === 'evacuacion'
      ? 'border-red-300 bg-red-50/80'
      : rio?.nivel === 'alerta'
      ? 'border-amber-300 bg-amber-50/80'
      : 'border-sky-200 bg-sky-50/70';

  const badgeRioStyle =
    rio?.nivel === 'evacuacion'
      ? 'bg-red-600 text-white'
      : rio?.nivel === 'alerta'
      ? 'bg-amber-500 text-slate-950'
      : 'bg-sky-600 text-white';

  return (
    <>
      <div className="absolute bottom-full mb-2 left-0 flex flex-col items-start gap-1.5 pointer-events-auto z-[450]">
        <PanelRelieve relieve={relieve} />
        {radarOn && (
          <div className="bg-slate-900/95 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-2xl shadow-lg border border-sky-500/50 flex flex-col gap-1 backdrop-blur-sm">
            <div className="flex items-center gap-2">
              {frames.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    className="bg-sky-500/20 text-sky-300 px-1.5 py-0.5 rounded-full font-bold"
                    aria-label={playing ? 'Pausar radar' : 'Reproducir radar'}
                  >
                    {playing ? '⏸' : '▶'}
                  </button>
                  <span>
                    {activeFrame?.tipo === 'pronostico' ? 'Pronóst.' : 'Radar'}{' '}
                    {formatHoraAr(activeFrame?.time)} hs
                  </span>
                  <button
                    type="button"
                    onClick={toggleVistaMapa}
                    className="bg-slate-800 text-sky-200 px-2 py-0.5 rounded-full border border-slate-600 font-bold"
                  >
                    {vistaRegional ? '📍 Clorinda' : '🌎 Región'}
                  </button>
                </>
              ) : (
                <span>{loading ? 'Cargando radar...' : 'Radar no disponible ahora'}</span>
              )}
            </div>
            {clima?.ok && (
              <div className="text-[10px] text-slate-300 pl-0.5">
                {clima.lluviaAhora > 0
                  ? `🌧️ Lluvia activa en Clorinda (${clima.lluviaAhora} mm/h)`
                  : `Sin lluvias sobre Clorinda ahora • Próx. 24h: ${clima.lluviaProx24h} mm`}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={toggleRadar}
            className={`text-xs font-bold px-3 py-2 rounded-full shadow-lg border transition ${
              radarOn
                ? 'bg-sky-500 text-white border-sky-400'
                : 'bg-slate-900/90 text-white border-slate-700'
            }`}
          >
            {radarOn ? '🌧️ Radar ON' : '🌧️ Lluvia'}
          </button>

          <button
            type="button"
            onClick={relieve.toggleActivo}
            className={`text-xs font-bold px-3 py-2 rounded-full shadow-lg border transition ${
              relieve.activo
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-900/90 text-white border-slate-700'
            }`}
          >
            {relieve.activo ? '⚠️ Riesgo ON' : '⚠️ Riesgo'}
          </button>

          <button
            type="button"
            onClick={abrirModal}
            className={`text-xs font-bold px-3 py-2 rounded-full shadow-lg border flex items-center gap-1 transition ${rioBtnStyle}`}
          >
            <span>{rioLabel}</span>
          </button>
        </div>
      </div>

      {modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="bg-white w-full max-w-md rounded-2xl p-4 space-y-3.5 max-h-[88dvh] overflow-y-auto shadow-2xl text-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
                <div>
                  <h2 className="font-bold text-base text-slate-900">🌊 Río y Clima • Clorinda</h2>
                  <p className="text-[11px] text-slate-500">
                    Monitoreo en vivo para la emergencia hídrica
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={cargarDatos}
                    disabled={loading}
                    className="text-xs font-bold text-sky-600 bg-sky-50 px-2.5 py-1.5 rounded-lg"
                  >
                    {loading ? '...' : '↻'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="text-slate-500 font-bold px-2 py-1 text-base"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Botón rápido para ver el radar en el mapa */}
              <button
                type="button"
                onClick={async () => {
                  setModalOpen(false);
                  await activarRadar();
                }}
                className="w-full bg-slate-900 text-white text-xs font-bold py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 shadow"
              >
                <span>🌧️</span>
                <span>{radarOn ? 'Radar de lluvia activo en el mapa' : 'Ver radar de lluvia sobre el mapa'}</span>
              </button>

              {/* Bloque Río Paraguay - Puerto Pilcomayo */}
              <div className={`rounded-xl border p-3.5 space-y-2.5 ${cardRioStyle}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">Río Paraguay • Puerto Pilcomayo</span>
                  <a
                    href={rio?.url || 'https://contenidosweb.prefecturanaval.gob.ar/alturas/'}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-bold text-sky-700 underline shrink-0"
                  >
                    Prefectura ↗
                  </a>
                </div>

                {rio?.ok ? (
                  <>
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-black tracking-tight text-slate-900">
                          {fmtMetros(rio.altura)} m
                        </span>
                        {rio.estado && (
                          <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase ${badgeRioStyle}`}>
                            {rio.estado}
                          </span>
                        )}
                      </div>
                      {rio.fecha && (
                        <span className="text-[11px] font-semibold text-slate-600">{rio.fecha}</span>
                      )}
                    </div>

                    <div className="text-xs text-slate-700 flex flex-wrap gap-x-3 gap-y-1">
                      {typeof rio.variacion === 'number' && (
                        <span>
                          Variación:{' '}
                          <strong className={rio.variacion > 0 ? 'text-red-700' : rio.variacion < 0 ? 'text-emerald-700' : ''}>
                            {rio.variacion > 0 ? '+' : ''}
                            {fmtMetros(rio.variacion)} m
                          </strong>
                          {rio.periodoHoras ? ` (últ. ${rio.periodoHoras} h)` : ''}
                        </span>
                      )}
                      {typeof rio.anterior === 'number' && (
                        <span className="text-slate-500">Anterior: {fmtMetros(rio.anterior)} m</span>
                      )}
                    </div>

                    {/* Barra visual de referencia Alerta / Evacuación */}
                    <div className="pt-1 space-y-1">
                      <div className="relative h-2.5 w-full rounded-full bg-white/90 border border-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            rio.nivel === 'evacuacion'
                              ? 'bg-red-600'
                              : rio.nivel === 'alerta'
                              ? 'bg-amber-500'
                              : 'bg-sky-500'
                          }`}
                          style={{ width: `${pctActual}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-amber-600"
                          style={{ left: `${pctAlerta}%` }}
                          title={`Alerta: ${fmtMetros(rio.alerta)} m`}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-red-900"
                          style={{ left: `${pctEvac}%` }}
                          title={`Evacuación: ${fmtMetros(rio.evacuacion)} m`}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600">
                        <span>Alerta: {fmtMetros(rio.alerta)} m</span>
                        <span>Evacuación: {fmtMetros(rio.evacuacion)} m</span>
                        {rio.altura >= rio.evacuacion && (
                          <span className="text-red-700 font-bold">
                            +{fmtMetros(rio.altura - rio.evacuacion)} m sobre evac.
                          </span>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-600">
                    No pudimos leer la tabla automática de Prefectura ahora. Podés consultar el último registro en{' '}
                    <a
                      href="https://contenidosweb.prefecturanaval.gob.ar/alturas/"
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-sky-700 underline"
                    >
                      Prefectura Naval
                    </a>
                    .
                  </p>
                )}
              </div>

              {/* Bloque Lluvias en Clorinda */}
              {clima?.ok ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2">
                      <div className="text-[10px] font-bold text-emerald-700 uppercase">Últ. 24 h</div>
                      <div className="text-base font-extrabold text-emerald-900">
                        {clima.lluviaUlt24h} mm
                      </div>
                    </div>
                    <div className="rounded-xl bg-sky-50 border border-sky-200 p-2">
                      <div className="text-[10px] font-bold text-sky-700 uppercase">Próx. 24 h</div>
                      <div className="text-base font-extrabold text-sky-900">
                        {clima.lluviaProx24h} mm
                      </div>
                      <div className="text-[10px] text-sky-700">{clima.probMaxProx24h}% prob.</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-2">
                      <div className="text-[10px] font-bold text-slate-600 uppercase">Ahora</div>
                      <div className="text-base font-extrabold text-slate-900">
                        {weatherIcon(clima.weatherCode)}{' '}
                        {clima.temp !== null ? `${Math.round(clima.temp)}°` : '--'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {clima.viento !== null ? `${Math.round(clima.viento)} km/h` : ''}
                      </div>
                    </div>
                  </div>

                  {clima.proximasHoras?.length > 0 && (
                    <div className="rounded-xl border border-slate-200 p-2.5">
                      <div className="text-[11px] font-bold text-slate-600 mb-2">
                        Pronóstico de lluvia • Próximas 12 horas
                      </div>
                      <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {clima.proximasHoras.map((h) => (
                          <div
                            key={h.hora}
                            className={`shrink-0 w-12 rounded-lg p-1.5 text-center border ${
                              h.mm > 0 || h.prob >= 50
                                ? 'bg-sky-50 border-sky-200'
                                : 'bg-slate-50 border-slate-100'
                            }`}
                          >
                            <div className="text-[10px] font-bold text-slate-500">{h.hora}</div>
                            <div className="text-sm my-0.5">{weatherIcon(h.code)}</div>
                            <div className="text-[10px] font-extrabold text-sky-700">{h.prob}%</div>
                            <div className="text-[9px] text-slate-500">{h.mm}mm</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 p-3 text-xs text-slate-500 text-center">
                  {loading ? 'Cargando datos de lluvia de Clorinda...' : 'No se pudo cargar el pronóstico ahora.'}
                </div>
              )}

              {/* Alertas meteorológicas + SMN */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-900">⚠️ Alertas Meteorológicas</span>
                  <a
                    href="https://www.smn.gob.ar/alertas"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-bold text-amber-800 underline"
                  >
                    Mapa SMN ↗
                  </a>
                </div>

                {smn?.alertas?.length > 0 ? (
                  <div className="space-y-1.5">
                    {smn.alertas.map((a, idx) => (
                      <div key={idx} className="bg-white rounded-lg p-2 border border-amber-200 text-xs">
                        <div className="font-bold text-amber-900">{a.titulo}</div>
                        {a.descripcion && <p className="text-[11px] text-slate-600 mt-0.5">{a.descripcion}</p>}
                      </div>
                    ))}
                  </div>
                ) : clima?.ok && (clima.hayTormenta || clima.lluviaProx24h >= 20) ? (
                  <p className="text-xs text-amber-950 font-medium">
                    Se prevén lluvias importantes ({clima.lluviaProx24h} mm en las próximas 24 h). Consultá los avisos oficiales vigentes en el{' '}
                    <a
                      href="https://www.smn.gob.ar/alertas"
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold underline"
                    >
                      SMN
                    </a>
                    .
                  </p>
                ) : (
                  <p className="text-xs text-slate-600">
                    Para verificar alertas amarillas, naranjas o a muy corto plazo en Pilcomayo, consultá directo el{' '}
                    <a
                      href="https://www.smn.gob.ar/alertas"
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-amber-800 underline"
                    >
                      sistema oficial del SMN
                    </a>
                    .
                  </p>
                )}
              </div>

              <div className="text-[10px] text-slate-400 text-center pt-1">
                Fuentes: Prefectura Naval • Open-Meteo • RainViewer • SMN
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
