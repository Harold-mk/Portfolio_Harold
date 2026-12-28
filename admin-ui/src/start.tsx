import { createRoot } from "react-dom/client";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(<App />);

// Une ligne qu'on quitte ou qu'on ouvre change de taille, et Safari ne rattrape pas ce mouvement : l'élément où arrive la touche Tab
// finirait sous l'en-tête fixe (Q-04). La place à laisser est dans « scroll-padding », au début d'admin.css.
document.addEventListener("keyup", ({ key }) => {
  const reached = document.activeElement;
  if (key === "Tab" && reached !== document.body && !reached?.closest(".ad-barre, .ad-haut, .ad-lateral, dialog, [popover]")) {
    reached?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }
});
