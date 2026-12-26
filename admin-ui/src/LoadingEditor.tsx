import { Component, type ReactNode, Suspense } from "react";
import { LoadFailure } from "./boxes";
import { explain } from "./texts";

interface LoadingEditorProps {
  /** Le nom de la liste d'où l'on vient. */
  list: string;
  onBack: () => void;
  children: ReactNode;
}

/** Un éditeur chargé à part. Sans réseau, ou après une nouvelle version du site, une phrase remplace la page vide. */
export class LoadingEditor extends Component<LoadingEditorProps, { isMissing: boolean }> {
  override state = { isMissing: false };

  static getDerivedStateFromError() {
    return { isMissing: true };
  }

  override render() {
    const { list, onBack, children } = this.props;
    return this.state.isMissing ? (
      <LoadFailure error={explain({ problem: "NETWORK" })} list={list} onRetry={() => location.reload()} onBack={onBack} />
    ) : (
      <Suspense>{children}</Suspense>
    );
  }
}
