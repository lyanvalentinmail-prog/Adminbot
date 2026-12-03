import { listCommands } from './loader.ts';
import type { CommandEntry } from './loader.ts';

/**
 * Estructura del menú: categorías y orden de los comandos dentro de cada una.
 * Los comandos que no estén en la lista aparecen al final de su categoría.
 */

export interface Category {
    id: string;
    title: string;
    icon: string;
    order: string[];
}

export const CATEGORIES: Category[] = [
    {
        id: 'advertencias',
        title: 'Advertencias',
        icon: '⚠️',
        order: ['warn', 'unwarn', 'warns', 'clearwarns', 'warnlimit']
    },
    {
        id: 'sanciones',
        title: 'Sanciones',
        icon: '🔨',
        order: ['ban', 'unban', 'tempban', 'kick', 'mute', 'unmute']
    },
    {
        id: 'anti',
        title: 'Anti',
        icon: '🛡️',
        order: ['anti', 'antilink', 'antispam', 'antiflood', 'antibot', 'antitag', 'antipalabra', 'addpalabra', 'delpalabra']
    },
    {
        id: 'bloqueadores',
        title: 'Bloqueadores',
        icon: '🚫',
        order: ['antisticker', 'antigif', 'antifoto', 'antivideo', 'antiaudio', 'antidocument', 'antivoice', 'locks', 'unlocks']
    },
    {
        id: 'grupo',
        title: 'Control del grupo',
        icon: '🏘️',
        order: ['close', 'open', 'time', 'clear', 'setadmin', 'tagall']
    },
    {
        id: 'info',
        title: 'Info de usuarios',
        icon: '👤',
        order: ['userinfo', 'id', 'infogroup', 'modlogs', 'logs', 'report']
    },
    {
        id: 'config',
        title: 'Config',
        icon: '⚙️',
        order: ['setwelcome', 'setgoodbye', 'setlog', 'setprefix', 'backup', 'maintenance', 'setgroup']
    },
    {
        id: 'avanzada',
        title: 'ConfigAvanzada',
        icon: '🧩',
        order: ['maxwarn', 'warnaction', 'antispamlimit', 'antifloodlimit', 'whitelist', 'unwhitelist', 'resetsettings']
    },
    {
        id: 'utilidades',
        title: 'Utilidades y ayuda',
        icon: '📚',
        order: ['help', 'commands', 'ping', 'botinfo', 'uptime', 'menu']
    }
];

const categoryById = new Map(CATEGORIES.map(category => [category.id, category]));

/** Busca una categoría por su nombre, título o alias. */
export function findCategory(query: string): Category | null {
    const value = String(query || '').toLowerCase().trim();
    if (!value) return null;
    if (categoryById.has(value)) return categoryById.get(value)!;
    const aliases: Record<string, string> = {
        warn: 'advertencias',
        adv: 'advertencias',
        sanction: 'sanciones',
        bloqueador: 'bloqueadores',
        block: 'bloqueadores',
        control: 'grupo',
        grupos: 'grupo',
        usuarios: 'info',
        conf: 'config',
        configavanzada: 'avanzada',
        avanzada: 'avanzada',
        utils: 'utilidades',
        ayuda: 'utilidades'
    };
    const id = aliases[value] || value;
    return categoryById.get(id) || CATEGORIES.find(category => category.title.toLowerCase() === value) || null;
}

/** Comandos de una categoría en el orden del menú. */
export function commandsOf(category: Category): CommandEntry[] {
    const all = listCommands().filter(entry => entry.category === category.id);
    return all.sort((a, b) => {
        const ia = category.order.indexOf(a.command);
        const ib = category.order.indexOf(b.command);
        if (ia === -1 && ib === -1) return a.command.localeCompare(b.command);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });
}

/** Comandos de una categoría que no están en la lista del menú (para avisar si falta alguno). */
export function extraCommands(category: Category): CommandEntry[] {
    return listCommands().filter(entry => entry.category === category.id && !category.order.includes(entry.command));
}

/** Línea de un comando en el menú: ".warn >etiquetar/número<". */
export function commandLine(entry: CommandEntry, prefix: string): string {
    return `${prefix}${entry.command}${entry.usage ? ` ${entry.usage}` : ''}`;
}

/** Categorías que tienen al menos un comando cargado. */
export function usedCategories(): Category[] {
    const loaded = new Set(listCommands().map(entry => entry.category));
    return CATEGORIES.filter(category => loaded.has(category.id));
}

/** Permisos que necesita un comando, en texto. */
export function permissionsOf(entry: CommandEntry): string {
    const parts: string[] = [];
    if (entry.isOwner) parts.push('solo el dueño del bot');
    else if (entry.isAdmin) parts.push('administradores del grupo o dueño del bot');
    if (entry.botAdmin) parts.push('el bot debe ser administrador');
    if (!entry.isOwner && !entry.isAdmin && entry.isGroup) parts.push('solo en grupos');
    return parts.length ? parts.join(' · ') : 'cualquier miembro';
}
