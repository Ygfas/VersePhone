import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

register('./esm-src-alias-hook.mjs', pathToFileURL('./scripts/'));
