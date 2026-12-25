import { defineConfig } from "vite";

// Le site sert ces fichiers sous /assets/admin/. Leur page est templates/admin.html : Vite ne fabrique aucun HTML.
export default defineConfig({
  base: "/assets/admin/",
  build: {
    // Rien n'est glissé dans le code sous forme de texte : le navigateur n'accepte que des fichiers du site (SEC-10).
    assetsInlineLimit: 0,
    modulePreload: false,
    rolldownOptions: {
      input: "src/main.tsx",
      output: {
        // Noms fixes pour les deux fichiers appelés par la page. Le site y ajoute lui-même l'empreinte de leur contenu.
        entryFileNames: "admin.js",
        assetFileNames: (file) => (file.names.some((name) => name.endsWith(".css")) ? "admin.css" : "[name]-[hash][extname]"),
      },
    },
  },
});
