import { protect, setFeature } from '#mod';

export default {
  command: ['antivoice', 'antinota'],
  category: 'bloqueadores',
  description: 'Bloquea las notas de voz en el grupo.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'block', 'voice', 'Anti-nota de voz')
};

/** Borra las notas de voz. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'voice',
    kind: 'block',
    detect: m => (m.mediaType === 'voice' ? { reason: 'Notas de voz no permitidas' } : null)
  });
}
