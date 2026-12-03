import db from '#db';
import { formatDate, isAdminParticipant, isGroupOwner, selfTarget } from '#lib';
import { activeSanction, getWarns, isWhitelisted } from '#mod';

export default {
  command: ['userinfo', 'infouser', 'whois'],
  category: 'info',
  description: 'Muestra la información de un miembro del grupo (o la tuya).',
  usage: '>etiquetar/número<',
  isGroup: true,
  run: async ctx => {
    const target = ctx.target() || selfTarget(ctx);
    const data = db.group(ctx.group.jid);
    const user = db.peekUser(target.key);

    let role = 'No está en el grupo';
    if (target.participant) {
      if (isGroupOwner(target.participant)) role = 'Propietario del grupo';
      else if (isAdminParticipant(target.participant)) role = 'Administrador';
      else role = 'Miembro';
    }

    const warns = getWarns(ctx.group.jid, target.keys).length;
    const ban = activeSanction(data.bans, target.keys);
    const mute = activeSanction(data.mutes, target.keys);
    const until = sanction => (sanction.until ? `sí, hasta ${formatDate(sanction.until)}` : 'sí');

    const lines = [
      '👤 *Información de usuario*',
      `› Nombre: ${target.name || user?.name || '—'}`,
      `› Número: +${target.number}`,
      `› JID: ${target.jid}`,
      `› Rol: ${role}`,
      `› Advertencias: ${warns}/${data.warnLimit}`,
      `› Baneado: ${ban ? until(ban) : 'no'}`,
      `› Silenciado: ${mute ? until(mute) : 'no'}`,
      `› Whitelist: ${isWhitelisted(data, target.keys) ? 'sí' : 'no'}`,
      `› Mensajes: ${user?.messages || 0}`,
      `› Comandos usados: ${user?.commands || 0}`,
      `› Última actividad: ${formatDate(user?.lastSeen || 0)}`
    ];

    return ctx.reply(lines.join('\n'));
  }
};
