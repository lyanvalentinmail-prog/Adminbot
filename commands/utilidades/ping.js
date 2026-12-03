export default {
  command: ['ping', 'p'],
  category: 'utilidades',
  description: 'Mide el tiempo de respuesta del bot.',
  usage: '',
  run: async ctx => {
    const start = Date.now();
    const sent = await ctx.sock.sendMessage(ctx.chat, { text: '🏓 Calculando…' }, { quoted: ctx.msg.raw });
    const latency = Date.now() - start;

    await ctx.sock.sendMessage(ctx.chat, {
      text: `🏓 *Pong!*\n› Latencia: *${latency} ms*`,
      edit: sent?.key
    });
    return null;
  }
};
