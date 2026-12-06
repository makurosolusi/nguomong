import { useTranslation } from "react-i18next";
import { registerStrings } from "../../i18n";

registerStrings("dev", {
  en: {
    common: {
      refresh: "Refresh", retry: "Try again", loadMore: "Load more", loadingMore: "Loading…", endOfList: "You reached the end",
      errorTitle: "Could not load this page", search: "Search", all: "All", clear: "Clear filters", you: "You", unknown: "Unknown", none: "None", copy: "Copy", copied: "Copied",
    },
    info: {
      title: "System", subtitle: "Health, build and configuration of this server at a glance.",
      apiDocs: "API docs", uiGallery: "UI gallery", updated: "Updated {{time}}",
      build: { title: "Build", version: "Version", commit: "Commit", date: "Built", dev: "development build" },
      runtime: { title: "Runtime", bun: "Bun", platform: "Platform", mode: "Mode", uptime: "Uptime" },
      storage: { title: "Storage", dataDir: "Data directory", db: "Database", dbSize: "Database size", missing: "not created yet" },
      engine: {
        title: "Voice engine", assets: "Model files", engine: "Engine", workers: "Workers", warm: "{{warm}} of {{count}} warm", queue: "Queue",
        queueValue: "{{queued}} waiting, {{active}} running", progress: "{{done}} of {{total}}", eta: "{{eta}} left", unreachable: "Cannot reach /api/ready",
        assetState: { ready: "Ready", downloading: "Downloading", missing: "Missing", error: "Error" },
        engineState: { idle: "Idle", loading: "Loading", ready: "Ready", error: "Error" },
      },
      sources: {
        title: "Config sources", hint: "Where each of the {{count}} settings gets its value.", manage: "Open settings",
        kind: { flag: "Flag", env: "Environment", envfile: "Env file", autoenv: "Auto env file", db: "Database", default: "Default" },
      },
      instance: {
        title: "Instance", state: "State", owner: "Owner", method: "Claimed via", claimedAt: "Claimed", notClaimed: "Not claimed yet",
        states: { unclaimed: "Unclaimed", claiming: "Claiming", claimed: "Claimed" },
      },
      smtp: { title: "Email is not configured", body: "Verification and reset emails are only written to the server log until SMTP is set up.", action: "Configure SMTP" },
      smtpOk: "Email delivery is configured.",
    },
    welcome: {
      title: "Welcome, Developer", subtitle: "Your instance is claimed. A few steps make it ready for people.", dismiss: "Dismiss checklist", progress: "{{done}} of {{total}} done",
      items: {
        claimed: { title: "Claim the instance", body: "You are the owner of this server." },
        engine: { title: "Voice engine is ready", body: "Model files are downloaded and the engine answers requests." },
        smtp: { title: "Set up email", body: "So people can verify addresses and reset passwords.", action: "Open settings" },
        review: { title: "Review the settings", body: "Skim /dev/settings once and lock down what you need.", action: "Open settings" },
        docs: { title: "Try the API", body: "Browse the API reference and send a first request.", action: "Open API docs" },
      },
    },
    users: {
      title: "Roles and users", subtitle: "Change who can do what, or step into an account to see what it sees.",
      search: "Search by name or email", empty: "No users yet", noMatch: "No user matches “{{q}}”", count: "{{count}} users",
      role: "Role", roleFor: "Role of {{name}}", banned: "Banned", impersonate: "View as", impersonateFor: "View as {{name}}",
      cannotImpersonate: "A Developer account cannot be impersonated", cannotSelf: "You are already this user",
      changeRole: {
        title: "Change role of {{name}}?", body: "{{name}} goes from {{from}} to {{to}}. The change applies on their next request and is written to the audit log.",
        confirm: "Change role", toast: "{{name}} is now {{role}}",
      },
      impersonateDialog: {
        title: "View as {{name}}?", body: "You will see the app exactly as {{email}} does, and a banner lets you stop at any time. Starting is written to the audit log.",
        confirm: "Start viewing",
      },
      joined: "Joined {{time}}",
    },
    settings: {
      title: "Settings", subtitle: "Every configuration key, where its value comes from, and what you can change here.",
      search: "Search settings", noMatch: "No setting matches your search", noMatchHint: "Try a key, an environment variable name or a word from the description.",
      groups: { server: "Server", storage: "Storage", logging: "Logging", voice: "Voice engine", mail: "Email", setup: "Owner and setup", auth: "Accounts and security", app: "Appearance", other: "Other" },
      source: { flag: "Flag", env: "Environment", envfile: "Env file", autoenv: "Auto env file", db: "Saved here", default: "Default" },
      locked: "Set via environment ({{source}})", lockedHint: "Remove it there to edit it here.",
      boot: "Boot setting", bootHint: "Read before the database opens. Use a flag, env file or environment variable.",
      restart: "Restart required", restartSaved: "Saved. Restart the server to apply.", restartBanner: "{{count}} saved changes apply after a restart: {{keys}}",
      secret: "Secret value", secretSet: "A value is set", secretUnset: "Not set", secretChange: "Change", secretPlaceholder: "Type a new value", secretCancel: "Keep current", reveal: "Show value", hide: "Hide value",
      save: "Save", saved: "Saved", discard: "Discard", reset: "Reset to default", resetDone: "Back to default", unsavedCount: "{{count}} unsaved",
      on: "On", off: "Off", valuePlaceholder: "(empty)", listHint: "Comma separated", mapHint: "key=value pairs, comma separated", env: "Env",
      resetTitle: "Reset {{key}} to its default?", resetBody: "The saved value is removed. The server falls back to the default (or a value from another source).", resetConfirm: "Reset",
    },
    audit: {
      title: "Audit log", subtitle: "Who changed what, newest first.", actionFilter: "Action", actorFilter: "Actor user id", allActions: "All actions",
      empty: "Nothing recorded yet", emptyHint: "Role changes, setting edits and impersonation will show up here.", noMatch: "No entries match these filters",
      actor: "Actor", target: "Target", system: "System", showData: "Show details", hideData: "Hide details", noData: "No extra data",
      actions: {
        instance_claimed: "Instance claimed", user_role_change: "Role changed", user_ban: "User banned", user_unban: "User unbanned", user_delete: "User deleted",
        user_impersonate_start: "Impersonation started", user_impersonate_stop: "Impersonation stopped", settings_update: "Setting updated", settings_unset: "Setting reset",
        secret_rotate: "Secret rotated", apikey_create: "API key created", apikey_revoke: "API key revoked",
      },
    },
    logs: {
      title: "Server log", subtitle: "The most recent lines from this server, secrets already redacted.", live: "Live tail", paused: "Paused while you read", pausedAction: "Paused",
      level: "Level", allLevels: "All levels", search: "Filter lines", empty: "No log lines yet", noMatch: "No log line matches these filters", older: "Load older lines",
      shown: "{{count}} lines", expand: "Show fields", collapse: "Hide fields", levels: { trace: "Trace", debug: "Debug", info: "Info", warn: "Warn", error: "Error" }, capped: "Showing the newest {{count}} lines",
    },
  },
  id: {
    common: {
      refresh: "Muat ulang", retry: "Coba lagi", loadMore: "Muat lebih banyak", loadingMore: "Memuat…", endOfList: "Sudah sampai akhir",
      errorTitle: "Halaman ini gagal dimuat", search: "Cari", all: "Semua", clear: "Hapus filter", you: "Kamu", unknown: "Tidak diketahui", none: "Tidak ada", copy: "Salin", copied: "Tersalin",
    },
    info: {
      title: "Sistem", subtitle: "Kondisi, build, dan konfigurasi server ini sekilas.",
      apiDocs: "Dokumentasi API", uiGallery: "Galeri UI", updated: "Diperbarui {{time}}",
      build: { title: "Build", version: "Versi", commit: "Commit", date: "Dibuat", dev: "build pengembangan" },
      runtime: { title: "Runtime", bun: "Bun", platform: "Platform", mode: "Mode", uptime: "Waktu aktif" },
      storage: { title: "Penyimpanan", dataDir: "Folder data", db: "Database", dbSize: "Ukuran database", missing: "belum dibuat" },
      engine: {
        title: "Mesin suara", assets: "Berkas model", engine: "Mesin", workers: "Worker", warm: "{{warm}} dari {{count}} siap", queue: "Antrean",
        queueValue: "{{queued}} menunggu, {{active}} berjalan", progress: "{{done}} dari {{total}}", eta: "{{eta}} lagi", unreachable: "Tidak bisa menjangkau /api/ready",
        assetState: { ready: "Siap", downloading: "Mengunduh", missing: "Belum ada", error: "Galat" },
        engineState: { idle: "Diam", loading: "Memuat", ready: "Siap", error: "Galat" },
      },
      sources: {
        title: "Sumber konfigurasi", hint: "Dari mana tiap dari {{count}} pengaturan mendapat nilainya.", manage: "Buka pengaturan",
        kind: { flag: "Flag", env: "Environment", envfile: "Berkas env", autoenv: "Berkas env otomatis", db: "Database", default: "Bawaan" },
      },
      instance: {
        title: "Instans", state: "Status", owner: "Pemilik", method: "Diklaim lewat", claimedAt: "Diklaim", notClaimed: "Belum diklaim",
        states: { unclaimed: "Belum diklaim", claiming: "Sedang diklaim", claimed: "Sudah diklaim" },
      },
      smtp: { title: "Email belum diatur", body: "Email verifikasi dan reset hanya ditulis ke log server sampai SMTP diatur.", action: "Atur SMTP" },
      smtpOk: "Pengiriman email sudah diatur.",
    },
    welcome: {
      title: "Selamat datang, Developer", subtitle: "Instansmu sudah diklaim. Beberapa langkah lagi agar siap dipakai orang.", dismiss: "Tutup daftar", progress: "{{done}} dari {{total}} selesai",
      items: {
        claimed: { title: "Klaim instans", body: "Kamu pemilik server ini." },
        engine: { title: "Mesin suara siap", body: "Berkas model sudah terunduh dan mesin menjawab permintaan." },
        smtp: { title: "Atur email", body: "Supaya orang bisa verifikasi alamat dan reset kata sandi.", action: "Buka pengaturan" },
        review: { title: "Tinjau pengaturan", body: "Lihat /dev/settings sekali dan kunci yang perlu dikunci.", action: "Buka pengaturan" },
        docs: { title: "Coba API", body: "Buka referensi API dan kirim permintaan pertama.", action: "Buka dokumentasi API" },
      },
    },
    users: {
      title: "Peran dan pengguna", subtitle: "Atur siapa boleh apa, atau masuk ke akun untuk melihat apa yang dilihatnya.",
      search: "Cari nama atau email", empty: "Belum ada pengguna", noMatch: "Tidak ada pengguna yang cocok dengan “{{q}}”", count: "{{count}} pengguna",
      role: "Peran", roleFor: "Peran {{name}}", banned: "Diblokir", impersonate: "Lihat sebagai", impersonateFor: "Lihat sebagai {{name}}",
      cannotImpersonate: "Akun Developer tidak bisa ditiru", cannotSelf: "Kamu sudah menjadi pengguna ini",
      changeRole: {
        title: "Ubah peran {{name}}?", body: "{{name}} berubah dari {{from}} menjadi {{to}}. Perubahan berlaku di permintaan berikutnya dan dicatat di log audit.",
        confirm: "Ubah peran", toast: "{{name}} sekarang {{role}}",
      },
      impersonateDialog: {
        title: "Lihat sebagai {{name}}?", body: "Kamu akan melihat aplikasi persis seperti {{email}}, dan spanduk memungkinkan berhenti kapan saja. Dimulainya dicatat di log audit.",
        confirm: "Mulai melihat",
      },
      joined: "Bergabung {{time}}",
    },
    settings: {
      title: "Pengaturan", subtitle: "Semua kunci konfigurasi, dari mana nilainya berasal, dan apa yang bisa diubah di sini.",
      search: "Cari pengaturan", noMatch: "Tidak ada pengaturan yang cocok", noMatchHint: "Coba nama kunci, nama variabel environment, atau kata dari deskripsi.",
      groups: { server: "Server", storage: "Penyimpanan", logging: "Logging", voice: "Mesin suara", mail: "Email", setup: "Pemilik dan setup", auth: "Akun dan keamanan", app: "Tampilan", other: "Lainnya" },
      source: { flag: "Flag", env: "Environment", envfile: "Berkas env", autoenv: "Berkas env otomatis", db: "Disimpan di sini", default: "Bawaan" },
      locked: "Diatur lewat environment ({{source}})", lockedHint: "Hapus di sana agar bisa diubah di sini.",
      boot: "Pengaturan boot", bootHint: "Dibaca sebelum database dibuka. Pakai flag, berkas env, atau variabel environment.",
      restart: "Perlu restart", restartSaved: "Tersimpan. Restart server agar berlaku.", restartBanner: "{{count}} perubahan tersimpan berlaku setelah restart: {{keys}}",
      secret: "Nilai rahasia", secretSet: "Nilai sudah diatur", secretUnset: "Belum diatur", secretChange: "Ubah", secretPlaceholder: "Ketik nilai baru", secretCancel: "Pertahankan", reveal: "Tampilkan nilai", hide: "Sembunyikan nilai",
      save: "Simpan", saved: "Tersimpan", discard: "Batalkan", reset: "Kembalikan ke bawaan", resetDone: "Kembali ke bawaan", unsavedCount: "{{count}} belum disimpan",
      on: "Aktif", off: "Mati", valuePlaceholder: "(kosong)", listHint: "Pisahkan dengan koma", mapHint: "pasangan kunci=nilai, pisahkan dengan koma", env: "Env",
      resetTitle: "Kembalikan {{key}} ke bawaan?", resetBody: "Nilai tersimpan dihapus. Server memakai nilai bawaan (atau nilai dari sumber lain).", resetConfirm: "Kembalikan",
    },
    audit: {
      title: "Log audit", subtitle: "Siapa mengubah apa, terbaru dulu.", actionFilter: "Aksi", actorFilter: "ID pengguna pelaku", allActions: "Semua aksi",
      empty: "Belum ada catatan", emptyHint: "Perubahan peran, edit pengaturan, dan impersonasi akan muncul di sini.", noMatch: "Tidak ada catatan yang cocok dengan filter ini",
      actor: "Pelaku", target: "Target", system: "Sistem", showData: "Tampilkan detail", hideData: "Sembunyikan detail", noData: "Tidak ada data tambahan",
      actions: {
        instance_claimed: "Instans diklaim", user_role_change: "Peran diubah", user_ban: "Pengguna diblokir", user_unban: "Blokir dibuka", user_delete: "Pengguna dihapus",
        user_impersonate_start: "Impersonasi dimulai", user_impersonate_stop: "Impersonasi dihentikan", settings_update: "Pengaturan diubah", settings_unset: "Pengaturan dikembalikan",
        secret_rotate: "Rahasia diganti", apikey_create: "Kunci API dibuat", apikey_revoke: "Kunci API dicabut",
      },
    },
    logs: {
      title: "Log server", subtitle: "Baris terbaru dari server ini, rahasia sudah disamarkan.", live: "Pantau langsung", paused: "Dijeda saat kamu membaca", pausedAction: "Dijeda",
      level: "Level", allLevels: "Semua level", search: "Saring baris", empty: "Belum ada baris log", noMatch: "Tidak ada baris log yang cocok dengan filter ini", older: "Muat baris lebih lama",
      shown: "{{count}} baris", expand: "Tampilkan field", collapse: "Sembunyikan field", levels: { trace: "Trace", debug: "Debug", info: "Info", warn: "Warn", error: "Error" }, capped: "Menampilkan {{count}} baris terbaru",
    },
  },
});

/** Translator for the `dev` namespace; keys are relative to it. */
export function useDevT() {
  return useTranslation("dev").t;
}
