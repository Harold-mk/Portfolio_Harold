import "./admin.css";
import "./contents.css";
import "./article.css";
import "./messages.css";

// L'interface est dans son propre fichier. L'éditeur d'article, chargé plus tard, la partage avec les autres écrans : s'il devait
// rappeler ce fichier-ci, dont l'adresse porte une empreinte ajoutée par le site, tout se lancerait deux fois.
void import("./start");
