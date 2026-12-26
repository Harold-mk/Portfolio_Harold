// Les images d'un projet ou d'un article, en grand : les flèches du clavier, et le retour au même endroit.
const lens = document.querySelector("[data-lens]");
if (lens) {
  const buttons = [...document.querySelectorAll("[data-enlarge]")];
  const picture = lens.querySelector("[data-picture]");
  const caption = lens.querySelector("[data-caption]");
  const previous = lens.querySelector("[data-previous]");
  const following = lens.querySelector("[data-following]");
  let shown = 0;
  let position = 0;

  const show = (index) => {
    shown = (index + buttons.length) % buttons.length;
    const button = buttons[shown];
    const source = button.querySelector("img");
    const large = new Image(source.getAttribute("width"), source.getAttribute("height"));
    large.src = button.dataset.large;
    large.alt = source.alt;
    large.classList.toggle("large", large.width / large.height > 1.25);
    picture.replaceChildren(large);
    picture.scrollLeft = 0;
    caption.textContent = button.dataset.legend;
  };
  const close = () => {
    position = scrollY;
    lens.close();
  };

  previous.hidden = following.hidden = buttons.length < 2;
  buttons.forEach((button, index) =>
    button.addEventListener("click", () => {
      show(index);
      lens.showModal();
    }),
  );
  previous.addEventListener("click", () => show(shown - 1));
  following.addEventListener("click", () => show(shown + 1));
  lens.querySelector("[data-close]").addEventListener("click", close);
  lens.addEventListener("cancel", () => (position = scrollY));
  lens.addEventListener("keydown", (event) => {
    if (buttons.length > 1 && event.key === "ArrowLeft") {
      show(shown - 1);
    } else if (buttons.length > 1 && event.key === "ArrowRight") {
      show(shown + 1);
    }
  });
  picture.addEventListener("click", (event) => {
    if (event.target === picture) {
      close();
    }
  });
  lens.addEventListener("close", () => {
    buttons[shown].focus({ preventScroll: true });
    scrollTo({ top: position, behavior: "instant" });
  });
}
