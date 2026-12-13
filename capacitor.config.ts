import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.babysteps.tracker',
  appName: 'BabySteps',
  webDir: 'dist',
  ios: { contentInset: 'automatic' },
  server: process.env.BABYSTEPS_NATIVE_DEV === '1' ? { androidScheme: 'http', cleartext: true } : undefined,
};

export default config;
