import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "선택한 폴더가 더 이상 없습니다. 다시 선택하세요.",
  "error.openfactory.nodeMissing": "OpenFactory 검사에는 이 컴퓨터에 Node.js가 필요하지만 찾을 수 없습니다.",
  "error.openfactory.timeout": "OpenFactory 검사가 너무 오래 실행되어 중지되었습니다.",
  "error.openfactory.runFailed": "OpenFactory 검사에 실패했습니다.",
  "error.openfactory.reportInvalid": "OpenFactory 검사가 읽을 수 있는 보고서를 반환하지 않았습니다.",
} as const satisfies PartialTranslation<typeof source>;
