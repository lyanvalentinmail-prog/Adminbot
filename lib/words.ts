/** Palabras completas, sin distinguir mayúsculas ni tildes; la ñ sigue siendo distinta de n. */
export function normalizeWord(value: string): string {
    return value.normalize('NFKD').toLowerCase()
        .replace(/\p{M}/gu, mark => mark === '\u0303' ? mark : '')
        .normalize('NFC');
}

export const MAX_WORD_LENGTH = 64;
export const MAX_BLOCKED_WORDS = 200;

/** Solo se permiten palabras individuales para evitar coincidencias inesperadas. */
export function parseBlockedWord(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const word = value.trim().normalize('NFC');
    if (!word || [...word].length > MAX_WORD_LENGTH || !/^[\p{L}\p{N}\p{M}_]+$/u.test(word) || !/[\p{L}\p{N}]/u.test(word)) return null;
    return normalizeWord(word);
}

/** Coincide con palabras completas en el texto, no con partes de otras palabras. */
export function hasBlockedWord(text: unknown, words: string[]): boolean {
    if (typeof text !== 'string' || !text || !words.length) return false;
    const blocked = new Set(words.map(normalizeWord));
    const tokens = normalizeWord(text).match(/[\p{L}\p{N}\p{M}_]+/gu) || [];
    return tokens.some(token => blocked.has(token));
}
