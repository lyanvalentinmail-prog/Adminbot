import { protect, setFeature } from '#mod';

export default {
  command: ['antifoto', 'antiimagen'],
  category: 'bloqueadores',
  description: 'Bloquea las fotos en el grupo.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'block', 'photo', 'Anti-foto')
};

/** Borra las imágenes. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'photo',
    kind: 'block',
    detect: m => (m.mediaType === 'photo' ? { reason: 'Fotos no permitidas' } : null)
  });
}
