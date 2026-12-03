import { countMentions, protect, setFeature } from '#mod';

const MAX_MENTIONS = 5;

export default {
  command: ['antitag', 'antietiquetas'],
  category: 'anti',
  description: 'Elimina los mensajes que etiquetan a muchas personas a la vez.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'anti', 'antitag', 'Anti-etiquetas')
};

/** Borra los mensajes con 5 o más etiquetas. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'antitag',
    kind: 'anti',
    detect: m => (countMentions(m) >= MAX_MENTIONS ? { reason: 'Demasiadas etiquetas en un mensaje' } : null)
  });
}
