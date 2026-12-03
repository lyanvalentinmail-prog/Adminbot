import { announce, formatDate, formatDuration, isProtectedTarget, mentionOf, splitDuration } from '#lib';
import { activeSanction, doMute, logAction, protect } from '#mod';

export default {
  command: ['mute', 'silenciar'],
  category: 'sanciones',
  description: 'Silencia a un miembro: el bot borrará sus mensajes (por defecto, 30 minutos).',
  usage: '>etiquetar/número< >tiempo<',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    const target = ctx.target();
    if (!target) {
      return ctx.reply(
        `《✧》 Debes etiquetar o escribir el número del usuario.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}mute @usuario 10m*`
      );
    }
    if (!target.inGroup) return ctx.reply('《✧》 Ese usuario no está en el grupo.');

    const blocked = isProtectedTarget(ctx, target);
    if (blocked) return ctx.reply(`《✧》 ${blocked}`);

    const { ms, rest } = splitDuration(target.reason);
    const duration = ms ?? 30 * 60_000;
    const reason = rest || 'Sin motivo';

    doMute(ctx.groupRef, target, ctx.actor, reason, duration);
    await logAction(ctx.sock, ctx.groupRef, {
      type: 'mute',
      user: target.key,
      userName: target.name,
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `${reason} · ${formatDuration(duration)}`,
      at: Date.now()
    });

    return announce(
      ctx,
      `🔇 ${mentionOf(target.jid)} fue silenciado por *${formatDuration(duration)}*.\n` +
        `› Motivo: ${reason}\n› El bot borrará sus mensajes mientras dure.`,
      { mentions: [target.jid] }
    );
  }
};

/** Mientras dura el silencio, el bot borra los mensajes del usuario. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'mute',
    kind: 'mute',
    cooldown: 60,
    detect: (m, p) => {
      const mute = activeSanction(p.group.mutes, p.senderKeys);
      if (!mute) return null;
      const until = mute.until ? ` hasta el ${formatDate(mute.until)}` : '';
      return {
        reason: 'Usuario silenciado',
        notice: `🔇 ${mentionOf(p.senderJid)} está silenciado${until}.`,
        noLog: true
      };
    }
  });
}
