import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

interface DialogProps {
  title: string;
  /** Le titre est seulement lu : l'image ou le texte de la boîte le dit déjà. */
  hiddenTitle?: boolean;
  /** Pour un formulaire à deux colonnes ou une grande image. */
  large?: boolean;
  /** Avant une suppression, une touche Entrée donnée trop vite ne supprime rien. */
  focusOnCancel?: boolean;
  children: ReactNode;
  /** Échap, un clic en dehors, ou « Annuler ». */
  onClose: () => void;
}

/** Une boîte à la fois. Le navigateur garde le focus à l'intérieur, puis le rend à son point de départ. */
export function Dialog({ title, hiddenTitle, large, focusOnCancel, children, onClose }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Avant que React retire la boîte de la page : une boîte déjà retirée ne rend plus le focus.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    // À chaque nouveau contenu, le premier champ est prêt. Sans champ, c'est le premier bouton.
    const first = (selector: string) => dialog.current?.querySelector<HTMLElement>(selector);
    (focusOnCancel ? first("button.ad-action") : (first("input:not([type=file]), textarea, select") ?? first("button")))?.focus();
  }, [title, focusOnCancel]);
  return (
    <dialog
      className={`ad-boite ${large ? "ad-boite--large" : ""}`}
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
      <h2 id="dialog-title" className={hiddenTitle ? "lu" : undefined}>{title}</h2>
      {children}
    </dialog>
  );
}
