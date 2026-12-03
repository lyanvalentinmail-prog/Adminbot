import db from './store.ts';
import { sweepHistory } from './moderation.ts';
import { rememberMessage } from './msgstore.ts';
import { smsg } from './simple.ts';

/** Guarda mensajes históricos que WhatsApp haya sincronizado, sin ejecutar comandos ni sanciones. */
export async function ingestHistory(sock: any, messages: any[]): Promise<void> {
    const groups = new Set<string>();
    for (const raw of messages || []) {
        try {
            if (!raw?.key?.remoteJid?.endsWith('@g.us') || !raw.key.id || !raw.message) continue;
            const m = await smsg(sock, raw);
            if (!m?.sender) continue;
            rememberMessage(m);
            groups.add(m.chat);
        } catch (error: any) {
            console.error('[ HISTORIAL ] No se pudo guardar un mensaje:', error?.message || error);
        }
    }
    for (const jid of groups) {
        const group = db.peekGroup(jid);
        if (!group || (!Object.values(group.anti).some(Boolean) && !Object.values(group.block).some(Boolean) && !Object.keys(group.lockedStickers).length)) continue;
        try {
            await sweepHistory(sock, jid, { kind: 'active' });
        } catch (error: any) {
            console.error('[ HISTORIAL ] No se pudo revisar el grupo:', error?.message || error);
        }
    }
}
