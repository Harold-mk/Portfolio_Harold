import { useLayoutEffect, useRef, useState } from "react";
import { Filters } from "./parts";
import type { Language } from "./projects";

type Screen = "COMPUTER" | "PHONE";
const SCREENS: Record<Screen, string> = { COMPUTER: "Ordinateur", PHONE: "Téléphone" };
const LANGUAGES: Record<Language, string> = { fr: "Français", en: "English" };

interface PreviewProps {
  /** L'adresse de la page dans une langue. */
  addressOf: (language: Language) => string;
  startIn: Language;
  onClose: () => void;
}

/** A-06 : la vraie page du site, à la vraie taille d'un écran, réduite pour tenir dans la fenêtre. */
export function Preview({ addressOf, startIn, onClose }: PreviewProps) {
  const [language, setLanguage] = useState(startIn);
  const [screen, setScreen] = useState<Screen>(() => (matchMedia("(max-width: 1159.98px)").matches ? "PHONE" : "COMPUTER"));
  const [size, setSize] = useState({ width: 0, height: 0, scale: 1 });
  const dialog = useRef<HTMLDialogElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const isPhone = screen === "PHONE";

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useLayoutEffect(() => {
    const element = scene.current!;
    const fit = () => {
      const space = getComputedStyle(element);
      const roomWide = element.clientWidth - 2 * parseFloat(space.paddingLeft);
      const roomHigh = element.clientHeight - 2 * parseFloat(space.paddingTop);
      if (isPhone) {
        // Le contour du téléphone prend neuf pixels en haut et en bas.
        const scale = Math.min(1, roomWide / 390, (roomHigh - 18) / 760);
        setSize({ width: 390, height: Math.min(844, (roomHigh - 18) / scale), scale });
      } else {
        const scale = Math.min(1, roomWide / 1440);
        setSize({ width: 1440, height: roomHigh / scale, scale });
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isPhone]);

  const { width, height, scale } = size;
  return (
    <dialog
      className="ad-apercu"
      aria-label="Aperçu"
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="ad-barre ad-noir">
        <Filters label="Langue de l’aperçu" choices={LANGUAGES} value={language} onChange={setLanguage} />
        <Filters label="Écran de l’aperçu" choices={SCREENS} value={screen} onChange={setScreen} />
        <div className="ad-actions">
          <button type="button" className="ad-bouton" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
      <div className="ad-scene" ref={scene}>
        <div
          className={`ad-ecran ${isPhone ? "ad-ecran--telephone" : ""}`}
          style={{ width: width * scale, height: height * scale, marginTop: isPhone ? 9 : 0 }}
        >
          <iframe title="Aperçu de la page" src={addressOf(language)} style={{ width, height, transform: `scale(${scale})` }} />
        </div>
      </div>
    </dialog>
  );
}
