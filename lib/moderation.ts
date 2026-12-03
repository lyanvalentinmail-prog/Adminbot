import crypto from 'node:crypto';
import { downloadMediaMessage } from '@whiskeysockets/baileys';
import P from 'pino';
import db from './store.ts';
import type { GroupData, ModLog, Sanction, WarnEntry } from './store.ts';
import { loadSettings } from './settings.ts';
import type { WarnAction } from './settings.ts';
import {
    botKeys,
    candidateKeys,
    digits,
    displayNumber,
    extractMentions,
    formatDate,
    formatDuration,
    getGroupMetadata,
    isAdminParticipant,
    isBotUser,
    mentionOf,
    primaryKey
} from './helpers.ts';
import { deleteMessage, deleteStoredMessage } from './simple.ts';
import { getRecentMessagesFrom } from './msgstore.ts';

/**
 * Motor de moderación: comprueba cada mensaje de grupo contra las
 * protecciones activas (anti-*, bloqueadores, stickers bloqueados y
 * silencios), aplica las sanciones y deja registro de todo.
 */

const silentLogger = P({ level: 'silent' }) as any;

export const ACTION_NAMES: Record<string, string> = {
    warn: 'Advertencia',
    unwarn: 'Advertencia retirada',
    clearwarns: 'Advertencias borradas',
    kick: 'Expulsión',
    ban: 'Baneo',
    unban: 'Baneo retirado',
    tempban: 'Baneo temporal',
    mute: 'Silenciado',
    unmute: 'Silencio retirado',
    antilink: 'Anti-enlaces',
    antispam: 'Anti-spam',
    antiflood: 'Anti-flood',
    antibot: 'Anti-bots',
    antitag: 'Anti-etiquetas',
    sticker: 'Sticker bloqueado',
    gif: 'GIF bloqueado',
    photo: 'Foto bloqueada',
    video: 'Video bloqueado',
    audio: 'Audio bloqueado',
    document: 'Documento bloqueado',
    voice: 'Nota de voz bloqueada',
    lock: 'Sticker bloqueado (.locks)',
    unlock: 'Sticker desbloqueado (.unlocks)',
    whitelist: 'Añadido a la whitelist',
    unwhitelist: 'Quitado de la whitelist',
    settings: 'Configuración',
    join: 'Entrada al grupo',
    leave: 'Salida del grupo',
    promote: 'Nuevo administrador',
    demote: 'Administrador retirado',
    close: 'Grupo cerrado',
    open: 'Grupo abierto'
};

export interface GroupRefLite {
    jid: string;
    name: string;
}

export interface Actor {
    key: string;
    name: string;
}

export interface TargetRef {
    jid: string;
    key: string;
    keys: string[];
    number: string;
    name: string;
}

// ───────────────────────── registros ─────────────────────────

/** Envía un texto al grupo o canal de registros configurado con .setlog. */
export async function sendLog(sock: any, text: string): Promise<boolean> {
    const { logChat } = loadSettings();
    if (!logChat.jid) return false;
    try {
        await sock.sendMessage(logChat.jid, { text, mentions: extractMentions(text) });
        return true;
    } catch (error: any) {
        console.error('[ LOG ] No se pudo enviar el registro:', error?.message || error);
        return false;
    }
}

/** Guarda un registro en la base de datos y lo envía al chat de logs. */
export async function logAction(
    sock: any,
    group: GroupRefLite,
    entry: ModLog,
    options: { silent?: boolean } = {}
): Promise<void> {
    db.addLog(group.jid, entry);
    if (options.silent) return;

    const user = entry.user ? `+${digits(entry.user)}${entry.userName ? ` (${entry.userName})` : ''}` : '—';
    const by = entry.by ? `+${digits(entry.by)}${entry.byName ? ` (${entry.byName})` : ''}` : 'sistema';
    const text = [
        '📋 *Registro de moderación*',
        `› Grupo: ${group.name || group.jid}`,
        `› Acción: ${ACTION_NAMES[entry.type] || entry.type}`,
        `› Usuario: ${user}`,
        `› Por: ${by}`,
        entry.reason ? `› Motivo: ${entry.reason}` : '',
        `› Fecha: ${formatDate(entry.at)}`
    ]
        .filter(Boolean)
        .join('\n');

    await sendLog(sock, text);
}

