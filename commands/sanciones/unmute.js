import db from '#db';
import { announce, formatDate } from '#lib';
import { doUnmute, logAction } from '#mod';

export default {
  command: ['unmute', 'dessilenciar'],
  category: 'sanciones',
  description: 'Quita el silencio de un miembro.',
  usage: '>etiquetar/número<',
  isAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const target = ctx.target();

    if (!target) {
      const mutes = Object.entries(data.mutes);
      if (!mutes.length) return ctx.reply(`✅ No hay nadie silenciado en *${ctx.group.name}*.`);
      const list = mutes
        .map(([key, mute], index) => {
          const until = mute.until ? ` · hasta ${formatDate(mute.until)}` : ' · permanente';
          return `${index + 1}. +${key}${mute.reason ? ` — ${mute.reason}` : ''}${until}`;
        })
        .join('\n');
      return ctx.reply(`🔇 *Silenciados en ${ctx.group.name}* (${mutes.length})\n\n${list}`);
    }

    if (!doUnmute(ctx.groupRef, target)) {
      return ctx.reply(`《✧》 *+${target.number}* no está silenciado.`);
    }

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'unmute',
      user: target.key,
      userName: target.name,
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: '',
      at: Date.now()
    });

    return announce(ctx, `🔊 Se quitó el silencio de *+${target.number}*.`, {});
  }
};
