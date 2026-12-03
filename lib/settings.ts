import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Ajustes personalizables de AdminBot.
 *
 * Se guardan en `settings.json` (ignorado por git) para que el panel de
 * `npm start` pueda cambiarlos sin tocar el código y sin provocar conflictos
 * al actualizar con `git pull`. El bot los recarga en caliente.
 */

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SETTINGS_FILE = process.env.ADMINBOT_SETTINGS_FILE || path.join(ROOT, 'settings.json');
export const SESSIONS_DIR = path.join(ROOT, 'sessions');
export const DATABASE_DIR = path.join(ROOT, 'database');
export const TMP_DIR = path.join(ROOT, 'tmp');

export type LogMode = 'detallado' | 'compacto' | 'apagado';
export const LOG_MODES: LogMode[] = ['detallado', 'compacto', 'apagado'];

/** Qué hace el bot cuando un miembro alcanza el límite de advertencias. */
export type WarnAction = 'kick' | 'ban' | 'mute' | 'none';
export const WARN_ACTIONS: WarnAction[] = ['kick', 'ban', 'mute', 'none'];
export const WARN_ACTION_NAMES: Record<WarnAction, string> = {
    kick: 'Expulsar',
    ban: 'Expulsar y banear',
    mute: 'Silenciar 1 hora',
    none: 'Nada (solo avisar)'
};

/** Grupo de WhatsApp guardado con su nombre para mostrarlo en el panel. */
export interface GroupRef {
    jid: string;
    name: string;
}

export interface Settings {
    botName: string;
    devName: string;
    prefix: string;
    /** Números de los dueños del bot (solo dígitos, con código de país). */
    owners: string[];
    logMode: LogMode;
    autoRestart: boolean;
    activeSession: string;
    /** Modo mantenimiento: el bot solo responde a los dueños. */
    maintenance: boolean;
    /**
     * Grupo donde se escriben los comandos y grupo donde se aplican.
     * Vacíos = cada comando se aplica en el grupo donde se escribe.
     */
    groups: {
        command: GroupRef;
        admin: GroupRef;
    };
    /** Grupo o canal donde el bot envía los registros de moderación. */
    logChat: GroupRef;
    /** Valores por defecto de los grupos nuevos. */
    defaults: {
        warnLimit: number;
        warnAction: WarnAction;
        antispamLimit: number;
        antifloodLimit: number;
    };
}

export const defaultSettings: Settings = {
    botName: 'AdminBot',
    devName: 'Lyan',
    prefix: '.',
    owners: [],
    logMode: 'compacto',
    autoRestart: true,
    activeSession: 'principal',
    maintenance: false,
    groups: {
        command: { jid: '', name: '' },
        admin: { jid: '', name: '' }
    },
    logChat: { jid: '', name: '' },
    defaults: {
        warnLimit: 3,
        warnAction: 'kick',
        antispamLimit: 6,
        antifloodLimit: 8
    }
};

export const cleanNumber = (value: unknown): string => String(value ?? '').replace(/\D/g, '');

export const isValidSessionName = (name: string): boolean => /^[a-zA-Z0-9_-]{1,24}$/.test(name);

const cleanText = (value: unknown, fallback: string, max: number): string => {
    if (typeof value !== 'string') return fallback;
    const text = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
    return text || fallback;
};

const clampInt = (value: unknown, fallback: number, min: number, max: number): number => {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
};

/** Normaliza un JID de grupo (@g.us), usuario (@s.whatsapp.net), canal (@newsletter) o número. */
export function cleanChatJid(value: unknown): string {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return '';
    if (/^[0-9-]{8,40}@g\.us$/.test(trimmed)) return trimmed;
    if (/^[0-9]{7,20}@s\.whatsapp\.net$/.test(trimmed)) return `${cleanNumber(trimmed.split('@')[0])}@s.whatsapp.net`;
    if (/^[0-9]{8,30}@newsletter$/.test(trimmed)) return trimmed;
    const digits = cleanNumber(trimmed);
    if (digits.length >= 7 && digits.length <= 20) return `${digits}@s.whatsapp.net`;
    return '';
}

