import { useEffect, useState } from "react";
import { EN } from "./i18n-en";

/**
 * Languages offered in the switchers (home page and cabinet). FR, DE, PL and ES have only partial home-page
 * texts below and no cabinet texts, so they are hidden: add a code here only once it is fully translated.
 */
export const LANGS = ["en", "ru"] as const;
export type Lang = (typeof LANGS)[number];

const en = {
  tagline: "The workspace for ISO/IEC 17025 non-destructive testing laboratories",
  heroTitle: "Run your NDT lab on one accredited-ready platform",
  heroText: "Test journals for VT, UT, RT, MT and PT, equipment and calibration control, personnel certification and ISO/IEC 17025 audits — in one place for your whole team.",
  signIn: "Sign in", register: "Register your lab", demo: "Try demo",
  news: "NDT & standards news", noNews: "No news yet.", readMore: "Read more",
  howTitle: "How it works",
  how1: "Register", how1t: "The head of the laboratory submits the lab's details.",
  how2: "Approval", how2t: "The portal team verifies the request, usually within one business day.",
  how3: "Set up", how3t: "Add staff, equipment (import from Excel/CSV) and lab settings.",
  how4: "Work", how4t: "Keep test journals, calibrations and audits — always audit-ready.",
  featTitle: "Built for accreditation",
  f1: "Test journals per method with approval route",
  f2: "Calibration due-date alerts and blocking of overdue equipment",
  f3: "Personnel certification and role-based access",
  f4: "Nonconformities, CAPA and AI-assisted root cause analysis",
  regTitle: "Register a new laboratory", regText: "Filled in by the head of the laboratory. After approval you sign in with the login and password below.",
  org: "Organization name", lab: "Laboratory name", status: "Status", independent: "Independent laboratory", subordinate: "Part of an organization",
  accreditation: "Accreditation certificate number",
  parent: "Parent organization", head: "Head of laboratory (full name)", email: "Contact email", login: "Login", password: "Password (min. 8 characters)",
  submit: "Submit request", cancel: "Cancel",
  sent: "Request sent. You can sign in once the portal team approves your laboratory.",
  errTaken: "This login is already taken.", errWeak: "Password is too simple.", errFail: "Something went wrong, please try again.",
  footer: "NDT Portal · for testing laboratories",
};
type Dict = typeof en;

