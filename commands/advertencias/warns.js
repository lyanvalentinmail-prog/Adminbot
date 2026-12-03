import db from '#db';
import { formatDate, isProtectedTarget, mentionOf, selfTarget } from '#lib';
import { getWarns } from '#mod';

export default {
  command: ['warns', 'advertencias'],
  category: 'advertencias',
  description: 'Muestra las advertencias de un miembro (o las tuyas).',
  usage: '>etiquetar/número<',
  isGroup: true,
  run: async ctx => {
    const requested = ctx.target();
    const target = requested || selfTarget(ctx);

    if (requested && !ctx.isOwner && !ctx.group.isSenderAdmin && !target.keys.some(key => ctx.senderKeys.includes(key))) {
      return ctx.reply('《✧》 Solo puedes ver tus propias advertencias o las de otros si eres administrador.');
    }

    const data = db.group(ctx.group.jid);
    const list = getWarns(ctx.group.jid, target.keys);
    if (!list.length) {
      return ctx.reply(`✅ ${mentionOf(target.jid)} no tiene advertencias.`, { mentions: [target.jid] });
    }

    const lines = list.map((warn, index) => {
      const by = warn.byName || (warn.by ? `+${warn.by}` : 'sistema');
      return `${index + 1}. ${warn.reason}\n   › Por: ${by} · ${formatDate(warn.at)}`;
    });

    return ctx.reply(
      `⚠️ *Advertencias de* ${mentionOf(target.jid)}\n` +
        `› Total: *${list.length}/${data.warnLimit}*\n\n` +
        lines.join('\n'),
      { mentions: [target.jid] }
    );
  }
};
