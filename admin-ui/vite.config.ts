import { defineConfig } from "vite";

// Le site sert ces fichiers sous /assets/admin/. Leur page est templates/admin.html : Vite ne fabrique aucun HTML.
export default defineConfig({
  base: "/assets/admin/",
  build: {
    // Rien n'est glissé dans le code sous forme de texte : le navigateur n'accepte que des fichiers du site (SEC-10).
    assetsInlineLimit: 0,
    modulePreload: false,
    // Une seule feuille de style, même avec un éditeur chargé à part.
    cssCodeSplit: false,
    // L'éditeur d'article, avec Tiptap et KaTeX : 200 Ko une fois compressé, pour Harold seul.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      input: "src/main.tsx",
      output: {
        // Noms fixes pour les deux fichiers appelés par la page. Le site y ajoute lui-même l'empreinte de leur contenu.
        entryFileNames: "admin.js",
        chunkFileNames: "[name]-[hash].js",
        // L'aide de Vite qui charge un morceau : rangée dans admin.js, elle le ferait rappeler par les autres (voir main.tsx).
        codeSplitting: { groups: [{ name: "loading", test: /preload-helper/ }] },
        assetFileNames: (file) => (file.names.some((name) => name.endsWith(".css")) ? "admin.css" : "[name]-[hash][extname]"),
      },
    },
  },
});
