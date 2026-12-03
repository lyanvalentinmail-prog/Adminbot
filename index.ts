import makeWASocket, {
    Browsers,
    DisconnectReason,
    fetchLatestBaileysVersion,
    jidDecode,
    makeCacheableSignalKeyStore
} from '@whiskeysockets/baileys';
import { useMultiFileAuthState } from '@whiskeysockets/baileys';
import P from 'pino';
import { Boom } from '@hapi/boom';
import chalk from 'chalk';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import qrcode from 'qrcode';
import config from '#config';
import db from '#db';
import handler from '#handler';
import { loadCommands } from '#loader';
import { smsg } from '#simple';
import { broadcast, eventBus } from './lib/bus.ts';
import { EXIT_NEED_LINK, initBridge, underPanel } from './lib/bridge.ts';
import { onParticipantsUpdate, startSchedulers } from './lib/events.ts';
import { botKeys, candidateKeys, getCachedGroupMetadata, invalidateGroupMeta, isAdminParticipant } from './lib/helpers.ts';
import { getStoredContent, rememberMessage } from './lib/msgstore.ts';
import { ingestHistory } from './lib/history.ts';
import printMessageLog from './lib/printlog.ts';
import { migrateLegacySession } from './lib/sessions.ts';
import { TMP_DIR, getSessionDir, loadSettings } from './lib/settings.ts';

/**
 * Proceso del bot (Baileys). Lo arranca `npm start` como proceso hijo del
 * panel o directamente con `npm run bot`, `npm run qr` o `npm run code`.
 */

const g = globalThis as any;

g.botName = config.botName;
g.owner = [...config.owner];

/** IDs de los mensajes que envía el propio bot (para no procesarlos como comandos). */
const sentIds = new Set<string>();
g.__sentIds = sentIds;

initBridge(eventBus);
migrateLegacySession();

if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });

const sDir = getSessionDir();

const envMethod = (process.env.ADMINBOT_METHOD || '').toLowerCase();
const methodQR = process.argv.includes('--qr') || envMethod === 'qr';
const methodCode = process.argv.includes('--code') || process.argv.includes('code') || envMethod === 'code';
const presetPhone =
    process.env.ADMINBOT_PHONE || process.argv.find(arg => arg.startsWith('--phone='))?.slice(8) || '';

let bannerShown = false;
let loaderStarted = false;
let schedulerTimer: NodeJS.Timeout | null = null;
let groupsTimer: NodeJS.Timeout | null = null;

function cleanTmpCache(): void {
    try {
        if (!fs.existsSync(TMP_DIR)) {
            fs.mkdirSync(TMP_DIR, { recursive: true });
            return;
        }
        for (const file of fs.readdirSync(TMP_DIR)) {
            try {
                fs.unlinkSync(path.join(TMP_DIR, file));
            } catch {}
        }
    } catch {}
}

cleanTmpCache();
setInterval(cleanTmpCache, 60 * 60 * 1000).unref();

function requestLink(reason: string): Promise<never> {
    console.log(chalk.yellow(`[ SESSION ] ${reason}`));
    return new Promise<never>(() => {
        const exit = () => process.exit(EXIT_NEED_LINK);
        if (!underPanel()) return exit();
        setTimeout(exit, 1000);
        try {
            process.send!({ type: 'need_link', reason }, exit);
        } catch {
            exit();
        }
    });
}

function normalizePhone(input: any): string {
    let value = String(input).replace(/\D/g, '');
    if (!value) return '';
    if (value.startsWith('0')) value = value.replace(/^0+/, '');
    if (value.length === 10 && value.startsWith('3')) value = '57' + value;
    if (value.startsWith('52') && !value.startsWith('521') && value.length >= 12) value = '521' + value.slice(2);
    if (value.startsWith('54') && !value.startsWith('549') && value.length >= 11) value = '549' + value.slice(2);
    return value;
}

function limpiarSesion(): void {
    if (fs.existsSync(sDir)) {
        try {
            fs.rmSync(sDir, { recursive: true, force: true });
        } catch {}
    }
}

const askQuestion = (query: string): Promise<string> => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise(resolve => {
        rl.question(query, answer => {
            rl.close();
            resolve(answer.trim());
        });
    });
};

