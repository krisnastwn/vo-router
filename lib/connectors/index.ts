import { cartesiaConnector } from './cartesia';
import { elevenLabsConnector } from './elevenlabs';
import { googleConnector } from './google';
import type { Connector, Platform } from './types';

export const PLATFORMS: Platform[] = ['google', 'cartesia', 'elevenlabs'];

export function connectors(): Record<Platform, Connector> {
  return { google: googleConnector(), cartesia: cartesiaConnector(), elevenlabs: elevenLabsConnector() };
}
