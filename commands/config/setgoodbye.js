import db from '#db';
import { formatTemplate } from '#events';
import { logAction } from '#mod';

const VARIABLES = 'Variables: @user, @number, @name, @group, @count, @bot, @owner, @date, @time';
const OFF_WORDS = ['off', 'no', 'ninguno', 'reset', 'borrar'];

export default {
  command: ['setgoodbye', 'despedida'],
  category: 'config',
  description: 'Configura el mensaje de despedida del grupo.',
  usage: '>texto<',
  isAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const text = ctx.text.trim();

    if (!text) {
      return ctx.reply(
        `👋 *Despedida de ${ctx.group.name}*\n${data.goodbye ? data.goodbye : '_(sin configurar)_'}\n\n` +
          `✎ Cambiar: *${ctx.usedPrefix}setgoodbye Hasta pronto @user*\n` +
          `${VARIABLES}\n✎ Quitar: *${ctx.usedPrefix}setgoodbye off*`
      );
    }

    if (OFF_WORDS.includes(text.toLowerCase())) {
      data.goodbye = '';
      db.save();
      return ctx.reply('✅ Mensaje de despedida desactivado.');
    }

    data.goodbye = text.slice(0, 1000);
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'settings',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: 'Mensaje de despedida actualizado',
      at: Date.now()
    });

    const preview = formatTemplate(data.goodbye, {
      users: [{ jid: ctx.sender, number: ctx.actor.key, name: ctx.senderName }],
      group: ctx.group.name,
      count: ctx.group.participants.length,
      bot: String(ctx.sock.user?.id || ''),
      owner: ctx.group.ownerJid
    });

    return ctx.reply(`✅ Despedida guardada.\n\n*Vista previa:*\n${preview}`);
  }
};
