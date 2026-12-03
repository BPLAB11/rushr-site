import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// Build séparé pour la grille des tarifs RENAME : React + Tailwind + composants shadcn/ui.
// Sortie à noms fixes dans assets/rename-ui/, commitée (déploiement statique, sans build côté hébergeur).
// Séparé des îlots du site public pour que Tailwind ne touche aucune autre page.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./islands', import.meta.url)) } },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: 'assets/rename-ui',
    emptyOutDir: true,
    cssCodeSplit: false,
    rollupOptions: {
      input: 'islands/rename/main.jsx',
      output: {
        format: 'es',
        entryFileNames: 'pricing.js',
        chunkFileNames: 'pricing-[name].js',
        assetFileNames: 'pricing[extname]',
      },
    },
  },
});
