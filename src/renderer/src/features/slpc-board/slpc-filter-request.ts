import type { SlpcHarnessFilter } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";

export function createSlpcFilterRequest() {
  let requested: SlpcHarnessFilter | null = null;
  return {
    set(filter?: SlpcHarnessFilter) {
      requested = filter ?? null;
    },
    take(): SlpcHarnessFilter | null {
      const filter = requested;
      requested = null;
      return filter;
    },
  };
}
