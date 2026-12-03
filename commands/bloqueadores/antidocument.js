import { protect, setFeature } from '#mod';

export default {
  command: ['antidocument', 'antidoc'],
  category: 'bloqueadores',
  description: 'Bloquea los documentos y archivos en el grupo.',
  usage: '>on/off<',
  isAdmin: true,
  run: async ctx => setFeature(ctx, 'block', 'document', 'Anti-documento')
};

/** Borra los documentos. */
export async function before(ctx) {
  return protect(ctx, {
    feature: 'document',
    kind: 'block',
    detect: m => (m.mediaType === 'document' ? { reason: 'Documentos no permitidos' } : null)
  });
}
