import chalk from 'chalk';
import db from '#db';
import { broadcast } from './lib/bus.ts';
import {
    botKeys,
    candidateKeys,
    digits,
    extractMentions,
    getGroupMetadata,
    isAdminParticipant,
    isBotUser,
    isGroupOwner,
    resolveTarget
} from './lib/helpers.ts';
import { beforeHooks, findCommand, normalizeCommandName } from './lib/loader.ts';
import { loadSettings } from './lib/settings.ts';
import type { Settings } from './lib/settings.ts';

/**
 * Recibe cada mensaje, aplica las protecciones y ejecuta el comando.
 *
 * Los comandos se escriben en un grupo (o en el privado del bot si hay un
 * "grupo a administrar" elegido) y se aplican en el grupo destino:
 *  - si el mensaje viene del "grupo de comandos", se aplican en el "grupo a administrar";
 *  - en cualquier otro grupo, se aplican en ese mismo grupo.
 */

export interface GroupCtx {
    jid: string;
    name: string;
    metadata: any;
    participants: any[];
    admins: any[];
    ownerJid: string;
    /** El comando se escribió fuera del grupo donde se aplica. */
    remote: boolean;
    isBotAdmin: boolean;
    isSenderAdmin: boolean;
    botParticipant: any | null;
    senderParticipant: any | null;
}

async function resolveGroup(
    sock: any,
    m: any,
    settings: Settings,
    senderKeys: string[]
): Promise<{ group: GroupCtx | null; reason: 'ok' | 'private' | 'unavailable' }> {
    const from = m.chat;
    const commandGroup = settings.groups.command.jid;
    const adminGroup = settings.groups.admin.jid;

    let targetJid = '';
    let remote = false;
    if (m.isGroup) {
        if (commandGroup && adminGroup && from === commandGroup && from !== adminGroup) {
            targetJid = adminGroup;
            remote = true;
        } else {
            targetJid = from;
        }
    } else if (adminGroup) {
        targetJid = adminGroup;
        remote = true;
    }

    if (!targetJid) return { group: null, reason: 'private' };

    const metadata = await getGroupMetadata(sock, targetJid);
    if (!metadata) return { group: null, reason: 'unavailable' };

    const participants: any[] = metadata.participants || [];
    const own = botKeys(sock);
    const botParticipant = participants.find(p => candidateKeys(p).some(key => own.includes(key))) || null;
    const senderParticipant = participants.find(p => candidateKeys(p).some(key => senderKeys.includes(key))) || null;
    const name = String(metadata.subject || db.peekGroup(targetJid)?.name || 'Grupo');
    if (metadata.subject) db.setGroupName(targetJid, name);

    return {
        reason: 'ok',
        group: {
            jid: targetJid,
            name,
            metadata,
            participants,
            admins: participants.filter(isAdminParticipant),
            ownerJid: String(metadata.owner || metadata.ownerPn || ''),
            remote,
            isBotAdmin: isAdminParticipant(botParticipant),
            isSenderAdmin: isAdminParticipant(senderParticipant),
            botParticipant,
            senderParticipant
        }
    };
}

/** Clave principal del remitente: su número de teléfono si se conoce; si no, su LID. */
function mainKey(m: any): string {
    const keys: string[] = m.senderKeys || [];
    const alt = digits(m.senderAlt);
    if (alt && keys.includes(alt)) return alt;
    return keys[0] || digits(m.sender);
}

const maintenanceNotice = new Map<string, number>();

