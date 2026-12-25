import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

interface DialogProps {
  title: string;
  children: ReactNode;
  /** Échap, un clic en dehors, ou « Annuler ». */
  onClose: () => void;
}

/** Une boîte à la fois. Le navigateur garde le focus à l'intérieur, puis le rend à son point de départ. */
export function Dialog({ title, children, onClose }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Avant que React retire la boîte de la page : une boîte déjà retirée ne rend plus le focus.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    // À chaque nouveau contenu, le premier champ est prêt. Sans champ, c'est le premier bouton.
    (dialog.current?.querySelector<HTMLElement>("input") ?? dialog.current?.querySelector<HTMLElement>("button"))?.focus();
  }, [title]);
  return (
    <dialog
      className="ad-boite"
      aria-labelledby="dialog-title"
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        // Le fond appartient à l'élément dialog : un appui en dehors de son cadre vise ce fond.
        const box = event.currentTarget.getBoundingClientRect();
        const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
        if (event.target === event.currentTarget && outside) {
          onClose();
        }
      }}
    >
      <h2 id="dialog-title">{title}</h2>
      {children}
    </dialog>
  );
}
