/**
 * Delivery presets, translated to what each platform can change. 'normal' sends nothing.
 * Cartesia's emotion works for English only, so other languages get the speed alone.
 */
export const EXPRESSIONS = {
  cheerful: { label: 'Cheerful', speed: 1.05, pitch: 2, emotion: 'happy', stability: 0.35, style: 0.5 },
  calm: { label: 'Calm', speed: 0.9, pitch: -1, emotion: 'calm', stability: 0.75, style: 0.1 },
  energetic: { label: 'Energetic', speed: 1.15, pitch: 1, emotion: 'excited', stability: 0.3, style: 0.65 },
  sad: { label: 'Sad', speed: 0.85, pitch: -2, emotion: 'sad', stability: 0.6, style: 0.3 },
};

export type Expression = keyof typeof EXPRESSIONS | 'normal';

export const isExpression = (value: unknown): value is Expression =>
  value === 'normal' || (typeof value === 'string' && Object.hasOwn(EXPRESSIONS, value));

export const preset = (expression?: Expression) => (expression && expression !== 'normal' ? EXPRESSIONS[expression] : undefined);
