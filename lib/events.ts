import db from './store.ts';
import { activeSanction, logAction } from './moderation.ts';
import {
    candidateKeys,
    displayNumber,
    digits,
    getGroupMetadata,
    invalidateGroupMeta,
    isBotUser,
    mentionOf,
    primaryKey
} from './helpers.ts';
import { loadSettings } from './settings.ts';

/**
 * Eventos de grupo (entradas, salidas, cambios de admin) y tareas periódicas:
 * temporizador de `.time`, baneos y silencios temporales que caducan.
 */

interface Person {
    jid: string;
    key: string;
    keys: string[];
    number: string;
    name: string;
    isBot: boolean;
}

/** Sustituye las variables de un texto de bienvenida o despedida. */
export function formatTemplate(
    template: string,
    vars: { users: Person[]; group: string; count: number; bot?: string; owner?: string }
): string {
    const mentions = vars.users.map(user => mentionOf(user.jid)).join(' ');
    const numbers = vars.users.map(user => user.number).join(', ');
    const names = vars.users.map(user => user.name || user.number).join(', ');
    const now = new Date();

    return String(template || '')
        .replace(/@user\b|\{user\}/gi, mentions)
        .replace(/@number\b|\{number\}/gi, numbers)
        .replace(/@name\b|\{name\}/gi, names)
        .replace(/@group\b|\{group\}/gi, vars.group)
        .replace(/@count\b|\{count\}/gi, String(vars.count))
        .replace(/@bot\b|\{bot\}/gi, vars.bot ? mentionOf(vars.bot) : '')
        .replace(/@owner\b|\{owner\}/gi, vars.owner ? mentionOf(vars.owner) : '')
        .replace(/@date\b|\{date\}/gi, now.toLocaleDateString('es-ES'))
        .replace(/@time\b|\{time\}/gi, now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false }));
}

async function resolvePerson(sock: any, raw: any): Promise<Person | null> {
    const participant = typeof raw === 'string' ? { id: raw } : raw || {};
    let keys = candidateKeys(participant);
    if (!keys.length) return null;

    const lid = [participant.id, participant.lid].find(value => String(value || '').endsWith('@lid'));
    if (lid) {
        try {
            const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(lid);
            if (pn) keys = Array.from(new Set([...keys, ...candidateKeys([pn])]));
        } catch {}
    }

    const key = primaryKey(participant) || keys[0]!;
    const isBot = isBotUser(sock, keys);
    return {
        jid: String(participant.id || ''),
        key,
        keys,
        number: displayNumber(participant) || key,
        name: isBot ? loadSettings().botName : String(participant.name || participant.notify || db.peekUser(key)?.name || ''),
        isBot
    };
}

export async function onParticipantsUpdate(sock: any, update: any): Promise<void> {
    const jid = update?.id;
    const action = update?.action;
    if (!jid || !String(jid).endsWith('@g.us')) return;
    if (!Array.isArray(update.participants) || !update.participants.length) return;

    invalidateGroupMeta(jid);
    const metadata = await getGroupMetadata(sock, jid, true).catch(() => null);
    const data = db.group(jid);
    const name = String(metadata?.subject || data.name || 'Grupo');
    data.name = name;
    const group = { jid, name };

    const joined: Person[] = [];
    const left: Person[] = [];

    for (const raw of update.participants) {
        const person = await resolvePerson(sock, raw);
        if (!person || !person.jid) continue;

        if (action === 'add') {
            const ban = activeSanction(data.bans, person.keys);
            if (ban) {
                try {
                    await sock.groupParticipantsUpdate(jid, [person.jid], 'remove');
                } catch {}
                await sock
                    .sendMessage(jid, {
                        text: `🚫 ${mentionOf(person.jid)} está baneado de este grupo y fue expulsado.`,
                        mentions: [person.jid]
                    })
                    .catch(() => {});
                await logAction(sock, group, {
                    type: 'ban',
                    user: person.key,
                    userName: person.name,
                    by: 'sistema',
                    byName: 'Sistema',
                    reason: 'Intentó entrar con un baneo vigente',
                    at: Date.now()
                });
                continue;
            }
            joined.push(person);
        } else if (action === 'remove') {
            left.push(person);
        } else if (action === 'promote' || action === 'demote') {
            await logAction(sock, group, {
                type: action,
                user: person.key,
                userName: person.name,
                by: digits(update.author || ''),
                byName: '',
                reason: '',
                at: Date.now()
            });
        }
    }

    const botJid = String(sock?.user?.id || '');
    const ownerJid = String(metadata?.owner || metadata?.ownerPn || '');
    const count = metadata?.participants?.length || 0;

    const guests = joined.filter(person => !person.isBot);
    if (guests.length && data.welcome) {
        const text = formatTemplate(data.welcome, { users: guests, group: name, count, bot: botJid, owner: ownerJid });
        await sock
            .sendMessage(jid, {
                text,
                mentions: [...guests.map(person => person.jid), botJid, ownerJid].filter(Boolean)
            })
            .catch(() => {});
    }

    const leavers = left.filter(person => !person.isBot);
    if (leavers.length && data.goodbye) {
        const text = formatTemplate(data.goodbye, { users: leavers, group: name, count, bot: botJid, owner: ownerJid });
        await sock
            .sendMessage(jid, {
                text,
                mentions: [...leavers.map(person => person.jid), botJid, ownerJid].filter(Boolean)
            })
            .catch(() => {});
    }
}

/** Comprueba los temporizadores y las sanciones que caducan. */
export async function runSchedulerTick(sock: any): Promise<void> {
    const tick = async () => {
        const now = Date.now();
        for (const group of db.allGroups()) {
            const ref = { jid: group.id, name: group.name || 'Grupo' };

            if (group.closeUntil && now >= group.closeUntil) {
                const closeUntil = group.closeUntil;
                try {
                    await sock.groupSettingUpdate(group.id, 'not_announcement');
                    // Conserva el temporizador si falla la apertura o si se cambió durante la petición.
                    if (group.closeUntil === closeUntil) {
                        group.closeUntil = 0;
                        group.closeBy = '';
                        db.save();
                    }
                    await sock.sendMessage(group.id, { text: '🔓 El grupo se abrió automáticamente.' });
                    await logAction(sock, ref, {
                        type: 'open',
                        user: '',
                        userName: '',
                        by: 'sistema',
                        byName: 'Sistema',
                        reason: 'Temporizador de .time',
                        at: now
                    });
                } catch {}
            }

            for (const [key, ban] of Object.entries(group.bans)) {
                if (ban.until && now >= ban.until) {
                    delete group.bans[key];
                    db.save();
                    await logAction(sock, ref, {
                        type: 'unban',
                        user: key,
                        userName: '',
                        by: 'sistema',
                        byName: 'Sistema',
                        reason: 'El baneo temporal terminó',
                        at: now
                    });
                }
            }

            for (const [key, mute] of Object.entries(group.mutes)) {
                if (mute.until && now >= mute.until) {
                    delete group.mutes[key];
                    db.save();
                    await logAction(sock, ref, {
                        type: 'unmute',
                        user: key,
                        userName: '',
                        by: 'sistema',
                        byName: 'Sistema',
                        reason: 'El silencio temporal terminó',
                        at: now
                    });
                }
            }
        }
    };

    await tick();
}

/** Ejecuta la comprobación cada 20 segundos. */
export function startSchedulers(sock: any): NodeJS.Timeout {
    const timer = setInterval(() => {
        runSchedulerTick(sock).catch(() => {});
    }, 20_000);
    timer.unref?.();
    return timer;
}
