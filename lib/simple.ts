import { getContentType, normalizeMessageContent, downloadMediaMessage, toNumber } from '@whiskeysockets/baileys';
import P from 'pino';
import { candidateKeys, digits, extractMentions, isBotUser, normalizeJid } from './helpers.ts';

/**
 * Convierte un mensaje crudo de Baileys en un objeto cómodo de usar:
 * texto, tipo, multimedia, menciones, mensaje citado y funciones para
 * responder o reaccionar.
 */

const silentLogger = P({ level: 'silent' }) as any;

/** Normaliza los envoltorios de Baileys y el envoltorio oficial de stickers Lottie. */
export function unwrapContent(message: any): any {
    let content = message;
    // Baileys 7 no desenvuelve lottieStickerMessage. Limitar la profundidad
    // evita ciclos o mensajes malformados y permite envoltorios anidados.
    for (let i = 0; i < 10 && content; i++) {
        const normalized = normalizeMessageContent(content);
        if (!normalized) return null;
        const lottie = normalized.lottieStickerMessage?.message;
        if (!lottie || lottie === normalized) return normalized;
        content = lottie;
    }
    return content || null;
}

/** Si un mensaje combina sticker y audio, el sticker tiene prioridad para moderación. */
function contentType(content: any): string {
    if (content?.stickerMessage) return 'stickerMessage';
    if (content?.stickerPackMessage) return 'stickerPackMessage';
    // Algunos emisores pueden enviar el envoltorio sin contenido decodificado.
    if (content?.lottieStickerMessage) return 'lottieStickerMessage';
    return getContentType(content) || '';
}

/** Tipo de multimedia normalizado de un mensaje. */
export function mediaTypeOf(content: any, type: string): string | null {
    switch (type) {
        case 'imageMessage':
            return 'photo';
        case 'videoMessage':
            return content?.videoMessage?.gifPlayback ? 'gif' : 'video';
        case 'ptvMessage':
            return 'video';
        case 'audioMessage':
            return content?.audioMessage?.ptt ? 'voice' : 'audio';
        case 'stickerMessage':
        case 'stickerPackMessage':
        case 'lottieStickerMessage':
            return 'sticker';
        case 'documentMessage':
            return 'document';
        default:
            return null;
    }
}

/** Texto (o pie de foto) de un mensaje. */
export function extractText(content: any, type: string): string {
    if (!content || !type) return '';
    const msg = content[type];
    switch (type) {
        case 'conversation':
            return String(content.conversation || '');
        case 'extendedTextMessage':
            return String(msg?.text || '');
        case 'imageMessage':
        case 'videoMessage':
        case 'ptvMessage':
        case 'documentMessage':
            return String(msg?.caption || '');
        case 'buttonsResponseMessage':
            return String(msg?.selectedButtonId || msg?.selectedDisplayText || '');
        case 'templateButtonReplyMessage':
            return String(msg?.selectedId || msg?.selectedDisplayText || '');
        case 'listResponseMessage':
            return String(msg?.singleSelectReply?.selectedRowId || msg?.title || '');
        case 'interactiveResponseMessage': {
            const params = msg?.nativeFlowResponseMessage?.paramsJson;
            if (typeof params === 'string') {
                try {
                    const parsed = JSON.parse(params);
                    return String(parsed?.id || parsed?.name || '');
                } catch {}
            }
            return '';
        }
        case 'pollCreationMessage':
        case 'pollCreationMessageV2':
        case 'pollCreationMessageV3':
            return String(msg?.name || '');
        default:
            return '';
    }
}

/** Hash SHA-256 (hex) del sticker de un mensaje; '' si no es un sticker. */
export function stickerHash(content: any, type: string): string {
    if (type !== 'stickerMessage') return '';
    const sha = content?.stickerMessage?.fileSha256;
    if (!sha) return '';
    try {
        return Buffer.from(sha as any).toString('hex');
    } catch {
        return '';
    }
}

function contextInfoOf(content: any, type: string): any {
    const msg = content?.[type];
    if (msg && typeof msg === 'object' && msg.contextInfo) return msg.contextInfo;
    return content?.extendedTextMessage?.contextInfo || null;
}

