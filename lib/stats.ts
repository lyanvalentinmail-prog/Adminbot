import fs from 'node:fs';
import os from 'node:os';
import { ROOT, SESSIONS_DIR } from './settings.ts';
import { dirUsage } from './sessions.ts';
import { DB_FILE } from './wipe.ts';

/**
 * Estadísticas para el dashboard del panel. Lee `database/db.json` en modo
 * solo lectura, así que funciona con el bot encendido o apagado.
 */

export interface Stats {
    takenAt: number;
    dbAvailable: boolean;
    groups: number;
    users: number;
    warns: number;
    bans: number;
    mutes: number;
    logs: number;
    lockedStickers: number;
    totalCommands: number;
    totalMessages: number;
    storage: {
        database: number;
        sessions: number;
        project: number;
        diskFree: number;
        diskTotal: number;
    };
    system: {
        memTotal: number;
        memUsed: number;
        load: number;
        cpus: number;
        node: string;
        platform: string;
    };
}

export async function collectStats(): Promise<Stats> {
    const stats: Stats = {
        takenAt: Date.now(),
        dbAvailable: false,
        groups: 0,
        users: 0,
        warns: 0,
        bans: 0,
        mutes: 0,
        logs: 0,
        lockedStickers: 0,
        totalCommands: 0,
        totalMessages: 0,
        storage: { database: 0, sessions: 0, project: 0, diskFree: 0, diskTotal: 0 },
        system: {
            memTotal: os.totalmem(),
            memUsed: os.totalmem() - os.freemem(),
            load: os.loadavg()[0] || 0,
            cpus: os.cpus().length,
            node: process.version,
            platform: `${os.platform()} ${os.arch()}`
        }
    };

    try {
        if (fs.existsSync(DB_FILE)) {
            const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
            const groups = Object.values(raw?.groups || {}) as any[];
            stats.groups = groups.length;
            stats.users = Object.keys(raw?.users || {}).length;
            for (const group of groups) {
                stats.warns += Object.values(group.warns || {}).reduce(
                    (sum: number, list: any) => sum + (Array.isArray(list) ? list.length : 0),
                    0
                );
                stats.bans += Object.keys(group.bans || {}).length;
                stats.mutes += Object.keys(group.mutes || {}).length;
                stats.logs += Array.isArray(group.logs) ? group.logs.length : 0;
                stats.lockedStickers += Object.keys(group.lockedStickers || {}).length;
                stats.totalMessages += Number(group.messages) || 0;
                stats.totalCommands += Number(group.commands) || 0;
            }
            stats.dbAvailable = true;
        }
    } catch {}

    try {
        stats.storage.database = fs.statSync(DB_FILE).size;
    } catch {}
    stats.storage.sessions = dirUsage(SESSIONS_DIR).size;
    stats.storage.project = dirUsage(ROOT, new Set(['node_modules', '.git'])).size;

    try {
        const fsStats = fs.statfsSync(ROOT);
        stats.storage.diskFree = Number(fsStats.bavail) * Number(fsStats.bsize);
        stats.storage.diskTotal = Number(fsStats.blocks) * Number(fsStats.bsize);
    } catch {}

    return stats;
}
