/**
 * Utilidades que comparten los comandos: resolución de objetivos
 * (etiquetar / número / responder), duraciones, fechas y metadatos de grupo.
 */

export const digits = (value: unknown): string =>
    String(value ?? '')
        .split('@')[0]
        .split(':')[0]
        .replace(/\D/g, '');

export const normalizeJid = (raw: unknown): string => {
    const value = String(raw ?? '').trim().toLowerCase();
    if (!value) return '';
    if (value.includes('@')) return `${value.split('@')[0].split(':')[0]}@${value.split('@').pop()}`;
    const num = digits(value);
    return num ? `${num}@s.whatsapp.net` : '';
};

/** Todas las claves posibles de un usuario o participante (número y LID). */
export function candidateKeys(value: any): string[] {
    const source = Array.isArray(value) ? value : [value];
    const keys = new Set<string>();
    for (const item of source) {
        if (!item) continue;
        if (typeof item === 'string') {
            const num = digits(item);
            if (num) keys.add(num);
            continue;
        }
        for (const field of [item.id, item.phoneNumber, item.lid, item.participant, item.participantAlt, item.rawId, item.jid]) {
            const num = digits(field);
            if (num) keys.add(num);
        }
    }
    return Array.from(keys);
}

/** Clave principal de un participante: su número de teléfono si se conoce; si no, su LID. */
export function primaryKey(participant: any): string {
    const phone = digits(participant?.phoneNumber);
    if (phone) return phone;
    return digits(participant?.id || participant?.lid);
}

/** Número para mostrar de un participante (el teléfono si se conoce). */
export function displayNumber(participant: any): string {
    return digits(participant?.phoneNumber) || digits(participant?.id || participant?.lid);
}

export const isAdminParticipant = (participant: any): boolean =>
    participant?.admin === 'admin' || participant?.admin === 'superadmin' || participant?.isAdmin === true || participant?.isSuperAdmin === true;

export const isGroupOwner = (participant: any): boolean =>
    participant?.admin === 'superadmin' || participant?.isSuperAdmin === true;

/** Busca un participante por cualquiera de sus claves. */
export function findParticipant(participants: any[], raw: any): any | null {
    const keys = candidateKeys(raw);
    if (!keys.length) return null;
    return participants.find(p => candidateKeys(p).some(key => keys.includes(key))) || null;
}

/** JIDs del propio bot (número y LID). */
export function botKeys(sock: any): string[] {
    return candidateKeys([sock?.user, sock?.authState?.creds?.me]);
}

export function isBotUser(sock: any, keys: string[]): boolean {
    const own = botKeys(sock);
    return keys.some(key => own.includes(key));
}

/** Texto de mención que corresponde a un JID (el número o el LID). */
export const mentionOf = (jid: unknown): string => `@${String(jid ?? '').split('@')[0].split(':')[0]}`;

/** JIDs mentioned en un texto con formato @número. */
export function extractMentions(text: string): string[] {
    const out: string[] = [];
    for (const match of String(text || '').matchAll(/@(\d{7,25})\b/g)) {
        out.push(`${match[1]}@s.whatsapp.net`);
    }
    return Array.from(new Set(out));
}

// ───────────────────────── duraciones ─────────────────────────

const DURATION_UNITS: Record<string, number> = {
    s: 1000,
    seg: 1000,
    segundo: 1000,
    segundos: 1000,
    m: 60_000,
    min: 60_000,
    minuto: 60_000,
    minutos: 60_000,
    h: 3_600_000,
    hr: 3_600_000,
    hora: 3_600_000,
    horas: 3_600_000,
    d: 86_400_000,
    dia: 86_400_000,
    dias: 86_400_000,
    día: 86_400_000,
    días: 86_400_000
};

/**
 * Convierte "10", "10m", "2h", "1d"… en milisegundos. Un número sin unidad
 * se interpreta como minutos. Devuelve `null` si no es una duración válida.
 */