function serializeQuoted(sock: any, m: any, contextInfo: any): any | null {
    const quotedContent = unwrapContent(contextInfo?.quotedMessage);
    if (!quotedContent) return null;

    const type = contentType(quotedContent);
    const participant = String(contextInfo.participant || '');
    const fromMe = participant ? isBotUser(sock, candidateKeys([participant])) : false;
    const key = {
        remoteJid: m.chat,
        id: contextInfo.stanzaId,
        participant: m.isGroup ? participant : undefined,
        fromMe
    };

    return {
        key,
        id: contextInfo.stanzaId,
        sender: participant ? normalizeJid(participant) : '',
        senderKeys: candidateKeys([participant]),
        fromMe,
        message: quotedContent,
        type,
        msg: quotedContent[type],
        text: extractText(quotedContent, type),
        mediaType: mediaTypeOf(quotedContent, type),
        stickerHash: stickerHash(quotedContent, type),
        mentionedJid: contextInfoOf(quotedContent, type)?.mentionedJid || [],
        /** Objeto con la forma que espera Baileys para descargar la multimedia. */
        raw: { key, message: { [type]: quotedContent[type] } }
    };
}

export async function smsg(sock: any, raw: any): Promise<any | null> {
    const key = raw?.key;
    if (!key || !raw?.message) return null;

    const content = unwrapContent(raw.message);
    if (!content) return null;
    const type = contentType(content);
    if (!type) return null;

    const chat = normalizeJid(key.remoteJid);
    if (!chat) return null;
    const isGroup = chat.endsWith('@g.us');
    const fromMe = Boolean(key.fromMe);

    let sender: string;
    if (isGroup) {
        sender = normalizeJid(key.participant || key.participantAlt || '');
    } else {
        sender = fromMe ? normalizeJid(sock?.user?.id) : chat;
    }

    // En grupos LID el remitente llega como @lid: se intenta recuperar su número.
    let senderAlt = normalizeJid(key.participantAlt || key.remoteJidAlt || '');
    if (!senderAlt && sender.endsWith('@lid')) {
        try {
            const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(sender);
            if (pn) senderAlt = normalizeJid(pn);
        } catch {}
    }

    const contextInfo = contextInfoOf(content, type);
    const text = extractText(content, type);
    const mediaType = mediaTypeOf(content, type);
    const timestamp = toNumber(raw.messageTimestamp) * 1000 || Date.now();

    const m: any = {
        raw,
        key,
        id: key.id,
        chat,
        isGroup,
        sender,
        senderAlt,
        senderKeys: candidateKeys([sender, senderAlt, key.participant, key.participantAlt]),
        pushName: String(raw.pushName || ''),
        fromMe,
        timestamp,
        type,
        mtype: type,
        msg: content[type],
        message: content,
        text,
        body: text,
        mediaType,
        isMedia: Boolean(mediaType),
        stickerHash: stickerHash(content, type),
        mentionedJid: (contextInfo?.mentionedJid || []).map((jid: string) => normalizeJid(jid)).filter(Boolean),
        quoted: contextInfo?.quotedMessage ? serializeQuoted(sock, { chat, isGroup }, contextInfo) : null,
        isViewOnce: Boolean(content?.viewOnceMessage || content?.viewOnceMessageV2 || content?.[type]?.viewOnce),

        /** Responde al mensaje citando el original. */
        reply: async (text: any, options: any = {}) => {
            const body = String(text ?? '');
            const mentions = options.mentions || extractMentions(body);
            return sock.sendMessage(
                chat,
                { text: body, mentions, ...(options.extra || {}) },
                { quoted: options.quoted === false ? undefined : raw }
            );
        },

        react: async (emoji: string) => {
            return sock.sendMessage(chat, { react: { text: emoji, key } });
        },

        /** Descarga la multimedia del mensaje (o del mensaje citado). */
        download: async (quoted = false) => {
            const target = quoted ? m.quoted?.raw : raw;
            if (!target) return null;
            return downloadMediaMessage(target, 'buffer', {}, { reuploadRequest: (msg: any) => sock.updateMediaMessage(msg), logger: silentLogger });
        }
    };

    return m;
}

/** Borra un mensaje (el bot debe ser administrador para borrar los ajenos). */
export async function deleteMessage(sock: any, m: any): Promise<boolean> {
    try {
        await sock.sendMessage(m.chat, {
            delete: {
                remoteJid: m.chat,
                id: m.id,
                fromMe: Boolean(m.fromMe),
                participant: m.isGroup && !m.fromMe ? m.key?.participant || m.key?.participantAlt || m.sender : undefined
            }
        });
        return true;
    } catch {
        return false;
    }
}

/** Borra un mensaje del registro reciente por su clave. */
export async function deleteStoredMessage(sock: any, chat: string, entry: { id: string; fromMe: boolean; participant: string }): Promise<boolean> {
    try {
        await sock.sendMessage(chat, {
            delete: {
                remoteJid: chat,
                id: entry.id,
                fromMe: entry.fromMe,
                participant: entry.fromMe ? undefined : entry.participant
            }
        });
        return true;
    } catch {
        return false;
    }
}

export { digits };
