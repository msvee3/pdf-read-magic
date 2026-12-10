import { Capacitor } from '@capacitor/core';

export type PlatformName = 'web' | 'android' | 'ios';

export const platform = (): PlatformName => Capacitor.getPlatform() as PlatformName;
export const isNative = (): boolean => Capacitor.isNativePlatform();
export const isAndroid = () => platform() === 'android';
export const isIos = () => platform() === 'ios';
