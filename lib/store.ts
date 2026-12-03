import fs from 'node:fs';
import path from 'node:path';
import { DATABASE_DIR, loadSettings } from './settings.ts';
import type { WarnAction } from './settings.ts';
import { MAX_BLOCKED_WORDS, parseBlockedWord } from './words.ts';

/**
 * Base de datos de AdminBot: un único archivo JSON (`database/db.json`) con
 * la configuración de cada grupo, las sanciones y los registros.
 *
 * Todo se mantiene en memoria y se guarda de forma atómica (escribe a un
 * temporal y renombra) para que el archivo nunca quede a medias.
 */

export type AntiKey = 'antilink' | 'antispam' | 'antiflood' | 'antibot' | 'antitag' | 'antipalabra';
export type BlockKey = 'sticker' | 'gif' | 'photo' | 'video' | 'audio' | 'document' | 'voice';

export const ANTI_KEYS: AntiKey[] = ['antilink', 'antispam', 'antiflood', 'antibot', 'antitag', 'antipalabra'];
export const BLOCK_KEYS: BlockKey[] = ['sticker', 'gif', 'photo', 'video', 'audio', 'document', 'voice'];

export interface WarnEntry {
    reason: string;
    by: string;
    byName: string;
    at: number;
}

export interface Sanction {
    by: string;
    byName: string;
    reason: string;
    at: number;
    /** 0 = permanente; si no, fecha (ms) en la que termina. */
    until: number;
}

export interface ModLog {
    type: string;
    user: string;
    userName: string;
    by: string;
    byName: string;
    reason: string;
    at: number;
}

export interface LockedSticker {
    by: string;
    byName: string;
    at: number;
}

export interface WhitelistEntry {
    name: string;
    by: string;
    at: number;
}

export interface GroupData {
    id: string;
    name: string;
    welcome: string;
    goodbye: string;
    warnLimit: number;
    warnAction: WarnAction;
    antispamLimit: number;
    antifloodLimit: number;
    anti: Record<AntiKey, boolean>;
    /** Palabras prohibidas normalizadas para este grupo. */
    blockedWords: string[];
    block: Record<BlockKey, boolean>;
    /** Sticker bloqueados con .locks: hash SHA-256 → datos. */
    lockedStickers: Record<string, LockedSticker>;
    /** Usuarios exentos de las protecciones: clave (dígitos) → datos. */
    whitelist: Record<string, WhitelistEntry>;
    bans: Record<string, Sanction>;
    mutes: Record<string, Sanction>;
    warns: Record<string, WarnEntry[]>;
    logs: ModLog[];
    messages: number;
    commands: number;
    /** .time: momento (ms) en que el grupo debe volver a abrirse; 0 = sin temporizador. */
    closeUntil: number;
    closeBy: string;
    createdAt: number;
}

export interface UserData {
    name: string;
    messages: number;
    commands: number;
    lastSeen: number;
}

export interface Database {
    version: number;
    groups: Record<string, GroupData>;
    users: Record<string, UserData>;
    meta: {
        totalCommands: number;
        totalMessages: number;
    };
}

const MAX_LOGS = 400;
const SAVE_DELAY = 400;

const DB_FILE = process.env.ADMINBOT_DB_FILE || path.join(DATABASE_DIR, 'db.json');

function emptyDatabase(): Database {
    return { version: 1, groups: {}, users: {}, meta: { totalCommands: 0, totalMessages: 0 } };
}

function defaultGroup(id: string, name = ''): GroupData {
    const defaults = loadSettings().defaults;
    return {
        id,
        name,
        welcome: '',
        goodbye: '',
        warnLimit: defaults.warnLimit,
        warnAction: defaults.warnAction,
        antispamLimit: defaults.antispamLimit,
        antifloodLimit: defaults.antifloodLimit,
        anti: { antilink: false, antispam: false, antiflood: false, antibot: false, antitag: false, antipalabra: false },
        blockedWords: [],
        block: {
            sticker: false,
            gif: false,
            photo: false,
            video: false,
            audio: false,
            document: false,
            voice: false
        },
        lockedStickers: {},
        whitelist: {},
        bans: {},
        mutes: {},
        warns: {},
        logs: [],
        messages: 0,
        commands: 0,
        closeUntil: 0,
        closeBy: '',
        createdAt: Date.now()
    };
}

/** Repara un grupo guardado con una versión anterior o incompleta. */
function normalizeGroup(raw: any, id: string): GroupData {
    const base = defaultGroup(id, typeof raw?.name === 'string' ? raw.name : '');
    if (!raw || typeof raw !== 'object') return base;

    const group: GroupData = {
        ...base,
        ...raw,
        id,
        anti: { ...base.anti, ...(raw.anti || {}) },
        blockedWords: Array.isArray(raw.blockedWords)
            ? Array.from(new Set<string>(raw.blockedWords.map(parseBlockedWord).filter((word: string | null): word is string => Boolean(word)))).slice(0, MAX_BLOCKED_WORDS)
            : [],
        block: { ...base.block, ...(raw.block || {}) },
        lockedStickers: raw.lockedStickers && typeof raw.lockedStickers === 'object' ? raw.lockedStickers : {},
        whitelist: raw.whitelist && typeof raw.whitelist === 'object' ? raw.whitelist : {},
        bans: raw.bans && typeof raw.bans === 'object' ? raw.bans : {},
        mutes: raw.mutes && typeof raw.mutes === 'object' ? raw.mutes : {},
        warns: raw.warns && typeof raw.warns === 'object' ? raw.warns : {},
        logs: Array.isArray(raw.logs) ? raw.logs : []
    };

    for (const key of Object.keys(group.warns)) {
        if (!Array.isArray(group.warns[key])) group.warns[key] = [];
    }
    return group;
}

