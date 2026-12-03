/**
 * Pruebas de humo de AdminBot (sin conexión a WhatsApp).
 *
 *   npm test
 *
 * Comprueba que todos los comandos pedidos existen y se cargan, que las
 * utilidades funcionan y que el handler aplica permisos, sanciones,
 * protecciones y el enrutado "grupo de comandos → grupo a administrar".
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Base de datos y ajustes temporales: las pruebas nunca tocan los datos reales.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adminbot-test-'));
process.env.ADMINBOT_DB_FILE = path.join(tmpDir, 'db.json');
process.env.ADMINBOT_SETTINGS_FILE = path.join(tmpDir, 'settings.json');

const { loadCommands, listCommands, findCommand, normalizeCommandName } = await import('#loader');
const { handler } = await import('#handler');
const { smsg } = await import('#simple');
const db = (await import('#db')).default;
const { loadSettings, saveSettings, resetSettings, cleanNumber, WARN_ACTION_NAMES } = await import('#settings');
const { parseDuration, splitDuration, formatDuration, invalidateGroupMeta, extractMentions } = await import('#lib');
const { hasLink, countMentions, looksLikeBot, ACTION_NAMES } = await import('#mod');
const { formatTemplate, runSchedulerTick, onParticipantsUpdate } = await import('#events');
const { rememberMessage, clearMessageStore } = await import('#msgstore');
const { ingestHistory } = await import('../lib/history.ts');
const { CATEGORIES, findCategory, commandsOf, commandLine, usedCategories } = await import('#menu');

let passed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
    try {
        await fn();
        passed++;
        console.log(`  ✔ ${name}`);
    } catch (error: any) {
        failures.push(name);
        console.log(`  ✖ ${name}\n      ${String(error?.message || error).split('\n').join('\n      ')}`);
    }
}

// ───────────────────────── datos de prueba ─────────────────────────

const BOT = '59899000000@s.whatsapp.net';
const OWNER = '59899111111@s.whatsapp.net';
const ADMIN = '59899222222@s.whatsapp.net';
const MEMBER = '59899333333@s.whatsapp.net';
const MEMBER2 = '59899444444@s.whatsapp.net';
const G1 = '120363000000000001@g.us';
const G2 = '120363000000000002@g.us';

function makeSock() {
    const calls = {
        sent: [] as { jid: string; content: any; options: any }[],
        participants: [] as { jid: string; jids: string[]; action: string }[],
        settings: [] as { jid: string; setting: string }[]
    };
    const groups = new Map<string, any>();
    for (const [jid, subject] of [[G1, 'Grupo de Comandos'], [G2, 'Grupo Administrado']] as const) {
        groups.set(jid, {
            id: jid,
            subject,
            owner: OWNER,
            participants: [
                { id: BOT, admin: 'admin' },
                { id: OWNER, admin: 'superadmin' },
                { id: ADMIN, admin: 'admin' },
                { id: MEMBER },
                { id: MEMBER2 }
            ]
        });
    }

    const sock: any = {
        user: { id: '59899000000:12@s.whatsapp.net', name: 'AdminBot' },
        authState: { creds: { me: { id: BOT } } },
        calls,
        groups,
        async groupMetadata(jid: string) {
            const meta = groups.get(jid);
            if (!meta) throw new Error('grupo no encontrado');
            return meta;
        },
        async groupFetchAllParticipating() {
            return Object.fromEntries(groups);
        },
        async sendMessage(jid: string, content: any, options: any = {}) {
            calls.sent.push({ jid, content, options });
            return { key: { remoteJid: jid, id: `sent-${calls.sent.length}`, fromMe: true } };
        },
        async groupParticipantsUpdate(jid: string, jids: string[], action: string) {
            calls.participants.push({ jid, jids, action });
            return jids.map(id => ({ status: '200', jid: id }));
        },
        async groupSettingUpdate(jid: string, setting: string) {
            calls.settings.push({ jid, setting });
        },
        async readMessages() {},
        async updateMediaMessage(message: any) {
            return message;
        },
        async groupInviteCode() {
            return 'ABCDEFGH';
        },
        async newsletterMetadata() {
            return {};
        },
        async newsletterFollow() {
            return {};
        },
        signalRepository: { lidMapping: { async getPNForLID() { return null; } } },
        ev: { on() {} }
    };
    return sock;
}

let seq = 0;

/** Crea un mensaje crudo como los que entrega Baileys. */
function rawMessage(from: string, content: any, chat = G1, pushName = 'Prueba') {
    seq++;
    return {
        key: { remoteJid: chat, id: `msg-${seq}`, fromMe: false, participant: from },
        message: content,
        messageTimestamp: Math.floor(Date.now() / 1000),
        pushName
    };
}

const text = (value: string, extra: any = {}) => ({ conversation: value, ...extra });

async function send(sock: any, from: string, value: string, chat = G1) {
    const m = await smsg(sock, rawMessage(from, text(value), chat));
    await handler(sock, m);
    return m;
}

const replies = (sock: any) => sock.calls.sent.filter((entry: any) => typeof entry.content?.text === 'string').map((entry: any) => entry.content.text);
const lastReply = (sock: any) => replies(sock).at(-1) || '';
const deletedIds = (sock: any) =>
    sock.calls.sent.filter((entry: any) => entry.content?.delete).map((entry: any) => entry.content.delete.id);
const kicks = (sock: any) => sock.calls.participants.filter((entry: any) => entry.action === 'remove');

// ───────────────────────── 1. estructura de comandos ─────────────────────────

console.log('\nComandos');

const REQUIRED: Record<string, string[]> = {
    advertencias: ['warn', 'unwarn', 'warns', 'clearwarns', 'warnlimit'],
    sanciones: ['ban', 'unban', 'tempban', 'kick', 'mute', 'unmute'],
    anti: ['anti', 'antilink', 'antispam', 'antiflood', 'antibot', 'antitag', 'antipalabra', 'addpalabra', 'delpalabra'],
    bloqueadores: ['antisticker', 'antigif', 'antifoto', 'antivideo', 'antiaudio', 'antidocument', 'antivoice', 'locks', 'unlocks'],
    grupo: ['close', 'open', 'time', 'clear', 'setadmin', 'tagall'],
    info: ['userinfo', 'id', 'infogroup', 'modlogs', 'logs', 'report'],
    config: ['setwelcome', 'setgoodbye', 'setlog', 'setprefix', 'backup', 'maintenance', 'setgroup'],
    avanzada: ['maxwarn', 'warnaction', 'antispamlimit', 'antifloodlimit', 'whitelist', 'unwhitelist', 'resetsettings'],
    utilidades: ['help', 'commands', 'ping', 'botinfo', 'uptime', 'menu']
};

await loadCommands(false);
saveSettings({ owners: ['59899111111'], prefix: '.', maintenance: false, groups: { command: { jid: '', name: '' }, admin: { jid: '', name: '' } } });

await test('se cargan todos los comandos pedidos', () => {
    assert.equal(listCommands().length, Object.values(REQUIRED).flat().length);
});