const D: Record<string, Dict> = {
  en,
  fr: { ...en,
    accreditation: "Numéro du certificat d'accréditation",
    tagline: "L'espace de travail des laboratoires de contrôle non destructif ISO/IEC 17025",
    heroTitle: "Gérez votre laboratoire CND sur une seule plateforme prête pour l'accréditation",
    heroText: "Registres d'essais VT, UT, RT, MT et PT, suivi des équipements et étalonnages, certification du personnel et audits ISO/IEC 17025 — au même endroit pour toute l'équipe.",
    signIn: "Se connecter", register: "Inscrire le laboratoire", demo: "Essayer la démo",
    news: "Actualités CND et normes", noNews: "Pas encore d'actualités.", readMore: "Lire la suite",
    howTitle: "Comment ça marche", how1: "Inscription", how1t: "Le responsable du laboratoire soumet les informations.",
    how2: "Validation", how2t: "L'équipe du portail vérifie la demande, en général sous un jour ouvré.",
    how3: "Configuration", how3t: "Ajoutez le personnel, les équipements (import Excel/CSV) et les paramètres.",
    how4: "Travail", how4t: "Tenez registres, étalonnages et audits — toujours prêt pour l'audit.",
    featTitle: "Conçu pour l'accréditation",
    f1: "Registres d'essais par méthode avec circuit d'approbation", f2: "Alertes d'échéance d'étalonnage et blocage des équipements expirés",
    f3: "Certification du personnel et droits par rôle", f4: "Non-conformités, CAPA et analyse des causes assistée par IA",
    regTitle: "Inscrire un nouveau laboratoire", regText: "À remplir par le responsable du laboratoire. Après validation, connectez-vous avec l'identifiant ci-dessous.",
    org: "Nom de l'organisation", lab: "Nom du laboratoire", status: "Statut", independent: "Laboratoire indépendant", subordinate: "Rattaché à une organisation",
    parent: "Organisation mère", head: "Responsable du laboratoire (nom complet)", email: "E-mail de contact", login: "Identifiant", password: "Mot de passe (8 caractères min.)",
    submit: "Envoyer la demande", cancel: "Annuler", sent: "Demande envoyée. Vous pourrez vous connecter après validation.",
    errTaken: "Cet identifiant est déjà pris.", errWeak: "Mot de passe trop simple.", errFail: "Une erreur est survenue, réessayez.", footer: "Portail CND · pour les laboratoires d'essais" },
  de: { ...en,
    accreditation: "Nummer der Akkreditierungsurkunde",
    tagline: "Die Arbeitsumgebung für ZfP-Prüflabore nach ISO/IEC 17025",
    heroTitle: "Führen Sie Ihr ZfP-Labor auf einer akkreditierungsfähigen Plattform",
    heroText: "Prüfjournale für VT, UT, RT, MT und PT, Geräte- und Kalibrierüberwachung, Personalzertifizierung und ISO/IEC 17025-Audits — an einem Ort für das ganze Team.",
    signIn: "Anmelden", register: "Labor registrieren", demo: "Demo testen",
    news: "Neuigkeiten zu ZfP und Normen", noNews: "Noch keine Neuigkeiten.", readMore: "Weiterlesen",
    howTitle: "So funktioniert es", how1: "Registrieren", how1t: "Die Laborleitung übermittelt die Labordaten.",
    how2: "Freigabe", how2t: "Das Portal-Team prüft die Anfrage, meist innerhalb eines Werktags.",
    how3: "Einrichten", how3t: "Personal, Geräte (Import aus Excel/CSV) und Einstellungen hinzufügen.",
    how4: "Arbeiten", how4t: "Prüfjournale, Kalibrierungen und Audits führen — jederzeit auditbereit.",
    featTitle: "Für die Akkreditierung gebaut",
    f1: "Prüfjournale je Verfahren mit Freigabeweg", f2: "Warnungen zu Kalibrierfristen und Sperre überfälliger Geräte",
    f3: "Personalzertifizierung und rollenbasierte Rechte", f4: "Abweichungen, CAPA und KI-gestützte Ursachenanalyse",
    regTitle: "Neues Labor registrieren", regText: "Wird von der Laborleitung ausgefüllt. Nach der Freigabe melden Sie sich mit den unten stehenden Daten an.",
    org: "Name der Organisation", lab: "Name des Labors", status: "Status", independent: "Unabhängiges Labor", subordinate: "Teil einer Organisation",
    parent: "Übergeordnete Organisation", head: "Laborleitung (vollständiger Name)", email: "Kontakt-E-Mail", login: "Benutzername", password: "Passwort (mind. 8 Zeichen)",
    submit: "Anfrage senden", cancel: "Abbrechen", sent: "Anfrage gesendet. Nach der Freigabe können Sie sich anmelden.",
    errTaken: "Dieser Benutzername ist vergeben.", errWeak: "Passwort zu einfach.", errFail: "Etwas ist schiefgelaufen, bitte erneut versuchen.", footer: "ZfP-Portal · für Prüflabore" },
  pl: { ...en,
    accreditation: "Numer certyfikatu akredytacji",
    tagline: "Środowisko pracy dla laboratoriów badań nieniszczących wg ISO/IEC 17025",
    heroTitle: "Prowadź laboratorium NDT na jednej platformie gotowej do akredytacji",
    heroText: "Dzienniki badań VT, UT, RT, MT i PT, nadzór nad sprzętem i wzorcowaniami, certyfikacja personelu i audyty ISO/IEC 17025 — w jednym miejscu dla całego zespołu.",
    signIn: "Zaloguj się", register: "Zarejestruj laboratorium", demo: "Wypróbuj demo",
    news: "Aktualności NDT i normy", noNews: "Brak aktualności.", readMore: "Czytaj dalej",
    howTitle: "Jak to działa", how1: "Rejestracja", how1t: "Kierownik laboratorium przesyła dane laboratorium.",
    how2: "Zatwierdzenie", how2t: "Zespół portalu weryfikuje wniosek, zwykle w ciągu jednego dnia roboczego.",
    how3: "Konfiguracja", how3t: "Dodaj personel, sprzęt (import z Excel/CSV) i ustawienia.",
    how4: "Praca", how4t: "Prowadź dzienniki, wzorcowania i audyty — zawsze gotowy na audyt.",
    featTitle: "Stworzone pod akredytację",
    f1: "Dzienniki badań dla każdej metody ze ścieżką zatwierdzania", f2: "Alerty terminów wzorcowania i blokada przeterminowanego sprzętu",
    f3: "Certyfikacja personelu i uprawnienia wg ról", f4: "Niezgodności, CAPA i analiza przyczyn wspierana przez AI",
    regTitle: "Rejestracja nowego laboratorium", regText: "Wypełnia kierownik laboratorium. Po zatwierdzeniu zaloguj się poniższym loginem i hasłem.",
    org: "Nazwa organizacji", lab: "Nazwa laboratorium", status: "Status", independent: "Laboratorium niezależne", subordinate: "Część organizacji",
    parent: "Organizacja nadrzędna", head: "Kierownik laboratorium (imię i nazwisko)", email: "E-mail kontaktowy", login: "Login", password: "Hasło (min. 8 znaków)",
    submit: "Wyślij wniosek", cancel: "Anuluj", sent: "Wniosek wysłany. Zalogujesz się po zatwierdzeniu laboratorium.",
    errTaken: "Ten login jest zajęty.", errWeak: "Hasło jest zbyt proste.", errFail: "Coś poszło nie tak, spróbuj ponownie.", footer: "Portal NDT · dla laboratoriów badawczych" },
  es: { ...en,
    accreditation: "Número del certificado de acreditación",
    tagline: "El espacio de trabajo para laboratorios de ensayos no destructivos ISO/IEC 17025",
    heroTitle: "Gestione su laboratorio END en una plataforma lista para la acreditación",
    heroText: "Registros de ensayos VT, UT, RT, MT y PT, control de equipos y calibraciones, certificación del personal y auditorías ISO/IEC 17025 — en un solo lugar para todo el equipo.",
    signIn: "Iniciar sesión", register: "Registrar laboratorio", demo: "Probar demo",
    news: "Noticias de END y normas", noNews: "Aún no hay noticias.", readMore: "Leer más",
    howTitle: "Cómo funciona", how1: "Registro", how1t: "El jefe del laboratorio envía los datos del laboratorio.",
    how2: "Aprobación", how2t: "El equipo del portal verifica la solicitud, normalmente en un día hábil.",
    how3: "Configuración", how3t: "Añada personal, equipos (importación desde Excel/CSV) y ajustes.",
    how4: "Trabajo", how4t: "Lleve registros, calibraciones y auditorías — siempre listo para auditar.",
    featTitle: "Diseñado para la acreditación",
    f1: "Registros de ensayos por método con flujo de aprobación", f2: "Alertas de vencimiento de calibración y bloqueo de equipos vencidos",
    f3: "Certificación del personal y acceso por roles", f4: "No conformidades, CAPA y análisis de causas con IA",
    regTitle: "Registrar un nuevo laboratorio", regText: "Lo completa el jefe del laboratorio. Tras la aprobación, inicie sesión con el usuario y la contraseña indicados.",
    org: "Nombre de la organización", lab: "Nombre del laboratorio", status: "Estado", independent: "Laboratorio independiente", subordinate: "Parte de una organización",
    parent: "Organización matriz", head: "Jefe del laboratorio (nombre completo)", email: "Correo de contacto", login: "Usuario", password: "Contraseña (mín. 8 caracteres)",
    submit: "Enviar solicitud", cancel: "Cancelar", sent: "Solicitud enviada. Podrá iniciar sesión cuando se apruebe su laboratorio.",
    errTaken: "Este usuario ya existe.", errWeak: "La contraseña es demasiado simple.", errFail: "Algo salió mal, inténtelo de nuevo.", footer: "Portal END · para laboratorios de ensayo" },
  ru: { ...en,
    accreditation: "Номер аттестата аккредитации",
    tagline: "Рабочее пространство лабораторий неразрушающего контроля по ISO/IEC 17025",
    heroTitle: "Ведите лабораторию НК на одной платформе, готовой к аккредитации",
    heroText: "Журналы испытаний ВИК, УЗК, РК, МПК и ПВК, учёт оборудования и поверок, аттестация персонала и аудиты ISO/IEC 17025 — в одном месте для всей команды.",
    signIn: "Войти", register: "Зарегистрировать лабораторию", demo: "Демо-версия",
    news: "Новости НК и стандартов", noNews: "Новостей пока нет.", readMore: "Подробнее",
    howTitle: "Как это работает", how1: "Регистрация", how1t: "Руководитель лаборатории отправляет данные лаборатории.",
    how2: "Одобрение", how2t: "Команда портала проверяет заявку, обычно в течение рабочего дня.",
    how3: "Настройка", how3t: "Добавьте персонал, оборудование (импорт из Excel/CSV) и параметры.",
    how4: "Работа", how4t: "Ведите журналы, поверки и аудиты — всегда готовы к проверке.",
    featTitle: "Создано для аккредитации",
    f1: "Журналы испытаний по методам с маршрутом утверждения", f2: "Предупреждения о сроках поверки и запрет просроченного оборудования",
    f3: "Аттестация персонала и права по ролям", f4: "Несоответствия, CAPA и ИИ-анализ причин",
    regTitle: "Регистрация новой лаборатории", regText: "Заполняет руководитель лаборатории. После одобрения войдите с указанными логином и паролем.",
    org: "Название организации", lab: "Название лаборатории", status: "Подчинённость", independent: "Независимая лаборатория", subordinate: "В составе организации",
    parent: "Головная организация", head: "ФИО руководителя лаборатории", email: "Контактный e-mail", login: "Логин", password: "Пароль (не менее 8 символов)",
    submit: "Отправить заявку", cancel: "Отмена", sent: "Заявка отправлена. Войти можно будет после одобрения лаборатории.",
    errTaken: "Такой логин уже занят.", errWeak: "Пароль слишком простой.", errFail: "Что-то пошло не так, попробуйте ещё раз.", footer: "Портал НК · для испытательных лабораторий" },
};

