import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const expectedPin = process.env.ADMIN_PIN;
  if (!expectedPin) {
    return res.status(500).json({ error: 'Falta configurar ADMIN_PIN en Vercel' });
  }

  const { pin, action, monto, donante, puntoId } = req.body || {};
  if (String(pin || '') !== String(expectedPin)) {
    return res.status(401).json({ error: 'PIN incorrecto' });
  }

  const supabase = createClient(
    process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  try {
    if (action === 'verificar') {
      return res.status(200).json({ ok: true });
    }

    if (action === 'sumar_alias') {
      const num = Number(monto);
      if (!num || num <= 0) return res.status(400).json({ error: 'Monto inválido' });
      const { error } = await supabase.from('donaciones').insert({
        monto: num,
        origen: 'alias',
        donante: (donante || 'Transferencia Alias').trim(),
      });
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === 'resolver_punto') {
      if (!puntoId) return res.status(400).json({ error: 'Falta puntoId' });
      const { error } = await supabase
        .from('puntos_ayuda')
        .update({ estado: 'resuelto' })
        .eq('id', puntoId);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Acción no válida' });
  } catch (err) {
    return res.status(500).json({ error: 'Error al guardar en base de datos' });
  }
}
