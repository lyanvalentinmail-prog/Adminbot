import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import chalk from 'chalk';
import { ROOT } from './settings.ts';

/**
 * Carga todos los comandos de la carpeta `commands/`.
 *
 * Cada archivo exporta por defecto un objeto:
 *
 *   export default {
 *     command: ['warn', 'advertir'],   // nombre principal y alias
 *     category: 'advertencias',
 *     description: 'Qué hace el comando',
 *     usage: '>etiquetar/número< [motivo]',
 *     isAdmin: true,                   // solo admins del grupo o el dueño
 *     botAdmin: true,                  // el bot debe ser admin
 *     isOwner: true,                   // solo el dueño del bot
 *     isGroup: true,                   // requiere un grupo
 *     run: async ctx => { ... }
 *   }
 *
 * Un archivo puede exportar además `before(ctx)`: se ejecuta con cada mensaje
 * y devuelve `true` si lo consumió (por ejemplo, si lo borró).
 */

export interface CommandEntry {
    /** Ruta relativa sin extensión: p. ej. "advertencias/warn". */
    key: string;
    file: string;
    /** Nombre principal (el primero de `command`). */
    command: string;
    aliases: string[];
    category: string;
    description: string;
    usage: string;
    isOwner: boolean;
    isAdmin: boolean;
    botAdmin: boolean;
    isGroup: boolean;
    run: (ctx: any) => Promise<any>;
}

export interface HookEntry {
    key: string;
    fn: (ctx: any) => Promise<any>;
}

const commandsFolder = path.join(ROOT, 'commands');

const registry = new Map<string, CommandEntry>();
const entries = new Map<string, CommandEntry>();
const hooks: HookEntry[] = [];
const fileCache = new Map<string, { mtime: number; mod: any }>();
const watchers = new Map<string, fs.FSWatcher>();
const debounce = new Map<string, NodeJS.Timeout>();

export const normalizeCommandName = (value: unknown): string =>
    String(value ?? '')
        .toLowerCase()
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

const isCommandFile = (name: string): boolean =>
    (name.endsWith('.js') || name.endsWith('.ts')) && !name.endsWith('.d.ts');

function keyOf(file: string): string {
    return path.relative(commandsFolder, file).replace(/\\/g, '/').replace(/\.(js|ts)$/, '');
}

function unregister(key: string): void {
    for (const [alias, entry] of registry) {
        if (entry.key === key) registry.delete(alias);
    }
    entries.delete(key);
    for (let i = hooks.length - 1; i >= 0; i--) {
        if (hooks[i]!.key === key) hooks.splice(i, 1);
    }
}

function register(file: string, mod: any): void {
    const key = keyOf(file);
    unregister(key);

    const cmd = mod?.default?.default || mod?.default;
    const beforeFn = typeof cmd?.before === 'function' ? cmd.before : typeof mod?.before === 'function' ? mod.before : null;
    if (beforeFn) hooks.push({ key, fn: beforeFn });

    if (!cmd || typeof cmd.run !== 'function') return;

    const raw: string[] = Array.isArray(cmd.command)
        ? cmd.command.map(String)
        : cmd.command
            ? [String(cmd.command)]
            : [];
    const aliases = Array.from(new Set(raw.map(normalizeCommandName).filter(Boolean)));
    if (!aliases.length) return;

    const entry: CommandEntry = {
        key,
        file,
        command: aliases[0]!,
        aliases,
        category: normalizeCommandName(cmd.category || key.split('/')[0] || 'utilidades'),
        description: String(cmd.description || ''),
        usage: String(cmd.usage || ''),
        isOwner: Boolean(cmd.isOwner || cmd.owner),
        isAdmin: Boolean(cmd.isAdmin || cmd.admin),
        botAdmin: Boolean(cmd.botAdmin),
        isGroup: Boolean(cmd.isGroup || cmd.group),
        run: cmd.run
    };

    entries.set(key, entry);
    for (const alias of aliases) registry.set(alias, entry);
}

async function importFile(file: string, force = false): Promise<any> {
    const mtime = fs.statSync(file).mtimeMs;
    const cached = fileCache.get(file);
    if (!force && cached?.mtime === mtime) return cached.mod;
    const mod = await import(`${pathToFileURL(file).href}?v=${force ? Date.now() : mtime}`);
    fileCache.set(file, { mtime, mod });
    return mod;
}

function collectFiles(dir: string, out: string[] = []): string[] {
    let list: fs.Dirent[];
    try {
        list = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
        return out;
    }
    for (const item of list.sort((a, b) => a.name.localeCompare(b.name))) {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) collectFiles(full, out);
        else if (isCommandFile(item.name)) out.push(full);
    }
    return out;
}

export async function scanCommands(force = false): Promise<{ files: number; commands: number; errors: number }> {
    const files = collectFiles(commandsFolder);
    let errors = 0;
    for (const file of files) {
        try {
            register(file, await importFile(file, force));
        } catch (error: any) {
            errors++;
            console.error(chalk.gray(`[ ✿ ] Error cargando ${path.relative(commandsFolder, file)}: ${error?.message ?? error}`));
        }
    }
    return { files: files.length, commands: entries.size, errors };
}

async function reloadFile(file: string): Promise<void> {
    const key = keyOf(file);
    if (!fs.existsSync(file)) {
        fileCache.delete(file);
        unregister(key);
        console.log(chalk.gray(`[ ✿ ] Comando eliminado: ${key}`));
        return;
    }
    try {
        const mtime = fs.statSync(file).mtimeMs;
        if (fileCache.get(file)?.mtime === mtime) return;
        register(file, await importFile(file));
        console.log(chalk.gray(`[ ✿ ] Comando recargado: ${key}`));
    } catch (error: any) {
        console.error(chalk.gray(`[ ✿ ] Error recargando ${key}: ${error?.message ?? error}`));
    }
}

function watchDir(dir: string): void {
    if (watchers.has(dir) || !fs.existsSync(dir)) return;
    try {
        const watcher = fs.watch(dir, (_event, filename) => {
            if (!filename || !isCommandFile(filename)) return;
            const full = path.join(dir, filename);
            const pending = debounce.get(full);
            if (pending) clearTimeout(pending);
            debounce.set(
                full,
                setTimeout(() => {
                    debounce.delete(full);
                    void reloadFile(full);
                }, 300)
            );
        });
        watcher.unref?.();
        watchers.set(dir, watcher);
    } catch {}
    try {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
            if (item.isDirectory()) watchDir(path.join(dir, item.name));
        }
    } catch {}
}

export async function loadCommands(watch = true): Promise<{ files: number; commands: number; errors: number }> {
    const started = Date.now();
    const result = await scanCommands(false);
    console.log(
        chalk.gray(
            `[ ✿ ] ${result.commands} comandos en ${result.files} archivos cargados en ${Date.now() - started}ms` +
                (result.errors ? ` · ${result.errors} con errores` : '')
        )
    );
    if (watch) watchDir(commandsFolder);
    return result;
}

export const findCommand = (name: string): CommandEntry | undefined => registry.get(normalizeCommandName(name));

/** Todos los comandos (uno por archivo), en el orden en que se cargaron. */
export const listCommands = (): CommandEntry[] => Array.from(entries.values());

/** Protecciones que se ejecutan con cada mensaje. */
export const beforeHooks: HookEntry[] = hooks;
