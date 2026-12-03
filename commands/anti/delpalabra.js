import db from '#db';
import { logAction } from '#mod';
import { parseBlockedWord } from '../../lib/words.ts';

export default {
  command: ['delpalabra', 'quitapalabra'],
  category: 'anti',
  description: 'Quita una palabra de la lista de palabras prohibidas.',
  usage: '>palabra<',
  isAdmin: true,
  run: async ctx => {
    const word = parseBlockedWord(ctx.text);
    if (!word) return ctx.reply(`《✧》 Indica una sola palabra. Ejemplo: *${ctx.usedPrefix}delpalabra palabra*`);
    const group = db.group(ctx.group.jid);
    const index = group.blockedWords.indexOf(word);
    if (index < 0) return ctx.reply(`《✧》 Esa palabra no está en la lista de *${ctx.group.name}*.`);
    group.blockedWords.splice(index, 1);
    db.save();
    await logAction(ctx.sock, ctx.groupRef, {
      type: 'settings', user: '', userName: '', by: ctx.actor.key, byName: ctx.actor.name,
      reason: `Palabra prohibida retirada: ${word}`, at: Date.now()
    });
    return ctx.reply(`✅ Palabra *${word}* retirada en *${ctx.group.name}*.`);
  }
};
