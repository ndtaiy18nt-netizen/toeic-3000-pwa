# TOEIC 3000 Flashcards — Offline-first PWA (v2.0)

Ứng dụng WebUI học **3.000+ từ vựng TOEIC** chạy **100% phía Client** (IndexedDB + Service Worker), tối ưu cho cả **PC (phím tắt nhanh)** và **Android (cử chỉ vuốt cảm ứng, giao diện vừa khít `100dvh`, cài đặt Add to Home Screen)**.

---

## Điểm mới ở phiên bản 2.0 (v2)

- **Nguồn dữ liệu PDF cá nhân:** Bộ **3.472 từ vựng duy nhất** (3.455 từ có sẵn nghĩa tiếng Việt = 99,5%, IPA, từ loại, thứ tự gốc) trích xuất trực tiếp từ file `Danh-sach-3000-tu-vung-TOEIC.docx-k6y2lo.pdf` bằng script `scripts/build-vocab-from-pdf.py`, ghép thêm câu ví dụ/mẹo nhớ cho các từ cốt lõi và phân loại vào **10 chủ đề TOEIC cụ thể** (*Office, Finance & Banking, HR & Recruitment, Marketing & Sales, Travel & Logistics, Manufacturing, Daily Business, Technology & Media, Dining, Health & Housing, General*).
- **Nâng cấp không mất tiến độ (v1 → v2):** Khi mở v2, app tự động đồng bộ bộ từ mới vào IndexedDB nhưng vẫn giữ nguyên tiến độ SRS, dữ liệu AI đã lưu, lịch sử và từ tự thêm.
- **Tùy chỉnh giao diện nền:** 7 tông nền dịu mắt (*Mặc định, Giấy ấm, Xanh bạc hà, Sương đại dương, Hoàng hôn ấm, Đêm xanh sâu, Rừng đêm*), chọn **màu nền tùy ý**, hoặc **tải ảnh nền cá nhân từ máy** (tự nén lưu offline + thanh trượt chỉnh độ phủ làm dịu nền).
- **Nhật ký từ đã học & Copy sang AI khác:** Lưu lịch sử từng lượt ôn tập (`reviewEvents`), lọc linh hoạt theo **Toàn bộ / Theo tháng / Theo tuần / Theo ngày**, **sắp xếp & nhóm theo chủ đề cụ thể**, chọn từng từ và **Copy 1 chạm** với 6 mẫu định dạng (kèm **Prompt Hội thoại Y tế / Part 5 / Đoạn văn Part 6-7 / Dịch câu Việt → Anh**) để dán thẳng sang ChatGPT, Gemini, Claude tạo bài tập luyện sâu.
- **Bộ chuyên ngành Nhân viên Y tế (180 từ offline hoàn chỉnh):** Tách riêng 3 vai trò thực tế tại phòng khám/bệnh viện quốc tế (**Bác sĩ: 60 từ · KTV Xét nghiệm: 60 từ · Lễ tân Y tế: 60 từ**), có sẵn đầy đủ **IPA, nghĩa tiếng Việt, câu ví dụ song ngữ, mẹo nhớ và minh họa SVG riêng** — học & chơi Mini Game ngay không cần AI Key, đồng bộ an toàn lên IndexedDB v3 không trùng lặp với bộ 3.472 từ TOEIC.
- **Hệ thống Tag chủ đề đa nhãn (Multi-Tag, không đếm trùng):** Một từ vựng có thể mang nhiều tag cùng lúc (ví dụ `appointment` vừa thuộc *Office* vừa thuộc *Lễ tân Y tế*), tự động gán chéo nhóm từ y tế – bệnh viện cơ bản và cho phép **tự tạo / đổi tên / chọn màu / xóa tag riêng** (gỡ hết tag tự giữ `General`, không mất từ). Hỗ trợ **gắn tag nhanh từng từ (`★` đặt tag chính)**, **gắn/gỡ tag hàng loạt**, **lọc nhiều tag theo OR / AND**, và đồng bộ qua Backup JSON v3. Toàn bộ tổng số từ, tiến độ SRS, hàng đợi học, Mini Game và Nhật ký/Copy AI luôn đếm theo **từ duy nhất**, chia sẻ chung 1 tiến độ SRS duy nhất.

---

## Tính năng cốt lõi

