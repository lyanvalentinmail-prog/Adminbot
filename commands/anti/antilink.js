import { hasLink, ownInviteCode, protect, setFeature } from '#mod';

export default {
  command: ['antilink', 'antienlaces'],
  category: 'anti',
  description: 'Elimina los enlaces que envían los miembros.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'anti', 'antilink', 'Anti-enlaces')
};

/** Borra los mensajes con enlaces (salvo el enlace del propio grupo). */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'antilink',
    kind: 'anti',
    detect: async (m, p) => {
      if (!m.text || !hasLink(m.text)) return null;
      if (/chat\.whatsapp\.com\//i.test(m.text)) {
        const code = await ownInviteCode(ctx.sock, p);
        if (code && m.text.includes(code)) return null;
      }
      return { reason: 'Enlace no permitido' };
    }
  });
}
