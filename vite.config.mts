import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => {
  const dev = mode === 'development' || process.env.BUILD_DEV === 'true';
  const devSuffix = dev ? '-dev' : '';

  return {
    define: {
      __DEV_SUFFIX__: JSON.stringify(devSuffix),
    },
    build: {
      target: 'es2021',
      outDir: 'dist',
      emptyOutDir: !dev,
      lib: {
        entry: 'src/power-distribution-card.ts',
        formats: ['es'],
        fileName: () => `power-distribution-card${devSuffix}.js`,
      },
      rollupOptions: {
        output: {
          codeSplitting: false,
        },
        onwarn(warning, warn) {
          if (
            warning.code === 'CIRCULAR_DEPENDENCY' &&
            warning.ids?.some((id) => id.includes('node_modules/@formatjs/'))
          ) {
            return;
          }
          warn(warning);
        },
      },
    },
    preview: {
      port: 5000,
      host: '0.0.0.0',
      cors: true,
    },
  };
});
