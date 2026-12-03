import { formatDate, formatDuration } from '#lib';

export default {
  command: ['uptime', 'encendido'],
  category: 'utilidades',
  description: 'Muestra cuánto tiempo lleva encendido el bot.',
  usage: '',
  run: async ctx => {
    const seconds = process.uptime();
    const startedAt = Date.now() - seconds * 1000;
    return ctx.reply(
      `⏱️ *${ctx.settings.botName}* lleva encendido *${formatDuration(seconds * 1000)}*.\n› Desde: ${formatDate(startedAt)}`
    );
  }
};
