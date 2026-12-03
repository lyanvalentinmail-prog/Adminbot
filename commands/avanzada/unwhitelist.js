import db from '#db';
import { announce, mentionOf } from '#lib';
import { logAction } from '#mod';

export default {
  command: ['unwhitelist', 'quitarwhitelist'],
  category: 'avanzada',
  description: 'Quita a un usuario de la whitelist.',
  usage: '>etiquetar/número<',
  isAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const target = ctx.target();

    if (!target) {
      const entries = Object.entries(data.whitelist);
      if (!entries.length) return ctx.reply(`✅ La whitelist de *${ctx.group.name}* está vacía.`);
      const list = entries.map(([key, info], index) => `${index + 1}. +${key}${info.name ? ` (${info.name})` : ''}`).join('\n');
      return ctx.reply(`📋 *Whitelist de ${ctx.group.name}* (${entries.length})\n\n${list}`);
    }

    const key = db.findKey(data.whitelist, target.keys);
    if (!key) return ctx.reply(`《✧》 *+${target.number}* no está en la whitelist.`);

    delete data.whitelist[key];
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'unwhitelist',
      user: target.key,
      userName: target.name,
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: '',
      at: Date.now()
    });

    return announce(ctx, `✅ ${mentionOf(target.jid)} salió de la whitelist de *${ctx.group.name}*.`, {
      mentions: [target.jid]
    });
  }
};
