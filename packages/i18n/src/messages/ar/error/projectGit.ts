import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "هذا المجلد ليس مستودع git.",
  "error.projectGit.noFolder": "لا يمكن استخدام هذا المجلد كمجلد مشروع. اختر مجلداً آخر.",
  "error.projectGit.branchMissing": "الفرع الرئيسي غير موجود في هذا المستودع.",
  "error.projectGit.worktreeFailed": "تعذّر على BrewBot إنشاء شجرة العمل الخاصة بالمهمة.",
  "error.projectGit.dirty": "للمهمة تغييرات غير مودعة. أودعها أو احذفها أولاً.",
  "error.projectGit.staleApproval": "تغيّرت المهمة بعد الموافقة عليها. راجعها مرة أخرى.",
  "error.projectGit.conflict": "تتعارض المهمة مع أحدث فرع رئيسي.",
  "error.projectGit.testFailed": "فشلت الاختبارات على النتيجة المدمجة. لم يُرسل أي شيء.",
  "error.projectGit.pushDenied": "رفض المستودع البعيد الدفع. تحقق من صلاحية الوصول إلى git.",
  "error.projectGit.network": "تعذّر الوصول إلى المستودع البعيد لـ git. تحقق من اتصال الشبكة.",
  "error.projectGit.protectedBranch": "يحمي المستودع البعيد الفرع الرئيسي من هذا الدفع.",
  "error.projectGit.timeout": "استغرقت خطوة في git وقتاً أطول من اللازم فتوقفت.",
  "error.projectGit.failed": "فشلت خطوة في git.",
  "error.projectGit.mainCheckedOut": "الفرع الرئيسي مفتوح في مجلد أو شجرة عمل أخرى، لذلك لا يستطيع BrewBot تحديثه هنا.",
  "error.projectGit.invalidName": "اسم الفرع أو المجلد هذا غير مسموح به.",
  "error.projectGit.unmerged": "تحتوي المهمة على إيداعات لم تصل إلى الفرع الرئيسي بعد.",
  "error.projectGit.nothingToLand": "لا توجد إيداعات في المهمة لدمجها في الفرع الرئيسي.",
  "error.projectGit.rootDirty":
    "يحتوي المجلد الرئيسي على تغييرات أو عملية دمج غير مكتملة، لذلك لم يحدّثه BrewBot. نظّفه ثم حاول مرة أخرى.",
  "error.projectGit.headMoved": "لم تعد المهمة على فرعها. راجع المهمة مرة أخرى.",
  "error.projectGit.worktreeLink": "مجلد المهمة غير مرتبط بمستودعه، لذلك لم يشغّل BrewBot فيه أوامر git.",
  "error.projectGit.mergeInProgress":
    "توجد عملية دمج غير مكتملة للفرع الرئيسي داخل المهمة. حلّ التعارضات وأودِع التغييرات أولاً.",
  "error.projectGit.conflictMarkers":
    "ما زالت بعض الملفات المتعارضة تحتوي على علامات التعارض. حلّها ثم أنشئ الإيداع مرة أخرى.",
  "error.projectGit.testUnconfined":
    "لا يستطيع الدمج تشغيل أمر الاختبار الخاص بالمشروع على هذا الجهاز، لأن الاختبار لا يمكن حصره هنا. لم يُدمج شيء ولم يُرفع شيء.",
  "error.projectGit.gitTooOld":
    "لا يستطيع إصدار git هذا دمج الفرع الرئيسي بأمان، لأن هذا المستودع يستخدم مرشحات أو برامج دمج في git. ثبّت إصداراً أحدث من git ثم حاول مرة أخرى.",
  "error.projectGit.remoteAmbiguous":
    "يحتوي هذا المستودع على أكثر من مستودع بعيد، ولم يُختر أي منها للفرع الرئيسي. اختر واحداً أولاً.",
} as const satisfies PartialTranslation<typeof source>;
