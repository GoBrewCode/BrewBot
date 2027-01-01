import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/slpcBoard";

export const messages = {
  "slpcBoard.review.formalReturns": "Dikembalikan hanya karena bentuk: {count}× (tanpa memakai putaran)",
} as const satisfies PartialTranslation<typeof source>;
