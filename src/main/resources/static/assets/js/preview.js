// Aperçu d'un brouillon, dans l'administration : la page se lit et se fait défiler, mais ses liens ne mènent nulle part.
document.addEventListener(
  "click",
  (event) => {
    if (event.target.closest("a:not([href^='#'])")) {
      event.preventDefault();
    }
  },
  true,
);
// Son formulaire n'envoie rien.
document.addEventListener(
  "submit",
  (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  true,
);
