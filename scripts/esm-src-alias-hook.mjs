// Hook resolusi modul untuk menjalankan route handler Next.js di Node polos.
// Memetakan alias "@/..." (jsconfig) ke folder src/ proyek.
import { pathToFileURL } from 'node:url';

const SRC = new URL('../src/', import.meta.url);

export async function resolve(specifier, context, next) {
  if (specifier.startsWith('@/')) {
    let rest = specifier.slice(2);
    if (!/\.[a-z]+$/i.test(rest)) rest += '.js';
    return next(new URL(rest, SRC).href, context);
  }
  if (specifier.startsWith('next/') && !/\.[a-z]+$/i.test(specifier)) {
    return next(specifier + '.js', context);
  }
  if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.includes('/src/')) {
    return next(specifier + '.js', context);
  }
  return next(specifier, context);
}

export { pathToFileURL };
