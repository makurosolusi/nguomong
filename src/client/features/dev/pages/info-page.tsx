import { Activity, BookOpen, ExternalLink, Mail, MailCheck, Palette, RefreshCw } from "lucide-react";
import { Link } from "react-router";
import { Button, Skeleton } from "../../../components/ui";
import { BuildCard, EngineCard, InstanceCard, RuntimeCard, SourcesCard, StorageCard, useNow } from "../components/info-cards";
import { ErrorState, Notice, PageHeader } from "../components/page-chrome";
import { API_DOCS_HREF, WelcomeChecklist } from "../components/welcome-checklist";
import { relativeTime } from "../dev.logic";
import { useDevInfo, useReady } from "../dev.queries";
import { useDevT } from "../dev.strings";
import { useTranslation } from "react-i18next";

const SKELETON_CARDS = 6;

/** /dev: build, runtime, storage, engine and config-source overview of this server. */
export function DevInfoPage() {
  const t = useDevT();
  const { i18n } = useTranslation();
  const info = useDevInfo();
  const ready = useReady();
  const now = useNow();

  const actions = (
    <>
      <Button asChild variant="outline" size="sm">
        <a href={API_DOCS_HREF} target="_blank" rel="noreferrer">
          <BookOpen className="size-4" aria-hidden="true" />
          {t("info.apiDocs")}
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </Button>
      <Button asChild variant="outline" size="sm">
        <Link to="/dev/ui">
          <Palette className="size-4" aria-hidden="true" />
          {t("info.uiGallery")}
        </Link>
      </Button>
      <Button variant="ghost" size="icon" className="size-8" aria-label={t("common.refresh")} onClick={() => void Promise.all([info.refetch(), ready.refetch()])}>
        <RefreshCw className={info.isFetching ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
      </Button>
    </>
  );

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader icon={Activity} title={t("info.title")} subtitle={t("info.subtitle")} actions={actions} />
      {info.isError && !info.data ? (
        <ErrorState message={info.error.message} onRetry={() => void info.refetch()} />
      ) : !info.data ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: SKELETON_CARDS }, (_, i) => (
            <Skeleton key={i} className="h-48 rounded-card" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4">
          <WelcomeChecklist claimed={info.data.instance?.state === "claimed"} engineReady={ready.data?.ready ?? false} smtpConfigured={info.data.smtp.configured} />
          {info.data.smtp.configured ? (
            <p className="inline-flex items-center gap-2 text-sm text-muted"><MailCheck className="size-4 text-ok" aria-hidden="true" />{t("info.smtpOk")}</p>
          ) : (
            <Notice
              icon={Mail}
              title={t("info.smtp.title")}
              action={<Button asChild size="sm" variant="outline"><Link to="/dev/settings?q=smtp">{t("info.smtp.action")}</Link></Button>}
            >
              {t("info.smtp.body")}
            </Notice>
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <BuildCard info={info.data} />
            <RuntimeCard info={info.data} fetchedAt={info.dataUpdatedAt} />
            <EngineCard info={info.data} ready={ready.data} readyFailed={ready.isError} />
            <StorageCard info={info.data} />
            <SourcesCard info={info.data} />
            <InstanceCard info={info.data} />
          </div>
          <p className="text-right text-xs text-muted">{t("info.updated", { time: relativeTime(info.dataUpdatedAt, now, i18n.language) })}</p>
        </div>
      )}
    </div>
  );
}
