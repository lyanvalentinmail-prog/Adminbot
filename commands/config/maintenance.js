import { saveSettings } from '#settings';

const ON_WORDS = ['on', 'si', 'sí', 'activar', '1'];
const OFF_WORDS = ['off', 'no', 'desactivar', '0'];

export default {
  command: ['maintenance', 'mantenimiento'],
  category: 'config',
  description: 'Modo mantenimiento: el bot solo responde a los dueños.',
  usage: '>on/off<',
  isOwner: true,
  run: async ctx => {
    const arg = String(ctx.args[0] || '').trim().toLowerCase();
    const current = ctx.settings.maintenance;

    if (!arg) {
      return ctx.reply(
        `🛠️ *Modo mantenimiento*\n› Estado: *${current ? 'activado' : 'desactivado'}*\n\n✎ Cambiar: *${ctx.usedPrefix}maintenance on/off*`
      );
    }

    let next;
    if (ON_WORDS.includes(arg)) next = true;
    else if (OFF_WORDS.includes(arg)) next = false;
    else return ctx.reply(`《✧》 Debes escribir *on* u *off*.`);

    saveSettings({ maintenance: next });
    return ctx.reply(
      next
        ? '🛠️ Modo mantenimiento *activado*. Solo los dueños pueden usar comandos.'
        : '✅ Modo mantenimiento *desactivado*. El bot vuelve a responder a todos.'
    );
  }
};
