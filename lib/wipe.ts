import fs from 'node:fs';
import path from 'node:path';
import { ROOT, SETTINGS_FILE, SESSIONS_DIR, DATABASE_DIR, TMP_DIR, loadSettings, saveSettings } from './settings.ts';
import { dirUsage } from './sessions.ts';

/**
 * Eliminación de datos del bot desde el panel ("Eliminar datos") o por
 * línea de comandos (`npm run reset`).
 */

export interface WipeOptions {
    database: boolean;
    sessions: boolean;
    settings: boolean;
    temp: boolean;
    /** Al restablecer ajustes conserva los dueños y la sesión activa. */
    keepOwners?: boolean;
}

export const WIPE_PRESETS = {
    all: { database: true, sessions: true, settings: true, temp: true },
    keepSession: { database: true, sessions: false, settings: true, temp: true, keepOwners: true },
    database: { database: true, sessions: false, settings: false, temp: true },
    settings: { database: false, sessions: false, settings: true, temp: false },
    temp: { database: false, sessions: false, settings: false, temp: true }
} satisfies Record<string, WipeOptions>;

export interface DataSummary {
    database: { exists: boolean; bytes: number; groups: number; users: number };
    sessions: { exists: boolean; count: number; bytes: number };
    settings: { exists: boolean; bytes: number };
    temp: { exists: boolean; files: number; bytes: number };
    totalBytes: number;
    hasAnyData: boolean;
}

const fileSize = (file: string): number => {
    try {
        return fs.statSync(file).size;
    } catch {
        return 0;
    }
};

export const DB_FILE = path.join(DATABASE_DIR, 'db.json');

export function inspectBotData(): DataSummary {
    const summary: DataSummary = {
        database: { exists: fs.existsSync(DB_FILE), bytes: 0, groups: 0, users: 0 },
        sessions: { exists: fs.existsSync(SESSIONS_DIR), count: 0, bytes: 0 },
        settings: { exists: fs.existsSync(SETTINGS_FILE), bytes: fileSize(SETTINGS_FILE) },
        temp: { exists: fs.existsSync(TMP_DIR), files: 0, bytes: 0 },
        totalBytes: 0,
        hasAnyData: false
    };

    summary.database.bytes = fileSize(DB_FILE);
    if (summary.database.exists) {
        try {
            const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
            summary.database.groups = Object.keys(raw?.groups || {}).length;
            summary.database.users = Object.keys(raw?.users || {}).length;
        } catch {}
    }

    if (summary.sessions.exists) {
        try {
            summary.sessions.count = fs.readdirSync(SESSIONS_DIR, { withFileTypes: true }).filter(e => e.isDirectory()).length;
        } catch {}
        const usage = dirUsage(SESSIONS_DIR);
        summary.sessions.bytes = usage.size;
    }

    if (summary.temp.exists) {
        const usage = dirUsage(TMP_DIR);
        summary.temp.files = usage.files;
        summary.temp.bytes = usage.size;
    }

    summary.totalBytes =
        summary.database.bytes + summary.sessions.bytes + summary.settings.bytes + summary.temp.bytes;
    summary.hasAnyData = summary.totalBytes > 0;
    return summary;
}

export function wipeBotData(options: WipeOptions): { ok: boolean; removed: string[]; failed: string[]; freedBytes: number } {
    const before = inspectBotData();
    const removed: string[] = [];
    const failed: string[] = [];

    const remove = (target: string, label: string, recursive: boolean) => {
        if (!fs.existsSync(target)) return;
        try {
            if (recursive) fs.rmSync(target, { recursive: true, force: true });
            else fs.rmSync(target, { force: true });
            removed.push(label);
        } catch {
            failed.push(label);
        }
    };

    const current = loadSettings();

    if (options.database) {
        remove(DATABASE_DIR, 'base de datos', true);
    }
    if (options.sessions) {
        remove(SESSIONS_DIR, 'sesiones', true);
    }
    if (options.temp) {
        remove(TMP_DIR, 'temporales', true);
    }
    if (options.settings) {
        remove(SETTINGS_FILE, 'ajustes', false);
        if (options.keepOwners) {
            try {
                saveSettings({ owners: current.owners, activeSession: current.activeSession });
            } catch {}
        }
    }

    const after = inspectBotData();
    return {
        ok: failed.length === 0,
        removed,
        failed,
        freedBytes: Math.max(0, before.totalBytes - after.totalBytes)
    };
}

export const formatDataBytes = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    const value = bytes / Math.pow(1024, i);
    return `${value >= 100 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
};

/** Tamaño del proyecto (sin node_modules ni .git). */
export const projectSize = (): number => dirUsage(ROOT, new Set(['node_modules', '.git'])).size;
