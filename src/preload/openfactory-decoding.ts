import { isOpenFactoryRun, isOpenFactoryRunList } from "@brewbot/contracts/ipc";
import { guardedDecoder } from "@brewbot/contracts/ipc-decoding";

export const decodeOpenFactoryRun = guardedDecoder(isOpenFactoryRun, "OpenFactory run response");
export const decodeOpenFactoryRunList = guardedDecoder(isOpenFactoryRunList, "OpenFactory history response");
