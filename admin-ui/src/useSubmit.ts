import { type FormEvent, useRef, useState } from "react";
import { type Problem, Refusal } from "./api";

/** Envoie un formulaire une seule fois à la fois, et transmet la raison d'un refus. */
export function useSubmit(send: (form: HTMLFormElement) => Promise<void>, refuse: (problem: Problem) => void) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (running.current) {
      return;
    }
    running.current = true;
    setBusy(true);
    try {
      await send(event.currentTarget);
    } catch (error) {
      refuse(error instanceof Refusal ? error.details : { problem: "SERVER" });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { submit, busy };
}
