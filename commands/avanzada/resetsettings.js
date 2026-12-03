import db from '#db';
import { logAction } from '#mod';

const CONFIRM_WORDS = ['si', 'sí', 's', 'yes', 'confirmar', 'confirmo'];

export default {
  command: ['resetsettings', 'resetconfig'],
  category: 'avanzada',
  description: 'Restablece la configuración del grupo a sus valores por defecto.',
  usage: '[confirmar]',
  isAdmin: true,
  run: async ctx => {
    const arg = String(ctx.args[0] || '').trim().toLowerCase();

    if (!CONFIRM_WORDS.includes(arg)) {
      return ctx.reply(
        `⚠️ *Restablecer configuración de ${ctx.group.name}*\n` +
          `› Se borrarán las protecciones, palabras prohibidas, bloqueadores, stickers bloqueados, whitelist, baneos, silencios, advertencias, bienvenida, despedida y registros.\n\n` +
          `✎ Confirma con *${ctx.usedPrefix}resetsettings confirmar*`
      );
    }

    db.resetGroup(ctx.group.jid);

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'settings',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: 'Configuración del grupo restablecida',
      at: Date.now()
    });

    return ctx.reply(`✅ Configuración de *${ctx.group.name}* restablecida.`);
  }
};
