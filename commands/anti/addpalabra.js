import db from '#db';
import { historySummary, logAction, sweepHistory } from '#mod';
import { MAX_BLOCKED_WORDS, MAX_WORD_LENGTH, parseBlockedWord } from '../../lib/words.ts';

export default {
  command: ['addpalabra'],
  category: 'anti',
  description: 'Añade una palabra prohibida; sin argumentos muestra la lista.',
  usage: '[palabra]',
  isAdmin: true,
  run: async ctx => {
    const group = db.group(ctx.group.jid);
    if (!ctx.text.trim()) {
      return ctx.reply(group.blockedWords.length
        ? `📋 *Palabras prohibidas en ${ctx.group.name}* (${group.blockedWords.length}):\n${group.blockedWords.join(', ')}`
        : `📋 No hay palabras prohibidas en *${ctx.group.name}*. Usa *${ctx.usedPrefix}addpalabra palabra*.`);
    }
    const word = parseBlockedWord(ctx.text);
    if (!word) return ctx.reply(`《✧》 Escribe una sola palabra de hasta ${MAX_WORD_LENGTH} caracteres (letras, números o guion bajo).`);
    if (group.blockedWords.includes(word)) return ctx.reply(`《✧》 Esa palabra ya está en la lista de *${ctx.group.name}*.`);
    if (group.blockedWords.length >= MAX_BLOCKED_WORDS) return ctx.reply(`《✧》 La lista admite como máximo ${MAX_BLOCKED_WORDS} palabras.`);
    group.blockedWords.push(word);
    db.save();
    await logAction(ctx.sock, ctx.groupRef, {
      type: 'settings', user: '', userName: '', by: ctx.actor.key, byName: ctx.actor.name,
      reason: `Palabra prohibida añadida: ${word}`, at: Date.now()
    });
    let history = '';
    if (group.anti.antipalabra && ctx.group.isBotAdmin) {
      history = `\n› ${historySummary(await sweepHistory(ctx.sock, ctx.group.jid, { kind: 'anti', key: 'antipalabra' }))}`;
    } else if (group.anti.antipalabra) {
      history = '\n⚠️ El bot necesita ser administrador para borrar mensajes.';
    } else {
      history = `\n› Activa la protección con *${ctx.usedPrefix}antipalabra on*.`;
    }
    return ctx.reply(`✅ Palabra *${word}* añadida en *${ctx.group.name}*.${history}`);
  }
};
