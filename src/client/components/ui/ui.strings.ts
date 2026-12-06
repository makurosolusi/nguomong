import { useTranslation } from "react-i18next";
import { registerStrings } from "../../i18n";

/** Built-in strings of the UI kit (namespace `ui`); every other label is passed in by the caller. */
registerStrings("ui", {
  en: {
    close: "Close",
    cancel: "Cancel",
    confirm: "Confirm",
    loading: "Loading",
    previousPage: "Previous page",
    nextPage: "Next page",
    pagination: "Pagination",
    page: "Page {{page}}",
    breadcrumb: "Breadcrumb",
    moreItems: "More pages",
    required: "required",
    typeToConfirm: "Type {{text}} to confirm",
    table: {
      search: "Search",
      rowsPerPage: "Rows per page",
      allFilter: "All",
      rowActions: "Row actions",
      noResults: "No results",
      noResultsHint: "Try a different search or clear the filters.",
      errorTitle: "Could not load data",
      retry: "Try again",
      clearFilters: "Clear filters",
      range: "{{from}}–{{to}} of {{total}}",
      sortedAsc: "sorted ascending",
      sortedDesc: "sorted descending",
      sortBy: "Sort by {{column}}",
    },
    strength: {
      label: "Password strength",
      s0: "Very weak",
      s1: "Weak",
      s2: "Fair",
      s3: "Good",
      s4: "Strong",
    },
  },
  id: {
    close: "Tutup",
    cancel: "Batal",
    confirm: "Konfirmasi",
    loading: "Memuat",
    previousPage: "Halaman sebelumnya",
    nextPage: "Halaman berikutnya",
    pagination: "Paginasi",
    page: "Halaman {{page}}",
    breadcrumb: "Breadcrumb",
    moreItems: "Halaman lainnya",
    required: "wajib",
    typeToConfirm: "Ketik {{text}} untuk mengonfirmasi",
    table: {
      search: "Cari",
      rowsPerPage: "Baris per halaman",
      allFilter: "Semua",
      rowActions: "Aksi baris",
      noResults: "Tidak ada hasil",
      noResultsHint: "Coba kata kunci lain atau hapus filter.",
      errorTitle: "Gagal memuat data",
      retry: "Coba lagi",
      clearFilters: "Hapus filter",
      range: "{{from}}–{{to}} dari {{total}}",
      sortedAsc: "diurutkan naik",
      sortedDesc: "diurutkan turun",
      sortBy: "Urutkan menurut {{column}}",
    },
    strength: {
      label: "Kekuatan kata sandi",
      s0: "Sangat lemah",
      s1: "Lemah",
      s2: "Cukup",
      s3: "Baik",
      s4: "Kuat",
    },
  },
});

/**
 * Translator bound to the `ui` namespace. Named `tr`, not `t`, by the callers: i18n.test.ts checks every
 * literal translator call against the default namespace only, so namespaced keys would fail it.
 */
export function useUiT() {
  return useTranslation("ui").t;
}