for (const [category, names] of Object.entries(REQUIRED)) {
    await test(`${category}: ${names.join(', ')}`, () => {
        for (const name of names) {
            const entry = findCommand(name);
            assert.ok(entry, `falta .${name}`);
            assert.equal(entry.category, category, `.${name} está en otra categoría`);
            assert.ok(entry.description, `.${name} no tiene descripción`);
            assert.equal(path.basename(path.dirname(entry.file)), category, `.${name} no está en su carpeta`);
        }
    });
}

await test('cada comando vive en su propio archivo', () => {
    const files = new Set(listCommands().map(entry => entry.file));
    assert.equal(files.size, listCommands().length);
});

await test('el menú lista todas las categorías usadas', () => {
    assert.deepEqual(usedCategories().map(category => category.id), Object.keys(REQUIRED));
    for (const category of CATEGORIES) assert.ok(commandsOf(category).length > 0, `${category.id} vacía`);
});

await test('el menú muestra el comando con su uso', () => {
    const line = commandLine(findCommand('warn')!, '.');
    assert.ok(line.startsWith('.warn'), line);
    assert.ok(line.includes('>etiquetar/número<'), line);
});

await test('la ayuda de un comando indica sus permisos', async () => {
    const sock = makeSock();
    await send(sock, MEMBER, '.help kick');
    const reply = lastReply(sock);
    assert.ok(reply.includes('.kick'), reply);
    assert.ok(/admin/i.test(reply), reply);
});

// ───────────────────────── 2. utilidades ─────────────────────────

console.log('\nUtilidades');

await test('parseDuration: número = minutos, y unidades', () => {
    assert.equal(parseDuration('10'), 600_000);
    assert.equal(parseDuration('30s'), 30_000);
    assert.equal(parseDuration('2h'), 7_200_000);
    assert.equal(parseDuration('1d'), 86_400_000);
    assert.equal(parseDuration('0'), null);
    assert.equal(parseDuration('abc'), null);
});

await test('splitDuration separa el tiempo del motivo', () => {
    assert.deepEqual(splitDuration('10m spam'), { ms: 600_000, rest: 'spam' });
    assert.deepEqual(splitDuration('spam'), { ms: null, rest: 'spam' });
});

await test('formatDuration', () => {
    assert.equal(formatDuration(3_661_000), '1h 1m');
    assert.equal(formatDuration(0), '0s');
});

await test('normalizeCommandName quita tildes y mayúsculas', () => {
    assert.equal(normalizeCommandName('MENÚ'), 'menu');
    assert.equal(normalizeCommandName('  Warn '), 'warn');
});

await test('cleanNumber y menciones', () => {
    assert.equal(cleanNumber('+598 99 123 456'), '59899123456');
    assert.deepEqual(extractMentions('hola @59899123456 y @59899123456'), ['59899123456@s.whatsapp.net']);
});

await test('detector de enlaces', () => {
    assert.equal(hasLink('mira https://ejemplo.com'), true);
    assert.equal(hasLink('visita www.ejemplo.com'), true);
    assert.equal(hasLink('hola grupo, ¿cómo están?'), false);
});

await test('contador de etiquetas y detector de bots', () => {
    assert.equal(countMentions({ text: '@59899111111 @59899222222', mentionedJid: [] }), 2);
    assert.equal(countMentions({ text: 'hola', mentionedJid: [MEMBER] }), 1);
    assert.equal(looksLikeBot({ sender: '13135551234@s.whatsapp.net', raw: { message: {} } }), true);
    assert.equal(looksLikeBot({ sender: MEMBER, raw: { message: {} }, type: 'conversation' }), false);
});

await test('plantillas de bienvenida', () => {
    const out = formatTemplate('Hola @user, bienvenido a @group (@count)', {
        users: [{ jid: MEMBER, key: '59899333333', keys: [], number: '59899333333', name: 'Ana', isBot: false }],
        group: 'Mi Grupo',
        count: 5
    });
    assert.equal(out, 'Hola @59899333333, bienvenido a Mi Grupo (5)');
});

await test('acciones de advertencia y registros con nombre', () => {
    assert.deepEqual(Object.keys(WARN_ACTION_NAMES).sort(), ['ban', 'kick', 'mute', 'none']);
    assert.equal(ACTION_NAMES.warn, 'Advertencia');
});

// ───────────────────────── 3. handler ─────────────────────────

console.log('\nHandler');

await test('.menu muestra el menú completo', async () => {
    const sock = makeSock();
    await send(sock, MEMBER, '.menu');
    const reply = lastReply(sock);
    for (const category of CATEGORIES) assert.ok(reply.includes(category.title), `falta ${category.title}`);
    assert.ok(reply.includes('.warn'), reply);
});

await test('.menu <categoría> muestra solo esa categoría', async () => {
    const sock = makeSock();
    await send(sock, MEMBER, '.menu sanciones');
    const reply = lastReply(sock);
    assert.ok(reply.includes('.tempban'), reply);
    assert.ok(!reply.includes('.antilink'), reply);
});

await test('.commands, .ping, .botinfo y .uptime responden', async () => {
    const sock = makeSock();
    for (const command of ['.commands', '.ping', '.botinfo', '.uptime']) {
        await send(sock, MEMBER, command);
        assert.ok(replies(sock).length > 0, `${command} no respondió`);
    }
    assert.ok(replies(sock).some((reply: string) => reply.includes('Pong')), 'ping');
});

await test('un comando inexistente lo indica', async () => {
    const sock = makeSock();
    await send(sock, MEMBER, '.noexiste');
    assert.match(lastReply(sock), /no existe/i);
});

await test('un miembro no puede usar comandos de admin', async () => {
    const sock = makeSock();
    await send(sock, MEMBER, `.kick @${MEMBER2}`);
    assert.match(lastReply(sock), /administradores/i);
    assert.equal(kicks(sock).length, 0);
});

await test('un admin expulsa con .kick', async () => {
    const sock = makeSock();
    await send(sock, ADMIN, `.kick @${MEMBER2}`);
    assert.deepEqual(kicks(sock), [{ jid: G1, jids: [MEMBER2], action: 'remove' }]);
    assert.match(lastReply(sock), /expulsado/i);
});

await test('no se puede sancionar al bot ni a un admin', async () => {
    const sock = makeSock();
    await send(sock, ADMIN, `.kick @${BOT}`);
    assert.match(lastReply(sock), /propio bot/i);
    await send(sock, ADMIN, `.kick @${OWNER}`);
    assert.match(lastReply(sock), /propietario/i);
    assert.equal(kicks(sock).length, 0);
});

await test('.warn acumula y al llegar al límite expulsa', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, `.warn @${MEMBER} spam`);
    assert.match(lastReply(sock), /\*1\/3\*/);
    await send(sock, ADMIN, `.warn @${MEMBER} spam`);
    assert.match(lastReply(sock), /\*2\/3\*/);
    assert.equal(kicks(sock).length, 0);
    await send(sock, ADMIN, `.warn @${MEMBER} spam`);
    assert.equal(kicks(sock).length, 1);
    assert.deepEqual(kicks(sock)[0]!.jids, [MEMBER]);
});

