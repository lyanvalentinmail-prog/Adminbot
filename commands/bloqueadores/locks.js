import db from '#db';
import { announce, formatDate } from '#lib';
import { hashSticker, logAction, protect } from '#mod';

export default {
  command: ['locks', 'lock'],
  category: 'bloqueadores',
  description: 'Bloquea un sticker concreto: responde al sticker con .locks.',
  usage: '- cita sticker',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    const quoted = ctx.msg.quoted;
    const data = db.group(ctx.group.jid);

    if (!quoted || quoted.mediaType !== 'sticker') {
      const entries = Object.entries(data.lockedStickers);
      if (!entries.length) {
        return ctx.reply(`《✧》 Responde a un sticker con *${ctx.usedPrefix}locks* para bloquearlo.`);
      }
      const list = entries
        .map(([hash, info], index) => `${index + 1}. \`${hash.slice(0, 12)}…\` · ${info.byName || `+${info.by}`} · ${formatDate(info.at)}`)
        .join('\n');
      return ctx.reply(
        `🔒 *Stickers bloqueados en ${ctx.group.name}* (${entries.length})\n\n${list}\n\n` +
          `✎ Para desbloquear uno: responde al sticker con *${ctx.usedPrefix}unlocks*`
      );
    }

    const hash = await hashSticker(ctx.sock, quoted);
    if (!hash) return ctx.reply('《✧》 No pude identificar ese sticker. Prueba con otro.');
    if (data.lockedStickers[hash]) return ctx.reply('《✧》 Ese sticker ya está bloqueado en este grupo.');

    data.lockedStickers[hash] = { by: ctx.actor.key, byName: ctx.actor.name, at: Date.now() };
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'lock',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `Sticker ${hash.slice(0, 12)}…`,
      at: Date.now()
    });

    return announce(ctx, `🔒 Sticker bloqueado en *${ctx.group.name}*.\n› El bot lo borrará cada vez que alguien lo envíe.`);
  }
};

/** Borra los stickers que fueron bloqueados con .locks. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'lock',
    kind: 'lock',
    detect: (m, p) =>
      m.mediaType === 'sticker' && m.stickerHash && p.group.lockedStickers[m.stickerHash]
        ? { reason: 'Sticker bloqueado' }
        : null
  });
}
