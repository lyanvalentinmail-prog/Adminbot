import db, { BLOCK_KEYS } from '#db';
import { announce, formatDate } from '#lib';
import { hashSticker, historySummary, logAction, protect, sweepHistory } from '#mod';
import { rememberMessage } from '#msgstore';
import { smsg } from '#simple';

export default {
  command: ['locks', 'lock'],
  category: 'bloqueadores',
  description: 'Bloquea todo el contenido multimedia o un sticker citado.',
  usage: '[lista | cita sticker]',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    const quoted = ctx.msg.quoted;
    const data = db.group(ctx.group.jid);

    const arg = String(ctx.args[0] || '').toLowerCase();
    if (!quoted && arg && !['on', 'todo', 'all', 'lista'].includes(arg)) {
      return ctx.reply(`《✧》 Usa *${ctx.usedPrefix}locks* para bloquear toda la multimedia o cita un sticker.`);
    }
    if (arg !== 'lista' && !quoted) {
      for (const key of BLOCK_KEYS) data.block[key] = true;
      db.save();
      await logAction(ctx.sock, ctx.groupRef, {
        type: 'lock', user: '', userName: '', by: ctx.actor.key, byName: ctx.actor.name,
        reason: 'Todo el contenido multimedia', at: Date.now()
      });
      const history = await sweepHistory(ctx.sock, ctx.group.jid, { kind: 'all-block' });
      return announce(ctx, `🔒 Multimedia bloqueada en *${ctx.group.name}*: stickers, GIF, fotos, videos, audios, notas de voz y documentos.\n› ${historySummary(history)}`);
    }
    if (quoted && quoted.mediaType !== 'sticker') {
      return ctx.reply('《✧》 Usa .locks sin citar para bloquear toda la multimedia, o cita un sticker para bloquear solo ese sticker.');
    }
    if (!quoted) {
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

    // Si el sticker citado no estaba en caché, aún tenemos su clave para
    // intentar borrarlo; nunca se usa una cita de otro grupo como si fuera de éste.
    if (quoted.key?.remoteJid === ctx.group.jid && quoted.id && quoted.sender) {
      const cited = await smsg(ctx.sock, quoted.raw);
      if (cited) rememberMessage(cited);
    }
    const history = await sweepHistory(ctx.sock, ctx.group.jid, { kind: 'lock', hash });
    return announce(ctx, `🔒 Sticker bloqueado en *${ctx.group.name}*.\n› El bot lo borrará cada vez que alguien lo envíe.\n› ${historySummary(history)}`);
  }
};

/** Borra los stickers que fueron bloqueados con .locks. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'lock',
    kind: 'lock',
    detect: async (m, p) => {
      if (m.mediaType !== 'sticker' || !Object.keys(p.group.lockedStickers).length) return null;
      const hash = m.stickerHash || await hashSticker(ctx.sock, m);
      return hash && p.group.lockedStickers[hash] ? { reason: 'Sticker bloqueado' } : null;
    }
  });
}
