import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { DEFAULT_LANG, LANGS, LANG_KEY, fmtDate, normalizeLang, readStoredLang, translate, translateWith } from "./i18n";
import { EN } from "./i18n-en";

const store = (value: string | null) => {
  const data = new Map<string, string>(value === null ? [] : [[LANG_KEY, value]]);
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

/** Every Russian source text passed to tx(...) or tk(...) in the application code. */
function cabinetLabels(): Set<string> {
  const keys = new Set<string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) { walk(path); continue; }
      if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name) || name === "routeTree.gen.ts") continue;
      const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && (node.expression.text === "tx" || node.expression.text === "tk")) {
          const arg = node.arguments[0];
          if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) keys.add(arg.text);
        }
        ts.forEachChild(node, visit);
      };
      visit(file);
    }
  };
  walk(join(process.cwd(), "src"));
  return keys;
}

describe("interface language", () => {
  it("offers only English and Russian, English by default", () => {
    expect([...LANGS]).toEqual(["en", "ru"]);
    expect(DEFAULT_LANG).toBe("en");
  });
  it("is English when nothing is saved, and saves nothing", () => {
    const s = store(null);
    expect(readStoredLang(s)).toBe("en");
    expect(s.data.has(LANG_KEY)).toBe(false);
  });
  it("keeps a saved Russian or English choice", () => {
    expect(readStoredLang(store("ru"))).toBe("ru");
    expect(readStoredLang(store("en"))).toBe("en");
  });
  it.each(["fr", "de", "pl", "es", "xx", ""])("a saved %j falls back to English and is rewritten", (saved) => {
    const s = store(saved);
    expect(normalizeLang(saved)).toBe("en");
    expect(readStoredLang(s)).toBe("en");
    expect(s.data.get(LANG_KEY)).toBe("en");
  });
  it("is English when storage is unavailable", () => {
    expect(readStoredLang({ getItem: () => { throw new Error("blocked"); }, setItem: () => {} })).toBe("en");
  });
});

describe("cabinet dictionary", () => {
  const labels = cabinetLabels();
  it("has a non-empty English text for every cabinet label", () => {
    const missing = [...labels].filter((k) => !Object.hasOwn(EN, k) || !EN[k]!.trim());
    expect(missing).toEqual([]);
    expect(labels.size).toBeGreaterThan(700);
    console.info(`cabinet labels with English text: ${labels.size - missing.length}/${labels.size}`);
  });
  it("leaves no Russian letters in an English text", () => {
    expect(Object.entries(EN).filter(([, v]) => /[А-Яа-яЁё]/.test(v)).map(([k]) => k)).toEqual([]);
  });
  it("keeps the placeholders of the source text", () => {
    const slots = (s: string) => [...new Set(s.match(/\{\d+\}/g) ?? [])].sort().join();
    expect(Object.entries(EN).filter(([k, v]) => slots(k) !== slots(v)).map(([k]) => k)).toEqual([]);
  });
  it("uses the agreed glossary", () => {
    expect(translate("Годен", "en")).toBe("Acceptable");
    expect(translate("Брак", "en")).toBe("Rejected");
    expect(translate("Годен", "ru")).toBe("Годен");
    expect(translate("Нет доступа", "en")).toBe("No access");
    expect(translate("Данные и архив", "en")).toBe("Data and archive");
  });
  it("has an English text for every refusal the account functions of the database raise in Russian", () => {
    // Copied from the database functions (create_account_link, revoke_account_link, set_member_disabled, transfer_user_lab, claim_account_link).
    const refusals = [
      "Требуется вход",
      "Нельзя отключить последнего руководителя лаборатории",
      "Пароль демо-пользователя не меняется",
      "Пароль администратора портала может сбросить только он сам",
      "Профиль не найден",
      "Ссылка не найдена",
      "Приглашать сотрудников может только руководитель своей лаборатории",
      "Лаборатория не найдена",
      "Неизвестный вид ссылки",
      "Сотрудник другой лаборатории",
      "Отключать сотрудников может только руководитель своей лаборатории",
      "Некорректная ссылка",
      "Отзывать ссылки может только руководитель своей лаборатории",
      "Смена лаборатории доступна только администратору портала",
      "Только администратор портала может менять лабораторию пользователя",
      "Нельзя отключить собственную учётную запись",
      "Укажите ФИО, email и роль сотрудника",
      "Нельзя отключить администратора портала",
      "Учётная запись отключена",
      "Нельзя отключить демо-пользователя",
      "Отключение учётной записи доступно только руководителю лаборатории",
    ];
    expect(refusals.filter((k) => translate(k, "en") === k)).toEqual([]);
  });
  it("shows the source text instead of a key when a text is unknown", () => {
    expect(translate("Неизвестная подпись", "en")).toBe("Неизвестная подпись");
    expect(translateWith("en", "Версия {0}", 3)).toBe("Version 3");
    expect(translateWith("ru", "Версия {0}", 3)).toBe("Версия 3");
  });
  it("formats a stored date by language without changing it", () => {
    expect(fmtDate("2026-12-31", "en")).toBe("31 Dec 2026");
    expect(fmtDate("2026-12-31", "ru")).toBe("31.12.2026");
    expect(fmtDate(null, "en")).toBe("—");
  });
});
