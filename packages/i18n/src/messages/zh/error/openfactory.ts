import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/openfactory";

export const messages = {
  "error.openfactory.folderMissing": "所选文件夹已不存在，请重新选择。",
  "error.openfactory.nodeMissing": "OpenFactory 检查需要此电脑上安装 Node.js，但未找到。",
  "error.openfactory.timeout": "OpenFactory 检查运行时间过长，已停止。",
  "error.openfactory.runFailed": "OpenFactory 检查失败。",
  "error.openfactory.reportInvalid": "OpenFactory 检查未返回可读取的报告。",
} as const satisfies PartialTranslation<typeof source>;
