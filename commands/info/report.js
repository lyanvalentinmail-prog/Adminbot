import db from '#db';
import { digits, formatDate, mentionOf } from '#lib';
import { sendLog } from '#mod';

export default {
  command: ['report', 'reportar'],
  category: 'info',
  description: 'Reporta a un miembro a los administradores del grupo.',
  usage: '>etiquetar/número< [motivo]',
  isGroup: true,
  run: async ctx => {
    const target = ctx.target();
    if (!target) {
      return ctx.reply(
        `《✧》 Debes etiquetar, escribir el número o responder al mensaje del usuario.\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}report @usuario spam*`
      );
    }

    const quoted = ctx.msg.quoted;
    const reason = target.reason || (quoted?.text ? `Mensaje: "${String(quoted.text).slice(0, 200)}"` : 'Sin motivo');
    const report = [
      '🚨 *Reporte*',
      `› Grupo: ${ctx.group.name}`,
      `› Reportado: +${target.number}${target.name ? ` (${target.name})` : ''}`,
      `› Por: +${digits(ctx.senderAlt) || ctx.actor.key}${ctx.senderName ? ` (${ctx.senderName})` : ''}`,
      `› Motivo: ${reason}`,
      `› Fecha: ${formatDate(Date.now())}`
    ].join('\n');

    db.addLog(ctx.group.jid, {
      type: 'report',
      user: target.key,
      userName: target.name,
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason,
      at: Date.now()
    });

    let sent = await sendLog(ctx.sock, report);

    if (!sent) {
      const admins = ctx.group.admins.map(participant => participant.id).filter(Boolean);
      if (admins.length) {
        await ctx.sendGroup(`${report}\n\n${admins.map(mentionOf).join(' ')}`, { mentions: admins }).catch(() => {});
        sent = true;
      }
    }

    if (!sent) {
      return ctx.reply(
        `《✧》 No pude enviar el reporte. El dueño del bot puede configurar un chat de registros con *${ctx.usedPrefix}setlog*.`
      );
    }
    return ctx.reply('✅ Reporte enviado a los administradores.');
  }
};
