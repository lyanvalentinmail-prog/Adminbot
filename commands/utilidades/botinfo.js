import fs from 'node:fs';
import os from 'node:os';
import db from '#db';
import { digits, formatDuration } from '#lib';
import { listCommands } from '#loader';
import { ROOT } from '#settings';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  return `${value >= 100 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

export default {
  command: ['botinfo', 'infobot', 'info'],
  category: 'utilidades',
  description: 'Muestra la información del bot.',
  usage: '',
  run: async ctx => {
    const settings = ctx.settings;
    const stats = db.stats();

    let version = '1.0.0';
    try {
      version = JSON.parse(fs.readFileSync(`${ROOT}/package.json`, 'utf8')).version || version;
    } catch {}

    const number = digits(ctx.sock.user?.id || '');
    const owners = settings.owners.length ? settings.owners.map(owner => `+${owner}`).join(', ') : 'sin configurar';
    const nameOr = ref => (ref.jid ? ref.name || ref.jid : '—');

    const lines = [
      `🤖 *${settings.botName}* · v${version}`,
      `› Número: ${number ? `+${number}` : '—'}`,
      `› Dueños: ${owners}`,
      `› Prefijo: ${settings.prefix}`,
      `› Comandos: ${listCommands().length}`,
      `› Grupos registrados: ${stats.groups}`,
      `› Mensajes recibidos: ${stats.totalMessages}`,
      `› Comandos usados: ${stats.totalCommands}`,
      `› Encendido desde hace: ${formatDuration(process.uptime() * 1000)}`,
      `› Node: ${process.version} · ${os.platform()} ${os.arch()}`,
      `› RAM: ${formatBytes(process.memoryUsage().rss)}`,
      `› Mantenimiento: ${settings.maintenance ? 'activado' : 'desactivado'}`,
      `› Grupo de comandos: ${nameOr(settings.groups.command)}`,
      `› Grupo a administrar: ${nameOr(settings.groups.admin)}`,
      `› Chat de registros: ${nameOr(settings.logChat)}`
    ];

    return ctx.reply(lines.join('\n'));
  }
};