function normalizeDatabase(raw: any): Database {
    const data = emptyDatabase();
    if (!raw || typeof raw !== 'object') return data;

    for (const [id, group] of Object.entries(raw.groups || {})) {
        if (typeof id === 'string' && id) data.groups[id] = normalizeGroup(group, id);
    }
    for (const [key, user] of Object.entries(raw.users || {})) {
        if (typeof key !== 'string' || !key) continue;
        const src = user && typeof user === 'object' ? (user as any) : {};
        data.users[key] = {
            name: typeof src.name === 'string' ? src.name : '',
            messages: Number(src.messages) || 0,
            commands: Number(src.commands) || 0,
            lastSeen: Number(src.lastSeen) || 0
        };
    }
    data.meta.totalCommands = Number(raw.meta?.totalCommands) || 0;
    data.meta.totalMessages = Number(raw.meta?.totalMessages) || 0;
    return data;
}

function readDatabase(): Database {
    try {
        return normalizeDatabase(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
    } catch {
        return emptyDatabase();
    }
}

let data: Database = readDatabase();
let saveTimer: NodeJS.Timeout | null = null;

function writeNow(): void {
    if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
    }
    try {
        fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
        const tmp = `${DB_FILE}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data));
        fs.renameSync(tmp, DB_FILE);
    } catch (error: any) {
        console.error('[ DB ] No se pudo guardar la base de datos:', error?.message || error);
    }
}

function scheduleSave(): void {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
        saveTimer = null;
        writeNow();
    }, SAVE_DELAY);
    saveTimer.unref?.();
}

process.on('exit', () => {
    if (saveTimer) writeNow();
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
        if (saveTimer) writeNow();
        process.exit(0);
    });
}

export const db = {
    file: DB_FILE,

    /** Grupo guardado; se crea con los valores por defecto si no existe. */
    group(jid: string): GroupData {
        let group = data.groups[jid];
        if (!group) {
            group = defaultGroup(jid);
            data.groups[jid] = group;
            scheduleSave();
        }
        return group;
    },

    /** Grupo guardado, sin crearlo. */
    peekGroup(jid: string): GroupData | null {
        return data.groups[jid] || null;
    },

    allGroups(): GroupData[] {
        return Object.values(data.groups);
    },

    setGroupName(jid: string, name: string): void {
        if (!name) return;
        const group = this.group(jid);
        if (group.name !== name) {
            group.name = name;
            scheduleSave();
        }
    },

    /** Vuelve a dejar el grupo con los valores por defecto (conserva el nombre). */
    resetGroup(jid: string): GroupData {
        const previous = data.groups[jid];
        data.groups[jid] = defaultGroup(jid, previous?.name || '');
        scheduleSave();
        return data.groups[jid]!;
    },

    user(key: string): UserData {
        let user = data.users[key];
        if (!user) {
            user = { name: '', messages: 0, commands: 0, lastSeen: 0 };
            data.users[key] = user;
            scheduleSave();
        }
        return user;
    },

    peekUser(key: string): UserData | null {
        return data.users[key] || null;
    },

    /** Suma un mensaje al contador del grupo y del usuario. */
    countMessage(groupJid: string | null, userKey: string | null, name = ''): void {
        data.meta.totalMessages++;
        if (groupJid) this.group(groupJid).messages++;
        if (userKey) {
            const user = this.user(userKey);
            user.messages++;
            user.lastSeen = Date.now();
            if (name) user.name = name;
        }
        scheduleSave();
    },

    countCommand(groupJid: string | null, userKey: string | null): void {
        data.meta.totalCommands++;
        if (groupJid) this.group(groupJid).commands++;
        if (userKey) this.user(userKey).commands++;
        scheduleSave();
    },

    addLog(groupJid: string, entry: ModLog): void {
        const group = this.group(groupJid);
        group.logs.push(entry);
        if (group.logs.length > MAX_LOGS) group.logs.splice(0, group.logs.length - MAX_LOGS);
        scheduleSave();
    },

    /** Busca el primer registro que coincida con alguna de las claves del usuario. */
    findRecord<T>(record: Record<string, T>, keys: string[]): T | null {
        for (const key of keys) {
            if (record[key] !== undefined) return record[key]!;
        }
        return null;
    },

    /** Clave existente en un registro para alguna de las claves del usuario. */
    findKey(record: Record<string, unknown>, keys: string[]): string | null {
        for (const key of keys) {
            if (record[key] !== undefined) return key;
        }
        return null;
    },

    /** Resumen rápido para la información del bot. */
    stats(): { groups: number; users: number; totalMessages: number; totalCommands: number } {
        return {
            groups: Object.keys(data.groups).length,
            users: Object.keys(data.users).length,
            totalMessages: data.meta.totalMessages,
            totalCommands: data.meta.totalCommands
        };
    },

    save(): void {
        scheduleSave();
    },

    flush(): void {
        writeNow();
    },

    /** Copia completa para .backup. */
    export(): Database {
        return JSON.parse(JSON.stringify(data));
    },

    /** Reemplaza los datos (al restaurar una copia). */
    import(next: any): void {
        data = normalizeDatabase(next);
        writeNow();
    },

    /** Solo para las pruebas. */
    _reset(): void {
        data = emptyDatabase();
    }
};

export default db;
