import { announce, formatDuration, isProtectedTarget, mentionOf, splitDuration } from '#lib';
import { doBan } from '#mod';

export default {
  command: ['tempban', 'banTemp'],
  category: 'sanciones',
  description: 'Banea a un miembro durante un tiempo: 30, 30m, 2h, 1d…',
  usage: '>etiquetar/número< >tiempo< [motivo]',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    const target = ctx.target();
    if (!target) {
      return ctx.reply(
        `《✧》 Debes etiquetar o escribir el número del usuario.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}tempban @usuario 2h spam*`
      );
    }

    const blocked = isProtectedTarget(ctx, target);
    if (blocked) return ctx.reply(`《✧》 ${blocked}`);

    const { ms, rest } = splitDuration(target.reason);
    if (ms === null) {
      return ctx.reply(
        `《✧》 Debes indicar el tiempo del baneo.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}tempban @usuario 30m* (un número sin unidad son minutos)`
      );
    }

    const reason = rest || 'Sin motivo';
    const result = await doBan(ctx.sock, ctx.groupRef, target, ctx.actor, reason, ms, 'tempban');

    if (!target.inGroup) {
      return announce(
        ctx,
        `🚫 *+${target.number}* quedó baneado de *${ctx.group.name}* por *${formatDuration(ms)}*.`,
        {}
      );
    }
    if (!result.kicked) {
      return ctx.reply(`《✧》 No pude expulsar a ${mentionOf(target.jid)}.\n> ${result.error}`, {
        mentions: [target.jid]
      });
    }

    return announce(
      ctx,
      `🚫 ${mentionOf(target.jid)} fue expulsado y baneado por *${formatDuration(ms)}*.\n› Motivo: ${reason}`,
      { mentions: [target.jid] }
    );
  }
};
