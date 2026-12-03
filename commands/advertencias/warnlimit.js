import db from '#db';
import { WARN_ACTION_NAMES } from '#settings';
import { logAction } from '#mod';

export default {
  command: ['warnlimit', 'limitewarns'],
  category: 'advertencias',
  description: 'Muestra o cambia el límite de advertencias del grupo.',
  usage: '>número<',
  isAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const arg = String(ctx.args[0] || '').trim();

    if (!arg) {
      return ctx.reply(
        `⚠️ *Límite de advertencias*\n` +
          `› Grupo: ${ctx.group.name}\n` +
          `› Límite actual: *${data.warnLimit}*\n` +
          `› Acción al llegar al límite: *${WARN_ACTION_NAMES[data.warnAction]}*\n\n` +
          `✎ Cambiar: *${ctx.usedPrefix}warnlimit 5*`
      );
    }

    const limit = Number(arg);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return ctx.reply(`《✧》 Escribe un número entero entre *1* y *50*.\n✎ Ejemplo: *${ctx.usedPrefix}warnlimit 5*`);
    }

    data.warnLimit = limit;
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'settings',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `Límite de advertencias: ${limit}`,
      at: Date.now()
    });

    return ctx.reply(`✅ Límite de advertencias de *${ctx.group.name}*: *${limit}*.`);
  }
};
