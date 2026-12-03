import db from '#db';
import { announce, isProtectedTarget, mentionOf } from '#lib';
import { getWarns, logAction } from '#mod';

export default {
  command: ['clearwarns', 'limpiarwarns'],
  category: 'advertencias',
  description: 'Borra todas las advertencias de un miembro.',
  usage: '>etiquetar/número<',
  isAdmin: true,
  run: async ctx => {
    const target = ctx.target();
    if (!target) {
      return ctx.reply(
        `《✧》 Debes etiquetar o escribir el número del usuario.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}clearwarns @usuario*`
      );
    }

    const blocked = isProtectedTarget(ctx, target);
    if (blocked) return ctx.reply(`《✧》 ${blocked}`);

    const data = db.group(ctx.group.jid);
    const total = getWarns(ctx.group.jid, target.keys).length;
    if (!total) return ctx.reply(`《✧》 ${mentionOf(target.jid)} no tiene advertencias.`, { mentions: [target.jid] });

    for (const key of target.keys) delete data.warns[key];
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'clearwarns',
      user: target.key,
      userName: target.name,
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `${total} advertencia(s) borrada(s)`,
      at: Date.now()
    });

    return announce(ctx, `✅ Se borraron las *${total}* advertencias de ${mentionOf(target.jid)}.`, {
      mentions: [target.jid]
    });
  }
};