await test('.warns, .unwarn y .clearwarns', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, `.warn @${MEMBER}`);
    await send(sock, ADMIN, `.warn @${MEMBER}`);
    await send(sock, ADMIN, `.warns @${MEMBER}`);
    assert.match(lastReply(sock), /\*2\/3\*/);
    await send(sock, ADMIN, `.unwarn @${MEMBER}`);
    await send(sock, ADMIN, `.warns @${MEMBER}`);
    assert.match(lastReply(sock), /\*1\/3\*/);
    await send(sock, ADMIN, `.clearwarns @${MEMBER}`);
    await send(sock, ADMIN, `.warns @${MEMBER}`);
    assert.match(lastReply(sock), /no tiene advertencias/i);

    // Sin objetivo, .warns muestra las advertencias de quien escribe.
    await send(sock, ADMIN, `.warn @${MEMBER}`);
    await send(sock, MEMBER, '.warns');
    assert.match(lastReply(sock), /\*1\/3\*/);
    // Un miembro no puede ver las advertencias de otro.
    await send(sock, MEMBER, `.warns @${MEMBER2}`);
    assert.match(lastReply(sock), /Solo puedes ver tus propias advertencias/i);
});

await test('.ban y .unban', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, `.ban @${MEMBER2}`);
    assert.equal(kicks(sock).length, 1);
    assert.ok(db.group(G1).bans['59899444444'], 'no quedó registrado el baneo');
    await send(sock, ADMIN, `.unban @${MEMBER2}`);
    assert.equal(db.group(G1).bans['59899444444'], undefined);
});

await test('.mute silencia y el bot borra los mensajes del silenciado', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, `.mute @${MEMBER} 10m`);
    assert.match(lastReply(sock), /silenciado/i);

    const m = await smsg(sock, rawMessage(MEMBER, text('hola')));
    await handler(sock, m);
    assert.ok(deletedIds(sock).includes(m.id), 'no borró el mensaje del silenciado');

    const adminMsg = await smsg(sock, rawMessage(ADMIN, text('hola')));
    await handler(sock, adminMsg);
    assert.ok(!deletedIds(sock).includes(adminMsg.id), 'borró el mensaje de un admin');
});

await test('un silencio temporal caduca con el planificador', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, `.mute @${MEMBER} 10m`);
    assert.equal(Object.keys(db.group(G1).mutes).length, 1);
    for (const mute of Object.values(db.group(G1).mutes)) mute.until = Date.now() - 1;
    await runSchedulerTick(sock);
    assert.equal(Object.keys(db.group(G1).mutes).length, 0);
});

await test('.unmute levanta el silencio', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, `.mute @${MEMBER} 10m`);
    await send(sock, ADMIN, `.unmute @${MEMBER}`);
    const m = await smsg(sock, rawMessage(MEMBER, text('hola de nuevo')));
    await handler(sock, m);
    assert.ok(!deletedIds(sock).includes(m.id));
});

await test('.antilink borra los enlaces de los miembros, no los de los admins', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, '.antilink on');
    assert.match(lastReply(sock), /activado/i);

    const link = await smsg(sock, rawMessage(MEMBER, text('mira https://ejemplo.com')));
    await handler(sock, link);
    assert.ok(deletedIds(sock).includes(link.id), 'no borró el enlace');

    const adminLink = await smsg(sock, rawMessage(ADMIN, text('mira https://ejemplo.com')));
    await handler(sock, adminLink);
    assert.ok(!deletedIds(sock).includes(adminLink.id), 'borró el enlace de un admin');

    await send(sock, ADMIN, '.antilink off');
    const after = await smsg(sock, rawMessage(MEMBER, text('mira https://ejemplo.com')));
    await handler(sock, after);
    assert.ok(!deletedIds(sock).includes(after.id), 'borró el enlace con el anti desactivado');
});

await test('.antisticker y .antifoto bloquean multimedia', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, '.antisticker on');
    await send(sock, ADMIN, '.antifoto on');

    const sticker = await smsg(sock, rawMessage(MEMBER, { stickerMessage: { fileSha256: Buffer.from('s1'), mimetype: 'image/webp' } }));
    await handler(sock, sticker);
    assert.ok(deletedIds(sock).includes(sticker.id), 'no borró el sticker');

    const photo = await smsg(sock, rawMessage(MEMBER, { imageMessage: { fileSha256: Buffer.from('i1'), mimetype: 'image/jpeg' } }));
    await handler(sock, photo);
    assert.ok(deletedIds(sock).includes(photo.id), 'no borró la foto');

    const voice = await smsg(sock, rawMessage(MEMBER, { audioMessage: { ptt: true, mimetype: 'audio/ogg' } }));
    await handler(sock, voice);
    assert.ok(!deletedIds(sock).includes(voice.id), 'borró una nota de voz sin bloquearla');
});

await test('.anti muestra el estado de las protecciones', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, '.antilink on');
    await send(sock, ADMIN, '.anti');
    assert.match(lastReply(sock), /Anti-enlaces/i);
});

await test('.close, .open y .time controlan el grupo', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, '.close');
    await send(sock, ADMIN, '.open');
    await send(sock, ADMIN, '.time 1');
    assert.deepEqual(sock.calls.settings.map((entry: any) => entry.setting), ['announcement', 'not_announcement', 'announcement']);
    assert.ok(db.group(G1).closeUntil > Date.now());

    db.group(G1).closeUntil = Date.now() - 1;
    await runSchedulerTick(sock);
    assert.equal(sock.calls.settings.at(-1).setting, 'not_announcement');
    assert.equal(db.group(G1).closeUntil, 0);
});

await test('.clear borra los mensajes recientes', async () => {
    const sock = makeSock();
    clearMessageStore();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
        const m = await smsg(sock, rawMessage(MEMBER, text(`mensaje ${i}`)));
        rememberMessage(m);
        ids.push(m.id);
    }
    await send(sock, ADMIN, '.clear 2');
    assert.deepEqual(deletedIds(sock), ids.slice(-2), 'debe borrar los dos últimos mensajes');
});

await test('.setadmin, .tagall, .id, .infogroup y .userinfo', async () => {
    const sock = makeSock();
    await send(sock, ADMIN, `.setadmin @${MEMBER}`);
    assert.deepEqual(sock.calls.participants.at(-1), { jid: G1, jids: [MEMBER], action: 'promote' });
    invalidateGroupMeta();

    const before = sock.calls.sent.length;
    await send(sock, ADMIN, '.tagall hola a todos');
    const tagged = sock.calls.sent.slice(before).find((entry: any) => String(entry.content?.text || '').includes('hola a todos'));
    assert.ok(tagged, 'no envió el tagall');
    assert.equal(tagged.content.mentions.length, 5);

    await send(sock, MEMBER, '.id');
    assert.ok(lastReply(sock).includes(G1));
    await send(sock, MEMBER, '.infogroup');
    assert.match(lastReply(sock), /Grupo de Comandos/);
    await send(sock, ADMIN, `.userinfo @${MEMBER}`);
    assert.ok(lastReply(sock).includes('59899333333'));
});

