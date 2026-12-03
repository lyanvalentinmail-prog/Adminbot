import { announce, isProtectedTarget, mentionOf } from '#lib';
import { doBan } from '#mod';

export default {
  command: ['ban', 'banear'],
  category: 'sanciones',
  description: 'Expulsa y banea a un miembro: si vuelve a entrar, el bot lo expulsa.',
  usage: '>etiquetar/número< [motivo]',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    const target = ctx.target();
    if (!target) {
      return ctx.reply(
        `《✧》 Debes etiquetar o escribir el número del usuario.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}ban @usuario spam*`
      );
    }

    const blocked = isProtectedTarget(ctx, target);
    if (blocked) return ctx.reply(`《✧》 ${blocked}`);

    const reason = target.reason || 'Sin motivo';
    const result = await doBan(ctx.sock, ctx.groupRef, target, ctx.actor, reason, 0, 'ban');

    if (!target.inGroup) {
      return announce(
        ctx,
        `🚫 *+${target.number}* quedó baneado de *${ctx.group.name}*.\n› Si intenta entrar, será expulsado.`,
        {}
      );
    }
    if (!result.kicked) {
      return ctx.reply(`《✧》 No pude expulsar a ${mentionOf(target.jid)}.\n> ${result.error}`, {
        mentions: [target.jid]
      });
    }

    return announce(ctx, `🚫 ${mentionOf(target.jid)} fue expulsado y baneado del grupo.\n› Motivo: ${reason}`, {
      mentions: [target.jid]
    });
  }
};
