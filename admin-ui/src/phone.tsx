import { CopyButton } from "./fields";

/** Ce que le serveur donne pour relier un téléphone. */
export interface Phone {
  key: string;
  qrCode: { size: number; path: string };
}

export function PhoneKey({ phone }: { phone: Phone }) {
  const { size, path } = phone.qrCode;
  return (
    <div className="ad-qr" data-copy-area>
      <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label="QR code à scanner avec Authenticator">
        <path d={path} />
      </svg>
      <div>
        <p>
          Sans appareil photo, saisissez cette clé&nbsp;:<code data-copy>{phone.key}</code>
        </p>
        <CopyButton text={phone.key.replaceAll(" ", "")} label="Copier la clé" done="Clé copiée" />
      </div>
    </div>
  );
}

export function BackupCodeList({ codes }: { codes: string[] }) {
  return (
    <ul className="ad-codes" data-copy>
      {codes.map((code) => (
        <li key={code}>{code}</li>
      ))}
    </ul>
  );
}