await test('.report y .modlogs dejan registro', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, MEMBER, `.report @${MEMBER2} hace spam`);
    await send(sock, ADMIN, `.modlogs @${MEMBER2}`);
    assert.match(lastReply(sock), /Historial.*59899444444.*report/s);
    await send(sock, ADMIN, '.logs');
    assert.match(lastReply(sock), /registros|Registro/i);
});

await test('.setprefix, .setwelcome, .setgoodbye y .maintenance', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    resetSettings();
    saveSettings({ owners: ['59899111111'] });
    await send(sock, OWNER, '.setprefix !');
    assert.equal(loadSettings().prefix, '!');
    await send(sock, MEMBER, '!ping');
    assert.match(replies(sock).at(-1) || '', /Pong/);
    await send(sock, OWNER, '!setprefix .');
    assert.equal(loadSettings().prefix, '.');

    await send(sock, ADMIN, '.setwelcome Hola @user');
    await send(sock, ADMIN, '.setgoodbye Chau @user');
    assert.equal(db.group(G1).welcome, 'Hola @user');
    assert.equal(db.group(G1).goodbye, 'Chau @user');

    await send(sock, OWNER, '.maintenance on');
    assert.equal(loadSettings().maintenance, true);
    await send(sock, MEMBER, '!ping');
    assert.match(lastReply(sock), /mantenimiento/i);
    await send(sock, OWNER, '.maintenance off');
    assert.equal(loadSettings().maintenance, false);
    resetSettings();
    saveSettings({ owners: ['59899111111'] });
});

await test('.maxwarn, .warnaction, .whitelist y .resetsettings', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    await send(sock, ADMIN, '.maxwarn 2');
    assert.equal(db.group(G1).warnLimit, 2);
    await send(sock, ADMIN, '.warnaction ban');
    assert.equal(db.group(G1).warnAction, 'ban');
    await send(sock, ADMIN, '.warnaction inventada');
    assert.match(lastReply(sock), /kick|ban|mute|none/i);

    await send(sock, ADMIN, `.whitelist @${MEMBER}`);
    assert.ok(db.group(G1).whitelist['59899333333']);
    const link = await smsg(sock, rawMessage(MEMBER, text('https://ejemplo.com')));
    await send(sock, ADMIN, '.antilink on');
    await handler(sock, link);
    assert.ok(!deletedIds(sock).includes(link.id), 'un usuario en whitelist no debe ser tocado');

    await send(sock, ADMIN, `.unwhitelist @${MEMBER}`);
    assert.equal(db.group(G1).whitelist['59899333333'], undefined);

    await send(sock, OWNER, '.resetsettings');
    assert.equal(db.group(G1).warnLimit, loadSettings().defaults.warnLimit);
});

await test('.backup y .setlog', async () => {
    const sock = makeSock();
    await send(sock, OWNER, '.backup');
    const backup = sock.calls.sent.find((entry: any) => entry.content?.document);
    assert.ok(backup, 'no envió el archivo de copia de seguridad');
    assert.match(backup.content.fileName, /^adminbot-backup-.*\.json$/);
    assert.match(backup.content.caption, /Copia de seguridad/i);
    const payload = JSON.parse(Buffer.from(backup.content.document).toString('utf8'));
    assert.ok(payload.database && payload.settings, 'la copia no incluye la base de datos y los ajustes');
    await send(sock, OWNER, '.setlog 1234567890@newsletter');
    assert.equal(loadSettings().logChat.jid, '1234567890@newsletter');
    await send(sock, OWNER, '.setlog off');
    assert.equal(loadSettings().logChat.jid, '');
});

// ───────────────────────── 4. grupo de comandos → grupo administrado ─────────────────────────

console.log('\nGrupo de comandos → grupo a administrar');

await test('.setgroup elige por nombre el grupo a administrar', async () => {
    const sock = makeSock();
    resetSettings();
    saveSettings({ owners: ['59899111111'] });
    db.resetGroup(G1);
    db.resetGroup(G2);

    await send(sock, OWNER, '.setgroup');
    const list = lastReply(sock);
    assert.ok(list.includes('Grupo Administrado') && list.includes('Grupo de Comandos'), list);

    await send(sock, OWNER, '.setgroup 1'); // orden alfabético: "Grupo Administrado" es el 1
    const settings = loadSettings();
    assert.equal(settings.groups.admin.jid, G2);
    assert.equal(settings.groups.admin.name, 'Grupo Administrado');
    assert.equal(settings.groups.command.jid, G1);
    assert.equal(settings.groups.command.name, 'Grupo de Comandos');
    assert.match(lastReply(sock), /se aplicarán en \*Grupo Administrado\*/);
});

await test('un miembro no puede usar .setgroup', async () => {
    const sock = makeSock();
    await send(sock, ADMIN, '.setgroup 1');
    assert.match(lastReply(sock), /dueño/i);
});

await test('.tagall escrito en el grupo de comandos se aplica en el administrado', async () => {
    const sock = makeSock();
    await send(sock, ADMIN, '.tagall aviso');
    const tagged = sock.calls.sent.find((entry: any) => String(entry.content?.text || '').includes('aviso'));
    assert.equal(tagged.jid, G2, 'el tagall no fue al grupo administrado');
    assert.match(lastReply(sock), /Se mencionaron \*5\* miembros en \*Grupo Administrado\*/);
});

await test('.kick escrito en el grupo de comandos expulsa en el administrado', async () => {
    const sock = makeSock();
    await send(sock, ADMIN, `.kick @${MEMBER2}`);
    assert.deepEqual(kicks(sock), [{ jid: G2, jids: [MEMBER2], action: 'remove' }]);
    assert.match(lastReply(sock), /Aplicado en \*Grupo Administrado\*/);
});

await test('.locks bloquea el sticker en el grupo administrado', async () => {
    const sock = makeSock();
    db.resetGroup(G2);
    const sha = Buffer.from('sticker-bloqueado');

    const quote = {
        extendedTextMessage: {
            text: '.locks',
            contextInfo: {
                stanzaId: 'st-1',
                participant: MEMBER,
                quotedMessage: { stickerMessage: { fileSha256: sha, mimetype: 'image/webp' } }
            }
        }
    };
    const cmd = await smsg(sock, rawMessage(ADMIN, quote, G1));
    await handler(sock, cmd);
    assert.match(lastReply(sock), /Aplicado en \*Grupo Administrado\*/);
    assert.equal(Object.keys(db.group(G2).lockedStickers).length, 1);
    assert.equal(Object.keys(db.group(G1).lockedStickers).length, 0);

    const stickerInAdmin = await smsg(sock, rawMessage(MEMBER, { stickerMessage: { fileSha256: sha, mimetype: 'image/webp' } }, G2));
    await handler(sock, stickerInAdmin);
    assert.ok(deletedIds(sock).includes(stickerInAdmin.id), 'no borró el sticker en el grupo administrado');

    const other = await smsg(sock, rawMessage(MEMBER, { stickerMessage: { fileSha256: Buffer.from('otro'), mimetype: 'image/webp' } }, G2));
    await handler(sock, other);
    assert.ok(!deletedIds(sock).includes(other.id), 'borró un sticker que no estaba bloqueado');
});

