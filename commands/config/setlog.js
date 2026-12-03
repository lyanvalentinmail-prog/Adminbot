import { digits, getGroupMetadata } from '#lib';
import { sendLog } from '#mod';
import { saveSettings } from '#settings';

const OFF_WORDS = ['off', 'no', 'ninguno', 'apagar', 'reset'];

async function setLog(ctx, jid, name) {
  saveSettings({ logChat: { jid, name } });
  const sent = await sendLog(
    ctx.sock,
    `📋 *Registros de ${ctx.settings.botName}*\n› Este chat recibirá los registros de moderación.`
  );
  if (!sent) {
    return ctx.reply(
      `⚠️ Guardé *${name}* como chat de registros, pero no pude enviar un mensaje de prueba.\n` +
        `› Comprueba que el bot tenga permiso para escribir ahí.`
    );
  }
  return ctx.reply(`✅ Los registros de moderación se enviarán a *${name}*.`);
}

export default {
  command: ['setlog', 'setlogs'],
  category: 'config',
  description: 'Elige el grupo o canal donde el bot envía los registros de moderación.',
  usage: '>canal< (ID, enlace, o el propio grupo)',
  isOwner: true,
  run: async ctx => {
    const arg = ctx.text.trim();
    const lower = arg.toLowerCase();
    const prefix = ctx.usedPrefix;
    const current = ctx.settings.logChat;

    if (!arg) {
      if (ctx.isGroup) return setLog(ctx, ctx.chat, ctx.group?.name || 'Grupo');

      return ctx.reply(
        `📋 *Chat de registros*\n› Actual: ${current.jid ? `*${current.name || current.jid}*` : '_(sin configurar)_'}\n\n` +
          `✎ Opciones:\n` +
          `• Usa *${prefix}setlog* dentro de un grupo para elegir ese grupo.\n` +
          `• *${prefix}setlog 120363…@g.us* — ID de un grupo.\n` +
          `• *${prefix}setlog 120363…@newsletter* — ID de un canal.\n` +
          `• *${prefix}setlog https://chat.whatsapp.com/…* — enlace de un grupo (el bot se une).\n` +
          `• *${prefix}setlog https://whatsapp.com/channel/…* — enlace de un canal.\n` +
          `• *${prefix}setlog off* — desactivar.`
      );
    }

    if (OFF_WORDS.includes(lower)) {
      saveSettings({ logChat: { jid: '', name: '' } });
      return ctx.reply('✅ Registros externos desactivados.');
    }

    const groupInvite = /chat\.whatsapp\.com\/([A-Za-z0-9]+)/i.exec(arg);
    if (groupInvite) {
      try {
        const jid = await ctx.sock.groupAcceptInvite(groupInvite[1]);
        if (!jid) throw new Error('No se pudo unir al grupo');
        const meta = await getGroupMetadata(ctx.sock, jid, true);
        return setLog(ctx, jid, String(meta?.subject || 'Grupo'));
      } catch (error) {
        return ctx.reply(`《✧》 No pude unirme a ese grupo.\n> ${error?.message || error}`);
      }
    }

    const channelInvite = /whatsapp\.com\/channel\/([A-Za-z0-9]+)/i.exec(arg);
    if (channelInvite) {
      try {
        const meta = await ctx.sock.newsletterMetadata('invite', channelInvite[1]);
        if (!meta?.id) throw new Error('No encontré el canal');
        await ctx.sock.newsletterFollow(meta.id).catch(() => {});
        return setLog(ctx, meta.id, String(meta.name || 'Canal'));
      } catch (error) {
        return ctx.reply(
          `《✧》 No pude obtener ese canal. Prueba con su ID (termina en @newsletter).\n> ${error?.message || error}`
        );
      }
    }

    const jid = lower.replace(/\s+/g, '');
    if (/@g\.us$/.test(jid)) {
      const meta = await getGroupMetadata(ctx.sock, jid, true);
      if (!meta) return ctx.reply('《✧》 El bot no está en ese grupo o el ID no es válido.');
      return setLog(ctx, jid, String(meta.subject || 'Grupo'));
    }
    if (/@newsletter$/.test(jid)) {
      const meta = await ctx.sock.newsletterMetadata('jid', jid).catch(() => null);
      if (!meta) return ctx.reply('《✧》 No encontré ese canal. El bot debe seguirlo.');
      await ctx.sock.newsletterFollow(jid).catch(() => {});
      return setLog(ctx, jid, String(meta.name || 'Canal'));
    }
    if (/@s\.whatsapp\.net$/.test(jid)) {
      return setLog(ctx, jid, `+${digits(jid)}`);
    }

    return ctx.reply(
      `《✧》 No reconocí ese destino.\n✎ Usa un ID de grupo o canal, o un enlace de invitación. Escribe *${prefix}setlog* para ver las opciones.`
    );
  }
};
