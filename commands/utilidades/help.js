import { CATEGORIES, commandLine, findCategory, permissionsOf, usedCategories } from '#menu';
import { findCommand } from '#loader';

export default {
  command: ['help', 'ayuda'],
  category: 'utilidades',
  description: 'Muestra la ayuda general o la de un comando (.help warn).',
  usage: '[comando]',
  run: async ctx => {
    const prefix = ctx.usedPrefix;
    const query = ctx.text.trim();

    if (query) {
      const entry = findCommand(query);
      if (!entry) return ctx.reply(`《✧》 No existe el comando *${query}*.\n✎ Mira todos con *${prefix}commands*`);

      const category = findCategory(entry.category);
      const lines = [
        `📖 *${commandLine(entry, prefix)}*`,
        `› Descripción: ${entry.description || '—'}`,
        `› Categoría: ${category ? `${category.icon} ${category.title}` : entry.category}`,
        `› Alias: ${entry.aliases.filter(alias => alias !== entry.command).map(alias => prefix + alias).join(', ') || 'ninguno'}`,
        `› Permisos: ${permissionsOf(entry)}`
      ];
      return ctx.reply(lines.join('\n'));
    }

    const categories = usedCategories()
      .map(category => `${category.icon} ${category.title}`)
      .join(' · ');

    return ctx.reply(
      `📚 *Ayuda de ${ctx.settings.botName}*\n\n` +
        `✎ Escribe los comandos con el prefijo *${prefix}* (por ejemplo: *${prefix}menu*).\n` +
        `✎ Cuando un comando pide un usuario, puedes *etiquetarlo*, escribir su *número* o *responder* a su mensaje.\n\n` +
        `*Categorías*\n${categories}\n\n` +
        `*Más ayuda*\n` +
        `› *${prefix}help <comando>* — detalle de un comando.\n` +
        `› *${prefix}menu <categoría>* — comandos de una categoría.\n` +
        `› *${prefix}commands* — lista completa.\n\n` +
        `*Grupos*\n` +
        `› Si el dueño elige un grupo de comandos y un grupo a administrar (*${prefix}setgroup*), lo que se escribe en el primero se aplica en el segundo.`
    );
  }
};