await test('.unlocks desbloquea el sticker', async () => {
    const sock = makeSock();
    const sha = Buffer.from('sticker-bloqueado');
    const quote = {
        extendedTextMessage: {
            text: '.unlocks',
            contextInfo: {
                stanzaId: 'st-1',
                participant: MEMBER,
                quotedMessage: { stickerMessage: { fileSha256: sha, mimetype: 'image/webp' } }
            }
        }
    };
    const cmd = await smsg(sock, rawMessage(ADMIN, quote, G1));
    await handler(sock, cmd);
    assert.equal(Object.keys(db.group(G2).lockedStickers).length, 0);

    const sticker = await smsg(sock, rawMessage(MEMBER, { stickerMessage: { fileSha256: sha, mimetype: 'image/webp' } }, G2));
    await handler(sock, sticker);
    assert.ok(!deletedIds(sock).includes(sticker.id));
});

await test('en el chat privado del bot se administra el grupo elegido', async () => {
    const sock = makeSock();
    await send(sock, OWNER, `.warn @${MEMBER} desde el privado`, '59899000000@s.whatsapp.net');
    assert.equal(db.group(G2).warns['59899333333']?.length, 1);
    assert.match(lastReply(sock), /Aplicado en \*Grupo Administrado\*/);
});

await test('.setgroup off devuelve todo a cada grupo', async () => {
    const sock = makeSock();
    await send(sock, OWNER, '.setgroup off');
    assert.equal(loadSettings().groups.admin.jid, '');
    await send(sock, ADMIN, `.kick @${MEMBER2}`);
    assert.equal(kicks(sock).at(-1)!.jid, G1);
    resetSettings();
    saveSettings({ owners: ['59899111111'] });
});

// ───────────────────────── bloqueos e historial ─────────────────────────

console.log('\nBloqueos e historial');

const mediaSamples: Record<string, any> = {
    sticker: { stickerMessage: { fileSha256: Buffer.from('sticker'), mimetype: 'image/webp' } },
    photo: { imageMessage: { mimetype: 'image/jpeg' } },
    video: { videoMessage: { mimetype: 'video/mp4' } },
    gif: { videoMessage: { mimetype: 'video/mp4', gifPlayback: true } },
    audio: { audioMessage: { mimetype: 'audio/mpeg' } },
    voice: { audioMessage: { mimetype: 'audio/ogg', ptt: true } },
    document: { documentMessage: { mimetype: 'application/pdf', fileName: 'test.pdf' } }
};

await test('.locks bloquea todos los tipos multimedia anteriores y nuevos; .unlocks los libera', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    clearMessageStore();
    saveSettings({ groups: { command: { jid: '', name: '' }, admin: { jid: '', name: '' } } });
    const old: any[] = [];
    for (const content of Object.values(mediaSamples)) {
        const m = await smsg(sock, rawMessage(MEMBER, content));
        rememberMessage(m);
        old.push(m);
    }
    const adminMessage = await smsg(sock, rawMessage(ADMIN, mediaSamples.sticker));
    rememberMessage(adminMessage);
    await send(sock, ADMIN, '.locks');
    for (const m of old) assert.ok(deletedIds(sock).includes(m.id), `no borró ${m.mediaType} anterior`);
    assert.ok(!deletedIds(sock).includes(adminMessage.id), 'no debe borrar mensajes de admins');
    assert.match(lastReply(sock), /7 solicitudes/);
    for (const content of Object.values(mediaSamples)) {
        const m = await smsg(sock, rawMessage(MEMBER, content));
        await handler(sock, m);
        assert.ok(deletedIds(sock).includes(m.id), `no borró ${m.mediaType} nuevo`);
    }
    await send(sock, ADMIN, '.unlocks');
    assert.ok(Object.values(db.group(G1).block).every(value => !value));
    const allowed = await smsg(sock, rawMessage(MEMBER, mediaSamples.voice));
    await handler(sock, allowed);
    assert.ok(!deletedIds(sock).includes(allowed.id));
});

for (const [key, content] of Object.entries(mediaSamples)) {
    const command: Record<string, string> = { sticker: 'antisticker', photo: 'antifoto', video: 'antivideo', gif: 'antigif', audio: 'antiaudio', voice: 'antivoice', document: 'antidocument' };
    await test(`.${command[key]} revisa historial y mensajes nuevos`, async () => {
        const sock = makeSock();
        db.resetGroup(G1);
        clearMessageStore();
        const old = await smsg(sock, rawMessage(MEMBER, content));
        rememberMessage(old);
        await send(sock, ADMIN, `.${command[key]} on`);
        assert.ok(deletedIds(sock).includes(old.id));
        const next = await smsg(sock, rawMessage(MEMBER, content));
        await handler(sock, next);
        assert.ok(deletedIds(sock).includes(next.id));
        await send(sock, ADMIN, `.${command[key]} off`);
        const allowed = await smsg(sock, rawMessage(MEMBER, content));
        await handler(sock, allowed);
        assert.ok(!deletedIds(sock).includes(allowed.id));
    });
}

await test('sticker citado se borra aunque no estuviera en caché y solo en su grupo', async () => {
    const sock = makeSock();
    db.resetGroup(G1); db.resetGroup(G2); clearMessageStore();
    const sha = Buffer.from('citado');
    const quote = { extendedTextMessage: { text: '.locks', contextInfo: {
        stanzaId: 'sticker-citado', participant: MEMBER,
        quotedMessage: { stickerMessage: { fileSha256: sha } }
    } } };
    const cmd = await smsg(sock, rawMessage(ADMIN, quote, G1));
    await handler(sock, cmd);
    assert.ok(deletedIds(sock).includes('sticker-citado'));
    assert.equal(Object.keys(db.group(G1).lockedStickers).length, 1);
    clearMessageStore();
    saveSettings({ groups: { command: { jid: G1, name: 'Comandos' }, admin: { jid: G2, name: 'Administrado' } } });
    db.resetGroup(G2);
    const remote = await smsg(sock, rawMessage(ADMIN, quote, G1));
    await handler(sock, remote);
    assert.equal(deletedIds(sock).filter((id: string) => id === 'sticker-citado').length, 1);
    assert.equal(Object.keys(db.group(G2).lockedStickers).length, 1);
    saveSettings({ groups: { command: { jid: '', name: '' }, admin: { jid: '', name: '' } } });
});

