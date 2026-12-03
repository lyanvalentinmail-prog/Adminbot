import { commandsOf, usedCategories } from '#menu';
import { listCommands } from '#loader';

export default {
  command: ['commands', 'comandos', 'cmds'],
  category: 'utilidades',
  description: 'Muestra la lista completa de comandos.',
  usage: '',
  run: async ctx => {
    const prefix = ctx.usedPrefix;
    const sections = usedCategories().map(category => {
      const names = commandsOf(category)
        .map(entry => `${prefix}${entry.command}`)
        .join(', ');
      return `${category.icon} *${category.title}*\n${names}`;
    });

    return ctx.reply(
      `📜 *Comandos de ${ctx.settings.botName}* (${listCommands().length})\n\n${sections.join('\n\n')}\n\n` +
        `✎ Detalle: *${prefix}help <comando>*`
    );
  }
};
