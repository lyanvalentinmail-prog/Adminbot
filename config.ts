import { defaultSettings, loadSettings, watchSettings } from './lib/settings.ts';
import type { Settings } from './lib/settings.ts';

/**
 * Configuración en caliente de AdminBot.
 *
 * Los valores salen de `settings.json` (se crea/edita desde el panel de
 * `npm start` → "Personalizar bot" o con comandos como `.setprefix`) y se
 * recargan sin reiniciar el bot.
 */

export const config = {
    botName: defaultSettings.botName,
    devName: defaultSettings.devName,
    prefix: defaultSettings.prefix,
    owner: new Set<string>(),
    logMode: defaultSettings.logMode,
    maintenance: false,
    groups: structuredClone(defaultSettings.groups),
    logChat: structuredClone(defaultSettings.logChat),
    defaults: structuredClone(defaultSettings.defaults)
};

const g = globalThis as any;
const listeners = new Set<(settings: Settings) => void>();

export function onSettingsChange(fn: (settings: Settings) => void): void {
    listeners.add(fn);
}

function applySettings(settings: Settings): void {
    config.botName = settings.botName;
    config.devName = settings.devName;
    config.prefix = settings.prefix;
    config.logMode = settings.logMode;
    config.maintenance = settings.maintenance;
    config.groups = settings.groups;
    config.logChat = settings.logChat;
    config.defaults = settings.defaults;

    config.owner.clear();
    for (const number of settings.owners) config.owner.add(number);

    g.botName = settings.botName;
    g.owner = [...settings.owners];

    for (const fn of listeners) {
        try {
            fn(settings);
        } catch {}
    }
}

applySettings(loadSettings());
watchSettings(applySettings);

export default config;
