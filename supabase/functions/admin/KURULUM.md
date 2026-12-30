# Yönetim fonksiyonu kurulumu (bir kez)
1. Supabase paneli > Edge Functions > "Deploy a new function" > "Via Editor".
2. Fonksiyon adı: `admin`. index.ts içeriğini silip bu klasördeki index.ts'yi yapıştırın, Deploy.
3. Fonksiyonun ayarlarında "Verify JWT" anahtarını KAPATIN.
4. Edge Functions > Secrets: `RESEND_API_KEY` adıyla Resend anahtarınızı kendiniz ekleyin (kimseye göndermeyin).
