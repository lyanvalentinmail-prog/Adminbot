import db, { BLOCK_KEYS } from '#db';
import { announce, formatDate } from '#lib';
import { hashSticker, logAction } from '#mod';

export default {
  command: ['unlocks', 'unlock'],
  category: 'bloqueadores',
  description: 'Desbloquea toda la multimedia o un sticker citado.',
  usage: '[lista | cita sticker]',
  isAdmin: true,
  run: async ctx => {
    const quoted = ctx.msg.quoted;
    const data = db.group(ctx.group.jid);

    const arg = String(ctx.args[0] || '').toLowerCase();
    if (!quoted && arg && !['off', 'todo', 'all', 'lista'].includes(arg)) {
      return ctx.reply(`《✧》 Usa *${ctx.usedPrefix}unlocks* para desbloquear toda la multimedia o cita un sticker.`);
    }
    if (arg !== 'lista' && !quoted) {
      for (const key of BLOCK_KEYS) data.block[key] = false;
      data.lockedStickers = {};
      db.save();
      await logAction(ctx.sock, ctx.groupRef, {
        type: 'unlock', user: '', userName: '', by: ctx.actor.key, byName: ctx.actor.name,
        reason: 'Toda la multimedia y stickers individuales', at: Date.now()
      });
      return announce(ctx, `🔓 Multimedia y stickers individuales desbloqueados en *${ctx.group.name}*.`);
    }
    if (quoted && quoted.mediaType !== 'sticker') {
      return ctx.reply('《✧》 Usa .unlocks sin citar para desbloquear todo, o cita un sticker para desbloquear solo ese sticker.');
    }
    if (!quoted) {
      const entries = Object.entries(data.lockedStickers);
      if (!entries.length) return ctx.reply(`✅ No hay stickers bloqueados en *${ctx.group.name}*.`);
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
    if (!data.lockedStickers[hash]) return ctx.reply('《✧》 Ese sticker no está bloqueado en este grupo.');

    delete data.lockedStickers[hash];
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'unlock',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `Sticker ${hash.slice(0, 12)}…`,
      at: Date.now()
    });

    return announce(ctx, `🔓 Sticker desbloqueado en *${ctx.group.name}*.`);
  }
};
