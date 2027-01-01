import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "התיקייה הזו אינה מאגר git.",
  "error.projectGit.noFolder": "לא ניתן להשתמש בתיקייה הזו כתיקיית פרויקט. בחרו תיקייה אחרת.",
  "error.projectGit.branchMissing": "הענף הראשי לא נמצא במאגר הזה.",
  "error.projectGit.worktreeFailed": "BrewBot לא הצליח ליצור את עץ העבודה של המשימה.",
  "error.projectGit.dirty": "למשימה יש שינויים שלא נשמרו ב-commit. שמרו אותם או בטלו אותם קודם.",
  "error.projectGit.staleApproval": "המשימה השתנתה אחרי שאושרה. בדקו אותה שוב.",
  "error.projectGit.conflict": "המשימה מתנגשת עם הענף הראשי העדכני.",
  "error.projectGit.testFailed": "הבדיקות נכשלו בתוצאה הממוזגת. לא נדחף דבר.",
  "error.projectGit.pushDenied": "המאגר המרוחק דחה את הדחיפה. בדקו את הגישה שלכם ל-git.",
  "error.projectGit.network": "לא ניתן להגיע למאגר המרוחק של git. בדקו את חיבור הרשת שלכם.",
  "error.projectGit.protectedBranch": "המאגר המרוחק מגן על הענף הראשי מפני הדחיפה הזו.",
  "error.projectGit.timeout": "שלב של git רץ יותר מדי זמן ונעצר.",
  "error.projectGit.failed": "שלב של git נכשל.",
  "error.projectGit.mainCheckedOut":
    "הענף הראשי מסומן כפעיל בתיקייה או בעץ עבודה אחר, לכן BrewBot לא יכול לעדכן אותו כאן.",
  "error.projectGit.invalidName": "שם הענף או התיקייה הזה אינו מותר.",
  "error.projectGit.unmerged": "למשימה יש commits שעדיין לא נמצאים בענף הראשי.",
  "error.projectGit.nothingToLand": "למשימה אין commits למיזוג לענף הראשי.",
  "error.projectGit.rootDirty":
    "בתיקייה הראשית יש שינויים או מיזוג לא גמור, לכן BrewBot לא עדכן אותה. נקו אותה ונסו שוב.",
  "error.projectGit.headMoved": "המשימה כבר לא נמצאת בענף שלה. בדקו את המשימה שוב.",
  "error.projectGit.worktreeLink": "תיקיית המשימה לא מקושרת למאגר שלה, לכן BrewBot לא הריץ בה git.",
  "error.projectGit.mergeInProgress": "למשימה יש מיזוג לא גמור של הענף הראשי. פתרו את ההתנגשויות ובצעו commit קודם.",
  "error.projectGit.conflictMarkers": "בחלק מהקבצים שיש בהם התנגשות עדיין יש סמני התנגשות. פתרו אותם ובצעו commit שוב.",
  "error.projectGit.testUnconfined":
    "הנחיתה לא יכולה להריץ את פקודת הבדיקה של הפרויקט במחשב הזה, כי אי אפשר לבודד את הבדיקה כאן. שום דבר לא מוזג ולא נדחף.",
  "error.projectGit.gitTooOld":
    "גרסת git זו לא יכולה למזג את הענף הראשי בבטחה, כי המאגר הזה משתמש במסנני git או במנהלי מיזוג. התקינו גרסת git חדשה יותר ונסו שוב.",
  "error.projectGit.remoteAmbiguous": "למאגר הזה יש יותר ממאגר מרוחק אחד, ולא נבחר אף אחד לענף הראשי. בחרו אחד קודם.",
} as const satisfies PartialTranslation<typeof source>;
