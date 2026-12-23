import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/update";

export const messages = {
  "error.update.unsupported": "עדכונים זמינים בגרסאות שולחן עבודה מותקנות.",
  "error.update.notReady": "עדכון אינו מוכן להתקנה.",
  "error.update.restartFailed": "BrewBot לא הצליח להפעיל את עצמו מחדש כדי להתקין את העדכון.",
  "error.update.downloadStalled": "הורדת העדכון הפסיקה להגיב. יש לנסות שוב.",
  "error.update.downloadStopped": "הורדת העדכון נעצרה. יש לבדוק את החיבור לאינטרנט ואז לנסות שוב.",
  "error.update.installFailed": "לא ניתן להתקין את העדכון. יש לצאת מ-BrewBot, לפתוח אותו מחדש ולנסות שוב.",
  "error.update.notInstalled": "ההפעלה מחדש האחרונה לא התקינה את העדכון. יש להפעיל מחדש כדי לנסות שוב.",
  "error.update.notInstalledAgain":
    "העדכון שוב לא הותקן. יש להפעיל מחדש כדי לפתוח את דף ההורדה ולהתקין ממנו את BrewBot.",
  "error.update.needsAdministrator":
    "BrewBot לא הצליח להתקין את העדכון בעצמו, כי macOS מבקש סיסמת מנהל כדי להחליף את BrewBot. יש ללחוץ על „הפעלה מחדש” במחשב הזה ואז להזין את הסיסמה.",
  "error.update.downloadFailed": "לא ניתן להוריד את העדכון. יש לנסות שוב.",
  "error.update.signatureNotConfirmed":
    "BrewBot לא הצליח לאמת את העדכון. יש לנסות שוב. אם השגיאה נמשכת, יש להוריד את BrewBot מ-github.com/GoBrewCode/BrewBot/releases.",
  "error.update.macSignatureRejected":
    "macOS לא הצליחה לאמת את חתימת העדכון. יש להוריד את BrewBot מהכתובת github.com/GoBrewCode/BrewBot/releases ולהתקין אותו ידנית.",
  "error.update.checkFailed": "לא ניתן לבדוק אם יש עדכונים. יש לנסות שוב.",
  "error.update.checkStalled": "בדיקת העדכונים הפסיקה להגיב. יש לנסות שוב.",
  "error.update.checkOffline": "לא ניתן להתחבר לשירות העדכונים. יש לבדוק את חיבור האינטרנט ולנסות שוב.",
  "error.update.checkUnavailable": "שירות העדכונים לא הגיב. BrewBot ינסה שוב מעצמו בעוד כמה דקות.",
  "error.update.checkNoRelease": "לא נמצא עדכון שפורסם עבור הפלטפורמה הזו. BrewBot ינסה שוב מעצמו בעוד כמה דקות.",
  "error.update.managedByNix": "Nix מתקין עדכונים עבור העותק הזה של BrewBot. יש לעדכן אותו באמצעות Nix.",
  "error.update.managedByHost": "עדכונים ב-Mac הזה מותקנים על ידי המארח. העדכון נשאר מוכן עד להרצת התחזוקה של המארח.",
  "error.update.siblingSession":
    "סשן אחר של BrewBot עדיין פועל מהאפליקציה הזו. יש לעצור את BrewBot בכל חשבון משתמש אחר ב-macOS ואז להתקין את העדכון שוב.",
  "error.update.siblingSessionSameAccount":
    "תהליך אחר של BrewBot עדיין פועל בחשבון המשתמש הזה. יש לסגור אותו ואז להתקין את העדכון שוב.",
  "error.update.siblingCheckFailed": "לא ניתן לאמת סשנים אחרים של BrewBot. יש לנסות שוב לפני ההתקנה.",
  "error.update.readOnlyLocation":
    "BrewBot לא יכול להתקין עדכונים מהמיקום הזה. צא מ-BrewBot. ב-Finder, גרור את BrewBot לתיקייה 'יישומים' (אם הוא כבר שם, גרור אותו החוצה ובחזרה פנימה). לאחר מכן פתח את BrewBot והתקן את העדכון שוב.",
  "error.update.appImageMissing":
    "BrewBot לא יכול להתקין את העדכון כי קובץ ה-AppImage שלו הועבר, שונה שמו או הוחלף. יש לצאת מ-BrewBot ואז לפתוח שוב את קובץ ה-AppImage.",
  "error.update.appImageReadOnly":
    "BrewBot לא יכול להתקין עדכונים בתיקייה של קובץ ה-AppImage שלו. יש לצאת מ-BrewBot, להעביר את קובץ ה-AppImage לתיקייה בתוך תיקיית הבית, ואז לפתוח אותו ולהתקין שוב את העדכון.",
  "error.update.remoteDisabled": "עדכונים ממנהלי שרת כבויים במחשב הזה.",
  "error.update.restartStarted": "BrewBot כבר מופעל מחדש כדי להתקין את העדכון.",
  "error.update.alreadyRestarting": "BrewBot כבר מופעל מחדש.",
} as const satisfies PartialTranslation<typeof source>;