// ───────────────────────── contexto de protección ─────────────────────────

export interface ProtCtx {
    jid: string;
    name: string;
    group: GroupData;
    metadata: any;
    participants: any[];
    sender: any | null;
    senderJid: string;
    senderKeys: string[];
    senderKey: string;
    senderName: string;
    senderNumber: string;
    isSenderAdmin: boolean;
    isBotAdmin: boolean;
    isOwner: boolean;
    isWhitelisted: boolean;
    /** Si es `true`, ninguna protección debe tocar este mensaje. */
    exempt: boolean;
}

const protCache = new WeakMap<object, Promise<ProtCtx | null>>();

async function buildProtCtx(sock: any, m: any): Promise<ProtCtx | null> {
    if (!m?.isGroup || !m?.chat) return null;
    const metadata = await getGroupMetadata(sock, m.chat);
    if (!metadata) return null;

    const participants: any[] = metadata.participants || [];
    const group = db.group(m.chat);
    if (metadata.subject) db.setGroupName(m.chat, String(metadata.subject));

    const keys: string[] = m.senderKeys?.length ? m.senderKeys : candidateKeys([m.sender]);
    const sender = participants.find(p => candidateKeys(p).some(key => keys.includes(key))) || null;
    const own = botKeys(sock);
    const botParticipant = participants.find(p => candidateKeys(p).some(key => own.includes(key)));

    const isSenderAdmin = isAdminParticipant(sender);
    const isBotAdmin = isAdminParticipant(botParticipant);
    const owners = loadSettings().owners;
    const isOwner = Boolean(m.fromMe) || keys.some(key => owners.includes(key)) || isBotUser(sock, keys);
    const isWhitelisted = keys.some(key => group.whitelist[key]);
    const senderKey = sender ? primaryKey(sender) : digits(m.sender);

    return {
        jid: m.chat,
        name: String(metadata.subject || group.name || 'Grupo'),
        group,
        metadata,
        participants,
        sender,
        senderJid: String(sender?.id || m.sender),
        senderKeys: sender ? candidateKeys(sender) : keys,
        senderKey,
        senderName: String(sender?.name || sender?.notify || m.pushName || ''),
        senderNumber: sender ? displayNumber(sender) : digits(m.sender),
        isSenderAdmin,
        isBotAdmin,
        isOwner,
        isWhitelisted,
        exempt: isOwner || isSenderAdmin || isWhitelisted || !isBotAdmin
    };
}

/** Contexto de protección de un mensaje (se calcula una sola vez por mensaje). */
export function getProtCtx(sock: any, m: any): Promise<ProtCtx | null> {
    let pending = protCache.get(m);
    if (!pending) {
        pending = buildProtCtx(sock, m).catch(() => null);
        protCache.set(m, pending);
    }
    return pending;
}

// ───────────────────────── detectores ─────────────────────────