- **Lưu trữ 100% Offline (IndexedDB + PWA):** Từ vựng, tiến độ SRS SM-2, nhật ký ôn tập, cache ảnh & ảnh nền cá nhân đều lưu cục bộ trên máy.
- **Thuật toán SRS SM-2 cải tiến (kiểu Anki):** 4 mức đánh giá **Quên · Khó · Nhớ · Quá dễ** kèm thời gian ôn dự kiến.
- **AI tự động bổ sung dữ liệu (Lazy & Batch Enrichment):** Hỗ trợ **Google Gemini API** (`gemini-2.5-flash`) và **OpenAI-compatible API** (OpenAI, Groq, OpenRouter...). API Key chỉ lưu cục bộ trong `localStorage`.
- **Ảnh minh họa an toàn CORS:** Ưu tiên Pexels/Unsplash (nếu có Key) → Wikipedia / Wikimedia Commons / Openverse → minh họa SVG tối giản theo chủ đề (hoạt động cả offline) + nút **Đổi ảnh khác**.
- **Phát âm song giọng:** Ưu tiên audio thật từ `api.dictionaryapi.dev`, fallback sang `speechSynthesis` (US/UK, 0.75x/1x), kèm đọc cả câu ví dụ.
- **Sao lưu thủ công PC ↔ Android:** Export / Import file `.json` (gồm cả từ vựng, SRS và nhật ký `reviewEvents`, không bao gồm API Key).
- **7 Mini Game luyện từ 100% Offline:**
  - **3 Trò chơi điện tử Pixel (Canvas + SFX 8-bit):**
    1. **RPG Đấu Quái Pixel:** Chọn đúng nghĩa tung chưởng diệt quái & Boss Rồng (đổi thành **Bác sĩ áo blouse vs Virus-Bot** khi học Bộ Y tế), thanh ATB, Chí mạng Combo `x3`.
    2. **Bắn Thiên Thạch Pixel:** Điều khiển phi thuyền bắn tia laser phá thiên thạch mang đúng từ tiếng Anh trước khi chạm khiên (`1–3` / `←↓→` hoặc chạm thẳng thiên thạch).
    3. **Chạy Đua Từ Vựng Pixel:** Chuyển làn **Trên / Dưới** (`W/S` hoặc `↑/↓`) tránh bẫy, gom sao vàng + nút **Tăng tốc** (`Space`/`Enter`).
  - **4 Chế độ luyện tập nhanh:** **Trắc nghiệm Tốc độ**, **Ghép cặp Siêu tốc** (bảng 5 cặp), **Nghe & Đoán từ** (`US/UK`), và **Xếp chữ & Chính tả**.
  - Hỗ trợ lọc từ **Đang học & hay quên / Bộ Y tế / Theo chủ đề / Ngẫu nhiên**, lưu kỷ lục cục bộ và nút **Đưa từ sai vào ôn SRS ngay** sau mỗi ván.

### Thao tác nhanh
- **Flashcard (PC):** `Space` (lật thẻ) · `1 / 2 / 3 / 4` (Quên / Khó / Nhớ / Quá dễ) · `R` (nghe lại phát âm).
- **Mini Game (PC):** `1–4` (chọn đáp án Trắc nghiệm / Nghe) · `R` (nghe lại) · `H` (gợi ý IPA ở game Nghe) · `A–Z` / `Backspace` (nhập ở game Xếp chữ) · `Enter` (câu tiếp theo).
- **Android:** Chạm để lật thẻ · Vuốt trái (*Quên*) · Vuốt phải (*Nhớ*) · Chạm nút **Game** ở thanh trên cùng để mở nhanh Mini Game.

---

## Chạy local & Build lại từ PDF

```bash
cd toeic-3000-pwa
npm install

# Tùy chọn: chạy lại script trích xuất nếu đổi file PDF khác
python3 scripts/build-vocab-from-pdf.py /duong/dan/file.pdf

# Chạy dev server
npm run dev

# Build bản production (kiểm tra TypeScript + đóng gói PWA)
npm run build
npm run preview
```

## Đồng bộ Cloud đa thiết bị với Supabase (Thiết lập trong 3 phút)

Ứng dụng hỗ trợ đăng nhập **Email + Mật khẩu** và tự động đồng bộ tiến trình học, tag chủ đề tự tạo, nhật ký, kỷ lục Mini Game, theme & ảnh đại diện giữa PC và Android (Hybrid Offline-first: vẫn học mượt khi mất mạng, tự đồng bộ nền khi có mạng).

1. **Tạo project Supabase miễn phí:** Đăng nhập [supabase.com](https://supabase.com) → **New Project** (chọn Region gần nhất như `Singapore`).
2. **Tạo bảng & bảo mật RLS:** Vào **SQL Editor → New Query** → dán toàn bộ nội dung file [`supabase/schema.sql`](supabase/schema.sql) → bấm **Run**.
3. **Cấu hình Redirect URL (để nhận link xác nhận & quên mật khẩu):**
   - Vào **Authentication → URL Configuration**: đặt **Site URL** và thêm **Redirect URLs** là `https://ndtaiy18nt-netizen.github.io/toeic-3000-pwa/`.
   - *Mẹo dùng Free Tier:* Nếu muốn đăng ký tài khoản dùng ngay không chờ email xác nhận (giới hạn SMTP mặc định), vào **Authentication → Sign In / Providers → Email** và tắt **Confirm email**.
4. **Lấy Project URL & Publishable / Anon Key:** Vào **Project Settings → API** (copy `Project URL` và `Publishable key` hoặc `anon public` key — tuyệt đối **không** dùng `service_role` key).
5. **Kết nối vào app:**
   - Mở **Cài đặt → Tài khoản & Đồng bộ Cloud → Cấu hình máy chủ Supabase** và dán URL + Key (lưu trên từng máy), **hoặc** tạo file `.env.local` (theo `.env.example`) với `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` khi build/deploy lên GitHub Pages.

- **Quyền riêng tư:** Ảnh nền tự tải lên giữ riêng từng thiết bị. API Key (Gemini / OpenAI / Pexels / Unsplash) mặc định chỉ lưu cục bộ (`localStorage`), chỉ đồng bộ lên Cloud khi bạn tự bật công tắc trong Cài đặt (tắt đi sẽ xóa bản lưu trên Cloud).

## Deploy & Cài đặt trên Android

- Link GitHub Pages: `https://ndtaiy18nt-netizen.github.io/toeic-3000-pwa/`
- Mở bằng **Google Chrome** trên Android → menu **`⋮`** → **Thêm vào màn hình chính (Add to Home Screen)** để dùng toàn màn hình offline.
- Lấy Gemini API Key miễn phí tại [Google AI Studio](https://aistudio.google.com/apikey) → dán vào **Cài đặt → Cấu hình AI**.
