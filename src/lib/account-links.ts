import { tk } from "@/lib/i18n";
import { z } from "zod";

/** Logins are stored as synthetic emails <login>@LOGIN_DOMAIN; a real contact email never signs in. */
export const LOGIN_DOMAIN = "ndt-lab.local";

export const loginSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, tk("Логин: 3–32 латинских символа, цифры, . _ -"));
export const passwordSchema = z.string().min(8, tk("Пароль не короче 8 символов")).max(72, tk("Пароль не длиннее 72 символов"));
/** 32 random bytes, base64url. */
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const inviteSchema = z.object({
  name: z.string().trim().min(2, tk("Укажите ФИО")).max(80),
  position: z.string().trim().max(120),
  email: z.string().trim().toLowerCase().email(tk("Укажите корректный email")).max(254),
  role: z.enum(["head", "specialist", "auditor"]),
});
export type InviteInput = z.infer<typeof inviteSchema>;

/** Personal recovery code: 20 characters shown in groups of five; dashes, spaces and case do not matter. */
export const recoveryCodeSchema = z.string().trim().max(60);
export function normalizeRecoveryCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export type LinkInfo = {
  kind: "invite" | "reset";
  labName: string;
  name: string;
  role: "head" | "specialist" | "auditor" | null;
  login: string;
  /** A reset link issued by a lab head works only together with the account owner's recovery code. */
  needsCode: boolean;
};

export type LinkError = "invalid_link" | "login_taken" | "weak_password" | "disabled" | "recovery_code" | "failed";
/** sessionsEnded: after a password reset, whether every earlier sign-in of the account was closed. */
/** recoveryCode: shown once to a newly created account. */
export type LinkResult = { ok: true; login: string; sessionsEnded?: boolean; recoveryCode?: string } | { ok: false; error: LinkError };

export const LINK_ERROR_TEXT: Record<LinkError, string> = {
  invalid_link: tk("Ссылка недействительна: она уже использована, отозвана или истёк срок её действия. Попросите руководителя лаборатории выдать новую."),
  login_taken: tk("Такой логин уже занят, выберите другой"),
  weak_password: tk("Пароль слишком простой или найден в утечках, придумайте другой"),
  disabled: tk("Учётная запись отключена руководителем лаборатории"),
  recovery_code: tk("Код восстановления неверный или ещё не был создан. Если кода нет, пароль может сбросить администратор портала."),
  failed: tk("Не удалось выполнить операцию, попробуйте ещё раз"),
};

export const INVITE_TTL_DAYS = 7;
export const RESET_TTL_HOURS = 24;

export function linkUrl(origin: string, token: string) {
  return `${origin}/account-link#${token}`;
}
