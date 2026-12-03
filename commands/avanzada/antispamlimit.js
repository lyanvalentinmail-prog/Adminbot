import db from '#db';
import { logAction } from '#mod';

export default {
  command: ['antispamlimit', 'limitespam'],
  category: 'avanzada',
  description: 'Máximo de mensajes en 15 segundos antes de considerar spam.',
  usage: '>número<',
  isAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const arg = String(ctx.args[0] || '').trim();

    if (!arg) {
      return ctx.reply(
        `🛡️ *Límite anti-spam*\n` +
          `› Grupo: ${ctx.group.name}\n` +
          `› Actual: *${data.antispamLimit}* mensajes en 15 s\n\n` +
          `✎ Cambiar: *${ctx.usedPrefix}antispamlimit 8*`
      );
    }

    const limit = Number(arg);
    if (!Number.isInteger(limit) || limit < 2 || limit > 50) {
      return ctx.reply(`《✧》 Escribe un número entero entre *2* y *50*.`);
    }

    data.antispamLimit = limit;
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'settings',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `Límite anti-spam: ${limit}`,
      at: Date.now()
    });

    return ctx.reply(`✅ Límite anti-spam de *${ctx.group.name}*: *${limit}* mensajes en 15 s.`);
  }
};
