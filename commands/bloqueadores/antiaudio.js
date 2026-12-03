import { protect, setFeature } from '#mod';

export default {
  command: ['antiaudio'],
  category: 'bloqueadores',
  description: 'Bloquea los audios en el grupo.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'block', 'audio', 'Anti-audio')
};

/** Borra los audios (las notas de voz se controlan con .antivoice). */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'audio',
    kind: 'block',
    detect: m => (m.mediaType === 'audio' ? { reason: 'Audios no permitidos' } : null)
  });
}
