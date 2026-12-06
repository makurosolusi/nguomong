import { useTranslation } from "react-i18next";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router";
import { PlaygroundPage } from "./features/playground/playground-page";

function NotFound() {
  const { t } = useTranslation();
  return (
    <main className="grid min-h-dvh place-items-center gap-3 p-8 text-center">
      <div className="space-y-4">
        <h1 className="font-display text-3xl font-bold">{t("errors.notFound")}</h1>
        <Link to="/playground" className="btn-primary">
          {t("errors.backHome")}
        </Link>
      </div>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/playground" replace />} />
        <Route path="/playground" element={<PlaygroundPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
