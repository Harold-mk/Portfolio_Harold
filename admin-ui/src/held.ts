/**
 * Un texte que le serveur n'a pas encore (choix 5 de l'étape 3). Tant qu'il existe, la page qui le contient reste ouverte :
 * ni une session fermée, ni le bouton « Précédent » ne la remplace.
 */
let saveNow: (() => Promise<boolean>) | null = null;

export function hold(save: () => Promise<boolean>): void {
  saveNow = save;
}

export function release(): void {
  saveNow = null;
}

export function isHeld(): boolean {
  return saveNow !== null;
}

/** Enregistre avant de quitter la page. Répond non si le texte n'a pas pu l'être : il faut alors rester. */
export async function canLeave(): Promise<boolean> {
  return saveNow ? saveNow() : true;
}
