import { CATEGORIES, commandLine, commandsOf, findCategory, usedCategories } from '#menu';
import { listCommands } from '#loader';

export default {
  command: ['menu', 'menú'],
  category: 'utilidades',
  description: 'Muestra el menú de comandos (o los de una categoría: .menu sanciones).',
  usage: '[categoría]',
  run: async ctx => {
    const prefix = ctx.usedPrefix;
    const query = ctx.text.trim();

    if (query) {
      const category = findCategory(query);
      if (!category) {
        const names = CATEGORIES.map(item => item.id).join(', ');
        return ctx.reply(`《✧》 No existe la categoría *${query}*.\n✎ Categorías: ${names}`);
      }

      const commands = commandsOf(category);
      const lines = commands.map(entry => `${commandLine(entry, prefix)}\n  ${entry.description}`).join('\n');
      return ctx.reply(`${category.icon} *${category.title}*\n\n${lines || '_(sin comandos)_'}`);
    }

    const header = [
      `🤖 *${ctx.settings.botName}*`,
      `› Prefijo: *${prefix}*`,
      ctx.group ? `› Grupo: *${ctx.group.name}*` : '',
      `› Comandos: *${listCommands().length}*`
    ]
      .filter(Boolean)
      .join('\n');

    const sections = usedCategories().map(category => {
      const lines = commandsOf(category)
        .map(entry => `  ${commandLine(entry, prefix)}`)
        .join('\n');
      return `${category.icon} *${category.title}*\n${lines}`;
    });

    return ctx.reply(`${header}\n\n${sections.join('\n\n')}\n\n✎ Detalle de un comando: *${prefix}help <comando>*`);
  }
};
