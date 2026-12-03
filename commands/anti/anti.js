import db, { ANTI_KEYS, BLOCK_KEYS } from '#db';

const ANTI_LABELS = {
  antilink: 'Anti-enlaces',
  antispam: 'Anti-spam',
  antiflood: 'Anti-flood',
  antibot: 'Anti-bots',
  antitag: 'Anti-etiquetas',
  antipalabra: 'Anti-palabras'
};

const BLOCK_LABELS = {
  sticker: 'Anti-sticker',
  gif: 'Anti-GIF',
  photo: 'Anti-foto',
  video: 'Anti-video',
  audio: 'Anti-audio',
  document: 'Anti-documento',
  voice: 'Anti-nota de voz'
};

export default {
  command: ['anti', 'antistatus', 'protecciones'],
  category: 'anti',
  description: 'Muestra qué protecciones están activas en el grupo.',
  usage: '',
  isGroup: true,
  run: async ctx => {
    const data = db.group(ctx.group.jid);
    const mark = value => (value ? '✅' : '⭕');

    const anti = ANTI_KEYS.map(key => `${mark(data.anti[key])} ${ANTI_LABELS[key]}`).join('\n');
    const block = BLOCK_KEYS.map(key => `${mark(data.block[key])} ${BLOCK_LABELS[key]}`).join('\n');
    const locked = Object.keys(data.lockedStickers).length;

    return ctx.reply(
      `🛡️ *Protecciones de ${ctx.group.name}*\n\n` +
        `*Anti*\n${anti}\n\n` +
        `*Bloqueadores*\n${block}\n` +
        `🔒 Stickers bloqueados: *${locked}*\n\n` +
        `✎ Activa o desactiva con *${ctx.usedPrefix}<nombre> on/off*`
    );
  }
};
