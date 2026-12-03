import { announce, isProtectedTarget, mentionOf } from '#lib';
import { doKick } from '#mod';

export default {
  command: ['kick', 'expulsar', 'echar'],
  category: 'sanciones',
  description: 'Expulsa a un miembro del grupo (sin banearlo).',
  usage: '>etiquetar/número< [motivo]',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    const target = ctx.target();
    if (!target) {
      return ctx.reply(
        `《✧》 Debes etiquetar o escribir el número del usuario.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}kick @usuario*`
      );
    }
    if (!target.inGroup) return ctx.reply('《✧》 Ese usuario no está en el grupo.');

    const blocked = isProtectedTarget(ctx, target);
    if (blocked) return ctx.reply(`《✧》 ${blocked}`);

    const reason = target.reason || 'Sin motivo';
    const result = await doKick(ctx.sock, ctx.groupRef, target, ctx.actor, reason);
    if (!result.ok) {
      return ctx.reply(`《✧》 No pude expulsar a ${mentionOf(target.jid)}.\n> ${result.error}`, {
        mentions: [target.jid]
      });
    }

    return announce(ctx, `👢 ${mentionOf(target.jid)} fue expulsado del grupo.\n› Motivo: ${reason}`, {
      mentions: [target.jid]
    });
  }
};
