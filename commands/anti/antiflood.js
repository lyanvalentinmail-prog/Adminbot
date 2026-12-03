import { floodHit, protect, setFeature } from '#mod';

export default {
  command: ['antiflood'],
  category: 'anti',
  description: 'Detecta ráfagas de mensajes en pocos segundos y silencia al autor.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'anti', 'antiflood', 'Anti-flood')
};

/** Más mensajes de la cuenta en 5 segundos. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'antiflood',
    kind: 'anti',
    detect: (m, p) => floodHit(m, p)
  });
}
