import { announce, isProtectedTarget, mentionOf } from '#lib';
import { doWarn } from '#mod';

export default {
  command: ['warn', 'advertir'],
  category: 'advertencias',
  description: 'Da una advertencia a un miembro del grupo.',
  usage: '>etiquetar/número< [motivo]',
  isAdmin: true,
  run: async ctx => {
    const target = ctx.target();
    if (!target) {
      return ctx.reply(
        `《✧》 Debes etiquetar o escribir el número del usuario.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}warn @usuario spam*`
      );
    }
    if (!target.inGroup) return ctx.reply('《✧》 Ese usuario no está en el grupo.');

    const blocked = isProtectedTarget(ctx, target);
    if (blocked) return ctx.reply(`《✧》 ${blocked}`);

    const reason = target.reason || 'Sin motivo';
    const result = await doWarn(ctx.sock, ctx.groupRef, target, ctx.actor, reason);

    let text =
      `⚠️ *Advertencia* ${mentionOf(target.jid)}\n` +
      `› Motivo: ${reason}\n` +
      `› Advertencias: *${result.total}/${result.limit}*`;
    if (result.result) text += `\n\n❖ ${result.result}`;

    return announce(ctx, text, { mentions: [target.jid] });
  }
};