export function parseDuration(input: unknown): number | null {
    const text = String(input ?? '').trim().toLowerCase();
    const match = /^(\d{1,6})\s*([a-záéíóúñ]{0,8})$/.exec(text);
    if (!match) return null;
    const amount = Number(match[1]);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const unit = match[2];
    if (!unit) return amount * 60_000;
    const ms = DURATION_UNITS[unit];
    return ms ? amount * ms : null;
}

/** Busca en los argumentos el primero que sea una duración. */
export function findDuration(args: string[]): { ms: number; index: number } | null {
    for (let i = 0; i < args.length; i++) {
        const ms = parseDuration(args[i]);
        if (ms !== null) return { ms, index: i };
    }
    return null;
}

export function formatDuration(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const parts: string[] = [];
    if (d) parts.push(`${d}d`);
    if (h) parts.push(`${h}h`);
    if (m && parts.length < 2) parts.push(`${m}m`);
    if (s && !parts.length) parts.push(`${s}s`);
    return parts.join(' ') || '0s';
}

export function formatDate(timestamp: number): string {
    if (!timestamp) return '—';
    return new Date(timestamp).toLocaleString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
}

// ───────────────────────── metadatos de grupo ─────────────────────────

const metaCache = new Map<string, { meta: any; ts: number }>();
const META_TTL = 60_000;

export function getCachedGroupMetadata(jid: string): any | undefined {
    const cached = metaCache.get(jid);
    if (!cached || Date.now() - cached.ts > META_TTL) return undefined;
    return cached.meta;
}

export async function getGroupMetadata(sock: any, jid: string, force = false): Promise<any | null> {
    if (!force) {
        const cached = getCachedGroupMetadata(jid);
        if (cached) return cached;
    }
    try {
        const meta = await sock.groupMetadata(jid);
        if (meta) metaCache.set(jid, { meta, ts: Date.now() });
        return meta || null;
    } catch {
        return null;
    }
}

export function invalidateGroupMeta(jid?: string): void {
    if (jid) metaCache.delete(jid);
    else metaCache.clear();
}

export const groupName = (metadata: any, fallback = 'Grupo'): string =>
    String(metadata?.subject || metadata?.name || fallback);

export const groupAdmins = (participants: any[]): any[] => participants.filter(isAdminParticipant);

// ───────────────────────── objetivos ─────────────────────────

export interface Target {
    /** JID que se usa para mencionar y para las acciones de grupo. */
    jid: string;
    /** Clave principal en la base de datos (dígitos). */
    key: string;
    /** Todas las claves posibles (número y LID). */
    keys: string[];
    /** Número para mostrar. */
    number: string;
    name: string;
    participant: any | null;
    inGroup: boolean;
    source: 'mention' | 'number' | 'quoted';
    /** Texto que sobra de los argumentos (motivo, tiempo…). */
    reason: string;
}

const NUMBER_TOKEN = /^\+?\d[\d\s()-]{5,24}$/;
const JID_TOKEN = /^\d{5,30}@(s\.whatsapp\.net|lid)$/i;
/** Etiqueta escrita a mano: "@59899123456" o "@59899123456@s.whatsapp.net". */
const TYPED_MENTION = /^@(\d{5,30}(?:@(?:s\.whatsapp\.net|lid))?)$/i;

/**
 * Resuelve el usuario objetivo de un comando a partir de:
 *  1. una etiqueta (@usuario),
 *  2. un número en los argumentos,
 *  3. el remitente del mensaje al que se responde.
 */
