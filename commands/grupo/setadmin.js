import { announce, isAdminParticipant, isBotUser, mentionOf } from '#lib';
import { logAction } from '#mod';

export default {
  command: ['setadmin', 'promote', 'ascender'],
  category: 'grupo',
  description: 'Convierte en administrador a un miembro del grupo.',
  usage: '>número/etiquetar<',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    const target = ctx.target();
    if (!target) {
      return ctx.reply(
        `《✧》 Debes etiquetar o escribir el número del usuario.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}setadmin @usuario*`
      );
    }
    if (!target.inGroup) return ctx.reply('《✧》 Ese usuario no está en el grupo.');
    if (isBotUser(ctx.sock, target.keys)) return ctx.reply('《✧》 No puedo promover al propio bot.');
    if (isAdminParticipant(target.participant)) return ctx.reply('《✧》 Ese usuario ya es administrador.');

    try {
      await ctx.sock.groupParticipantsUpdate(ctx.group.jid, [target.jid], 'promote');
    } catch (error) {
      return ctx.reply(`《✧》 No pude promover a ${mentionOf(target.jid)}.\n> ${error?.message || error}`, {
        mentions: [target.jid]
      });
    }

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'promote',
      user: target.key,
      userName: target.name,
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: '',
      at: Date.now()
    });

    return announce(ctx, `👑 ${mentionOf(target.jid)} ahora es administrador del grupo.`, { mentions: [target.jid] });
  }
};