/** Publica la lista de grupos (con nombre) para el panel y guarda sus nombres. */
async function publishGroups(sock: any): Promise<void> {
    try {
        const all = await sock.groupFetchAllParticipating();
        const own = botKeys(sock);
        const groups = Object.entries(all || {}).map(([jid, meta]: [string, any]) => {
            const me = (meta?.participants || []).find((p: any) => candidateKeys(p).some(key => own.includes(key)));
            return {
                jid,
                name: String(meta?.subject || 'Grupo'),
                participants: meta?.participants?.length || 0,
                botAdmin: isAdminParticipant(me)
            };
        });
        for (const group of groups) db.setGroupName(group.jid, group.name);
        broadcast('groups_updated', { groups });
    } catch {}
}

export async function startBot(): Promise<void> {
    if (!loaderStarted) {
        loaderStarted = true;
        const loaded = await loadCommands(true);
        broadcast('plugins_loaded', { count: loaded.commands });
    }

    if (!fs.existsSync(sDir)) fs.mkdirSync(sDir, { recursive: true });

    let { state, saveCreds } = await useMultiFileAuthState(sDir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({
        version: [2, 3000, 1056491763] as [number, number, number]
    }));

    let opcion = '';
    let usarCodigo = false;
    const vinculada = Boolean(state.creds.registered || state.creds.account);

    if (!vinculada) {
        if (!bannerShown) {
            bannerShown = true;
            console.log(chalk.cyan(`\n      ${config.botName} | WhatsApp Bot\n`));
        }

        if (methodQR) {
            opcion = '1';
        } else if (methodCode) {
            opcion = '2';
            usarCodigo = true;
        } else if (underPanel() || !process.stdin.isTTY) {
            await requestLink(
                'La sesión no está vinculada. Usa "Start" en el panel (npm start), o ejecuta "npm run qr" o "npm run code".'
            );
        } else {
            const line = '⋯ ⋯ ⋯ ⋯ ⋯ ⋯ ⋯ ⋯ ⋯ ⋯ ⋯ 》';
            console.log(chalk.white(`╭${line}`));
            opcion = await askQuestion(
                `┊ ${chalk.bold.cyan(' METODO DE VINCULACION ')}\n` +
                    `┊ ${chalk.bold.white('⇢ Opcion 1:')} ${chalk.cyan('Codigo QR.')}\n` +
                    `┊ ${chalk.bold.white('⇢ Opcion 2:')} ${chalk.cyan('Codigo de 8 digitos.')}\n` +
                    `╰${line}\n${chalk.bold.white('---> ')}`
            );
            usarCodigo = opcion === '2';
        }

        limpiarSesion();
        fs.mkdirSync(sDir, { recursive: true });

        const reloaded = await useMultiFileAuthState(sDir);
        state = reloaded.state;
        saveCreds = reloaded.saveCreds;
    }

    const esQR = opcion === '1' || methodQR;
    broadcast('bot_status', { status: 'connecting' });

    const logger = P({ level: 'silent' }) as any;

    const sock: any = makeWASocket({
        logger,
        printQRInTerminal: false,
        version,
        browser: Browsers.macOS('Safari'),
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, logger)
        },
        markOnlineOnConnect: false,
        emitOwnEvents: true,
        generateHighQualityLinkPreview: false,
        syncFullHistory: false,
        fireInitQueries: false,
        shouldIgnoreJid: (jid: string) => jid.endsWith('@broadcast'),
        keepAliveIntervalMs: 30000,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: undefined,
        retryRequestDelayMs: 250,
        cachedGroupMetadata: async (jid: string) => getCachedGroupMetadata(jid),
        getMessage: async (key: any) => getStoredContent(key.remoteJid, key.id)
    });

    let bootTime = Date.now();
    sock.uptime = bootTime;
    sock.sessionFolder = sDir;
    sock.decodeJid = (jid: string) => {
        if (!jid) return jid;
        if (/:\d+@/i.test(jid)) {
            const decoded = jidDecode(jid);
            return decoded?.user && decoded?.server ? `${decoded.user}@${decoded.server}` : jid;
        }
        return jid;
    };
    g.sock = sock;

    // Se recuerda qué mensajes envía el bot para no tomarlos como comandos.
    const originalSend = sock.sendMessage.bind(sock);
    sock.sendMessage = async (jid: string, content: any, options?: any) => {
        const sent = await originalSend(jid, content, options);
        const id = sent?.key?.id;
        if (id) {
            sentIds.add(id);
            if (sentIds.size > 3000) sentIds.delete(sentIds.values().next().value as string);
        }
        return sent;
    };

    if (usarCodigo && !vinculada) {
        let num = presetPhone;
        if (!num) {
            if (underPanel() || !process.stdin.isTTY) {
                await requestLink('Falta el número de WhatsApp para generar el código de vinculación.');
            }
            console.log(
                chalk.bold.white(
                    `\n\nPor favor, ingrese el número de WhatsApp.\n` +
                        `${chalk.bold.cyan('Ejemplo: +59899123456')}\n` +
                        `${chalk.bold.white('---> ')} `
                )
            );
            num = await askQuestion('');
        }
        num = normalizePhone(num);

        setTimeout(async () => {
            try {
                // El socket debe estar abierto antes de pedir el código de vinculación.
                if (typeof sock.waitForConnectionUpdate === 'function') {
                    await Promise.race([
                        sock.waitForConnectionUpdate((update: any) => Boolean(update?.connection)),
                        new Promise(resolve => setTimeout(resolve, 20_000))
                    ]).catch(() => {});
                }
                let code = await sock.requestPairingCode(num);
                code = code?.match(/.{1,4}/g)?.join('-') || code;
                console.log(chalk.white.bgBlue(' CODIGO DE VINCULACION '), chalk.white(`: ${code}`));
                broadcast('pairing_code', { code });
            } catch (error) {
                console.log(chalk.red('[ ERROR ] Falla al generar código de vinculación:'), error);
                limpiarSesion();
                if (underPanel()) {
                    await requestLink(
                        'No se pudo generar el código de vinculación. Revisa el número y tu conexión, e inténtalo de nuevo.'
                    );
                }
                setTimeout(() => startBot(), 2000);
            }
        }, 3000);
    }

    sock.ev.on('creds.update', async () => {
        await saveCreds();
    });

    sock.ev.on('group-participants.update', (update: any) => {
        invalidateGroupMeta(update?.id);
        void onParticipantsUpdate(sock, update).catch(error => {
            console.error(chalk.red('[ GROUP EVENT ]:'), error?.message || error);
        });
    });

    sock.ev.on('groups.update', (updates: any[]) => {
        for (const update of updates || []) {
            if (!update?.id) continue;
            invalidateGroupMeta(update.id);
            if (update.subject) db.setGroupName(update.id, String(update.subject));
        }
        if (underPanel()) void publishGroups(sock);
    });

    sock.ev.on('connection.update', async (update: any) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr && esQR) {
            try {
                if (underPanel()) {
                    console.log(
                        chalk.bold.cyan(
                            '[ QR ] Nuevo código QR generado. Escanéalo desde WhatsApp > Dispositivos vinculados.'
                        )
                    );
                } else {
                    const qrTerminal = await qrcode.toString(qr, { type: 'terminal', small: true });
                    console.log(chalk.bold.cyan('\n[ QR ] ESCANEA EL SIGUIENTE CÓDIGO QR:\n'));
                    console.log(qrTerminal);
                }
                broadcast('qr_generated', { qr });
            } catch (error) {
                console.log(chalk.red('[ ERROR ] Error al renderizar el código QR:'), error);
            }
        }

        if (connection === 'open') {
            bootTime = Date.now();
            sock.uptime = bootTime;
            g.sock = sock;

            const number = String(sock.user?.id || '').split('@')[0].split(':')[0];
            console.log(chalk.bold.cyan(`\n✿ ${config.botName} conectado y listo ✰\n`));
            broadcast('bot_status', {
                status: 'connected',
                botName: config.botName,
                number,
                name: sock.user?.name || ''
            });

            if (!schedulerTimer) schedulerTimer = startSchedulers(sock);

            void publishGroups(sock);
            if (underPanel() && !groupsTimer) {
                groupsTimer = setInterval(() => void publishGroups(sock), 60_000);
                groupsTimer.unref?.();
            }
        }

        if (connection === 'close') {
            try {
                sock.ev.removeAllListeners();
            } catch {}
            if (groupsTimer) {
                clearInterval(groupsTimer);
                groupsTimer = null;
            }
            if (schedulerTimer) {
                clearInterval(schedulerTimer);
                schedulerTimer = null;
            }

            const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
            const isStreamError = lastDisconnect?.error?.message?.includes('Stream Errored');
            broadcast('bot_status', { status: 'disconnected', statusCode });

            if (statusCode === 515 || isStreamError) {
                console.log(chalk.yellow('[ RECONNECT ] Reiniciando socket por actualización de sesión...'));
                setTimeout(() => startBot(), 2000);
            } else if (statusCode === DisconnectReason.loggedOut) {
                console.log(chalk.red('[ SESSION ] Sesión cerrada desde el teléfono. Limpiando...'));
                limpiarSesion();
                if (underPanel()) {
                    await requestLink(
                        'La sesión se cerró desde el teléfono. Usa "Start" en el panel para vincularla de nuevo.'
                    );
                }
                setTimeout(() => startBot(), 2000);
            } else {
                console.log(chalk.yellow(`[ CONEXION ] Desconectado (Status ${statusCode}). Reintentando...`));
                setTimeout(() => startBot(), 3000);
            }
        }
    });

    sock.ev.on('messaging-history.set', ({ messages }: any) => {
        void ingestHistory(sock, messages).catch(error => console.error('[ HISTORIAL ]:', error));
    });

    sock.ev.on('messages.upsert', ({ messages, type }: any) => {
        if (type === 'append') {
            void ingestHistory(sock, messages).catch(error => console.error('[ HISTORIAL ]:', error));
            return;
        }
        if (type !== 'notify') return;

        for (const raw of messages) {
            const id = raw?.key?.id;
            if (!id || !raw.message) continue;

            const jid = raw.key.remoteJid || '';
            if (jid === 'status@broadcast' || jid.endsWith('@broadcast')) continue;

            void (async () => {
                try {
                    const m = await smsg(sock, raw);
                    if (!m) return;
                    // Los mensajes antiguos nunca ejecutan comandos ni sanciones, pero
                    // se revisan contra las protecciones como historial disponible.
                    if (m.timestamp && m.timestamp < bootTime - 60_000) {
                        await ingestHistory(sock, [raw]);
                        return;
                    }

                    rememberMessage(m);
                    if (m.fromMe && sentIds.has(m.id)) return;

                    broadcast('message_received', {
                        id,
                        jid,
                        pushName: raw.pushName,
                        body: String(m.text || '').slice(0, 100)
                    });
                    if (!m.fromMe) db.countMessage(m.isGroup ? m.chat : null, m.senderKeys?.[0] || null, m.pushName);

                    await handler(sock, m);
                    queueMicrotask(() => {
                        try {
                            printMessageLog(m);
                        } catch {}
                    });
                } catch (error: any) {
                    console.error(chalk.red('[ UPSERT ERROR ]:'), error?.message || error);
                }
            })();
        }
    });
}