export const LANG_KEY = "ndt-portal-lang";
export const DEFAULT_LANG: Lang = "en";

/** Any saved value that is not an offered language (fr, de, pl, es, garbage) counts as the default. */
export function normalizeLang(value: unknown): Lang {
  return (LANGS as readonly string[]).includes(String(value)) ? (value as Lang) : DEFAULT_LANG;
}

type LangStore = Pick<Storage, "getItem" | "setItem">;
/** The saved choice, shared by the home page and the cabinet; rewrites a value that is no longer offered. */
export function readStoredLang(store?: LangStore): Lang {
  try {
    const st = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!st) return DEFAULT_LANG;
    const raw = st.getItem(LANG_KEY);
    const lang = normalizeLang(raw);
    if (raw !== null && raw !== lang) st.setItem(LANG_KEY, lang);
    return lang;
  } catch { return DEFAULT_LANG; }
}

// Read once when the module loads in the browser, so texts built at module level are in the chosen language.
let current: Lang = readStoredLang();
export const currentLang = (): Lang => current;
/** For tests and document generation only; the interface changes language through chooseLang. */
export function setCurrentLang(lang: Lang) { current = lang; }

/** Saves the choice and reloads, because menus and status names are built once per page load. */
export function chooseLang(lang: Lang) {
  const next = normalizeLang(lang);
  try { window.localStorage.setItem(LANG_KEY, next); } catch { /* private mode: the choice lasts until reload */ }
  if (next === current) return;
  current = next;
  window.location.reload();
}

