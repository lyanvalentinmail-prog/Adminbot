import { mentionOf } from '#lib';

const CHUNK = 400;

export default {
  command: ['tagall', 'todos', 'invocar'],
  category: 'grupo',
  description: 'Menciona a todos los miembros del grupo.',
  usage: '[mensaje]',
  isAdmin: true,
  run: async ctx => {
    const members = Array.from(new Set(ctx.group.participants.map(participant => participant.id).filter(Boolean)));
    if (!members.length) return ctx.reply('《✧》 No hay miembros para mencionar.');

    const message = ctx.text.trim() || '📢 Atención a todos';
    const header = `📢 *${ctx.group.name}*\n› De: ${ctx.senderName || `+${ctx.actor.key}`}\n\n${message}`;

    for (let i = 0; i < members.length; i += CHUNK) {
      const chunk = members.slice(i, i + CHUNK);
      const text = i === 0 ? `${header}\n\n${chunk.map(mentionOf).join(' ')}` : chunk.map(mentionOf).join(' ');
      await ctx.sock.sendMessage(ctx.group.jid, { text, mentions: chunk });
    }

    if (ctx.group.remote) {
      return ctx.reply(`✅ Se mencionaron *${members.length}* miembros en *${ctx.group.name}*.`);
    }
    return null;
  }
};
