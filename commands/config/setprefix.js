import { saveSettings } from '#settings';

export default {
  command: ['setprefix', 'prefijo'],
  category: 'config',
  description: 'Cambia el prefijo de los comandos (por defecto, un punto).',
  usage: '>símbolo<',
  isOwner: true,
  run: async ctx => {
    const value = Array.from(ctx.text.trim())[0];
    if (!value) {
      return ctx.reply(
        `《✧》 Debes escribir el nuevo prefijo.\n✎ Ejemplo: *${ctx.usedPrefix}setprefix !* · Prefijo actual: *${ctx.settings.prefix}*`
      );
    }
    if (/[\s\w]/u.test(value)) {
      return ctx.reply('《✧》 El prefijo debe ser un único símbolo (no letras, números ni espacios).');
    }

    saveSettings({ prefix: value });
    return ctx.reply(`✅ Prefijo cambiado a *${value}*.\n✎ Ejemplo: *${value}menu*`);
  }
};
