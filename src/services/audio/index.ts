import { isNative } from '../platform/platform';
import { NativeTtsAdapter } from './nativeTts';
import type { TtsAdapter } from './types';
import { WebTtsAdapter } from './webTts';

let adapter: TtsAdapter | null = null;
export function getTtsAdapter(): TtsAdapter {
  adapter ??= isNative() ? new NativeTtsAdapter() : new WebTtsAdapter();
  return adapter;
}
export * from './types';
