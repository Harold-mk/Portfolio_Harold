/** Icônes du design system. Elles sont décoratives : un bouton sans texte porte un nom lu par un lecteur d'écran. */
function Icon({ path }: { path: string }) {
  return (
    <svg className="ad-icone" viewBox="0 0 16 16" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

export const PlusIcon = () => <Icon path="M8 3v10M3 8h10" />;
export const CrossIcon = () => <Icon path="M4 4l8 8M12 4l-8 8" />;
export const UpIcon = () => <Icon path="M8 13V3M4 7l4-4 4 4" />;
export const DownIcon = () => <Icon path="M8 3v10M4 9l4 4 4-4" />;
export const BackIcon = () => <Icon path="M13 8H3M7 4 3 8l4 4" />;
