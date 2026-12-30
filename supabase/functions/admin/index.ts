// Yönetim fonksiyonu: kullanıcı listesi, kişi ekleme, açma/kapama, şifre verme ve "şifremi unuttum" talepleri.
// Supabase panelinde Edge Function olarak çalışır. "Verify JWT" kapalı olmalı: yönetici kontrolü aşağıda yapılır.
import { createClient } from "npm:@supabase/supabase-js@2";

const ADMIN_UID = "48a75145-e9e7-463f-865e-4fc83bbae5a1";
const SITE = "https://leviathanmind88.github.io/hibe-radari/";
const ORIGIN = "https://leviathanmind88.github.io";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const RESEND = Deno.env.get("RESEND_API_KEY") ?? "";

const cors = { "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
const out = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function allUsers() {
  const res = [];
  for (let page = 1; page < 20; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    res.push(...data.users);
    if (data.users.length < 200) break;
  }
  return res;
}
const isBanned = (u: any) => !!u.banned_until && new Date(u.banned_until) > new Date();
const view = (u: any) => ({
  id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at,
  banned: isBanned(u), reset: u.app_metadata?.reset_requested_at ?? null, must_change: !!u.user_metadata?.must_change, admin: u.id === ADMIN_UID,
});
function randomPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(b, (x) => abc[x % abc.length]).join("");
}
async function mailAdmin(about: string) {
  if (!RESEND) return;
  const { data } = await sb.auth.admin.getUserById(ADMIN_UID);
  const to = data?.user?.email;
  if (!to) return;
  const link = SITE + "#/yonetim";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "AB Hibe Projeleri <onboarding@resend.dev>", to: [to], subject: "Şifre yenileme talebi",
      text: `${about} şifre yenileme istedi.\n\nYönetim paneli: ${link}\n\nKişiye yeni şifreyi panelden verebilirsiniz.`,
      html: `<p><b>${about.replace(/[<>&]/g, "")}</b> şifre yenileme istedi.</p><p><a href="${link}">Yönetim panelini aç</a></p><p>Kişiye yeni şifreyi panelden verebilirsiniz.</p>`,
    }),
  });
  if (!r.ok) console.error("mail gönderilemedi", r.status, await r.text());
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return out({ error: "method" }, 405);
  let body: any;
  try { body = await req.json(); } catch { return out({ error: "json" }, 400); }
  const action = String(body.action || "");

  try {
    // Herkese açık: şifre unutma talebi. Her durumda aynı cevap verilir (kimin üye olduğu anlaşılmasın).
    if (action === "request_reset") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!email || email.length > 254 || !email.includes("@")) return out({ ok: true });
      const u = (await allUsers()).find((x) => (x.email || "").toLowerCase() === email);
      if (!u) return out({ ok: true });
      if (u.id === ADMIN_UID) return out({ ok: true, native: true });
      if (isBanned(u)) return out({ ok: true });
      const last = u.app_metadata?.reset_requested_at;
      if (last && Date.now() - new Date(last).getTime() < 3600_000) return out({ ok: true });   // saatte bir
      await sb.auth.admin.updateUserById(u.id, { app_metadata: { reset_requested_at: new Date().toISOString() } });
      await mailAdmin(u.email || "Bir kullanıcı");
      return out({ ok: true });
    }

    // Buradan sonrası yalnızca yönetici
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: who } = await sb.auth.getUser(token);
    if (!who?.user || who.user.id !== ADMIN_UID) { console.warn("yetkisiz yönetim isteği", action); return out({ error: "yetki yok" }, 403); }
    if (action !== "list") console.log("yönetim işlemi:", action, String(body.id || body.email || ""));   // Supabase > Edge Functions > Logs'ta görünür

    if (action === "list") {
      const users = (await allUsers()).map(view).sort((a, b) => Number(!!b.reset) - Number(!!a.reset) || (a.email || "").localeCompare(b.email || ""));
      return out({ ok: true, users });
    }
    if (action === "add") {
      const email = String(body.email || "").trim().toLowerCase(), password = String(body.password || "");
      if (!email.includes("@")) return out({ error: "E-posta geçersiz." }, 400);
      if (password.length < 10) return out({ error: "Şifre en az 10 karakter olmalı." }, 400);
      const { error } = await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { must_change: true } });
      if (error) return out({ error: error.message }, 400);
      return out({ ok: true });
    }
    const id = String(body.id || "");
    if (action === "toggle") {
      if (id === ADMIN_UID) return out({ error: "Kendi hesabınızı kapatamazsınız." }, 400);
      const { error } = await sb.auth.admin.updateUserById(id, { ban_duration: body.active ? "none" : "876000h" });
      if (error) return out({ error: error.message }, 400);
      return out({ ok: true });
    }
    if (action === "set_password") {
      if (id === ADMIN_UID) return out({ error: "Kendi şifrenizi Ayarlar'dan değiştirin." }, 400);
      const password = body.password ? String(body.password) : randomPassword();
      if (password.length < 10) return out({ error: "Şifre en az 10 karakter olmalı." }, 400);
      const { error } = await sb.auth.admin.updateUserById(id, { password, user_metadata: { must_change: true }, app_metadata: { reset_requested_at: null } });
      if (error) return out({ error: error.message }, 400);
      return out({ ok: true, password });
    }
    if (action === "dismiss") {
      await sb.auth.admin.updateUserById(id, { app_metadata: { reset_requested_at: null } });
      return out({ ok: true });
    }
    return out({ error: "bilinmeyen işlem" }, 400);
  } catch (e) {
    console.error(e);
    return out({ error: "sunucu hatası" }, 500);
  }
});
