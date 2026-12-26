// Page Contact : les contrôles pendant la saisie, l'envoi sans changer de page, et la copie de l'adresse (U-07).
// Sans ce script, le formulaire part quand même : le serveur fait les mêmes contrôles et rend la page avec sa réponse.
const area = document.querySelector("[data-contact]");
const form = area.querySelector("[data-form]");

// ---------- copier l'adresse ----------

const copy = area.querySelector("[data-copy]");
if (copy) {
  const label = copy.textContent;
  const text = area.querySelector("[data-address-text]");
  let restoring = 0;
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text.textContent);
      copy.textContent = copy.dataset.copied;
    } catch {
      // Le navigateur refuse la copie : l'adresse est sélectionnée, il reste à la copier au clavier.
      getSelection().selectAllChildren(text);
      copy.textContent = copy.dataset.selected;
    }
    clearTimeout(restoring);
    restoring = setTimeout(() => (copy.textContent = label), 2600);
  });
}

// Après un envoi sans JavaScript, la page n'a plus de formulaire.
if (form) {
  const numbers = new Intl.NumberFormat(document.documentElement.lang);
  const field = form.elements;
  const envelope = area.querySelector("[data-envelope]");
  const sent = area.querySelector("[data-sent]");
  const refusal = form.querySelector("[data-refusal]");
  const button = form.querySelector("[type=submit]");
  const buttonLabel = form.querySelector("[data-send]");
  const sendLabel = buttonLabel.textContent;

  // ---------- les contrôles : les mêmes que ceux du serveur ----------

  const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z][A-Za-z0-9-]*[A-Za-z0-9]$/;
  /** Un émoji compte pour un signe, et un retour à la ligne aussi. */
  const lengthOf = (text) => [...text].length;
  const written = (input) => input.value.trim();
  const chosen = () => form.querySelector("[name=subject]:checked");
  const tooLong = (input, pattern) => {
    const length = lengthOf(written(input));
    const longest = Number(input.dataset.longest);
    return length > longest ? pattern.replace("{0}", numbers.format(length)).replace("{1}", numbers.format(longest)) : "";
  };
  const line = (input) => (written(input) || !input.required ? tooLong(input, form.dataset.tooLong) : input.dataset.missing);

  /** Une phrase par champ à corriger, ou un texte vide. Le nom est celui du champ dans le formulaire. */
  const CHECKS = {
    name: () => line(field.name),
    email: () => {
      const input = field.email;
      if (line(input)) {
        return line(input);
      }
      if (!written(input).includes("@")) {
        return input.dataset.noAt;
      }
      return EMAIL.test(written(input)) ? "" : input.dataset.incomplete;
    },
    company: () => line(field.company),
    subject: () => (chosen() ? "" : form.querySelector("#subject").dataset.missing),
    other: () => {
      if (!chosen()?.dataset.other) {
        return "";
      }
      return written(field.other) ? line(field.other) : field.other.dataset.missing;
    },
    message: () => (written(field.message) ? tooLong(field.message, form.dataset.messageTooLong) : field.message.dataset.missing),
  };

  /** Le champ à remplir, et l'élément auquel sa phrase est reliée. */
  const input = (name) => (name === "subject" ? (chosen() ?? form.querySelector("[name=subject]")) : field[name]);
  const described = (name) => (name === "subject" ? form.querySelector("#subject") : field[name]);
  const sentence = (name) => document.getElementById(`${described(name).id}-fault`);
  const isFaulty = (name) => !sentence(name).hidden;

  const tell = (name, fault) => {
    const element = described(name);
    sentence(name).textContent = fault;
    sentence(name).hidden = !fault;
    if (fault) {
      element.setAttribute("aria-describedby", sentence(name).id);
    } else {
      element.removeAttribute("aria-describedby");
    }
    // Un groupe de choix ne peut pas se dire « invalide » : sa phrase suffit.
    if (fault && name !== "subject") {
      element.setAttribute("aria-invalid", "true");
    } else {
      element.removeAttribute("aria-invalid");
    }
  };
  const refuse = (phrase) => {
    refusal.textContent = phrase;
    refusal.hidden = !phrase;
  };

  /** Montre chaque phrase, et mène au premier champ à corriger. */
  const show = (faults) => {
    for (const name of Object.keys(CHECKS)) {
      tell(name, faults[name] ?? "");
    }
    const first = Object.keys(CHECKS).find((name) => faults[name]);
    if (first) {
      input(first).focus();
    }
    return !first;
  };

  // Une phrase part dès que c'est corrigé. Une nouvelle n'apparaît jamais pendant la saisie, sauf le compte d'un texte trop long.
  form.addEventListener("input", () => {
    for (const [name, check] of Object.entries(CHECKS)) {
      if (isFaulty(name)) {
        const fault = check();
        tell(name, name === "email" && fault !== sentence(name).textContent ? "" : fault);
      }
    }
  });

  // ---------- la feuille s'allonge avec le texte, dans les navigateurs qui ne le font pas seuls ----------

  const stretch = () => {
    if (!CSS.supports("field-sizing", "content")) {
      field.message.style.height = "auto";
      field.message.style.height = `${field.message.scrollHeight}px`;
    }
  };
  field.message.addEventListener("input", stretch);
  addEventListener("pageshow", stretch);
  stretch();

  // ---------- l'envoi ----------

  let sending = false;
  const setSending = (now) => {
    sending = now;
    buttonLabel.textContent = now ? form.dataset.sending : sendLabel;
    // Le bouton reste actif : désactivé, il ferait perdre sa place au clavier.
    if (now) {
      button.setAttribute("aria-disabled", "true");
    } else {
      button.removeAttribute("aria-disabled");
    }
  };

  /** @return la réponse du site, ou rien s'il n'a pas répondu */
  const post = async () => {
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: new URLSearchParams(new FormData(form)),
        signal: AbortSignal.timeout(20_000),
      });
      return await response.json();
    } catch {
      return null;
    }
  };

  const celebrate = (reply) => {
    sent.querySelector("[data-sent-to]").textContent = written(field.email);
    envelope.querySelector("[data-postmark-day]").textContent = reply.day;
    envelope.querySelector("[data-postmark-year]").textContent = reply.year;
    envelope.classList.add("enveloppe--partie");
    form.hidden = true;
    sent.hidden = false;
    sent.classList.add("entre");
    sent.focus({ preventScroll: true });
    const { top } = sent.getBoundingClientRect();
    if (top < 20 || top > innerHeight * 0.6) {
      scrollTo({ top: scrollY + top - 90 });
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) {
      return;
    }
    refuse("");
    if (!show(Object.fromEntries(Object.entries(CHECKS).map(([name, check]) => [name, check()])))) {
      return;
    }
    setSending(true);
    const reply = await post();
    setSending(false);
    if (reply?.mark) {
      field.mark.value = reply.mark;
    }
    if (reply?.sent) {
      celebrate(reply);
    } else if (reply?.faults) {
      show(reply.faults);
    } else {
      refuse(reply?.refusal ?? form.dataset.failed);
    }
  });

  // « Écrire un autre message » : le nom et l'adresse restent.
  area.querySelector("[data-another]").addEventListener("click", (event) => {
    event.preventDefault();
    field.message.value = "";
    field.other.value = "";
    form.querySelectorAll("[name=subject]").forEach((choice) => (choice.checked = false));
    stretch();
    envelope.classList.remove("enveloppe--partie");
    sent.hidden = true;
    form.hidden = false;
    form.querySelector("[name=subject]").focus();
  });
}
