import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const { imageBase64, folder, pin } = req.body || {};
  const carpeta = folder === 'rendiciones' ? 'rendiciones' : 'puntos';

  if (carpeta === 'rendiciones') {
    if (!process.env.ADMIN_PIN || String(pin || '') !== String(process.env.ADMIN_PIN)) {
      return res.status(401).json({ error: 'PIN incorrecto' });
    }
  }

  if (typeof imageBase64 !== 'string') {
    return res.status(400).json({ error: 'Falta la imagen' });
  }

  const match = imageBase64.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/);
  if (!match) {
    return res.status(400).json({ error: 'Formato de imagen inválido' });
  }

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const contentType = `image/${match[1] === 'jpg' ? 'jpeg' : match[1]}`;
  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.length > 2 * 1024 * 1024) {
    return res.status(400).json({ error: 'La imagen es demasiado pesada (máx 2MB)' });
  }

  const supabase = createClient(
    process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  const filePath = `${carpeta}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

  try {
    let { error } = await supabase.storage
      .from('fotos')
      .upload(filePath, buffer, { contentType, upsert: false });

    if (error && /not found|bucket/i.test(error.message || '')) {
      await supabase.storage.createBucket('fotos', { public: true });
      const retry = await supabase.storage
        .from('fotos')
        .upload(filePath, buffer, { contentType, upsert: false });
      error = retry.error;
    }

    if (error) throw error;

    const { data } = supabase.storage.from('fotos').getPublicUrl(filePath);
    return res.status(200).json({ ok: true, url: data.publicUrl });
  } catch (err) {
    return res.status(500).json({ error: 'No se pudo subir la foto' });
  }
}