export function resolveTarget(ctx: any, options: { index?: number; allowQuoted?: boolean } = {}): Target | null {
    const m = ctx.msg;
    const participants: any[] = ctx.group?.participants || [];
    const args: string[] = ctx.args || [];
    const index = options.index ?? 0;
    const allowQuoted = options.allowQuoted !== false;

    let raw = '';
    let source: Target['source'] = 'mention';
    let reason = '';

    const mentioned: string[] = m.mentionedJid || [];
    const typedAt = args.findIndex(arg => TYPED_MENTION.test(String(arg).trim()));
    if (mentioned.length) {
        raw = mentioned[0]!;
        const cut = args.findIndex(arg => arg.startsWith('@'));
        reason = (cut === -1 ? args : [...args.slice(0, cut), ...args.slice(cut + 1)]).join(' ').trim();
    } else if (typedAt !== -1) {
        // El usuario escribió "@número" sin elegirlo de la lista de contactos.
        raw = normalizeJid(String(args[typedAt]).trim().slice(1));
        source = 'mention';
        reason = [...args.slice(0, typedAt), ...args.slice(typedAt + 1)].join(' ').trim();
    } else {
        const arg = String(args[index] ?? '').trim();
        const compact = arg.replace(/[\s()-]/g, '');
        if (NUMBER_TOKEN.test(arg)) {
            raw = `${digits(compact)}@s.whatsapp.net`;
            source = 'number';
            reason = args.slice(index + 1).join(' ').trim();
        } else if (JID_TOKEN.test(compact)) {
            raw = compact.toLowerCase();
            source = 'number';
            reason = args.slice(index + 1).join(' ').trim();
        } else if (allowQuoted && m.quoted?.sender) {
            raw = m.quoted.sender;
            source = 'quoted';
            reason = args.join(' ').trim();
        }
    }

    if (!raw) return null;

    const rawKeys = candidateKeys([raw, m.quoted && source === 'quoted' ? m.quoted.key : null]);
    const participant = findParticipant(participants, rawKeys);
    const keys = participant ? candidateKeys(participant) : rawKeys;
    const jid = participant ? String(participant.id) : normalizeJid(raw);
    const key = participant ? primaryKey(participant) : digits(raw);
    const number = participant ? displayNumber(participant) : digits(raw);

    return {
        jid,
        key,
        keys,
        number,
        name: String(participant?.name || participant?.notify || ''),
        participant,
        inGroup: Boolean(participant),
        source,
        reason
    };
}

/** El propio usuario que escribe el comando, en el mismo formato que `resolveTarget`. */
export function selfTarget(ctx: any): Target {
    const participant = ctx.group?.senderParticipant || null;
    const keys: string[] = ctx.senderKeys || candidateKeys([ctx.sender]);
    const number = participant ? displayNumber(participant) : digits(ctx.senderAlt) || digits(ctx.sender);
    return {
        jid: String(participant?.id || ctx.sender),
        key: ctx.senderKey || digits(ctx.sender),
        keys,
        number,
        name: String(ctx.senderName || participant?.name || participant?.notify || ''),
        participant,
        inGroup: Boolean(participant),
        source: 'quoted',
        reason: ''
    };
}

/**
 * Responde en el chat donde se escribió el comando. Si el comando se aplica en
 * otro grupo (grupo de comandos → grupo a administrar), avisa también allí.
 */
export async function announce(ctx: any, text: string, options: any = {}): Promise<any> {
    if (ctx.group?.remote) {
        await ctx.sendGroup(text, options).catch(() => {});
        return ctx.reply(`✅ Aplicado en *${ctx.group.name}*.`, { mentions: options.mentions });
    }
    return ctx.reply(text, options);
}

/** Separa una duración del resto del texto: "10m spam" → { ms, rest: "spam" }. */
export function splitDuration(text: string): { ms: number | null; rest: string } {
    const tokens = String(text || '').trim().split(/\s+/).filter(Boolean);
    const found = findDuration(tokens);
    if (!found) return { ms: null, rest: tokens.join(' ') };
    return { ms: found.ms, rest: tokens.filter((_token, index) => index !== found.index).join(' ') };
}

/** Comprueba si un objetivo es alguien a quien el bot no debe sancionar. */
export function isProtectedTarget(ctx: any, target: Target): string | null {
    if (isBotUser(ctx.sock, target.keys)) return 'No puedo hacer eso con el propio bot.';
    if (target.participant && isGroupOwner(target.participant)) return 'No puedes sancionar al propietario del grupo.';
    if (target.participant && isAdminParticipant(target.participant)) return 'No puedes sancionar a un administrador del grupo.';
    if (ctx.isOwner && target.keys.some(key => ctx.settings.owners.includes(key))) return 'No puedes sancionar al dueño del bot.';
    return null;
}
