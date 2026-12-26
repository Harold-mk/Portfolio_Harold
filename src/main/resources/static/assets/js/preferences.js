// Lu avant l'affichage de la page, pour éviter un éclair dans le mauvais mode.
// Le mode et la langue choisis restent dans le navigateur du visiteur, sans cookie (U-02).
(() => {
  const root = document.documentElement;
  root.classList.add("js");

  // Un navigateur peut refuser le stockage : le site suit alors l'appareil et la langue du navigateur.
  const read = (key, allowed) => {
    try {
      const value = localStorage.getItem(key);
      return allowed.includes(value) ? value : null;
    } catch {
      return null;
    }
  };

  const theme = read("theme", ["light", "dark"]);
  if (theme) {
    root.dataset.theme = theme;
  }

  // « Voir le site », dans l'administration : ce navigateur est celui de Harold, ses visites ne comptent plus (R-10).
  if (location.hash === "#sans-compter") {
    try {
      localStorage.setItem("visits", "off");
    } catch {
      // Sans stockage, aucune visite n'est comptée.
    }
    history.replaceState(null, "", location.pathname + location.search);
  }

  // Adresse principale : le choix du visiteur passe avant la langue du navigateur (R-01).
  const proposed = root.dataset.entry;
  if (proposed) {
    location.replace(`/${read("language", ["fr", "en"]) ?? proposed}`);
  }
})();
