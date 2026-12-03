import fs from 'node:fs';
import db from '#db';
import { ROOT, loadSettings } from '#settings';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  return `${value >= 100 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

export default {
  command: ['backup', 'copia'],
  category: 'config',
  description: 'Envía una copia de seguridad de la configuración y la base de datos.',
  usage: '',
  isOwner: true,
  run: async ctx => {
    let version = '1.0.0';
    try {
      version = JSON.parse(fs.readFileSync(`${ROOT}/package.json`, 'utf8')).version || version;
    } catch {}

    const now = new Date();
    const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const payload = {
      bot: ctx.settings.botName,
      version,
      createdAt: now.toISOString(),
      settings: loadSettings(),
      database: db.export()
    };
    const buffer = Buffer.from(JSON.stringify(payload, null, 2));

    await ctx.sock.sendMessage(
      ctx.chat,
      {
        document: buffer,
        fileName: `adminbot-backup-${stamp}.json`,
        mimetype: 'application/json',
        caption:
          `📦 *Copia de seguridad de ${ctx.settings.botName}*\n` +
          `› Versión: ${version}\n` +
          `› Fecha: ${now.toLocaleString('es-ES')}\n` +
          `› Tamaño: ${formatBytes(buffer.length)}`
      },
      { quoted: ctx.msg.raw }
    );
    return null;
  }
};
