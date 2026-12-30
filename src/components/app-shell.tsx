import { tx } from "@/lib/i18n";
import { LangSwitch } from "@/components/lang-switch";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  BarChart3, Bell, BellRing, ClipboardList, DatabaseBackup, IdCard, FlaskConical, LogOut, Menu, Moon, Search,
  Globe, KeyRound, Settings, ShieldCheck, Sun, Users, Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { RecoveryCodeDialog } from "@/components/account-dialogs";
import { ROLE_TITLE, useAccess } from "@/lib/roles";
import { supabase } from "@/integrations/supabase/client";
import { fetchSettings, readSettings, useSettings } from "@/lib/settings";
import { refreshReminders } from "@/lib/lab-rows";

const nav = [
  { to: "/app", icon: BarChart3, label: tx("Дашборд"), sub: tx("Обзор лаборатории") },
  { to: "/tests", icon: ClipboardList, label: tx("Журнал испытаний"), sub: tx("Журналы VT и RT, протоколы") },
  { to: "/equipment", icon: Wrench, label: tx("Оборудование и поверки"), sub: tx("Реестр и сроки калибровки") },
  { to: "/personnel", icon: IdCard, label: tx("Персонал и сертификаты"), sub: tx("Методы, уровни, сроки") },
  { to: "/reminders", icon: BellRing, label: tx("Напоминания"), sub: tx("Сроки и журнал напоминаний") },
  { to: "/access", icon: Users, label: tx("Учётные записи и права"), sub: tx("Роли и права доступа") },
  { to: "/quality", icon: ShieldCheck, label: tx("Качество и аудит ISO 17025"), sub: tx("СМК и несоответствия") },
  { to: "/data", icon: DatabaseBackup, label: tx("Данные и архив"), sub: tx("Экспорт, хранение, удаление") },
  { to: "/settings", icon: Settings, label: tx("Настройки"), sub: tx("Учётные записи и параметры") },
  { to: "/admin", icon: Globe, label: tx("Портал"), sub: tx("Заявки, лаборатории, журналы") },
] as const;