export async function handler(sock: any, m: any): Promise<void> {
    if (!m?.chat || !m?.sender || !m?.id) return;
    const settings = loadSettings();
    const prefix = settings.prefix;

    // 1) Protecciones: anti-*, bloqueadores, stickers bloqueados y silencios.
    for (const hook of beforeHooks) {
        try {
            if (await hook.fn({ sock, msg: m, m, settings })) return;
        } catch (error: any) {
            console.error(chalk.red(`[ PROTECCION ] ${hook.key}:`), error?.message || error);
        }
    }

    // 2) ¿Es un comando?
    const body = String(m.text || '').trim();
    if (!body || !body.startsWith(prefix)) return;
    const rest = body.slice(prefix.length).trim();
    if (!rest) return;

    const parts = rest.split(/\s+/);
    const command = normalizeCommandName(parts.shift());
    if (!command) return;
    const args = parts;
    const text = args.join(' ');

    const entry = findCommand(command);
    if (!entry) {
        if (/^[\p{L}\p{N}_-]{1,32}$/u.test(command)) {
            await m
                .reply(`《✧》 El comando *${command}* no existe.\n✎ Usa *${prefix}menu* para ver los comandos.`)
                .catch(() => {});
        }
        return;
    }

    // 3) Permisos
    const senderKeys: string[] = m.senderKeys?.length ? m.senderKeys : candidateKeys([m.sender]);
    const senderKey = mainKey(m);
    const isOwner =
        Boolean(m.fromMe) || senderKeys.some(key => settings.owners.includes(key)) || isBotUser(sock, senderKeys);

    if (settings.maintenance && !isOwner) {
        const now = Date.now();
        if (now - (maintenanceNotice.get(m.chat) || 0) > 60_000) {
            maintenanceNotice.set(m.chat, now);
            await m.reply('🛠️ El bot está en mantenimiento. Vuelve a intentarlo más tarde.').catch(() => {});
        }
        return;
    }

    const needsGroup = entry.isGroup || entry.isAdmin || entry.botAdmin;
    const wantsGroup = m.isGroup || Boolean(settings.groups.admin.jid);
    let group: GroupCtx | null = null;
    if (wantsGroup) {
        const resolved = await resolveGroup(sock, m, settings, senderKeys);
        group = resolved.group;
        if (!group && needsGroup) {
            if (resolved.reason === 'private') {
                await m
                    .reply(
                        `《✧》 Este comando solo se puede usar en un grupo.\n` +
                            `✎ En el chat privado del bot, elige primero el grupo con *${prefix}setgroup*.`
                    )
                    .catch(() => {});
            } else {
                await m
                    .reply('《✧》 No pude obtener los datos del grupo. ¿El bot sigue dentro del grupo?')
                    .catch(() => {});
            }
            return;
        }
    }

    if (entry.isOwner && !isOwner) {
        await m.reply('《✧》 Este comando solo puede usarlo el dueño del bot.').catch(() => {});
        return;
    }
    if (entry.isAdmin && !isOwner && !group?.isSenderAdmin) {
        await m
            .reply(
                `《✧》 Este comando solo pueden usarlo los administradores${group?.remote ? ' del grupo que se administra' : ' del grupo'}.`
            )
            .catch(() => {});
        return;
    }
    if (entry.botAdmin && !group?.isBotAdmin) {
        await m.reply('《✧》 El bot necesita ser administrador del grupo para hacer eso.').catch(() => {});
        return;
    }

    // 4) Contexto del comando
    const ctx: any = {
        msg: m,
        m,
        sock,
        args,
        text,
        command,
        usedPrefix: prefix,
        prefix,
        chat: m.chat,
        sender: m.sender,
        senderKeys,
        senderKey,
        senderName: String(m.pushName || ''),
        isOwner,
        isGroup: m.isGroup,
        group,
        settings,
        /** Quién ejecuta el comando (para los registros). */
        actor: { key: senderKey, name: String(m.pushName || '') },
        /** Grupo donde se aplica el comando, en formato corto. */
        groupRef: group ? { jid: group.jid, name: group.name } : null,
        /** Resuelve el usuario objetivo (etiqueta, número o respuesta). */
        target: (options?: any) => resolveTarget(ctx, options),
        /** Responde en el chat donde se escribió el comando. */
        reply: (message: any, options?: any) => m.reply(message, options),
        /** Envía un texto al chat donde se escribió el comando. */
        send: (message: string, options: any = {}) =>
            sock.sendMessage(m.chat, {
                text: message,
                mentions: options.mentions || extractMentions(message),
                ...(options.extra || {})
            }),
        /** Envía un texto al grupo donde se aplica el comando. */
        sendGroup: (message: string, options: any = {}) => {
            if (!group) return Promise.resolve(null);
            return sock.sendMessage(group.jid, {
                text: message,
                mentions: options.mentions || extractMentions(message),
                ...(options.extra || {})
            });
        }
    };

    // 5) Ejecutar
    try {
        sock.readMessages?.([m.key]).catch?.(() => {});
        db.countCommand(group?.jid || null, senderKey);
        await entry.run(ctx);
        broadcast('command_executed', { command, chat: m.chat, sender: m.sender });
    } catch (error: any) {
        console.error(chalk.red(`[ ERROR ${command} ]:`), error);
        broadcast('handler_error', { error: error?.message || String(error), command });
        await m
            .reply(`《✧》 Error al ejecutar *${command}*.\n> ${error?.message || error}`)
            .catch(() => {});
    }
}

export { isGroupOwner };
export default handler;
