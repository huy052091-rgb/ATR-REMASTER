# Suno Remaster Studio

Web app remaster nhạc Suno, chạy hoàn toàn trong trình duyệt. File nhạc không được tải lên đâu cả.

React, TypeScript, Vite, Tailwind CSS, Zustand, Web Audio API (AudioWorklet).

## Chạy trên máy

```bash
npm install
npm run dev      # http://localhost:5173/suno-remaster-studio/
npm test         # kiểm thử DSP
npm run build    # kiểm tra kiểu và build vào dist/
```

## Deploy

Mỗi lần đẩy lên `main`, `.github/workflows/deploy.yml` sẽ test, build và đưa `dist/` lên GitHub Pages.
Cần bật một lần: **Settings → Pages → Source: GitHub Actions**.

`base` mặc định là `/suno-remaster-studio/`. Workflow ghi đè bằng tên thật của repo (`VITE_BASE`), nên đổi tên repo hay khác chữ hoa, chữ thường vẫn chạy đúng.

## Chuỗi xử lý

Cân mức về −18 LUFS → cắt 300 Hz và EQ → de-esser động 6,5–10 kHz → mở rộng Mid/Side trên 5 kHz → WaveShaper → gain → limiter nhìn trước (−1 dBTP).

- `src/audio/kernels.ts`: de-esser, limiter, đo LUFS (BS.1770-4) và true peak. Worklet, worker và test dùng chung file này.
- `src/audio/dspChain.ts`: nối chuỗi xử lý, render offline, đo độ trễ của chuỗi.
- `src/audio/abPlayer.ts`: phát song song bản gốc và bản master, đã bù trễ, crossfade 15 ms.
- `src/audio/presets.ts`: thông số 4 preset.

Limiter làm giảm độ lớn, nên app render cả bài rồi dò mức gain để kết quả chạm đúng LUFS đích. File xuất ra dùng cùng chuỗi xử lý với bản đang nghe.