startBot().catch((error: any) => {
    console.error(chalk.red('[ BOOT ERROR ]:'), error?.message || error);
});

// Los errores de señal de Baileys son ruido: no aportan nada al usuario.
const isSignalNoise = (text: string): boolean =>
    text.includes('Closing open session') ||
    text.includes('Closing session') ||
    text.includes('SessionEntry') ||
    text.includes('ephemeralKeyPair') ||
    text.includes('currentRatchet') ||
    text.includes('prekey bundle') ||
    text.includes('chainKey') ||
    text.includes('registrationId') ||
    text.includes('bad-mac') ||
    text.includes('Bad MAC') ||
    text.includes('Failed to decrypt') ||
    text.includes('Session error');

const originalStdoutWrite = process.stdout.write.bind(process.stdout);
const originalStderrWrite = process.stderr.write.bind(process.stderr);

const wrapFilter = (original: typeof process.stdout.write) => (chunk: any, encoding?: any, callback?: any) => {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    if (isSignalNoise(text)) {
        if (typeof callback === 'function') callback();
        return true;
    }
    return original(chunk, encoding, callback);
};

process.stdout.write = wrapFilter(originalStdoutWrite) as any;
process.stderr.write = wrapFilter(originalStderrWrite) as any;

const logRuntimeError = (tag: string, error: any) => {
    const text = String(error?.stack || error?.message || error || '');
    if (!text || isSignalNoise(text)) return;
    console.error(chalk.red(`[ ${tag} ]:`), error?.message || error);
};

process.on('uncaughtException', error => logRuntimeError('UNCAUGHT', error));
process.on('unhandledRejection', error => logRuntimeError('REJECTION', error));
