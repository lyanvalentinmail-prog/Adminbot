import { EventEmitter } from 'node:events';

/**
 * Bus de eventos interno: el bot publica aquí lo que ocurre (conexión, QR,
 * comandos, mensajes…) y el puente con el panel lo escucha para actualizar
 * la consola y el dashboard.
 */

export const eventBus = new EventEmitter();
eventBus.setMaxListeners(50);

export function broadcast(event: string, payload: any): void {
    eventBus.emit(event, { payload, timestamp: Date.now() });
    eventBus.emit('*', { event, payload, timestamp: Date.now() });
}
