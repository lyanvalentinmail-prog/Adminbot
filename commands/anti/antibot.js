import { looksLikeBot, protect, setFeature } from '#mod';

export default {
  command: ['antibot'],
  category: 'anti',
  description: 'Expulsa a los bots que envían mensajes al grupo.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'anti', 'antibot', 'Anti-bots')
};

/** Borra el mensaje y expulsa al bot. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'antibot',
    kind: 'anti',
    detect: m => (looksLikeBot(m) ? { reason: 'Bot detectado', kick: true } : null)
  });
}
