import { useTranslation } from "react-i18next";
import { useRouteLoaderData, useSearchParams } from "react-router";
import type { Session } from "../../../shared/session.schema";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui";
import { SHELL_ROUTE_ID } from "../../routes/shell-route";
import { AccountsTab } from "./accounts-tab";
import { DangerTab } from "./danger-tab";
import { PasswordForm } from "./password-form";
import { PendingBanner } from "./pending-banner";
import { ProfileTab } from "./profile-tab";
import "./profile.strings";
import { SessionsPanel } from "./sessions-panel";

const TABS = ["profile", "security", "accounts", "danger"] as const;
type Tab = (typeof TABS)[number];
const isTab = (v: string | null): v is Tab => TABS.some((x) => x === v);

/** `/profile`: tabs for profile, security, connected accounts and the danger zone; the tab lives in `?tab=` so it survives reloads and OAuth returns. */
export function ProfilePage() {
  const { t } = useTranslation("profile");
  const session = useRouteLoaderData(SHELL_ROUTE_ID) as Session | undefined;
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab: Tab = isTab(requested) ? requested : "profile";
  const user = session?.user;
  if (!user) return null;

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6 p-4 sm:p-8">
      <header>
        <h1 className="font-display text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </header>
      {user.approvalStatus === "pending" && <PendingBanner />}
      <Tabs className="min-w-0" value={tab} onValueChange={(v) => setParams(v === "profile" ? {} : { tab: v }, { replace: true })}>
        <TabsList className="max-w-full overflow-x-auto">
          {TABS.map((id) => (
            <TabsTrigger key={id} value={id} className="whitespace-nowrap">
              {t(`tabs.${id}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="profile">
          <ProfileTab user={user} />
        </TabsContent>
        <TabsContent value="security" className="grid grid-cols-[minmax(0,1fr)] gap-10">
          <PasswordForm email={user.email} />
          <SessionsPanel email={user.email} />
        </TabsContent>
        <TabsContent value="accounts">
          <AccountsTab />
        </TabsContent>
        <TabsContent value="danger">
          <DangerTab user={user} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
