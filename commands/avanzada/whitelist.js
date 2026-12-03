import db from '#db';
import { announce, isBotUser, mentionOf } from '#lib';
import { logAction } from '#mod';

export default {
  command: ['whitelist', 'listaBlanca'],
  category: 'avanzada',
  description: 'Añade a un usuario a la whitelist: las protecciones no lo tocarán.',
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

    if (isBotUser(ctx.sock, target.keys)) return ctx.reply('《✧》 El bot no necesita estar en la whitelist.');
    if (data.whitelist[target.key]) return ctx.reply(`《✧》 *+${target.number}* ya está en la whitelist.`);

    data.whitelist[target.key] = { name: target.name, by: ctx.actor.key, at: Date.now() };
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'whitelist',
      user: target.key,
      userName: target.name,
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: '',
      at: Date.now()
    });

    return announce(
      ctx,
      `✅ ${mentionOf(target.jid)} está en la whitelist de *${ctx.group.name}*.\n› Las protecciones automáticas no lo tocarán.`,
      { mentions: [target.jid] }
    );
  }
};
