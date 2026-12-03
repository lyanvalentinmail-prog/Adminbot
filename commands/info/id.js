import { digits } from '#lib';

export default {
  command: ['id', 'jid'],
  category: 'info',
  description: 'Muestra el ID del chat, del usuario o de un miembro etiquetado.',
  usage: '>etiquetar/número<',
  run: async ctx => {
    const target = ctx.target();

    if (target) {
      const type = target.jid.endsWith('@lid') ? 'LID' : target.jid.endsWith('@g.us') ? 'Grupo' : 'Número';
      return ctx.reply(
        `🆔 *ID de usuario*\n` +
          `› Número: +${target.number}\n` +
          `› JID: ${target.jid}\n` +
          `› Tipo: ${type}\n` +
          `› En este grupo: ${target.inGroup ? 'sí' : 'no'}`
      );
    }

    const lines = ['🆔 *IDs*', `› Chat: ${ctx.chat}`, `› Tu JID: ${ctx.sender}`];
    if (ctx.senderAlt) lines.push(`› Tu número: +${digits(ctx.senderAlt)}`);
    if (ctx.group) lines.push(`› Grupo: ${ctx.group.jid} (${ctx.group.name})`);
    return ctx.reply(lines.join('\n'));
  }
};
