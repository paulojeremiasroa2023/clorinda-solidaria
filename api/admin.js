import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const expectedPin = process.env.ADMIN_PIN;
  if (!expectedPin) {
    return res.status(500).json({ error: 'Falta configurar ADMIN_PIN en Vercel' });
  }

  const {
    pin,
    action,
    monto,
    donante,
    origen,
    puntoId,
    donacionId,
    rendicionId,
    titulo,
    detalle,
    comprobante_url,
    valor,
  } = req.body || {};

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

    if (action === 'guardar_aviso') {
      const texto = String(valor || '').trim();
      const { error } = await supabase.from('configuracion').upsert(
        { clave: 'aviso_urgente', valor: texto, updated_at: new Date().toISOString() },
        { onConflict: 'clave' }
      );
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === 'guardar_rio') {
      const payload = typeof valor === 'string' ? valor : JSON.stringify(valor || {});
      const { error } = await supabase.from('configuracion').upsert(
        { clave: 'rio_pilcomayo', valor: payload, updated_at: new Date().toISOString() },
        { onConflict: 'clave' }
      );
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === 'sumar_alias') {
      const num = Number(monto);
      if (!num || num <= 0) return res.status(400).json({ error: 'Monto inválido' });
      const medio = origen ? String(origen).trim() : 'alias';
      const { error } = await supabase.from('donaciones').insert({
        monto: num,
        origen: medio,
        donante: (donante || 'Transferencia Alias').trim(),
      });
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === 'editar_donacion') {
      if (!donacionId) return res.status(400).json({ error: 'Falta donacionId' });
      const num = Number(monto);
      if (!num || num <= 0) return res.status(400).json({ error: 'Monto inválido' });
      const updateData = {
        monto: num,
        donante: String(donante || 'Anónimo').trim(),
      };
      if (origen) updateData.origen = String(origen).trim();
      const { error } = await supabase
        .from('donaciones')
        .update(updateData)
        .eq('id', donacionId);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === 'eliminar_donacion') {
      if (!donacionId) return res.status(400).json({ error: 'Falta donacionId' });
      const { error } = await supabase.from('donaciones').delete().eq('id', donacionId);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === 'agregar_rendicion') {
      const num = Number(monto) || 0;
      if (!titulo || !detalle) {
        return res.status(400).json({ error: 'Completá título y detalle de la rendición' });
      }
      const { error } = await supabase.from('rendiciones').insert({
        titulo: String(titulo).trim(),
        detalle: String(detalle).trim(),
        monto: num,
        comprobante_url: comprobante_url ? String(comprobante_url).trim() : null,
      });
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === 'editar_rendicion') {
      if (!rendicionId) return res.status(400).json({ error: 'Falta rendicionId' });
      const num = Number(monto) || 0;
      if (!titulo || !detalle) {
        return res.status(400).json({ error: 'Completá título y detalle de la rendición' });
      }
      const { error } = await supabase
        .from('rendiciones')
        .update({
          titulo: String(titulo).trim(),
          detalle: String(detalle).trim(),
          monto: num,
          comprobante_url: comprobante_url ? String(comprobante_url).trim() : null,
        })
        .eq('id', rendicionId);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === 'eliminar_rendicion') {
      if (!rendicionId) return res.status(400).json({ error: 'Falta rendicionId' });
      const { error } = await supabase.from('rendiciones').delete().eq('id', rendicionId);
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
