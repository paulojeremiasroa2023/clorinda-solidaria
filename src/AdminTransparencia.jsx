import { useState } from 'react';

const ORIGENES = ['alias', 'paypal', 'usdt', 'efectivo', 'mercadopago'];

export function AdminDonacionesPanel({
  donaciones,
  adminCargando,
  llamarAdmin,
  eliminarDonacionAdmin,
  formatearFechaHora,
}) {
  const [monto, setMonto] = useState('');
  const [donante, setDonante] = useState('');
  const [origen, setOrigen] = useState('alias');

  const [editId, setEditId] = useState(null);
  const [editMonto, setEditMonto] = useState('');
  const [editDonante, setEditDonante] = useState('');
  const [editOrigen, setEditOrigen] = useState('alias');

  const agregarDonacion = async (e) => {
    e.preventDefault();
    const ok = await llamarAdmin({
      action: 'sumar_alias',
      monto: Number(monto),
      donante,
      origen,
    });
    if (ok) {
      setMonto('');
      setDonante('');
      setOrigen('alias');
      alert('¡Donación sumada al contador!');
    }
  };

  const iniciarEdicion = (d) => {
    setEditId(d.id);
    setEditMonto(String(d.monto ?? ''));
    setEditDonante(d.donante || '');
    setEditOrigen(d.origen || 'alias');
  };

  const guardarEdicion = async (e) => {
    e.preventDefault();
    const ok = await llamarAdmin({
      action: 'editar_donacion',
      donacionId: editId,
      monto: Number(editMonto),
      donante: editDonante,
      origen: editOrigen,
    });
    if (ok) {
      setEditId(null);
      alert('¡Donación actualizada!');
    }
  };

  return (
    <div className="space-y-3">
      <form
        onSubmit={agregarDonacion}
        className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2"
      >
        <p className="text-xs font-bold text-emerald-900">
          💰 Sumar donación (Alias / PayPal / USDT)
        </p>
        <input
          type="number"
          required
          placeholder="Monto recibido ($)"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
          className="w-full border rounded-lg p-2 text-sm bg-white select-text"
        />
        <input
          placeholder="Nombre del donante (opcional)"
          value={donante}
          onChange={(e) => setDonante(e.target.value)}
          className="w-full border rounded-lg p-2 text-sm bg-white select-text"
        />
        <select
          value={origen}
          onChange={(e) => setOrigen(e.target.value)}
          className="w-full border rounded-lg p-2 text-sm bg-white"
        >
          <option value="alias">Alias / Transferencia</option>
          <option value="paypal">PayPal</option>
          <option value="usdt">USDT (Cripto)</option>
          <option value="efectivo">Efectivo</option>
        </select>
        <button
          type="submit"
          disabled={adminCargando}
          className="w-full bg-emerald-600 text-white font-bold py-2 rounded-lg text-xs"
        >
          + Sumar al contador público
        </button>
      </form>

      <div className="space-y-1.5">
        <p className="text-xs font-bold text-slate-700">
          Últimas donaciones (podés editar o borrar)
        </p>
        {donaciones.slice(0, 30).map((d) =>
          editId === d.id ? (
            <form
              key={d.id}
              onSubmit={guardarEdicion}
              className="border-2 border-amber-400 bg-amber-50 rounded-xl p-2.5 space-y-2"
            >
              <p className="text-[11px] font-bold text-amber-900">✏️ Editando donación</p>
              <input
                type="number"
                required
                placeholder="Monto ($)"
                value={editMonto}
                onChange={(e) => setEditMonto(e.target.value)}
                className="w-full border rounded-lg p-1.5 text-sm bg-white select-text"
              />
              <input
                placeholder="Donante"
                value={editDonante}
                onChange={(e) => setEditDonante(e.target.value)}
                className="w-full border rounded-lg p-1.5 text-sm bg-white select-text"
              />
              <select
                value={ORIGENES.includes(editOrigen) ? editOrigen : 'alias'}
                onChange={(e) => setEditOrigen(e.target.value)}
                className="w-full border rounded-lg p-1.5 text-xs bg-white"
              >
                <option value="alias">alias</option>
                <option value="mercadopago">mercadopago</option>
                <option value="paypal">paypal</option>
                <option value="usdt">usdt</option>
                <option value="efectivo">efectivo</option>
              </select>
              <div className="flex gap-1.5">
                <button
                  type="submit"
                  disabled={adminCargando}
                  className="flex-1 bg-slate-900 text-white text-xs font-bold py-1.5 rounded-lg"
                >
                  Guardar cambios
                </button>
                <button
                  type="button"
                  onClick={() => setEditId(null)}
                  className="px-3 bg-white border border-slate-300 text-slate-700 text-xs font-bold py-1.5 rounded-lg"
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <div
              key={d.id}
              className="border rounded-xl px-2.5 py-2 flex justify-between items-center gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">
                  ${Number(d.monto).toLocaleString('es-AR')} • {d.donante || 'Anónimo'}
                </p>
                <p className="text-[10px] text-slate-400">
                  {d.origen} {d.created_at ? `• ${formatearFechaHora(d.created_at)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => iniciarEdicion(d)}
                  disabled={adminCargando}
                  className="text-sky-700 text-xs font-bold px-2 py-1 rounded border border-sky-200 bg-sky-50"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => eliminarDonacionAdmin(d.id)}
                  disabled={adminCargando}
                  className="text-red-600 text-xs font-bold px-2 py-1 rounded border border-red-200"
                >
                  Borrar
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}

export function AdminRendicionesPanel({
  rendiciones,
  adminCargando,
  llamarAdmin,
  subirFotoServidor,
  pinInput,
  eliminarRendicionAdmin,
}) {
  const [titulo, setTitulo] = useState('');
  const [detalle, setDetalle] = useState('');
  const [monto, setMonto] = useState('');
  const [url, setUrl] = useState('');
  const [fotoFile, setFotoFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [subiendo, setSubiendo] = useState(false);

  const [editId, setEditId] = useState(null);
  const [editTitulo, setEditTitulo] = useState('');
  const [editDetalle, setEditDetalle] = useState('');
  const [editMonto, setEditMonto] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editFotoFile, setEditFotoFile] = useState(null);

  const ocupado = adminCargando || subiendo;

  const crearRendicion = async (e) => {
    e.preventDefault();
    let urlFinal = url.trim();
    if (fotoFile) {
      try {
        setSubiendo(true);
        urlFinal = await subirFotoServidor(fotoFile, 'rendiciones', pinInput);
      } catch (err) {
        alert(err.message || 'No se pudo subir la foto del comprobante.');
        return;
      } finally {
        setSubiendo(false);
      }
    }

    const ok = await llamarAdmin({
      action: 'agregar_rendicion',
      titulo,
      detalle,
      monto: Number(monto) || 0,
      comprobante_url: urlFinal,
    });

    if (ok) {
      setTitulo('');
      setDetalle('');
      setMonto('');
      setUrl('');
      setFotoFile(null);
      setFileKey((k) => k + 1);
      alert('¡Rendición publicada en Transparencia!');
    }
  };

  const iniciarEdicion = (r) => {
    setEditId(r.id);
    setEditTitulo(r.titulo || '');
    setEditDetalle(r.detalle || '');
    setEditMonto(r.monto != null ? String(r.monto) : '');
    setEditUrl(r.comprobante_url || '');
    setEditFotoFile(null);
  };

  const guardarEdicion = async (e) => {
    e.preventDefault();
    let urlFinal = editUrl.trim();
    if (editFotoFile) {
      try {
        setSubiendo(true);
        urlFinal = await subirFotoServidor(editFotoFile, 'rendiciones', pinInput);
      } catch (err) {
        alert(err.message || 'No se pudo subir la nueva foto del comprobante.');
        return;
      } finally {
        setSubiendo(false);
      }
    }

    const ok = await llamarAdmin({
      action: 'editar_rendicion',
      rendicionId: editId,
      titulo: editTitulo,
      detalle: editDetalle,
      monto: Number(editMonto) || 0,
      comprobante_url: urlFinal || null,
    });

    if (ok) {
      setEditId(null);
      setEditFotoFile(null);
      alert('¡Rendición actualizada en Transparencia!');
    }
  };

  return (
    <div className="space-y-3">
      <form
        onSubmit={crearRendicion}
        className="bg-sky-50 border border-sky-200 rounded-xl p-3 space-y-2"
      >
        <p className="text-xs font-bold text-sky-900">📦 Publicar compra o entrega</p>
        <input
          required
          placeholder="Título (ej: 50 bidones de agua y lavandina)"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          className="w-full border rounded-lg p-2 text-sm bg-white select-text"
        />
        <textarea
          required
          rows={2}
          placeholder="Detalle (ej: Entregados en Barrio Porteño Norte)"
          value={detalle}
          onChange={(e) => setDetalle(e.target.value)}
          className="w-full border rounded-lg p-2 text-sm bg-white select-text"
        />
        <input
          type="number"
          placeholder="Monto invertido ($) (opcional)"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
          className="w-full border rounded-lg p-2 text-sm bg-white select-text"
        />
        <div className="bg-white border rounded-lg p-2 space-y-1">
          <label className="text-[11px] font-bold text-slate-700 block">
            📷 Subir foto del ticket o entrega desde tu celular
          </label>
          <input
            key={fileKey}
            type="file"
            accept="image/*"
            onChange={(e) => setFotoFile(e.target.files?.[0] || null)}
            className="w-full text-xs text-slate-600"
          />
        </div>
        <input
          type="url"
          placeholder="O pegá un link externo (opcional si subís foto)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className="w-full border rounded-lg p-2 text-sm bg-white select-text"
        />
        <button
          type="submit"
          disabled={ocupado}
          className="w-full bg-sky-600 text-white font-bold py-2 rounded-lg text-xs"
        >
          {ocupado ? 'Subiendo...' : '+ Publicar en Transparencia'}
        </button>
      </form>

      <div className="space-y-2">
        {rendiciones.map((r) =>
          editId === r.id ? (
            <form
              key={r.id}
              onSubmit={guardarEdicion}
              className="border-2 border-amber-400 bg-amber-50 rounded-xl p-3 space-y-2"
            >
              <p className="text-xs font-bold text-amber-900">✏️ Editando rendición</p>
              <input
                required
                placeholder="Título"
                value={editTitulo}
                onChange={(e) => setEditTitulo(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm bg-white select-text"
              />
              <textarea
                required
                rows={3}
                placeholder="Detalle"
                value={editDetalle}
                onChange={(e) => setEditDetalle(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm bg-white select-text"
              />
              <input
                type="number"
                placeholder="Monto ($)"
                value={editMonto}
                onChange={(e) => setEditMonto(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm bg-white select-text"
              />

              {editUrl && !editFotoFile && (
                <div className="bg-white border rounded-lg p-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Comprobante actual
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditUrl('')}
                      className="text-[11px] font-bold text-red-600 underline"
                    >
                      Quitar foto
                    </button>
                  </div>
                  {/\.(jpg|jpeg|png|webp)(\?|$)/i.test(editUrl) && (
                    <img
                      src={editUrl}
                      alt="Comprobante"
                      className="w-full max-h-32 object-cover rounded-lg border"
                    />
                  )}
                </div>
              )}

              <div className="bg-white border rounded-lg p-2 space-y-1">
                <label className="text-[11px] font-bold text-slate-700 block">
                  📷 Reemplazar o subir foto desde tu celular
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setEditFotoFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600"
                />
              </div>

              <input
                type="url"
                placeholder="O link del comprobante (opcional)"
                value={editUrl}
                onChange={(e) => setEditUrl(e.target.value)}
                className="w-full border rounded-lg p-2 text-xs bg-white select-text"
              />

              <div className="flex gap-1.5">
                <button
                  type="submit"
                  disabled={ocupado}
                  className="flex-1 bg-slate-900 text-white font-bold py-2 rounded-lg text-xs"
                >
                  {ocupado ? 'Guardando...' : 'Guardar cambios'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditId(null)}
                  className="px-3 bg-white border border-slate-300 text-slate-700 font-bold py-2 rounded-lg text-xs"
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <div
              key={r.id}
              className="border rounded-xl px-2.5 py-2 flex justify-between items-center gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{r.titulo}</p>
                <p className="text-[10px] text-slate-500 truncate">
                  ${Number(r.monto || 0).toLocaleString('es-AR')} • {r.detalle}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => iniciarEdicion(r)}
                  disabled={ocupado}
                  className="text-sky-700 text-xs font-bold px-2 py-1 rounded border border-sky-200 bg-sky-50"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => eliminarRendicionAdmin(r.id)}
                  disabled={ocupado}
                  className="text-red-600 text-xs font-bold px-2 py-1 rounded border border-red-200"
                >
                  Borrar
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
