import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "Le code scanné n'est plus valable. Scanne le nouveau code.",
  "phoneChat.chatEmpty": "Aucun message pour l'instant. Écris le premier.",
  "phoneChat.jumpToLatest": "Aller au dernier message",
  "phoneChat.pin.ios":
    "Sur iPhone : touchez Partager, puis « Sur l'écran d'accueil ». Sur iPad : ouvrez le menu de Safari, puis « Sur l'écran d'accueil ».",
  "phoneChat.pin.android": "Ouvrez le menu de Chrome, puis « Ajouter à l'écran d'accueil », puis « Installer ».",
} as const satisfies PartialTranslation<typeof source>;
