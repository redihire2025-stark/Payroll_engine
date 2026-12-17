import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'in.payrollos.ess',
  appName: 'Payroll OS',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
