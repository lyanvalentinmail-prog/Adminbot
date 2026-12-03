import db from '#db';
import { announce, formatDate } from '#lib';
import { doUnban, logAction } from '#mod';

export default {
  command: ['unban', 'desbanear'],
  category: 'sanciones',
  description: 'Quita el baneo de un usuario.',
  usage: '>etiquetar/número<',
  isAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const target = ctx.target();

    if (!target) {
      const bans = Object.entries(data.bans);
      if (!bans.length) return ctx.reply(`✅ No hay nadie baneado en *${ctx.group.name}*.`);
      const list = bans
        .map(([key, ban], index) => {
          const until = ban.until ? ` · hasta ${formatDate(ban.until)}` : ' · permanente';
          return `${index + 1}. +${key}${ban.reason ? ` — ${ban.reason}` : ''}${until}`;
        })
        .join('\n');
      return ctx.reply(`🚫 *Baneados en ${ctx.group.name}* (${bans.length})\n\n${list}`);
    }

    if (!doUnban(ctx.sock, ctx.groupRef, target, ctx.actor)) {
      return ctx.reply(`《✧》 *+${target.number}* no está baneado.`);
    }

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'unban',
      user: target.key,
      userName: target.name,
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: '',
      at: Date.now()
    });

    return announce(ctx, `✅ Se quitó el baneo de *+${target.number}*.`, {});
  }
};
