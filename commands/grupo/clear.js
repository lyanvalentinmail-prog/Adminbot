import { delay } from '@whiskeysockets/baileys';
import { getRecentMessages } from '#msgstore';
import { deleteStoredMessage } from '#simple';

const MAX_CLEAR = 100;

export default {
  command: ['clear', 'limpiar', 'borrar'],
  category: 'grupo',
  description: 'Borra los últimos mensajes del grupo (máximo 100).',
  usage: '>número<',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    const amount = Number(String(ctx.args[0] || '').trim());
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_CLEAR) {
      return ctx.reply(`《✧》 Indica cuántos mensajes quieres borrar (1 a ${MAX_CLEAR}).\n✎ Ejemplo: *${ctx.usedPrefix}clear 20*`);
    }

    const stored = getRecentMessages(ctx.group.jid).slice(-amount);
    if (!stored.length) return ctx.reply('《✧》 No tengo mensajes recientes guardados para borrar.');

    let deleted = 0;
    for (const entry of stored) {
      if (await deleteStoredMessage(ctx.sock, ctx.group.jid, entry)) deleted++;
      await delay(350);
    }

    const notice = await ctx.sendGroup(`🧹 Se borraron *${deleted}* mensajes.`).catch(() => null);
    if (notice?.key) {
      setTimeout(() => {
        ctx.sock.sendMessage(ctx.group.jid, { delete: notice.key }).catch(() => {});
      }, 6000);
    }

    if (ctx.group.remote) return ctx.reply(`✅ Se borraron *${deleted}* mensajes en *${ctx.group.name}*.`);
    return null;
  }
};