await test('antisticker bloquea stickers Lottie y sticker con audio sin bloquear audio normal', async () => {
    const { proto } = await import('@whiskeysockets/baileys');
    const sock = makeSock();
    db.resetGroup(G1); clearMessageStore();
    const sha = Buffer.from('sticker-lottie');
    // El protobuf instalado reconoce lottieStickerMessage y permite combinar
    // stickerMessage con audioMessage; no hay un campo específico de audio en StickerMessage.
    const composite = proto.Message.decode(proto.Message.encode(proto.Message.fromObject({
        audioMessage: { mimetype: 'audio/ogg', ptt: true },
        stickerMessage: { fileSha256: sha, mimetype: 'image/webp', isAnimated: true }
    })).finish());
    const lottie = proto.Message.decode(proto.Message.encode(proto.Message.fromObject({
        lottieStickerMessage: { message: { stickerMessage: { fileSha256: sha, isLottie: true } } }
    })).finish());
    const wrapped = { ephemeralMessage: { message: { lottieStickerMessage: { message: {
        stickerMessage: { fileSha256: sha, isAnimated: true }
    } } } } };
    const old = await smsg(sock, rawMessage(MEMBER, composite));
    assert.equal(old.mediaType, 'sticker');
    rememberMessage(old);
    await send(sock, ADMIN, '.antisticker on');
    assert.ok(deletedIds(sock).includes(old.id));
    for (const content of [composite, lottie, wrapped]) {
        const m = await smsg(sock, rawMessage(MEMBER, content));
        assert.equal(m.mediaType, 'sticker');
        await handler(sock, m);
        assert.ok(deletedIds(sock).includes(m.id));
    }
    const audio = await smsg(sock, rawMessage(MEMBER, mediaSamples.voice));
    await handler(sock, audio);
    assert.ok(!deletedIds(sock).includes(audio.id), 'antisticker no debe bloquear notas de voz normales');
    const admin = await smsg(sock, rawMessage(ADMIN, lottie));
    await handler(sock, admin);
    assert.ok(!deletedIds(sock).includes(admin.id), 'se respeta la excepción de administradores');
    await send(sock, ADMIN, '.antisticker off');
    const allowed = await smsg(sock, rawMessage(MEMBER, lottie));
    await handler(sock, allowed);
    assert.ok(!deletedIds(sock).includes(allowed.id));
});

await test('.locks borra stickers Lottie sincronizados y mensajes nuevos con sticker y audio', async () => {
    const sock = makeSock();
    db.resetGroup(G1); clearMessageStore();
    await send(sock, ADMIN, '.locks');
    const old = rawMessage(MEMBER, { lottieStickerMessage: { message: {
        stickerMessage: { fileSha256: Buffer.from('lottie'), isLottie: true }
    } } });
    await ingestHistory(sock, [old]);
    assert.ok(deletedIds(sock).includes(old.key.id));
    const next = await smsg(sock, rawMessage(MEMBER, {
        audioMessage: { mimetype: 'audio/ogg', ptt: true },
        stickerMessage: { mimetype: 'image/webp', isAnimated: true }
    }));
    await handler(sock, next);
    assert.ok(deletedIds(sock).includes(next.id));
});

await test('.locks y .unlocks identifican un sticker Lottie citado y su historial', async () => {
    const sock = makeSock();
    db.resetGroup(G1); clearMessageStore();
    const sha = Buffer.from('sticker-lottie-citado');
    const sticker = { lottieStickerMessage: { message: { stickerMessage: { fileSha256: sha, isLottie: true } } } };
    const other = { lottieStickerMessage: { message: { stickerMessage: { fileSha256: Buffer.from('otro'), isLottie: true } } } };
    const old = await smsg(sock, rawMessage(MEMBER, sticker));
    rememberMessage(old);
    const quotedCommand = (command: string) => ({ extendedTextMessage: { text: command, contextInfo: {
        stanzaId: old.id, participant: MEMBER, quotedMessage: sticker
    } } });
    await handler(sock, await smsg(sock, rawMessage(ADMIN, quotedCommand('.locks'))));
    assert.ok(deletedIds(sock).includes(old.id));
    const next = await smsg(sock, rawMessage(MEMBER, sticker));
    await handler(sock, next);
    assert.ok(deletedIds(sock).includes(next.id));
    const different = await smsg(sock, rawMessage(MEMBER, other));
    await handler(sock, different);
    assert.ok(!deletedIds(sock).includes(different.id));
    await handler(sock, await smsg(sock, rawMessage(ADMIN, quotedCommand('.unlocks'))));
    const allowed = await smsg(sock, rawMessage(MEMBER, sticker));
    await handler(sock, allowed);
    assert.ok(!deletedIds(sock).includes(allowed.id));
});

await test('videos circulares, paquetes de stickers y mensajes envueltos se bloquean', async () => {
    const sock = makeSock();
    db.resetGroup(G1); clearMessageStore();
    await send(sock, ADMIN, '.locks');
    for (const content of [
        { ptvMessage: { mimetype: 'video/mp4' } },
        { stickerPackMessage: { name: 'pack' } },
        { viewOnceMessageV2: { message: mediaSamples.photo } },
        { documentWithCaptionMessage: { message: mediaSamples.document } }
    ]) {
        const m = await smsg(sock, rawMessage(MEMBER, content));
        await handler(sock, m);
        assert.ok(deletedIds(sock).includes(m.id), `no borró ${m.type}`);
    }
});

await test('sin permisos de administrador no afirma limpiar el historial', async () => {
    const sock = makeSock();
    db.resetGroup(G1); clearMessageStore();
    sock.groups.get(G1).participants[0].admin = null;
    invalidateGroupMeta(G1);
    const old = await smsg(sock, rawMessage(MEMBER, mediaSamples.photo));
    rememberMessage(old);
    await send(sock, ADMIN, '.antifoto on');
    assert.match(lastReply(sock), /debe ser administrador/);
    assert.ok(!deletedIds(sock).includes(old.id));
    invalidateGroupMeta(G1);
});

await test('antilink, antitag y antibot revisan historial sin expulsiones retroactivas', async () => {
    const samples: any[] = [
        ['antilink', text('visita https://example.com')],
        ['antitag', { extendedTextMessage: { text: 'hola', contextInfo: { mentionedJid: [BOT, OWNER, ADMIN, MEMBER, MEMBER2] } } }],
        ['antibot', { interactiveMessage: { body: { text: 'bot' } } }]
    ];
    for (const [feature, content] of samples) {
        const sock = makeSock();
        db.resetGroup(G1);
        clearMessageStore();
        const m = await smsg(sock, rawMessage(MEMBER, content));
        rememberMessage(m);
        await send(sock, ADMIN, `.${feature} on`);
        assert.ok(deletedIds(sock).includes(m.id), `${feature} no revisó historial`);
        assert.equal(kicks(sock).length, 0);
    }
});

