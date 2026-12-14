import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // The 3D overview (Three.js) is a separate chunk loaded after the game starts.
    chunkSizeWarningLimit: 700,
  },
});