function normalizeGroupRef(raw: any): GroupRef {
    const src = raw && typeof raw === 'object' ? raw : {};
    const jid = typeof src.jid === 'string' && src.jid ? cleanChatJid(src.jid) : '';
    return {
        jid,
        name: jid ? cleanText(src.name, '', 80) : ''
    };
}

/** Devuelve siempre un objeto de ajustes completo y válido. */
export function normalizeSettings(raw: any): Settings {
    const src = raw && typeof raw === 'object' ? raw : {};
    const d = defaultSettings;

    const owners: string[] = Array.isArray(src.owners)
        ? Array.from(new Set<string>(src.owners.map(cleanNumber).filter((n: string) => n.length >= 7 && n.length <= 20)))
        : [...d.owners];

    const prefix: string = typeof src.prefix === 'string' && src.prefix.trim()
        ? Array.from<string>(src.prefix.trim())[0]!
        : d.prefix;

    const groups = src.groups && typeof src.groups === 'object' ? src.groups : {};
    const defaults = src.defaults && typeof src.defaults === 'object' ? src.defaults : {};

    return {
        botName: cleanText(src.botName, d.botName, 40),
        devName: cleanText(src.devName, d.devName, 40),
        prefix,
        owners,
        logMode: LOG_MODES.includes(src.logMode) ? src.logMode : d.logMode,
        autoRestart: typeof src.autoRestart === 'boolean' ? src.autoRestart : d.autoRestart,
        activeSession: typeof src.activeSession === 'string' && isValidSessionName(src.activeSession)
            ? src.activeSession
            : d.activeSession,
        maintenance: typeof src.maintenance === 'boolean' ? src.maintenance : d.maintenance,
        groups: {
            command: normalizeGroupRef(groups.command),
            admin: normalizeGroupRef(groups.admin)
        },
        logChat: normalizeGroupRef(src.logChat),
        defaults: {
            warnLimit: clampInt(defaults.warnLimit, d.defaults.warnLimit, 1, 50),
            warnAction: WARN_ACTIONS.includes(defaults.warnAction) ? defaults.warnAction : d.defaults.warnAction,
            antispamLimit: clampInt(defaults.antispamLimit, d.defaults.antispamLimit, 2, 50),
            antifloodLimit: clampInt(defaults.antifloodLimit, d.defaults.antifloodLimit, 2, 50)
        }
    };
}

export function loadSettings(): Settings {
    try {
        return normalizeSettings(JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')));
    } catch {
        return normalizeSettings({});
    }
}

/** Guarda los ajustes de forma atómica (escribe a un temporal y renombra). */
export function saveSettings(next: Partial<Settings>): Settings {
    const merged = normalizeSettings({ ...loadSettings(), ...next });
    const tmp = `${SETTINGS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(merged, null, 2) + '\n');
    fs.renameSync(tmp, SETTINGS_FILE);
    return merged;
}

export function resetSettings(keep: Partial<Settings> = {}): Settings {
    const merged = normalizeSettings({ ...defaultSettings, ...keep });
    const tmp = `${SETTINGS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(merged, null, 2) + '\n');
    fs.renameSync(tmp, SETTINGS_FILE);
    return merged;
}

/** Carpeta de la sesión que usa el bot en este proceso. */
export function getSessionDir(): string {
    const fromEnv = process.env.ADMINBOT_SESSION_DIR;
    if (fromEnv) return path.resolve(fromEnv);
    return path.join(SESSIONS_DIR, loadSettings().activeSession);
}

/** Observa `settings.json` y avisa cuando cambia (lo usa el proceso del bot). */
export function watchSettings(onChange: (settings: Settings) => void): void {
    fs.watchFile(SETTINGS_FILE, { interval: 1500, persistent: false }, () => {
        try {
            onChange(loadSettings());
        } catch {}
    });
}
