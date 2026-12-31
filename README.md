# TOEIC 3000 Flashcards — Offline-first PWA

Ứng dụng WebUI học **3.000 từ vựng TOEIC cơ bản** chạy **100% phía Client** (IndexedDB + Service Worker), tối ưu cho cả **PC (phím tắt nhanh)** và **Android (cử chỉ vuốt cảm ứng, giao diện vừa khít `100dvh`, cài đặt Add to Home Screen)**.

---

## Tính năng nổi bật

- **Kho 3.000 từ chuẩn hóa:** Script `scripts/fetch-vocab.mjs` tự động tải & lọc trùng từ các nguồn mở uy tín trên GitHub (`TOEIC.json`, `TSL-1.1`, `Oxford 3000`, `BSL-1.01`), phân loại sẵn vào **8 chủ đề TOEIC** và kèm sẵn **120 từ cốt lõi đầy đủ nghĩa/ví dụ tiếng Việt**.
- **Lưu trữ 100% Offline (IndexedDB + PWA):** Toàn bộ từ vựng, tiến độ SRS SM-2, lịch sử học, cache hình ảnh và tài nguyên tĩnh đều lưu cục bộ trên trình duyệt.
- **Thuật toán SRS SM-2 cải tiến (kiểu Anki):** 4 mức đánh giá **Quên (Again) · Khó (Hard) · Nhớ (Good) · Quá dễ (Easy)** kèm thời gian ôn dự kiến.
- **AI tự động bổ sung dữ liệu (Lazy & Batch Enrichment):** Hỗ trợ **Google Gemini API** (mặc định `gemini-2.5-flash`) và **OpenAI-compatible API** (OpenAI, Groq, OpenRouter...). API Key chỉ lưu cục bộ trong `localStorage`.
- **Ảnh minh họa an toàn CORS:** Ưu tiên Pexels/Unsplash (nếu có Key) → Wikipedia / Wikimedia Commons / Openverse → minh họa tối giản tích hợp sẵn (hoạt động cả offline) + nút **"Đổi ảnh khác"**.
- **Phát âm song giọng:** Ưu tiên audio thật từ `api.dictionaryapi.dev`, fallback sang `speechSynthesis` (chọn **US / UK**, tốc độ **0.75x / 1x**), hỗ trợ đọc cả câu ví dụ.
- **Sao lưu / Chuyển dữ liệu thủ công:** Export / Import file `.json` để đồng bộ giữa PC và Android (không kèm API Key).

### Thao tác nhanh
- **Trên PC:** `Space` (lật thẻ) · `1 / 2 / 3 / 4` (Quên / Khó / Nhớ / Quá dễ) · `R` (nghe lại phát âm).
- **Trên Android:** Chạm để lật thẻ · Vuốt trái (Quên) · Vuốt phải (Nhớ) · Nút đánh giá nằm gọn vùng ngón cái dưới đáy màn hình.

---

## 1. Cách lấy Google Gemini API Key miễn phí

1. Truy cập [Google AI Studio](https://aistudio.google.com/apikey) và đăng nhập tài khoản Google.
2. Nhấn **Create API key** → chọn project (hoặc tạo project mới) → sao chép chuỗi key (`AIzaSy...`).
3. Mở ứng dụng TOEIC 3000 → vào mục **Cài đặt** → **Cấu hình AI** → chọn **Google Gemini API**, dán Key vào ô **Gemini API Key** (model gợi ý: `gemini-2.5-flash`).
4. Nhấn **Kiểm tra kết nối AI** để xác nhận hoạt động tốt.

> **Bảo mật:** API Key chỉ được lưu trong `localStorage` trên thiết bị của bạn và gọi thẳng tới API chính thức của Google/OpenAI, không gửi qua bất kỳ máy chủ trung gian nào.

---

## 2. Chạy ứng dụng trên máy (Local)

Yêu cầu **Node.js 20+**.

```bash
# 1. Di chuyển vào thư mục dự án
cd toeic-3000-pwa

# 2. Cài đặt thư viện
npm install

# 3. Tải & chuẩn hóa 3000 từ TOEIC vào public/data/toeic-3000.json
# (Nếu mất mạng, script tự động tạo fallback seed 120 từ chuẩn)
npm run fetch-vocab

# 4. Chạy dev server
npm run dev

# 5. Build bản production (kiểm tra TypeScript + đóng gói PWA)
npm run build
npm run preview
```

---

## 3. Deploy miễn phí & cài đặt lên Android (Add to Home Screen)

Dự án đã cấu hình sẵn `base: './'`, manifest tương đối và Service Worker (`vite-plugin-pwa`), nên tương thích ngay với mọi hosting tĩnh.

### Cách A: Cloudflare Pages (nhanh & khuyên dùng)
1. Đẩy mã nguồn lên GitHub.
2. Đăng nhập [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → kết nối repository.
3. Cấu hình build:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Nhấn **Save and Deploy** → bạn sẽ nhận được đường dẫn `https://...pages.dev`.

### Cách B: Vercel
1. Vào [vercel.com](https://vercel.com) → **Add New Project** → chọn repo GitHub.
2. Framework preset: **Vite**, Build command: `npm run build`, Output directory: `dist`.
3. Nhấn **Deploy**.

### Cách C: GitHub Pages
Tạo file `.github/workflows/deploy.yml` chạy `npm ci && npm run build`, sau đó publish thư mục `dist` bằng `actions/upload-pages-artifact` và `actions/deploy-pages` (hoặc push thư mục `dist/` lên nhánh `gh-pages`).

### Cài đặt dạng App trên Android (Chrome)
1. Mở đường dẫn HTTPS đã deploy bằng **Google Chrome** trên Android.
2. Đợi app nạp xong 3.000 từ vào IndexedDB (lần mở đầu tiên).
3. Nhấn nút **Cài ứng dụng** trên thanh tiêu đề (hoặc menu `⋮` → **Thêm vào màn hình chính / Add to Home Screen**).
4. Mở app từ màn hình chính: chạy toàn màn hình, hỗ trợ học offline hoàn toàn!

---

## Cấu trúc dữ liệu & sao lưu giữa PC ↔ Android

- Trên PC: vào **Cài đặt** → **Export dữ liệu (.json)** để tải file `toeic-3000-backup-YYYY-MM-DD.json`.
- Gửi file sang Android (qua Google Drive, Telegram, AirDrop/Quick Share...) → mở app trên Android → **Cài đặt** → **Import dữ liệu (.json)** → chọn **Gộp thông minh** hoặc **Ghi đè toàn bộ**.