await test('antitag y antibot también actúan en mensajes nuevos', async () => {
    for (const [feature, content] of [
        ['antitag', { extendedTextMessage: { text: 'hola', contextInfo: { mentionedJid: [BOT, OWNER, ADMIN, MEMBER, MEMBER2] } } }],
        ['antibot', { interactiveMessage: { body: { text: 'bot' } } }]
    ] as [string, any][]) {
        const sock = makeSock();
        db.resetGroup(G1); clearMessageStore();
        await send(sock, ADMIN, `.${feature} on`);
        const m = await smsg(sock, rawMessage(MEMBER, content));
        await handler(sock, m);
        assert.ok(deletedIds(sock).includes(m.id), `${feature} no borró el mensaje`);
        assert.equal(kicks(sock).length, feature === 'antibot' ? 1 : 0);
    }
});

await test('antilink respeta el enlace propio en el historial', async () => {
    const sock = makeSock();
    db.resetGroup(G1); clearMessageStore();
    const own = await smsg(sock, rawMessage(MEMBER, text('https://chat.whatsapp.com/ABCDEFGH')));
    rememberMessage(own);
    await send(sock, ADMIN, '.antilink on');
    assert.ok(!deletedIds(sock).includes(own.id));
});

await test('spam y flood históricos se detectan por tiempo sin sancionar', async () => {
    for (const feature of ['antispam', 'antiflood']) {
        const sock = makeSock();
        db.resetGroup(G1);
        clearMessageStore();
        const group = db.group(G1);
        group.antifloodLimit = 2;
        for (let i = 0; i < 3; i++) rememberMessage(await smsg(sock, rawMessage(MEMBER, text(feature === 'antispam' ? 'repetido' : `mensaje ${i}`))));
        await send(sock, ADMIN, `.${feature} on`);
        assert.equal(deletedIds(sock).length, 3);
        assert.equal(Object.keys(group.mutes).length, 0);
    }
});

await test('antispam y antiflood usan contadores independientes', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    clearMessageStore();
    const group = db.group(G1);
    group.antifloodLimit = 3;
    group.antispamLimit = 50;
    await send(sock, ADMIN, '.antispam on');
    await send(sock, ADMIN, '.antiflood on');
    for (let i = 0; i < 3; i++) await send(sock, MEMBER, `diferente ${i}`);
    assert.equal(deletedIds(sock).length, 0);
    const next = await send(sock, MEMBER, 'cuarto');
    assert.ok(deletedIds(sock).includes(next.id));
});

await test('historial sincronizado respeta bloqueos y nunca ejecuta comandos', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    clearMessageStore();
    db.group(G1).block.photo = true;
    const media = rawMessage(MEMBER, mediaSamples.photo);
    const command = rawMessage(ADMIN, text('.locks'));
    await ingestHistory(sock, [media, command]);
    assert.ok(deletedIds(sock).includes(media.key.id));
    assert.equal(db.group(G1).block.sticker, false);
    await ingestHistory(sock, [media]);
    assert.equal(deletedIds(sock).filter((id: string) => id === media.key.id).length, 1);
});

await test('la limpieza respeta whitelist y reporta solicitudes fallidas', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    clearMessageStore();
    db.group(G1).whitelist['59899333333'] = { name: 'Miembro', by: 'admin', at: Date.now() };
    const safe = await smsg(sock, rawMessage(MEMBER, mediaSamples.photo));
    const failing = await smsg(sock, rawMessage(MEMBER2, mediaSamples.photo));
    rememberMessage(safe); rememberMessage(failing);
    const original = sock.sendMessage;
    sock.sendMessage = async (jid: string, content: any, options: any) => {
        if (content.delete) throw new Error('rechazado');
        return original(jid, content, options);
    };
    await send(sock, ADMIN, '.antifoto on');
    assert.equal(deletedIds(sock).length, 0);
    assert.match(lastReply(sock), /1 fallidas/);
});

// ───────────────────────── anti-palabras ─────────────────────────

console.log('\nAnti-palabras');

await test('alta, lista, activación, coincidencia y desactivación de anti-palabra', async () => {
    const sock = makeSock(); db.resetGroup(G1); clearMessageStore();
    await send(sock, ADMIN, '.addpalabra ÁrBoL');
    assert.deepEqual(db.group(G1).blockedWords, ['arbol']);
    await send(sock, ADMIN, '.addpalabra ARBOL');
    assert.match(lastReply(sock), /ya está/i);
    await send(sock, ADMIN, '.addpalabra dos palabras');
    assert.match(lastReply(sock), /una sola palabra/i);
    await send(sock, ADMIN, '.addpalabra');
    assert.match(lastReply(sock), /arbol/i);
    const before = await smsg(sock, rawMessage(MEMBER, text('árbol')));
    await handler(sock, before);
    assert.ok(!deletedIds(sock).includes(before.id));
    await send(sock, ADMIN, '.antipalabra on');
    await send(sock, ADMIN, '.anti');
    assert.match(lastReply(sock), /✅ Anti-palabras/);
    const cases = [text('¡un ÁRBOL!'), { imageMessage: { caption: 'un árbol', mimetype: 'image/jpeg' } }];
    for (const content of cases) {
        const m = await smsg(sock, rawMessage(MEMBER, content));
        await handler(sock, m);
        assert.ok(deletedIds(sock).includes(m.id));
    }
    for (const value of ['arbolito', 'superarbol', 'arbol_1', 'sin coincidencia']) {
        const m = await smsg(sock, rawMessage(MEMBER, text(value)));
        await handler(sock, m);
        assert.ok(!deletedIds(sock).includes(m.id), `falso positivo: ${value}`);
    }
    await send(sock, ADMIN, '.antipalabra off');
    const after = await smsg(sock, rawMessage(MEMBER, text('arbol')));
    await handler(sock, after);
    assert.ok(!deletedIds(sock).includes(after.id));
});

await test('el anti-palabra requiere que el bot sea administrador para borrar', async () => {
    const sock = makeSock(); db.resetGroup(G1); clearMessageStore();
    sock.groups.get(G1).participants[0].admin = null;
    invalidateGroupMeta(G1);
    await send(sock, ADMIN, '.addpalabra prueba');
    await send(sock, ADMIN, '.antipalabra on');
    assert.match(lastReply(sock), /debe ser administrador/i);
    const m = await smsg(sock, rawMessage(MEMBER, text('prueba')));
    await handler(sock, m);
    assert.ok(!deletedIds(sock).includes(m.id));
    invalidateGroupMeta(G1);
});

await test('palabras usan límites Unicode y ñ distinta de n', async () => {
    const sock = makeSock(); db.resetGroup(G1); clearMessageStore();
    await send(sock, ADMIN, '.addpalabra año');
    await send(sock, ADMIN, '.antipalabra on');
    const yes = await smsg(sock, rawMessage(MEMBER, text('¡AÑO!')));
    const no = await smsg(sock, rawMessage(MEMBER, text('ano')));
    await handler(sock, yes); await handler(sock, no);
    assert.ok(deletedIds(sock).includes(yes.id));
    assert.ok(!deletedIds(sock).includes(no.id));
});

