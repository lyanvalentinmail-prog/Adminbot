import db from '#db';
import { announce, isProtectedTarget, mentionOf } from '#lib';
import { getWarns, logAction } from '#mod';

export default {
  command: ['unwarn', 'quitarwarn'],
  category: 'advertencias',
  description: 'Quita la última advertencia de un miembro.',
  usage: '>etiquetar/número<',
  isAdmin: true,
  run: async ctx => {
    const target = ctx.target();
    if (!target) {
      return ctx.reply(
        `《✧》 Debes etiquetar o escribir el número del usuario.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}unwarn @usuario*`
      );
    }

    const blocked = isProtectedTarget(ctx, target);
    if (blocked) return ctx.reply(`《✧》 ${blocked}`);

    const data = db.group(ctx.group.jid);
    const key = db.findKey(data.warns, target.keys);
    const list = key ? data.warns[key] : [];
    if (!list.length) return ctx.reply(`《✧》 ${mentionOf(target.jid)} no tiene advertencias.`, { mentions: [target.jid] });

    const removed = list.pop();
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'unwarn',
      user: target.key,
      userName: target.name,
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: removed?.reason || '',
      at: Date.now()
    });

    return announce(
      ctx,
      `✅ Se quitó una advertencia a ${mentionOf(target.jid)}.\n› Advertencias: *${list.length}/${data.warnLimit}*`,
      { mentions: [target.jid] }
    );
  }
};
