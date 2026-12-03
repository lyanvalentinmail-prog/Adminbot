import { protect, setFeature, spamHit } from '#mod';

export default {
  command: ['antispam'],
  category: 'anti',
  description: 'Detecta mensajes repetidos o enviados demasiado rápido y silencia al autor.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'anti', 'antispam', 'Anti-spam')
};

/** Mensajes repetidos o demasiados mensajes en 15 segundos. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'antispam',
    kind: 'anti',
    detect: (m, p) => spamHit(m, p)
  });
}
