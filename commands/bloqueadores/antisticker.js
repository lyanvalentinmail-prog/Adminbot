import { protect, setFeature } from '#mod';

export default {
  command: ['antisticker'],
  category: 'bloqueadores',
  description: 'Bloquea todos los stickers en el grupo.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'block', 'sticker', 'Anti-sticker')
};

/** Borra cualquier sticker. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'sticker',
    kind: 'block',
    detect: m => (m.mediaType === 'sticker' ? { reason: 'Stickers no permitidos' } : null)
  });
}
