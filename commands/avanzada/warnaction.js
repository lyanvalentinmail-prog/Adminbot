import db from '#db';
import { logAction } from '#mod';
import { WARN_ACTION_NAMES } from '#settings';

const ALIASES = {
  kick: 'kick',
  expulsar: 'kick',
  ban: 'ban',
  banear: 'ban',
  mute: 'mute',
  silenciar: 'mute',
  none: 'none',
  nada: 'none',
  ninguna: 'none'
};

export default {
  command: ['warnaction', 'accionwarn'],
  category: 'avanzada',
  description: 'Qué hace el bot cuando alguien alcanza el límite de advertencias.',
  usage: '>acción< (kick | ban | mute | none)',
  isAdmin: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const arg = String(ctx.args[0] || '').trim().toLowerCase();

    if (!arg) {
      return ctx.reply(
        `⚖️ *Acción al llegar al límite de advertencias*\n` +
          `› Grupo: ${ctx.group.name}\n` +
          `› Actual: *${WARN_ACTION_NAMES[data.warnAction]}*\n\n` +
          `✎ Opciones: *kick* (expulsar), *ban* (expulsar y banear), *mute* (silenciar 1 h), *none* (nada)\n` +
          `✎ Ejemplo: *${ctx.usedPrefix}warnaction ban*`
      );
    }

    const action = ALIASES[arg];
    if (!action) {
      return ctx.reply(
        `《✧》 Acción no válida.\n✎ Usa: *kick*, *ban*, *mute* o *none*.`
      );
    }

    data.warnAction = action;
    db.save();

    await logAction(ctx.sock, ctx.groupRef, {
      type: 'settings',
      user: '',
      userName: '',
      by: ctx.actor.key,
      byName: ctx.actor.name,
      reason: `Acción de advertencias: ${WARN_ACTION_NAMES[action]}`,
      at: Date.now()
    });

    return ctx.reply(`✅ Al llegar a *${data.warnLimit}* advertencias: *${WARN_ACTION_NAMES[action]}*.`);
  }
};
