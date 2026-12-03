import db from '#db';
import { logAction } from '#mod';
import { saveSettings } from '#settings';

export default {
  command: ['maxwarn', 'maxwarns'],
  category: 'avanzada',
  description: 'Límite de advertencias global: se aplica a todos los grupos.',
  usage: '>número<',
  isAdmin: true,
  run: async ctx => {
    const arg = String(ctx.args[0] || '').trim();

    if (!arg) {
      return ctx.reply(
        `⚙️ *Límite global de advertencias*\n` +
          `› Valor por defecto: *${ctx.settings.defaults.warnLimit}*\n` +
          `› Este grupo: *${db.group(ctx.group.jid).warnLimit}*\n\n` +
          `✎ Cambiar: *${ctx.usedPrefix}maxwarn 5* (se aplica a todos los grupos)`
      );
    }

    const limit = Number(arg);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return ctx.reply(`《✧》 Escribe un número entero entre *1* y *50*.\n✎ Ejemplo: *${ctx.usedPrefix}maxwarn 5*`);
    }

    saveSettings({ defaults: { ...ctx.settings.defaults, warnLimit: limit } });
    const groups = db.allGroups();
    for (const group of groups) group.warnLimit = limit;
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'settings',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `Límite global de advertencias: ${limit}`,
      at: Date.now()
    });

    return ctx.reply(`✅ Límite de advertencias: *${limit}* en todos los grupos (${groups.length}).`);
  }
};
