import { cartesiaConnector } from './cartesia';
import { elevenLabsConnector } from './elevenlabs';
import { googleConnector } from './google';
import type { BuiltIn, Connector } from './types';

export const PLATFORMS: BuiltIn[] = ['google', 'cartesia', 'elevenlabs'];

/** A built-in platform, or the form of one the user added. */
export const isPlatform = (value: unknown) =>
  typeof value === 'string' && ((PLATFORMS as string[]).includes(value) || /^custom-[a-z0-9-]{1,40}$/.test(value));

export function connectors(): Record<BuiltIn, Connector> {
  return { google: googleConnector(), cartesia: cartesiaConnector(), elevenlabs: elevenLabsConnector() };
}
