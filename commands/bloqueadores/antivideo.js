import { protect, setFeature } from '#mod';

export default {
  command: ['antivideo'],
  category: 'bloqueadores',
  description: 'Bloquea los videos en el grupo.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'block', 'video', 'Anti-video')
};

/** Borra los videos (los GIF se controlan con .antigif). */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'video',
    kind: 'block',
    detect: m => (m.mediaType === 'video' ? { reason: 'Videos no permitidos' } : null)
  });
}
