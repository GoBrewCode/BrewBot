import { sourceText } from "@brewbot/i18n/source";
import { Effect } from "effect";
import { SlpcBoardError } from "./slpc-board-handle";
import { SlpcStoreError } from "./slpc-store";

export function boardError(code: SlpcBoardError["code"]): SlpcBoardError {
  return new SlpcBoardError({ code, message: sourceText(code) });
}

export function attempt<A>(work: () => A): Effect.Effect<A, SlpcBoardError> {
  return Effect.try({ try: work, catch: (cause) => cause }).pipe(
    Effect.catch((cause) =>
      cause instanceof SlpcStoreError
        ? Effect.fail(new SlpcBoardError({ code: cause.code, message: sourceText(cause.code) }))
        : Effect.die(cause),
    ),
  );
}
