# ATR-REMASTER

Web app remaster nhạc Suno, chạy hoàn toàn trong trình duyệt. File nhạc chỉ rời khỏi máy khi người dùng bấm Lưu lên Drive.

React, TypeScript, Vite, Tailwind CSS, Zustand, Web Audio API (AudioWorklet).

## Chạy trên máy

```bash
npm install
npm run dev      # http://localhost:5173/
npm test         # kiểm thử DSP
npm run build    # kiểm tra kiểu và build vào dist/
```

## Deploy

Mỗi lần đẩy lên `main`, `.github/workflows/deploy.yml` sẽ test, build và đưa `dist/` lên GitHub Pages.
Cần bật một lần: **Settings → Pages → Source: GitHub Actions**.

Mọi đường dẫn trong bản build đều là tương đối (`base: './'`), nên đổi tên repo không làm hỏng trang. Địa chỉ trang thì đổi theo tên repo, và địa chỉ cũ sẽ báo 404.

## Lưu lên Google Drive

1. Trong [Google Cloud Console](https://console.cloud.google.com/), tạo project và bật **Google Drive API**.
2. Cấu hình **OAuth consent screen**: loại External, thêm quyền `drive.file`, rồi chuyển sang **In production** để ai cũng dùng được.
3. Tạo **OAuth client ID** loại Web application. Ở **Authorized JavaScript origins**, thêm `https://huy052091-rgb.github.io` (chỉ tên miền, không có đường dẫn).
4. Trong repo: **Settings → Secrets and variables → Actions → New repository secret**, tên `VITE_GOOGLE_CLIENT_ID`, rồi chạy lại workflow deploy.

Client ID nằm trong file JS đã build và ai cũng xem được, đó là điều bình thường với web app. Phần bảo vệ là danh sách origin ở bước 3. Không bao giờ đưa client secret vào đây. Khi chưa có secret, app hiện nút bánh răng để dán Client ID, lưu trong `localStorage`.

File đến 5 MB dùng multipart upload, file lớn hơn dùng resumable upload vì Google giới hạn multipart ở 5 MB.

`public/privacy.html` và `public/terms.html` là hai trang Google yêu cầu. Khi app lưu hoặc gửi thêm dữ liệu gì, phải sửa `privacy.html` cho khớp.

## Cài như ứng dụng (PWA)

- iPhone, iPad: mở bằng Safari, chọn Chia sẻ → Thêm vào MH chính.
- Mac: Safari chọn Tệp → Thêm vào Dock, Chrome bấm biểu tượng cài đặt trên thanh địa chỉ.

`pwa/plugin.ts` ghi danh sách file đã build vào `sw.js` để app mở được khi mất mạng. Trang luôn được lấy từ mạng trước, nên bản deploy mới hiện ra ở lần mở kế tiếp.

## Chuỗi xử lý

Cân mức về −18 LUFS → cắt 300 Hz và EQ → de-esser động 6,5–10 kHz → gom Mid/Side 250 Hz–4 kHz (Humanize Vocal) → mở rộng Mid/Side trên 5 kHz → WaveShaper → gain → limiter nhìn trước (−1 dBTP).

- `src/audio/kernels.ts`: de-esser, limiter, đo LUFS (BS.1770-4) và true peak. Worklet, worker và test dùng chung file này.
- `src/audio/audioAnalyzer.ts`: chẩn đoán bài (đục, chói, độ hẹp, độ lớn) và thông số cho nút Auto-Fix. Ngưỡng lấy từ số đo của 40 bài Suno và 40 bài người làm.
- `src/audio/humanize.ts`: mức của từng phần trong Humanize Vocal (0–100). File preset cũ không có thông số này được hiểu là 0.
- `src/audio/dspChain.ts`: nối chuỗi xử lý, render offline, đo độ trễ của chuỗi.
- `src/audio/abPlayer.ts`: phát song song bản gốc và bản master, đã bù trễ, crossfade 15 ms.
- `src/audio/truePeak.ts`: đo true peak bằng oversampling 4x. Nếu vượt −1 dBTP, trần limiter tự hạ và bài được tính lại.
- `src/audio/wavExporter.ts`: WAV 24-bit và 16-bit kèm TPDF dither.
- `src/audio/master.ts`: file vào, file master ra (WAV hoặc MP3 320 kbps). MP3 được giải mã lại để đo true peak.
- `src/batch/`: hàng đợi xử lý từng bài và ghép ZIP mà không giữ mọi bài trong RAM.
- `src/audio/signalTap.ts`: số liệu thời gian thực cho phổ tần và đồng hồ đo.
- `src/presets/stack.ts`: chồng nhiều preset. Preset đầu là Base và quyết định LUFS, lớp thứ n góp 1/n thông số (các mức % cộng theo kiểu bão hòa, 50% và 50% thành 75%), rồi giới hạn theo thanh trượt.
- `src/presets/`: đọc, kiểm tra và ghi file preset `.json`. Preset đã nhập được lưu trong `localStorage` của trình duyệt.
- `src/services/googleDrive.ts`: đăng nhập Google, thư mục `ATR-REMASTERED` và tải file lên.
- `src/config/monetization.ts`: tên, giá và link Gumroad của gói Pro Presets. Mọi nút mua đọc từ đây.
- `src/i18n/translations.ts`: toàn bộ chữ trên giao diện, tiếng Anh (mặc định) và tiếng Việt. Thiếu một câu ở một ngôn ngữ thì build báo lỗi.
- `src/audio/presets.ts`: thông số 4 preset.

Limiter làm giảm độ lớn, nên app render cả bài rồi dò mức gain để kết quả chạm đúng LUFS đích. File xuất ra dùng cùng chuỗi xử lý với bản đang nghe.

MP3 dùng [lamejs](https://github.com/shijinyu/lamejs) (LGPL-3.0).