await test('solo administradores gestionan la lista; se respetan whitelist y exenciones', async () => {
    const sock = makeSock(); db.resetGroup(G1); clearMessageStore();
    await send(sock, MEMBER, '.addpalabra mala');
    assert.match(lastReply(sock), /administradores/i);
    assert.deepEqual(db.group(G1).blockedWords, []);
    await send(sock, ADMIN, '.addpalabra mala');
    await send(sock, MEMBER, '.delpalabra mala');
    assert.deepEqual(db.group(G1).blockedWords, ['mala']);
    await send(sock, MEMBER, '.antipalabra on');
    assert.equal(db.group(G1).anti.antipalabra, false);
    await send(sock, ADMIN, '.antipalabra on');
    db.group(G1).whitelist['59899333333'] = { name: 'Miembro', by: 'admin', at: Date.now() };
    for (const sender of [MEMBER, ADMIN, OWNER]) {
        const m = await smsg(sock, rawMessage(sender, text('mala')));
        await handler(sock, m);
        assert.ok(!deletedIds(sock).includes(m.id));
    }
    const ordinary = await smsg(sock, rawMessage(MEMBER2, text('mala')));
    await handler(sock, ordinary);
    assert.ok(deletedIds(sock).includes(ordinary.id));
});

await test('quitar palabra no desactiva otras y respeta on/off', async () => {
    const sock = makeSock(); db.resetGroup(G1); clearMessageStore();
    await send(sock, ADMIN, '.addpalabra uno');
    await send(sock, ADMIN, '.addpalabra dos');
    await send(sock, ADMIN, '.antipalabra on');
    await send(sock, ADMIN, '.delpalabra UNO');
    assert.deepEqual(db.group(G1).blockedWords, ['dos']);
    const uno = await smsg(sock, rawMessage(MEMBER, text('uno')));
    const dos = await smsg(sock, rawMessage(MEMBER, text('dos')));
    await handler(sock, uno); await handler(sock, dos);
    assert.ok(!deletedIds(sock).includes(uno.id));
    assert.ok(deletedIds(sock).includes(dos.id));
});

await test('anti-palabra se aplica al historial disponible al activar o añadir', async () => {
    const sock = makeSock(); db.resetGroup(G1); clearMessageStore();
    const old = await smsg(sock, rawMessage(MEMBER, text('mala')));
    rememberMessage(old);
    await send(sock, ADMIN, '.addpalabra mala');
    assert.ok(!deletedIds(sock).includes(old.id));
    await send(sock, ADMIN, '.antipalabra on');
    assert.ok(deletedIds(sock).includes(old.id));
    const newOld = await smsg(sock, rawMessage(MEMBER, text('otra')));
    rememberMessage(newOld);
    await send(sock, ADMIN, '.addpalabra otra');
    assert.ok(deletedIds(sock).includes(newOld.id));
    const synced = rawMessage(MEMBER, text('mala'));
    await ingestHistory(sock, [synced]);
    assert.ok(deletedIds(sock).includes(synced.key.id));
});

await test('palabras y protección son independientes por grupo y permiten enrutado remoto', async () => {
    const sock = makeSock(); db.resetGroup(G1); db.resetGroup(G2); clearMessageStore();
    saveSettings({ groups: { command: { jid: G1, name: 'Comandos' }, admin: { jid: G2, name: 'Administrado' } } });
    await send(sock, ADMIN, '.addpalabra mala', G1);
    await send(sock, ADMIN, '.antipalabra on', G1);
    assert.deepEqual(db.group(G1).blockedWords, []);
    assert.deepEqual(db.group(G2).blockedWords, ['mala']);
    for (const [chat, shouldDelete] of [[G1, false], [G2, true]] as const) {
        const m = await smsg(sock, rawMessage(MEMBER, text('mala'), chat));
        await handler(sock, m);
        assert.equal(deletedIds(sock).includes(m.id), shouldDelete);
    }
    saveSettings({ groups: { command: { jid: '', name: '' }, admin: { jid: '', name: '' } } });
});

await test('persistencia, importación de bases antiguas y reset de palabras', async () => {
    db.resetGroup(G1);
    const group = db.group(G1);
    group.blockedWords.push('arbol'); group.anti.antipalabra = true;
    db.save(); db.flush();
    const saved = JSON.parse(fs.readFileSync(db.file, 'utf8'));
    assert.deepEqual(saved.groups[G1].blockedWords, ['arbol']);
    db.import(saved);
    assert.deepEqual(db.group(G1).blockedWords, ['arbol']);
    assert.equal(db.group(G1).anti.antipalabra, true);
    const legacy = db.export() as any;
    delete legacy.groups[G1].blockedWords;
    delete legacy.groups[G1].anti.antipalabra;
    db.import(legacy);
    assert.deepEqual(db.group(G1).blockedWords, []);
    assert.equal(db.group(G1).anti.antipalabra, false);
    db.group(G1).blockedWords.push('mala');
    db.resetGroup(G1);
    assert.deepEqual(db.group(G1).blockedWords, []);
});

// ───────────────────────── 5. eventos de grupo ─────────────────────────

console.log('\nEventos de grupo');

await test('el temporizador de apertura se conserva si falla y se reintenta', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    const group = db.group(G1);
    group.closeUntil = Date.now() - 1000;
    const deadline = group.closeUntil;
    const open = sock.groupSettingUpdate;
    sock.groupSettingUpdate = async () => { throw new Error('sin conexión'); };
    await runSchedulerTick(sock);
    assert.equal(group.closeUntil, deadline);
    sock.groupSettingUpdate = open;
    await runSchedulerTick(sock);
    assert.equal(group.closeUntil, 0);
    assert.ok(sock.calls.settings.some((call: any) => call.jid === G1 && call.setting === 'not_announcement'));
});

await test('bienvenida y despedida al entrar y salir', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    db.group(G1).welcome = 'Hola @user, bienvenido a @group';
    db.group(G1).goodbye = 'Chau @user';

    await onParticipantsUpdate(sock, { id: G1, participants: [MEMBER], action: 'add' });
    assert.equal(replies(sock).at(-1), 'Hola @59899333333, bienvenido a Grupo de Comandos');

    await onParticipantsUpdate(sock, { id: G1, participants: [MEMBER], action: 'remove' });
    assert.equal(replies(sock).at(-1), 'Chau @59899333333');
});

await test('un baneado que vuelve a entrar es expulsado', async () => {
    const sock = makeSock();
    db.resetGroup(G1);
    db.group(G1).bans['59899333333'] = { by: '59899222222', byName: 'Admin', reason: 'spam', at: Date.now(), until: 0 };
    await onParticipantsUpdate(sock, { id: G1, participants: [MEMBER], action: 'add' });
    assert.deepEqual(kicks(sock), [{ jid: G1, jids: [MEMBER], action: 'remove' }]);
    assert.match(lastReply(sock), /baneado/i);
});

// ───────────────────────── cierre ─────────────────────────

db.flush?.();
try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
} catch {}

console.log(`\n${passed} pruebas correctas, ${failures.length} fallidas.`);
if (failures.length) {
    console.log('Fallaron:\n  - ' + failures.join('\n  - '));
    process.exit(1);
}
