import { protect, setFeature } from '#mod';
import { hasBlockedWord } from '../../lib/words.ts';

export default {
  command: ['antipalabra'],
  category: 'anti',
  description: 'Borra mensajes que contienen palabras prohibidas del grupo.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'anti', 'antipalabra', 'Anti-palabras')
};

export async function before(ctx) {
  return protect(ctx, {
    feature: 'antipalabra',
    kind: 'anti',
    detect: (m, p) => hasBlockedWord(m.text, p.group.blockedWords)
      ? { reason: 'Palabra no permitida' }
      : null
  });
}
