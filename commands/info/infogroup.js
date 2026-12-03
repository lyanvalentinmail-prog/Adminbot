import db, { ANTI_KEYS, BLOCK_KEYS } from '#db';
import { digits, formatDate } from '#lib';
import { WARN_ACTION_NAMES } from '#settings';

export default {
  command: ['infogroup', 'infogrupo', 'groupinfo'],
  category: 'info',
  description: 'Muestra la información y la configuración del grupo.',
  usage: '',
  isGroup: true,
  run: async ctx => {
    const meta = ctx.group.metadata;
    const data = db.group(ctx.group.jid);
    const participants = ctx.group.participants;

    const created = meta.creation ? formatDate(Number(meta.creation) * 1000) : '—';
    const owner = ctx.group.ownerJid ? `+${digits(ctx.group.ownerJid)}` : '—';
    const description = String(meta.desc || '').trim();
    const active = list =>
      list.filter(key => data.anti[key] || data.block[key]).length;

    const lines = [
      `🏘️ *${ctx.group.name}*`,
      `› ID: ${ctx.group.jid}`,
      `› Propietario: ${owner}`,
      `› Creado: ${created}`,
      `› Miembros: ${participants.length}`,
      `› Administradores: ${ctx.group.admins.length}`,
      `› Mensajes: ${data.messages}`,
      `› Estado: ${meta.announce ? 'cerrado (solo admins)' : 'abierto'}`,
      `› Ajustes: ${meta.restrict ? 'solo admins' : 'todos'}`,
      `› El bot es admin: ${ctx.group.isBotAdmin ? 'sí' : 'no'}`
    ];

    if (description) lines.push(`› Descripción: ${description.slice(0, 300)}${description.length > 300 ? '…' : ''}`);

    lines.push(
      '',
      '*Moderación*',
      `› Advertencias: ${data.warnLimit} · ${WARN_ACTION_NAMES[data.warnAction]}`,
      `› Anti-spam: ${data.antispamLimit} msgs/15 s`,
      `› Anti-flood: ${data.antifloodLimit} msgs/5 s`,
      `› Protecciones activas: ${active(ANTI_KEYS) + active(BLOCK_KEYS)}`,
      `› Stickers bloqueados: ${Object.keys(data.lockedStickers).length}`,
      `› Whitelist: ${Object.keys(data.whitelist).length}`,
      `› Baneados: ${Object.keys(data.bans).length}`,
      `› Silenciados: ${Object.keys(data.mutes).length}`,
      `› Bienvenida: ${data.welcome ? 'configurada' : 'no'}`,
      `› Despedida: ${data.goodbye ? 'configurada' : 'no'}`
    );

    return ctx.reply(lines.join('\n'));
  }
};
