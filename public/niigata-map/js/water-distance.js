export const WATER_WIDEN = .8;
export const waterBankInset = (halfWidth, lake) => Math.max(0, Math.min(1.4, (halfWidth - 1.6) * .6)) * (1 - lake);
export function waterDistanceFromChannels(red, green, blue) {
  return (red - 128) / 12 - WATER_WIDEN + waterBankInset(blue / 20, green / 255);
}
export const WATER_BANK_GLSL = `float waterBankInset(float halfWidth,float lake) {return max(0.,min(1.4,(halfWidth-1.6)*.6))*(1.-lake);}`;
