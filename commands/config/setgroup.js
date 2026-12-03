import { loadSettings, saveSettings } from '#settings';

const OFF_WORDS = ['off', 'no', 'ninguno', 'reset', 'borrar'];

async function fetchGroups(ctx) {
  const all = await ctx.sock.groupFetchAllParticipating();
  return Object.entries(all || {})
    .map(([jid, meta]) => ({
      jid,
      name: String(meta?.subject || 'Grupo'),
      participants: meta?.participants?.length || 0
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function statusText(settings) {
  const { command, admin } = settings.groups;
  return (
    `› Grupo de comandos: ${command.jid ? `*${command.name || command.jid}*` : '_(sin elegir)_'}\n` +
    `› Grupo a administrar: ${admin.jid ? `*${admin.name || admin.jid}*` : '_(sin elegir)_'}`
  );
}

export default {
  command: ['setgroup', 'setgrupo'],
  category: 'config',
  description: 'Elige el grupo donde se van a aplicar los comandos.',
  usage: '[número | admin | cmd | off]',
  isOwner: true,
  run: async ctx => {
    const prefix = ctx.usedPrefix;
    const sub = String(ctx.args[0] || '').trim().toLowerCase();
    const settings = loadSettings();
    const here = ctx.isGroup ? ctx.chat : '';
    const hereName = ctx.group?.name || 'este grupo';

    if (!sub) {
      let groups;
      try {
        groups = await fetchGroups(ctx);
      } catch (error) {
        return ctx.reply(`《✧》 No pude obtener la lista de grupos.\n> ${error?.message || error}`);
      }

      const list = groups
        .map((group, index) => {
          const marks = [
            group.jid === settings.groups.admin.jid ? ' ← a administrar' : '',
            group.jid === settings.groups.command.jid ? ' ← comandos' : ''
          ].join('');
          return `${index + 1}. ${group.name} _(${group.participants})_${marks}`;
        })
        .join('\n');

      return ctx.reply(
        `🗂️ *Grupos donde está el bot* (${groups.length})\n\n${list || '_(ninguno)_'}\n\n${statusText(settings)}\n\n` +
          `✎ *${prefix}setgroup <número>* — elige el grupo a administrar; el grupo donde escribes queda como grupo de comandos.\n` +
          `✎ *${prefix}setgroup admin* — este grupo será el que se administra.\n` +
          `✎ *${prefix}setgroup cmd* — este grupo será donde se escriben los comandos.\n` +
          `✎ *${prefix}setgroup off* — quitar la selección.`
      );
    }

    if (OFF_WORDS.includes(sub)) {
      saveSettings({ groups: { command: { jid: '', name: '' }, admin: { jid: '', name: '' } } });
      return ctx.reply('✅ Se quitó la selección de grupos. Cada comando se aplicará en el grupo donde se escriba.');
    }

    if (['admin', 'administrar', 'aqui', 'aquí', 'here'].includes(sub)) {
      if (!here) return ctx.reply('《✧》 Usa este comando dentro de un grupo.');
      saveSettings({ groups: { ...settings.groups, admin: { jid: here, name: hereName } } });
      return ctx.reply(`✅ *${hereName}* es ahora el grupo a administrar.`);
    }

    if (['cmd', 'comandos', 'control'].includes(sub)) {
      if (!here) return ctx.reply('《✧》 Usa este comando dentro de un grupo.');
      saveSettings({ groups: { ...settings.groups, command: { jid: here, name: hereName } } });
      return ctx.reply(`✅ *${hereName}* es ahora el grupo de comandos.`);
    }

    const index = Number(sub);
    if (!Number.isInteger(index) || index < 1) {
      return ctx.reply(`《✧》 Escribe el número del grupo de la lista.\n✎ Mira la lista con *${prefix}setgroup*`);
    }

    let groups;
    try {
      groups = await fetchGroups(ctx);
    } catch (error) {
      return ctx.reply(`《✧》 No pude obtener la lista de grupos.\n> ${error?.message || error}`);
    }

    const chosen = groups[index - 1];
    if (!chosen) {
      return ctx.reply(`《✧》 No existe el grupo número *${index}*. La lista tiene ${groups.length} grupos.`);
    }

    const next = { command: settings.groups.command, admin: { jid: chosen.jid, name: chosen.name } };
    if (here) next.command = { jid: here, name: hereName };
    saveSettings({ groups: next });

    if (here && here !== chosen.jid) {
      return ctx.reply(
        `✅ Grupo a administrar: *${chosen.name}*.\n` +
          `› Grupo de comandos: *${hereName}*.\n` +
          `› Los comandos que escribas aquí se aplicarán en *${chosen.name}*.`
      );
    }
    return ctx.reply(`✅ *${chosen.name}* es ahora el grupo a administrar.`);
  }
};
