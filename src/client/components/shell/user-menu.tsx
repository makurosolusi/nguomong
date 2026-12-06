import { LogOut, UserRound } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { ROLE_LABELS } from "../../../shared/roles";
import type { SessionUser } from "../../../shared/session.schema";
import { Orb } from "../orb";
import "./shell.strings";

const item = "flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-secondary";

/** Avatar button opening a menu with Profile and Sign out. */
export function UserMenu({ user, onSignOut }: { user: SessionUser; onSignOut: () => void | Promise<void> }) {
  const { t } = useTranslation("shell");
  const navigate = useNavigate();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger aria-label={t("user.menu")} className="flex items-center gap-2 rounded-xl p-1 transition-colors hover:bg-secondary">
        {user.image ? <img src={user.image} alt="" className="size-8 rounded-full object-cover" /> : <Orb hues={[268, 190]} size={32} />}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className="glass z-50 w-60 p-1.5">
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            <span className="mt-1.5 inline-block rounded-full border border-border px-2 py-0.5 text-[0.68rem] font-medium text-muted-foreground">{ROLE_LABELS[user.role]}</span>
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item className={item} onSelect={() => void navigate("/profile")}>
            <UserRound className="size-4 text-muted-foreground" aria-hidden="true" />
            {t("user.profile")}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => void onSignOut()}>
            <LogOut className="size-4 text-muted-foreground" aria-hidden="true" />
            {t("user.signOut")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
