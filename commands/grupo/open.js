import db from '#db';
import { announce } from '#lib';
import { logAction } from '#mod';

export default {
  command: ['open', 'abrir'],
  category: 'grupo',
  description: 'Abre el grupo: todos los miembros pueden escribir.',
  usage: '',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    await ctx.sock.groupSettingUpdate(ctx.group.jid, 'not_announcement');

    const data = db.group(ctx.group.jid);
    data.closeUntil = 0;
    data.closeBy = '';
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'open',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: '',
      at: Date.now()
    });

    return announce(ctx, `🔓 *${ctx.group.name}* abierto. Todos los miembros pueden escribir.`);
  }
};
