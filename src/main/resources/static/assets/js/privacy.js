// R-25 : ne pas être compté. Le choix reste dans le navigateur, sans cookie. visits.js le lit avant chaque page vue.
const choice = document.querySelector("[data-visits]");
const button = choice.querySelector("button");
const answer = choice.querySelector("[data-refused]");

const isRefused = () => localStorage.getItem("visits") === "off";
const show = () => {
  answer.textContent = isRefused() ? answer.dataset.text : "";
  button.textContent = isRefused() ? button.dataset.accept : button.dataset.refuse;
};

try {
  show();
  button.addEventListener("click", () => {
    if (isRefused()) {
      localStorage.removeItem("visits");
    } else {
      localStorage.setItem("visits", "off");
    }
    show();
  });
  // Le choix fait dans un autre onglet, ou avant un retour en arrière.
  addEventListener("storage", show);
  addEventListener("pageshow", show);
  choice.hidden = false;
} catch {
  // Un navigateur qui refuse le stockage n'est jamais compté : il n'y a rien à choisir.
}
