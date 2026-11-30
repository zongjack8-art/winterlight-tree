import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const repositoryName = process.env.GITHUB_REPOSITORY?.split('/')[1];
const base = process.env.GITHUB_ACTIONS === 'true' && repositoryName
  ? `/${repositoryName}/`
  : './';

export default defineConfig({
  plugins: [viteSingleFile({ removeViteModuleLoader: true, overrideConfig: { base } })],
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },
  worker: { format: 'iife' },
  build: {
    modulePreload: false,
  },
});