const LINK_PATTERNS: RegExp[] = [
    /\bhttps?:\/\/\S+/i,
    /\bwww\.\S+/i,
    /\b(?:chat\.whatsapp\.com|wa\.me|whatsapp\.com)\/\S+/i,
    /\b(?:t\.me|telegram\.me|discord\.gg|bit\.ly|cutt\.ly|tinyurl\.com|youtu\.be)\/\S+/i,
    /\b[a-z0-9][a-z0-9-]{1,61}\.(?:com|net|org|io|me|gg|xyz|co|app|dev|info|top|site|online|store|shop|ly|be|to|tv|us|uk|es|mx|ar|uy|br|cl|py|pe|ve|ec|bo|do|gt|sv|hn|ni|cr|pa|cu|pr)\b(?:[/?#]\S*)?/i
];

/** ¿El texto contiene un enlace? */
export function hasLink(text: string): boolean {
    const value = String(text || '');
    if (!value) return false;
    return LINK_PATTERNS.some(pattern => pattern.test(value));
}

/** Número de etiquetas de un mensaje (menciones reales + @número en el texto). */
export function countMentions(m: any): number {
    const mentioned = Array.isArray(m.mentionedJid) ? m.mentionedJid.length : 0;
    const inText = (String(m.text || '').match(/@\d{7,25}/g) || []).length;
    return Math.max(mentioned, inText);
}

/** ¿El mensaje parece enviado por un bot? */
export function looksLikeBot(m: any): boolean {
    const sender = String(m.sender || '');
    const raw = m.raw?.message || {};
    if (raw.botInvokeMessage || raw.botTaskMessage || m.message?.botInvokeMessage || m.message?.botTaskMessage) return true;
    if (sender.endsWith('@bot')) return true;
    if (/^1313555\d{4}$|^131655500\d{2}$/.test(sender.split('@')[0] || '')) return true;
    if (m.raw?.message?.messageContextInfo?.botMessageSecret) return true;
    // Los mensajes interactivos (botones, listas nativas, carruseles) solo los envían automatizaciones.
    const type = String(m.type || '');
    if (['interactiveMessage', 'carouselMessage'].includes(type)) return true;
    if (type === 'templateMessage' && m.msg?.contextInfo?.botMessageSecret) return true;
    return false;
}

const windows = new Map<string, { ts: number; hash: string }[]>();

function contentHash(m: any): string {
    if (m.text) return 't:' + String(m.text).toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 300);
    const sha = m.msg?.fileSha256;
    if (sha) {
        try {
            return 'f:' + Buffer.from(sha).toString('hex');
        } catch {}
    }
    return '';
}

function windowFor(jid: string, key: string): { ts: number; hash: string }[] {
    const id = `${jid}:${key}`;
    let list = windows.get(id);
    if (!list) {
        list = [];
        windows.set(id, list);
    }
    const now = Date.now();
    while (list.length && now - list[0]!.ts > 60_000) list.shift();
    if (list.length > 60) list.splice(0, list.length - 60);
    if (windows.size > 5000) {
        for (const [windowId, entries] of windows) {
            if (!entries.length) windows.delete(windowId);
        }
    }
    return list;
}

/** Anti-spam: mensajes repetidos o demasiados mensajes en poco tiempo. */
export function spamHit(m: any, p: ProtCtx): Hit | null {
    const list = windowFor(p.jid, p.senderKey);
    const hash = contentHash(m);
    const now = Date.now();
    list.push({ ts: now, hash });

    const recent = list.filter(entry => now - entry.ts <= 15_000);
    const duplicates = hash ? list.filter(entry => now - entry.ts <= 60_000 && entry.hash === hash) : [];
    if (recent.length > p.group.antispamLimit || duplicates.length >= 3) {
        list.length = 0;
        return {
            reason: duplicates.length >= 3 ? 'Mensajes repetidos (spam)' : 'Demasiados mensajes seguidos (spam)',
            muteMs: 5 * 60_000,
            purge: true
        };
    }
    return null;
}

/** Anti-flood: ráfagas de mensajes en pocos segundos. */
export function floodHit(m: any, p: ProtCtx): Hit | null {
    const list = windowFor(p.jid, p.senderKey);
    const now = Date.now();
    list.push({ ts: now, hash: contentHash(m) });

    const burst = list.filter(entry => now - entry.ts <= 5_000);
    if (burst.length > p.group.antifloodLimit) {
        list.length = 0;
        return { reason: 'Flood de mensajes', muteMs: 10 * 60_000, purge: true };
    }
    return null;
}

// ───────────────────────── aplicación ─────────────────────────

export interface Hit {
    reason: string;
    /** Expulsar al autor. */
    kick?: boolean;
    /** Silenciar al autor durante estos milisegundos. */
    muteMs?: number;
    /** Borrar también sus mensajes recientes. */
    purge?: boolean;
    /** Texto del aviso en el grupo (por defecto: "⚠️ @usuario · motivo"). */
    notice?: string;
    /** No avisar en el grupo (solo borrar y registrar). */
    silent?: boolean;
    /** No guardar registro (para acciones repetitivas, como borrar mensajes de un silenciado). */
    noLog?: boolean;
}

export type Detector = (m: any, p: ProtCtx) => Hit | null | undefined | false | Promise<Hit | null | undefined | false>;

const noticeCooldown = new Map<string, number>();

/**
 * Ejecuta una protección sobre un mensaje. Devuelve `true` si el mensaje fue
 * eliminado (para que el handler no lo procese como comando).
 */
export async function protect(
    ctx: { sock: any; msg: any },
    options: {
        /** Clave de la función: antilink, antispam…, o sticker, gif, photo… */
        feature: string;
        /** Dónde se guarda el interruptor: anti (Anti), block (Bloqueadores) o ninguno. */
        kind: 'anti' | 'block' | 'lock' | 'mute';
        detect: Detector;
        /** Segundos mínimos entre avisos del mismo usuario. */
        cooldown?: number;
    }
): Promise<boolean> {
    const m = ctx.msg;
    const p = await getProtCtx(ctx.sock, m);
    if (!p || p.exempt) return false;

    if (options.kind === 'anti' && !p.group.anti[options.feature as keyof GroupData['anti']]) return false;
    if (options.kind === 'block' && !p.group.block[options.feature as keyof GroupData['block']]) return false;

    const hit = await options.detect(m, p);
    if (!hit) return false;

    await deleteMessage(ctx.sock, m);

    if (hit.purge) {
        const stored = getRecentMessagesFrom(p.jid, p.senderKeys, 8);
        for (const entry of stored) {
            if (entry.id === m.id) continue;
            await deleteStoredMessage(ctx.sock, p.jid, entry);
        }
    }

    let kicked = false;
    if (hit.kick) {
        try {
            await ctx.sock.groupParticipantsUpdate(p.jid, [p.senderJid], 'remove');
            kicked = true;
        } catch {}
    }

    if (hit.muteMs) {
        setSanction(p.group.mutes, p.senderKeys, {
            by: 'sistema',
            byName: 'Sistema',
            reason: hit.reason,
            at: Date.now(),
            until: Date.now() + hit.muteMs
        });
        db.save();
    }

    if (!hit.silent) {
        const cooldownKey = `${p.jid}:${options.feature}:${p.senderKey}`;
        const now = Date.now();
        const last = noticeCooldown.get(cooldownKey) || 0;
        if (now - last >= (options.cooldown ?? 15) * 1000) {
            noticeCooldown.set(cooldownKey, now);
            if (noticeCooldown.size > 3000) noticeCooldown.clear();
            let notice = hit.notice || `⚠️ ${mentionOf(p.senderJid)} · ${hit.reason}`;
            if (kicked) notice += '\n› Fue expulsado del grupo.';
            if (hit.muteMs) notice += `\n› Silenciado por ${formatDuration(hit.muteMs)}.`;
            await ctx.sock
                .sendMessage(p.jid, { text: notice, mentions: [p.senderJid] })
                .catch(() => {});
        }
    }

    if (!hit.noLog) {
        await logAction(ctx.sock, { jid: p.jid, name: p.name }, {
            type: options.feature,
            user: p.senderKey,
            userName: p.senderName,
            by: 'sistema',
            byName: 'Sistema',
            reason: hit.reason,
            at: Date.now()
        });
    }

    return true;
}

const inviteCodes = new Map<string, { code: string; ts: number }>();

/** Código de invitación del propio grupo (para no borrar su enlace). */
export async function ownInviteCode(sock: any, p: ProtCtx): Promise<string> {
    const cached = inviteCodes.get(p.jid);
    if (cached && Date.now() - cached.ts < 300_000) return cached.code;
    let code = String(p.metadata?.inviteCode || '');
    if (!code) {
        try {
            code = (await sock.groupInviteCode(p.jid)) || '';
        } catch {}
    }
    inviteCodes.set(p.jid, { code, ts: Date.now() });
    return code;
}

// ───────────────────────── ayudas para los comandos ─────────────────────────

const ON_WORDS = ['on', 'si', 'sí', 's', 'activar', 'activo', '1', 'true'];
const OFF_WORDS = ['off', 'no', 'n', 'desactivar', 'apagar', '0', 'false'];

/** Activa o desactiva una función (anti-* o bloqueador) en el grupo. */
export async function setFeature(ctx: any, kind: 'anti' | 'block', key: string, label: string): Promise<any> {
    const arg = String(ctx.args[0] || '').trim().toLowerCase();
    const data = db.group(ctx.group.jid);
    const record = data[kind] as Record<string, boolean>;
    const current = Boolean(record[key]);

    if (!arg) {
        return ctx.reply(
            `《✧》 Uso: *${ctx.usedPrefix}${ctx.command} on/off*\n` +
                `› ${label}: *${current ? 'activado' : 'desactivado'}* en ${ctx.group.name}`
        );
    }

    let next: boolean;
    if (ON_WORDS.includes(arg)) next = true;
    else if (OFF_WORDS.includes(arg)) next = false;
    else {
        return ctx.reply(`《✧》 Debes escribir *on* u *off*.\n✎ Ejemplo: *${ctx.usedPrefix}${ctx.command} on*`);
    }

    record[key] = next;
    db.save();
    await logAction(ctx.sock, ctx.groupRef, {
        type: 'settings',
        user: '',
        userName: '',
        by: ctx.actor.key,
        byName: ctx.actor.name,
        reason: `${label}: ${next ? 'activado' : 'desactivado'}`,
        at: Date.now()
    });
    return ctx.reply(`${next ? '✅' : '⭕'} *${label}* ${next ? 'activado' : 'desactivado'} en *${ctx.group.name}*.`);
}

/** Hash SHA-256 de un sticker citado (para .locks / .unlocks). */
export async function hashSticker(sock: any, quoted: any): Promise<string> {
    if (quoted?.stickerHash) return quoted.stickerHash;
    try {
        const buffer = await downloadMediaMessage(quoted.raw, 'buffer', {}, { reuploadRequest: (msg: any) => sock.updateMediaMessage(msg), logger: silentLogger });
        return crypto.createHash('sha256').update(buffer).digest('hex');
    } catch {
        return '';
    }
}

// ───────────────────────── sanciones ─────────────────────────

/** Sanción vigente de un usuario (ignora las que ya caducaron). */
export function activeSanction(record: Record<string, Sanction>, keys: string[]): Sanction | null {
    const now = Date.now();
    for (const key of keys) {
        const sanction = record[key];
        if (sanction && (!sanction.until || sanction.until > now)) return sanction;
    }
    return null;
}

function setSanction(record: Record<string, Sanction>, keys: string[], sanction: Sanction): string {
    const existing = record[keys[0]!] !== undefined ? keys[0]! : keys.find(key => record[key] !== undefined) || keys[0]!;
    record[existing] = sanction;
    return existing;
}

function removeSanction(record: Record<string, Sanction>, keys: string[]): boolean {
    let removed = false;
    for (const key of keys) {
        if (record[key] !== undefined) {
            delete record[key];
            removed = true;
        }
    }
    return removed;
}

export function isWhitelisted(group: GroupData, keys: string[]): boolean {
    return keys.some(key => group.whitelist[key] !== undefined);
}

export async function doKick(
    sock: any,
    group: GroupRefLite,
    target: TargetRef,
    by: Actor,
    reason: string
): Promise<{ ok: boolean; error?: string }> {
    try {
        await sock.groupParticipantsUpdate(group.jid, [target.jid], 'remove');
    } catch (error: any) {
        return { ok: false, error: error?.message || String(error) };
    }
    await logAction(sock, group, {
        type: 'kick',
        user: target.key,
        userName: target.name,
        by: by.key,
        byName: by.name,
        reason,
        at: Date.now()
    });
    return { ok: true };
}

/** Expulsa (si está en el grupo) y añade a la lista de baneados. `ms` = 0 → permanente. */
export async function doBan(
    sock: any,
    group: GroupRefLite,
    target: TargetRef,
    by: Actor,
    reason: string,
    ms = 0,
    type = 'ban'
): Promise<{ ok: boolean; error?: string; kicked: boolean }> {
    let kicked = false;
    let error: string | undefined;
    try {
        await sock.groupParticipantsUpdate(group.jid, [target.jid], 'remove');
        kicked = true;
    } catch (e: any) {
        error = e?.message || String(e);
    }

    const data = db.group(group.jid);
    setSanction(data.bans, target.keys, {
        by: by.key,
        byName: by.name,
        reason,
        at: Date.now(),
        until: ms > 0 ? Date.now() + ms : 0
    });
    db.save();

    await logAction(sock, group, {
        type,
        user: target.key,
        userName: target.name,
        by: by.key,
        byName: by.name,
        reason: ms > 0 ? `${reason} · ${formatDuration(ms)}`.trim() : reason,
        at: Date.now()
    });
    return { ok: kicked, error: kicked ? undefined : error, kicked };
}

export function doUnban(sock: any, group: GroupRefLite, target: TargetRef, by: Actor): boolean {
    const data = db.group(group.jid);
    const removed = removeSanction(data.bans, target.keys);
    if (removed) db.save();
    return removed;
}

export function doMute(
    group: GroupRefLite,
    target: TargetRef,
    by: Actor,
    reason: string,
    ms = 0
): Sanction {
    const data = db.group(group.jid);
    const sanction: Sanction = {
        by: by.key,
        byName: by.name,
        reason,
        at: Date.now(),
        until: ms > 0 ? Date.now() + ms : 0
    };
    setSanction(data.mutes, target.keys, sanction);
    db.save();
    return sanction;
}

export function doUnmute(group: GroupRefLite, target: TargetRef): boolean {
    const data = db.group(group.jid);
    const removed = removeSanction(data.mutes, target.keys);
    if (removed) db.save();
    return removed;
}

export function getWarns(groupJid: string, keys: string[]): WarnEntry[] {
    const data = db.group(groupJid);
    for (const key of keys) {
        if (Array.isArray(data.warns[key])) return data.warns[key]!;
    }
    return [];
}

export interface WarnResult {
    total: number;
    limit: number;
    /** Acción aplicada al alcanzar el límite (o `null` si no se aplicó ninguna). */
    action: WarnAction | null;
    /** Texto con el resultado de la sanción. */
    result: string;
}

/** Añade una advertencia y, si se alcanza el límite, aplica la acción configurada. */
export async function doWarn(
    sock: any,
    group: GroupRefLite,
    target: TargetRef,
    by: Actor,
    reason: string
): Promise<WarnResult> {
    const data = db.group(group.jid);
    if (!Array.isArray(data.warns[target.key])) data.warns[target.key] = [];
    data.warns[target.key]!.push({ reason, by: by.key, byName: by.name, at: Date.now() });
    db.save();

    const total = data.warns[target.key]!.length;
    const limit = data.warnLimit;

    await logAction(sock, group, {
        type: 'warn',
        user: target.key,
        userName: target.name,
        by: by.key,
        byName: by.name,
        reason,
        at: Date.now()
    });

    if (total < limit) return { total, limit, action: null, result: '' };

    const action = data.warnAction;
    if (action === 'none') {
        return { total, limit, action, result: 'Alcanzó el límite de advertencias.' };
    }
    if (isWhitelisted(data, target.keys)) {
        return { total, limit, action, result: 'Alcanzó el límite, pero está en la whitelist: no se aplicó sanción.' };
    }

    let result = '';
    if (action === 'kick') {
        const res = await doKick(sock, group, target, by, `Límite de advertencias (${total}/${limit})`);
        result = res.ok ? 'Fue expulsado del grupo.' : `No se pudo expulsar: ${res.error}`;
    } else if (action === 'ban') {
        const res = await doBan(sock, group, target, by, `Límite de advertencias (${total}/${limit})`);
        result = res.kicked ? 'Fue expulsado y baneado del grupo.' : `No se pudo expulsar: ${res.error}`;
    } else if (action === 'mute') {
        doMute(group, target, by, `Límite de advertencias (${total}/${limit})`, 60 * 60_000);
        result = 'Fue silenciado por 1 hora.';
    }

    for (const key of target.keys) delete data.warns[key];
    db.save();

    return { total, limit, action, result };
}
