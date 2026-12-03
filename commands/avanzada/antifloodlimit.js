import db from '#db';
import { logAction } from '#mod';

export default {
  command: ['antifloodlimit', 'limiteflood'],
  category: 'avanzada',
  description: 'Máximo de mensajes en 5 segundos antes de considerar flood.',
  usage: '>número<',
  isAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const arg = String(ctx.args[0] || '').trim();

    if (!arg) {
      return ctx.reply(
        `🌊 *Límite anti-flood*\n` +
          `› Grupo: ${ctx.group.name}\n` +
          `› Actual: *${data.antifloodLimit}* mensajes en 5 s\n\n` +
          `✎ Cambiar: *${ctx.usedPrefix}antifloodlimit 10*`
      );
    }

    const limit = Number(arg);
    if (!Number.isInteger(limit) || limit < 2 || limit > 50) {
      return ctx.reply(`《✧》 Escribe un número entero entre *2* y *50*.`);
    }

    data.antifloodLimit = limit;
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'settings',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `Límite anti-flood: ${limit}`,
      at: Date.now()
    });

    return ctx.reply(`✅ Límite anti-flood de *${ctx.group.name}*: *${limit}* mensajes en 5 s.`);
  }
};
