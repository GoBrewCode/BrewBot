import { readFile } from "node:fs/promises";
import { Effect, Result, Schema, Semaphore } from "effect";
import {
  type VersionedJsonFile,
  type WriteJsonFileOptions,
  writeJsonFileAtomically,
} from "../../backend/storage/atomic-json-file";
import { isMissingFileError } from "../../backend/storage/file-errors";

export class PreferenceFileFailure extends Schema.TaggedError<PreferenceFileFailure>()("PreferenceFileFailure", {
  cause: Schema.Defect(),
}) {}

export const readPreferenceFile = Effect.fn("PreferenceFile.read")(function* <A>(
  path: string,
  decode: (value: unknown) => A,
) {
  const text = yield* Effect.tryPromise({
    try: () => readFile(path, "utf8"),
    catch: (cause) => new PreferenceFileFailure({ cause }),
  });
  return yield* Effect.try({
    try: () => decode(JSON.parse(text)),
    catch: (cause) => new PreferenceFileFailure({ cause }),
  });
});

export function writePreferenceFile<A extends VersionedJsonFile>(
  path: string,
  value: A,
  options: WriteJsonFileOptions = {},
): Effect.Effect<void, PreferenceFileFailure> {
  return writeJsonFileAtomically(path, value, options).pipe(
    Effect.mapError(({ cause }) => new PreferenceFileFailure({ cause })),
  );
}

export class PreferenceStore<A extends object> {
  readonly #path: string;
  readonly #decode: (parsed: unknown) => A | null;
  readonly #damaged: A | undefined;
  #value: A;
  #writes = Semaphore.makeUnsafe(1);

  constructor(options: {
    path: string;
    defaultValue: A;
    decode: (parsed: unknown) => A | null;
    damagedValue?: A;
  }) {
    this.#path = options.path;
    this.#decode = options.decode;
    this.#damaged = options.damagedValue;
    this.#value = { ...options.defaultValue };
  }

  load(): Effect.Effect<void, PreferenceFileFailure> {
    return Effect.gen({ self: this }, function* () {
      const loaded = yield* Effect.result(readPreferenceFile(this.#path, this.#decode));
      if (Result.isSuccess(loaded)) {
        if (loaded.success) this.#value = loaded.success;
        else this.#useDamagedValue();
      } else if (loaded.failure.cause instanceof SyntaxError) this.#useDamagedValue();
      else if (!isMissingFileError(loaded.failure.cause)) return yield* loaded.failure;
    });
  }

  #useDamagedValue(): void {
    if (this.#damaged) this.#value = { ...this.#damaged };
  }

  get(): A {
    return { ...this.#value };
  }

  readonly update = Effect.fn("PreferenceStore.update")(function* (
    this: PreferenceStore<A>,
    change: (current: A) => A,
  ) {
    yield* this.#writes.withPermit(
      Effect.uninterruptible(
        Effect.suspend(() => {
          const value = change(this.get());
          return writePreferenceFile(this.#path, { version: 1, ...value }).pipe(
            Effect.tap(() =>
              Effect.sync(() => {
                this.#value = { ...value };
              }),
            ),
          );
        }),
      ),
    );
    return this.get();
  });

  readonly set = (value: A) => this.update(() => value);
}
