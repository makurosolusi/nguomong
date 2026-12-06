import { registerStrings } from "../i18n";

registerStrings("routes", {
  en: {
    notFound: { code: "404", title: "This page wandered off", body: "The page you are looking for does not exist or has moved." },
    forbidden: { code: "403", title: "You do not have access here", body: "Your account is not allowed to open this page. If you think that is a mistake, ask an administrator." },
    serverError: { code: "500", title: "Something broke on our side", body: "An unexpected error stopped this page from loading. Try again, and if it keeps happening check the server logs." },
    actions: { home: "Go to my home", signIn: "Sign in", back: "Go back", retry: "Try again" },
  },
  id: {
    notFound: { code: "404", title: "Halaman ini tidak ditemukan", body: "Halaman yang kamu cari tidak ada atau sudah dipindahkan." },
    forbidden: { code: "403", title: "Kamu tidak punya akses ke sini", body: "Akunmu tidak diizinkan membuka halaman ini. Jika ini keliru, hubungi administrator." },
    serverError: { code: "500", title: "Ada yang rusak di sisi kami", body: "Kesalahan tak terduga menghentikan halaman ini. Coba lagi, dan bila terus terjadi periksa log server." },
    actions: { home: "Ke beranda saya", signIn: "Masuk", back: "Kembali", retry: "Coba lagi" },
  },
});
