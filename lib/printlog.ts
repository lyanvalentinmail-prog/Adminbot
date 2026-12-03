import chalk from 'chalk';
import config from '#config';
import { getCachedGroupMetadata } from './helpers.ts';

/**
 * Registro de mensajes en la consola del bot. Modos:
 *  - compacto: una línea por mensaje (ideal para pantallas pequeñas);
 *  - detallado: ficha completa;
 *  - apagado: no muestra nada.
 */

const TYPES_TO_SKIP = new Set(['protocolMessage', 'senderKeyDistributionMessage', 'keepAliveMessage']);

function messageType(m: any): string {
    const raw = String(m.mtype || m.type || '').replace(/Message$/i, '');
    if (raw === 'audio') return m.msg?.ptt ? 'nota de voz' : 'audio';
    if (raw === 'conversation') return 'texto';
    if (raw === 'extendedText') return 'texto';
    return raw || 'mensaje';
}

export default function printMessageLog(m: any): void {
    if (config.logMode === 'apagado') return;
    if (TYPES_TO_SKIP.has(m.mtype)) return;
    if (m.chat === 'status@broadcast' || m.chat.endsWith('@broadcast')) return;

    const time = new Date(m.timestamp || Date.now()).toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });
    const name = m.pushName || String(m.sender || '').split('@')[0] || 'Usuario';
    const where = m.isGroup ? getCachedGroupMetadata(m.chat)?.subject || 'Grupo' : 'Privado';
    const text = m.body ? String(m.body).replace(/\s+/g, ' ').trim().slice(0, 140) : `[${messageType(m)}]`;

    if (config.logMode === 'compacto') {
        console.log(`${chalk.gray(time)} ${chalk.cyan(name)} ${chalk.gray('@ ' + where + ':')} ${chalk.white(text)}`);
        return;
    }

    console.log(
        `${chalk.cyan.bold('╭────────────────────────────────···')}\n` +
            `${chalk.cyan.bold('│')} ${chalk.gray('Fecha:')} ${chalk.white(new Date(m.timestamp || Date.now()).toLocaleString('es-ES'))}\n` +
            `${chalk.cyan.bold('│')} ${chalk.gray('Usuario:')} ${chalk.white(m.sender)}\n` +
            `${chalk.cyan.bold('│')} ${chalk.gray('Nombre:')} ${chalk.white(name)}\n` +
            `${chalk.cyan.bold('│')} ${chalk.gray('Chat:')} ${chalk.white((m.isGroup ? 'Grupal ~ ' : 'Privado ~ ') + where)}\n` +
            `${chalk.cyan.bold('│')} ${chalk.gray('Tipo:')} ${chalk.white(messageType(m))}\n` +
            `${chalk.cyan.bold('╰───────────────────···')}\n` +
            `  ${chalk.white(text)}\n`
    );
}
