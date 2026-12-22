import { useState } from 'react';

const PAYPAL_USER = '@gabiroa94';
const PAYPAL_URL = 'https://paypal.me/gabiroa94';
const PAYPAL_EMAIL = 'gabijerecel@gmail.com';

const REDES_USDT = {
  trc20: {
    id: 'trc20',
    boton: 'USDT TRC20',
    nombre: 'TRON (TRC20)',
    direccion: 'TFUnMFydegPd1Qs5V1e2x2n8P9U72o45gs',
    badgeClass: 'bg-red-100 text-red-800 border-red-200',
  },
  polygon: {
    id: 'polygon',
    boton: 'USDT Polygon',
    nombre: 'Polygon',
    direccion: '0x4870E6396Da9139236374ec6Cd5FD5e4316c4B46',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
  },
};

export default function DonarExterior() {
  const [metodo, setMetodo] = useState('paypal');
  const [copiado, setCopiado] = useState(false);

  const esPaypal = metodo === 'paypal';
  const red = REDES_USDT[metodo];

  const cambiarMetodo = (nuevo) => {
    setMetodo(nuevo);
    setCopiado(false);
  };

  const copiarTexto = async (texto) => {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = texto;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  };

  return (
    <div className="border-t pt-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-700">
          Opción 3: 🌍 Desde el exterior
        </p>
        <span
          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border shrink-0 ${
            esPaypal
              ? 'bg-blue-100 text-blue-800 border-blue-200'
              : red.badgeClass
          }`}
        >
          {esPaypal ? 'PayPal' : red.nombre}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => cambiarMetodo('paypal')}
          className={`text-[11px] font-bold py-1.5 px-2 rounded-lg border transition ${
            esPaypal
              ? 'bg-[#0070ba] text-white border-[#0070ba]'
              : 'bg-white text-slate-600 border-slate-200'
          }`}
        >
          PayPal
        </button>

        {Object.values(REDES_USDT).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => cambiarMetodo(item.id)}
            className={`text-[11px] font-bold py-1.5 px-2 rounded-lg border transition ${
              metodo === item.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {item.boton}
          </button>
        ))}
      </div>

      {esPaypal ? (
        <div className="space-y-2">
          <a
            href={PAYPAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full bg-[#0070ba] active:bg-[#005ea6] text-white font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm"
          >
            <span>💙 Donar con PayPal ({PAYPAL_USER})</span>
          </a>

          <div className="bg-slate-100 rounded-xl p-2.5 flex items-center justify-between gap-2">
            <div className="text-xs select-text min-w-0">
              <p className="font-mono font-bold text-[11px] text-slate-900 truncate">
                {PAYPAL_EMAIL}
              </p>
              <p className="text-[10px] text-slate-500">
                Gabriel Roa • {PAYPAL_USER}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copiarTexto(PAYPAL_EMAIL)}
              className="bg-slate-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg shrink-0"
            >
              {copiado ? '¡Copiado!' : 'Copiar'}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-slate-100 rounded-xl p-3 flex items-center justify-between gap-2">
          <div className="text-xs select-text min-w-0">
            <p className="font-mono font-bold text-[11px] text-slate-900 break-all leading-snug">
              {red.direccion}
            </p>
            <p className="text-[10px] text-amber-800 font-semibold mt-1">
              ⚠️ Enviar únicamente USDT por red {red.nombre} (desde cualquier billetera cripto)
            </p>
          </div>
          <button
            type="button"
            onClick={() => copiarTexto(red.direccion)}
            className="bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0"
          >
            {copiado ? '¡Copiado!' : 'Copiar'}
          </button>
        </div>
      )}
    </div>
  );
}
