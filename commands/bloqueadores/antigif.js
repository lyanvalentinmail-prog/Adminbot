import { protect, setFeature } from '#mod';

export default {
  command: ['antigif'],
  category: 'bloqueadores',
  description: 'Bloquea los GIF en el grupo.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'block', 'gif', 'Anti-GIF')
};

/** Borra los videos enviados como GIF. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'gif',
    kind: 'block',
    detect: m => (m.mediaType === 'gif' ? { reason: 'GIF no permitidos' } : null)
  });
}
