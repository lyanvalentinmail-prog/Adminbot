import db from '#db';
import { digits, formatDate, selfTarget } from '#lib';
import { ACTION_NAMES } from '#mod';

const MAX_LOGS = 15;

export default {
  command: ['modlogs', 'historial'],
  category: 'info',
  description: 'Muestra el historial de moderación de un miembro (o el tuyo).',
  usage: '>etiquetar/número<',
  isGroup: true,
  run: async ctx => {
    const requested = ctx.target();
    const target = requested || selfTarget(ctx);

    if (requested && !ctx.isOwner && !ctx.group.isSenderAdmin && !target.keys.some(key => ctx.senderKeys.includes(key))) {
      return ctx.reply('《✧》 Solo puedes ver tu propio historial o el de otros si eres administrador.');
    }

    const data = db.group(ctx.group.jid);
    const logs = data.logs.filter(entry => target.keys.includes(digits(entry.user))).slice(-MAX_LOGS).reverse();

    if (!logs.length) return ctx.reply(`✅ *+${target.number}* no tiene registros de moderación.`);

    const list = logs
      .map(entry => {
        const by = entry.byName || (entry.by ? `+${digits(entry.by)}` : 'sistema');
        return `• *${ACTION_NAMES[entry.type] || entry.type}* — ${formatDate(entry.at)}\n  › Por: ${by}${entry.reason ? ` · ${entry.reason}` : ''}`;
      })
      .join('\n');

    return ctx.reply(`📜 *Historial de +${target.number}* (${logs.length})\n\n${list}`);
  }
};
