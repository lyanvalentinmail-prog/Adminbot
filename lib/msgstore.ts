import { candidateKeys } from './helpers.ts';

/**
 * Registro en memoria de los últimos mensajes de cada chat.
 *
 * Sirve para que el bot pueda volver a descifrar mensajes (reintentos de
 * Baileys) y para los comandos que necesitan mensajes recientes, como
 * `.clear` o la limpieza al detectar spam.
 */

export interface StoredMessage {
    id: string;
    fromMe: boolean;
    /** JID del autor (participante) en grupos. */
    participant: string;
    /** Claves posibles del autor (número y LID). */
    keys: string[];
    ts: number;
    /** Datos necesarios para revisar protecciones sobre el historial disponible. */
    message?: any;
    deleted?: boolean;
}

const MAX_PER_CHAT = 300;
const MAX_CONTENT = 1500;

const recent = new Map<string, StoredMessage[]>();
const content = new Map<string, any>();

export function rememberMessage(m: any): void {
    const chat = m?.chat;
    if (!chat || !m?.id) return;

    let list = recent.get(chat);
    if (!list) {
        list = [];
        recent.set(chat, list);
    }
    if (list.some(entry => entry.id === m.id)) return;

    list.push({
        id: m.id,
        fromMe: Boolean(m.fromMe),
        participant: String(m.key?.participant || m.key?.participantAlt || m.sender || ''),
        keys: candidateKeys([m.sender, m.senderAlt, m.key?.participant, m.key?.participantAlt]),
        ts: m.timestamp || Date.now(),
        message: {
            id: m.id, chat: m.chat, key: m.key, raw: m.raw, isGroup: m.isGroup,
            fromMe: m.fromMe, sender: m.sender, senderAlt: m.senderAlt,
            senderKeys: m.senderKeys, pushName: m.pushName, timestamp: m.timestamp,
            text: m.text, type: m.type, msg: m.msg, message: m.message,
            mediaType: m.mediaType, stickerHash: m.stickerHash, mentionedJid: m.mentionedJid
        }
    });
    // Las sincronizaciones históricas pueden llegar fuera de orden.
    list.sort((a, b) => a.ts - b.ts);
    if (list.length > MAX_PER_CHAT) list.splice(0, list.length - MAX_PER_CHAT);

    const key = `${chat}:${m.id}`;
    content.set(key, m.raw?.message);
    if (content.size > MAX_CONTENT) {
        const first = content.keys().next().value;
        if (first !== undefined) content.delete(first);
    }
}

export function getRecentMessages(chat: string): StoredMessage[] {
    return recent.get(chat) || [];
}

/** Últimos mensajes de un chat enviados por un usuario concreto. */
export function getRecentMessagesFrom(chat: string, keys: string[], limit = 10): StoredMessage[] {
    if (!keys.length) return [];
    return getRecentMessages(chat)
        .filter(entry => !entry.fromMe && entry.keys.some(key => keys.includes(key)))
        .slice(-limit);
}

export function markMessageDeleted(chat: string, id: string): void {
    const entry = recent.get(chat)?.find(item => item.id === id);
    if (entry) entry.deleted = true;
}

export function getStoredContent(remoteJid: string, id: string): any {
    return content.get(`${remoteJid}:${id}`);
}

export function clearMessageStore(): void {
    recent.clear();
    content.clear();
}