export function useLang() {
  const [lang, setLangState] = useState<Lang>(DEFAULT_LANG);
  useEffect(() => { setLangState(readStoredLang()); }, []);
  return { lang, setLang: chooseLang, t: D[lang] ?? en };
}

const fill = (text: string, args: (string | number | null | undefined)[]) =>
  args.length ? text.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? "")) : text;

/** English text of a Russian source text, or the source itself when none is written. */
export function translate(key: string, lang: Lang): string {
  return lang === "en" && Object.hasOwn(EN, key) ? EN[key]! : key;
}

/** A text in a given language, whatever the interface language is: for documents generated in a stated language. */
export function translateWith(lang: Lang, key: string, ...args: (string | number | null | undefined)[]): string {
  return fill(translate(key, lang), args);
}

/**
 * Cabinet text. The Russian source text is the key and the Russian text; English texts are in i18n-en.ts.
 * Also accepts a stored value (a status saved in Russian) and shows it in the chosen language.
 */
export function tx<T extends string>(key: T, ...args: (string | number | null | undefined)[]): T {
  return fill(translate(key, current), args) as T;
}

/** Marks a Russian text that is stored or sent as is and translated where it is shown, with tx(value). */
export const tk = <T extends string>(key: T): T => key;

export const locale = (lang: Lang = current) => (lang === "ru" ? "ru-RU" : "en-GB");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A stored date (YYYY-MM-DD…) for display: 31.12.2026 in Russian, 31 Dec 2026 in English. The stored value is not changed. */
export function fmtDate(iso: string | null | undefined, lang: Lang = current): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  if (!y || !m || !d) return iso;
  return lang === "ru" ? `${d}.${m}.${y}` : `${d} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
}
export function fmtDateTime(iso: string | null | undefined, lang: Lang = current): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(locale(lang), { day: "2-digit", month: lang === "ru" ? "2-digit" : "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
export const fmtNumber = (n: number, lang: Lang = current) => n.toLocaleString(locale(lang));