export function AppShell({
  active,
  breadcrumb,
  searchPlaceholder = tx("Поиск по протоколу, объекту, прибору…"),
  children,
}: {
  active: string;
  breadcrumb: string;
  searchPlaceholder?: string;
  children: ReactNode;
}) {
  const { people, user, signOut, can, labId, labName, accreditationNumber, isDemo } = useAccess();
  const settings = useSettings(labId);
  const displayLabName = labName || (isDemo ? settings.labName : tx("Лаборатория"));
  const displayAccreditation = accreditationNumber || (isDemo ? settings.accreditation : tx("Не указан"));
  const [portalAdmin, setPortalAdmin] = useState(false);
  useEffect(() => { void supabase.rpc("is_portal_admin", { _user_id: user.id }).then(({ data }) => setPortalAdmin(!!data)); }, [user.id]);
  const items = nav.filter((n) => ((n.to !== "/settings" && n.to !== "/data") || can("roles.manage")) && (n.to !== "/admin" || portalAdmin));
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!labId) return;
    let alive = true;
    void refreshReminders(labId).then(async () => {
      let q = supabase.from("reminders").select("id", { count: "exact", head: true }).eq("lab_id", labId).is("deleted_at", null).neq("status", "dismissed");
      if (user.role !== "head") q = q.eq("responsible_user_id", user.id);
      const { count } = await q;
      if (alive) setUnread(count ?? 0);
    });
    return () => { alive = false; };
  }, [labId, user.id, user.role]);
  const online = people.filter((p) => p.online).length;
  const [dark, setDark] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark") || readSettings(labId).defaultTheme === "dark");
    void fetchSettings(labId).then((s) => setDark(s.defaultTheme === "dark"));
  }, [labId]);
  useEffect(() => { document.documentElement.classList.toggle("dark", dark); }, [dark]);

  return (
    <div className="flex h-screen min-w-[1120px] overflow-hidden bg-background text-foreground">
      <aside className={`${collapsed ? "w-[68px]" : "w-[244px]"} flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200`}>
        <div className="shrink-0 border-b border-sidebar-border px-4 py-4">
          <div className="flex items-center gap-3"><div className="grid size-9 shrink-0 place-items-center rounded-sm bg-primary text-primary-foreground"><FlaskConical className="size-5" /></div>{!collapsed && <div className="text-sm font-bold tracking-wide">NDT CONTROL</div>}</div>
          {!collapsed && <div className="mt-3 space-y-1"><div className="break-words text-xs font-semibold [overflow-wrap:anywhere]">{displayLabName}</div><div className="break-words text-[10px] text-muted-foreground [overflow-wrap:anywhere]">{tx("Аттестат аккредитации:")} <span className="font-mono">{displayAccreditation}</span></div></div>}
        </div>
        <nav className="flex-1 space-y-1 p-2">
          <div className={`${collapsed ? "hidden" : "block"} px-2 pb-2 pt-3 text-[10px] font-semibold uppercase text-muted-foreground`}>{tx("Рабочее пространство")}</div>
          {items.map(({ to, icon: Icon, label, sub }) => {
            const isActive = label === active;
            return (
              <Link key={label} to={to} title={collapsed ? label : undefined} className={`group flex h-12 w-full items-center gap-3 rounded-sm px-3 text-left transition-colors ${isActive ? "bg-sidebar-primary text-sidebar-primary-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent"}`}>
                <Icon className="size-[18px] shrink-0" />
                {!collapsed && <span className="min-w-0"><span className="block truncate text-xs font-semibold">{label}</span><span className={`block truncate text-[10px] ${isActive ? "opacity-70" : "text-muted-foreground"}`}>{sub}</span></span>}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-sidebar-border p-3">
          <div className="mb-2 flex items-center gap-2">
            <div className="relative grid size-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold">{user.initials}<span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-sidebar bg-green" title={tx("В сети")} /></div>
            {!collapsed && <div className="min-w-0"><div className="truncate text-xs font-semibold">{user.name}</div><div className="text-[10px] text-muted-foreground">{ROLE_TITLE[user.role]} · <span className="text-green">{tx("в сети")}</span></div></div>}
          </div>
          {!collapsed && <div className="mb-2 text-[10px] text-muted-foreground">{tx("Логин:")} <span className="font-mono">{user.login}</span> · {online} {tx("из")} {people.length} {tx("в сети")}</div>}
          {user.login !== "demo" && <Button variant="ghost" size="sm" onClick={() => setRecoveryOpen(true)} className="mb-2 w-full justify-center" title={tx("Код восстановления")}><KeyRound className="size-4" />{!collapsed && tx("Код восстановления")}</Button>}
          <Button variant="outline" size="sm" onClick={() => void signOut()} className="mb-2 w-full justify-center" title={tx("Выйти")}><LogOut className="size-4" />{!collapsed && tx("Выйти")}</Button>
          <Button variant="ghost" size="sm" onClick={() => setCollapsed(!collapsed)} className="w-full justify-center"><Menu className="size-4" />{!collapsed && tx("Свернуть")}</Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-4 border-b bg-card px-5">
          <div className="min-w-0 text-xs text-muted-foreground">{displayLabName} <span className="px-1">/</span> <strong className="text-foreground">{breadcrumb}</strong></div>
          <div className="relative ml-auto w-[320px]"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><input className="h-9 w-full rounded-sm border bg-background pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-ring" placeholder={searchPlaceholder} /></div>
          <LangSwitch />
          <div className="flex items-center rounded-sm border bg-background p-0.5"><Button variant={!dark ? "secondary" : "ghost"} size="icon" onClick={() => setDark(false)} className="size-7" title={tx("Светлая тема")}><Sun className="size-3.5" /></Button><Button variant={dark ? "secondary" : "ghost"} size="icon" onClick={() => setDark(true)} className="size-7" title={tx("Тёмная тема")}><Moon className="size-3.5" /></Button></div>
          <Button asChild variant="ghost" size="icon" className="relative size-9"><Link to="/reminders" aria-label={tx("Напоминания: {0}", unread)} title={tx("Напоминания о сроках")}><Bell className="size-4" />{unread > 0 && <span data-testid="reminder-count" className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[9px] font-bold text-white">{unread}</span>}</Link></Button>
        </header>

        <main className="flex-1 overflow-auto bg-muted/30 p-5">
          <div className="mx-auto max-w-[1720px]">{children}</div>
        </main>
        <RecoveryCodeDialog open={recoveryOpen} onClose={() => setRecoveryOpen(false)} />
        <footer className="flex h-7 shrink-0 items-center gap-5 border-t bg-card px-4 text-[9px] text-muted-foreground"><span>ISO/IEC 17025:2017</span><Link to="/status" className="hover:text-foreground">{tx("Статус системы")}</Link><Link to="/changelog" className="hover:text-foreground">{tx("Что нового")}</Link><span className="ml-auto">Lab Master</span></footer>
      </div>
    </div>
  );
}
