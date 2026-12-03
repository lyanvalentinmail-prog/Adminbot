import db from '#db';
import { announce } from '#lib';
import { logAction } from '#mod';

export default {
  command: ['close', 'cerrar'],
  category: 'grupo',
  description: 'Cierra el grupo: solo los administradores pueden escribir.',
  usage: '',
  isAdmin: true,
  botAdmin: true,
  run: async ctx => {
    await ctx.sock.groupSettingUpdate(ctx.group.jid, 'announcement');

    const data = db.group(ctx.group.jid);
    data.closeUntil = 0;
    data.closeBy = '';
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'close',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: '',
      at: Date.now()
    });

    return announce(ctx, `🔒 *${ctx.group.name}* cerrado. Solo los administradores pueden escribir.`);
  }
};
