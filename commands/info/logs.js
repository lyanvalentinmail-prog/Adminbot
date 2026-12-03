import db from '#db';
import { digits, formatDate } from '#lib';
import { ACTION_NAMES } from '#mod';

const MAX_LOGS = 15;

export default {
  command: ['logs', 'registros'],
  category: 'info',
  description: 'Muestra los últimos registros de moderación del grupo.',
  usage: '',
  isAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const logs = data.logs.slice(-MAX_LOGS).reverse();

    if (!logs.length) return ctx.reply(`✅ No hay registros de moderación en *${ctx.group.name}*.`);

    const list = logs
      .map(entry => {
        const user = entry.user ? `+${digits(entry.user)}${entry.userName ? ` (${entry.userName})` : ''}` : '—';
        const by = entry.byName || (entry.by ? `+${digits(entry.by)}` : 'sistema');
        return `• *${ACTION_NAMES[entry.type] || entry.type}* — ${formatDate(entry.at)}\n  › Usuario: ${user} · Por: ${by}${entry.reason ? `\n  › Motivo: ${entry.reason}` : ''}`;
      })
      .join('\n');

    return ctx.reply(`📋 *Registros de ${ctx.group.name}* (${logs.length})\n\n${list}`);
  }
};
