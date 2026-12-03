import db from '#db';
import { announce, formatDuration, parseDuration } from '#lib';
import { logAction } from '#mod';

const MAX_TIME = 7 * 24 * 60 * 60_000;

export default {
  command: ['time', 'temporizador'],
  category: 'grupo',
  description: 'Cierra el grupo durante un tiempo y lo vuelve a abrir al terminar.',
  usage: '>número< (minutos, o 30s / 2h / 1d)',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const arg = String(ctx.args[0] || '').trim().toLowerCase();

    if (!arg) {
      if (data.closeUntil > Date.now()) {
        return ctx.reply(
          `⏱️ *Temporizador activo en ${ctx.group.name}*\n` +
            `› El grupo se abrirá en *${formatDuration(data.closeUntil - Date.now())}*.\n\n` +
            `✎ Cancelar: *${ctx.usedPrefix}time off*`
        );
      }
      return ctx.reply(
        `《✧》 Indica cuántos minutos quieres cerrar el grupo.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}time 30* (30 minutos) · *${ctx.usedPrefix}time 2h* · *${ctx.usedPrefix}time off*`
      );
    }

    if (['off', 'cancelar', 'stop', '0'].includes(arg)) {
      if (!data.closeUntil) return ctx.reply('《✧》 No hay ningún temporizador activo.');
      data.closeUntil = 0;
      data.closeBy = '';
      db.save();
      return ctx.reply('⏱️ Temporizador cancelado. El grupo sigue como está.');
    }

    const ms = parseDuration(arg);
    if (ms === null || ms < 60_000) {
      return ctx.reply(`《✧》 Escribe un tiempo válido (mínimo 1 minuto).\n✎ Ejemplo: *${ctx.usedPrefix}time 30*`);
    }
    if (ms > MAX_TIME) return ctx.reply('《✧》 El tiempo máximo es de *7 días*.');

    await ctx.sock.groupSettingUpdate(ctx.group.jid, 'announcement');
    data.closeUntil = Date.now() + ms;
    data.closeBy = ctx.actor.key;
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'close',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `Temporizador de ${formatDuration(ms)}`,
      at: Date.now()
    });

    return announce(ctx, `⏱️ *${ctx.group.name}* cerrado por *${formatDuration(ms)}*.\n› Se abrirá automáticamente al terminar.`);
  }
};
