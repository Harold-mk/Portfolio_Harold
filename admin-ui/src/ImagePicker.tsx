import { Dialog } from "./Dialog";
import { type Image, useImagePicker, useImageUploads } from "./Media";
import { CancelButton, Progress, percent } from "./parts";

interface ImagePickerProps {
  images: Image[];
  onAdded: (image: Image) => void;
  onPicked: (image: Image) => void;
  onClose: () => void;
}

/** Choisir une image des médias, ou en ajouter une. Un fichier ajouté ici est aussitôt choisi. */
export function ImagePicker({ images, onAdded, onPicked, onClose }: ImagePickerProps) {
  const { sending, refused, add, cancel, forget } = useImageUploads((image) => {
    onAdded(image);
    onPicked(image);
  });
  const picker = useImagePicker((files) => {
    forget();
    add(files.slice(0, 1));
  });
  const [file] = sending;
  return (
    <Dialog title="Choisir une image" large onClose={onClose}>
      {images.length > 0 ? (
        <ul className="ad-images">
          {images.map((image) => (
            <li key={image.id}>
              <button type="button" aria-label={image.name} onClick={() => onPicked(image)}>
                <img src={image.picture.small} width={image.picture.width} height={image.picture.height} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Aucune image pour l’instant.</p>
      )}
      {file && (
        <div className="ad-suivi" role="status">
          <span>
            {file.file.name} <small>{(file.share ?? 0) < 1 ? percent(file.share ?? 0) : "Préparation"}</small>
          </span>
          <Progress name={file.file.name} share={file.share ?? 0} />
        </div>
      )}
      {refused.map(({ key, name, reason }) => (
        <p key={key} className="ad-erreur" role="alert">
          {name}&nbsp;: {reason}
        </p>
      ))}
      <div className="ad-actions">
        {file ? (
          <CancelButton label="Annuler l’envoi" onClose={() => cancel(file)} />
        ) : (
          <>
            <button type="button" className="ad-bouton" onClick={picker.open}>
              Ajouter un fichier
            </button>
            <CancelButton onClose={onClose} />
          </>
        )}
      </div>
      {picker.element}
    </Dialog>
  );
}
