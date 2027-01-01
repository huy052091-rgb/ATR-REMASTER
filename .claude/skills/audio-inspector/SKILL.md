---
name: audio-inspector
description: Use when the user asks to "nghe thử", "kiểm tra chất âm", "so sánh file audio", check or compare audio quality, or asks whether a song or master sounds muddy, harsh, distorted, unbalanced or out of phase (đục, chói, vỡ tiếng, lệch pha). Also use for stems (vocals, no_vocals, Demucs), ducking, pumping, or an instrumental or final render that drops, dips or fluctuates in volume (nhạc nền bị hụt, lúc to lúc nhỏ).
---

# Audio Inspector

Kiểm tra bài nhạc như trong phòng thu bằng số đo và biểu đồ, rồi đề xuất thông số cho ATR-REMASTER.

**Claude không nghe được âm thanh.** Viết "số đo cho thấy", không viết "tôi nghe thấy". Tai của người dùng là phán quyết cuối.

## Chọn script

| Đang có | Chạy |
|---|---|
| Một bài, hoặc cặp gốc và master | `audio_inspect.py`, theo Quy trình bên dưới |
| Stem (vocals, no_vocals), hoặc hỏi về ducking, pumping, nhạc lúc to lúc nhỏ | `stem_inspect.py`, theo mục Kiểm tra stem |

## Quy trình

`SKILL` là thư mục chứa file này. Có hai file thì bản gốc đứng trước, bản master đứng sau. Nếu tên file không cho biết bản nào là gốc, hỏi trước khi chạy.

**1. Đo và vẽ**

```bash
python3 "$SKILL/scripts/audio_inspect.py" "GỐC.wav" ["MASTER.wav"]
```

In báo cáo JSON và lưu ảnh vào `/tmp/audio_inspect.png` (đổi chỗ bằng `--out`). Lần đầu script tự cài `librosa`, `soundfile`, `matplotlib` vào `~/.cache/audio-inspector/venv`, không đụng tới Python của máy. M4A và video cần thêm `ffmpeg`.

**2. Mở ảnh** `/tmp/audio_inspect.png` bằng công cụ Read và nhìn thật:
- Mel Spectrogram: vệt sáng dày giữa hai nét đứt (6,5–10 kHz) là chỗ dễ gắt. Đối chiếu với `harshest_moments`.
- Frequency Response: gờ nhô ở vùng Đục hoặc Chói AI so với hai bên.
- Chênh lệch After − Before: master đã đổi gì. Hai bản đã cân cùng độ lớn, nên "to hơn" không bị nhầm thành "sáng hơn".

**3. Kiểm tra độ rõ lời**

```bash
python3 "$SKILL/scripts/vocal_check.py" "GỐC.wav" ["MASTER.wav"] [--lyrics lời.txt] [--language vi]
```

Chỉ dùng Whisper và model đã có sẵn trên máy, không tự cài hay tải. Kết quả `skipped` thì ghi một dòng "chưa kiểm tra độ rõ lời" và lý do. Bài không phải tiếng Việt thì đổi `--language`. Có lời gốc thì luôn truyền `--lyrics`.

**4. Viết nhận xét** theo mẫu ở cuối.

## Đọc số

| Số đo | Mốc | Nguồn mốc |
|---|---|---|
| `app_diagnosis.mud` | `slight` trên 2 dB, `heavy` trên 5 dB | app |
| `app_diagnosis.harsh` | `harsh` trên −6 dB | app |
| `app_diagnosis.width` | `narrow` dưới −18 dB, `mono` dưới −40 dB | app |
| `integrated_lufs` | so với đích người dùng chọn; `loudness` trong JSON luôn so với −14 | app |
| `true_peak_dbtp` | bản master không vượt −1 dBTP | app |
| `clipped_runs` | 0 là sạch; nhiều là đỉnh sóng bị xén phẳng, nghi vỡ tiếng. File đã nén MP3 có thể giấu dấu này | kinh nghiệm |
| `crest_factor_change_db` | giảm quá 3 dB sau master: nghi bị ép quá tay | kinh nghiệm |
| `vocal_band_correlation` | dưới 0,3 cần chú ý, âm là lệch pha | kinh nghiệm |
| `vocal_band_mono_loss_db` | gần 0 là an toàn trên loa mono điện thoại, dưới −1,5 giọng dễ lùi lại | kinh nghiệm |
| `lyrics_found_pct`, `same_words_pct`, `mean_word_confidence` | chỉ so trước và sau | kinh nghiệm |

- Mốc "app" giống hệt nút Auto-Fix (`src/audio/audioAnalyzer.ts`). Kết luận đục, chói, hẹp phải theo các mốc này để không trái với app. Mốc "kinh nghiệm" chưa được kiểm chứng trên tập nhạc nào, nên chỉ dùng để nhắc nghe lại.
- `share_of_total_db` là phần năng lượng của dải trong cả bài, chỉ để mô tả. Không có mốc tốt hay xấu cho Sub-bass và Vocal Presence.
- `harshest_moments` luôn liệt kê vài chỗ sáng nhất, kể cả ở bài ổn. Đó là chỗ nên nghe lại, không phải lỗi. Hi-hat và cymbal cũng nằm trong dải này.
- Whisper dao động tự nhiên: `same_words_pct` đã xuống 80–89% ở hai cặp chỉ chỉnh rất nhẹ, trong khi số từ và độ tin cậy gần như không đổi. Chỉ nói lời kém rõ khi `lyrics_found_pct` hoặc `mean_word_confidence` cũng giảm rõ; còn lại ghi "không thấy khác biệt rõ". Từ nghe sai trong nhạc không có nghĩa là người nghe không hiểu.

## Kiểm tra stem

```bash
python3 "$SKILL/scripts/stem_inspect.py" --original GỐC.wav --vocals vocals.wav --no-vocals no_vocals.wav --final FINAL.mp4
```

Cần ít nhất hai file. Tìm ducking cần `--vocals` và `--no-vocals`; muốn kết luận chắc thì phải có thêm `--original`. Tìm pumping cần `--final` cùng `--original` hoặc `--no-vocals`. Script tự khớp thời gian giữa các file, in JSON và lưu ảnh `/tmp/stem_inspect.png`. Mở ảnh bằng Read trước khi kết luận.

**Ducking** (`ducking.verdict`): nhạc nền bị mất phần dưới giọng khi tách stem.

| Kết quả | Nghĩa | Việc nên làm |
|---|---|---|
| `likely_ducking` | mất từ 3 dB dưới giọng | Lỗi do tách, không phải do master. Tách lại bằng model hoặc thiết lập khác, hoặc trộn một ít bản gốc dưới nhạc nền (giọng gốc sẽ lộ ra một chút). Không chữa bằng nén hay loudnorm |
| `possible_ducking` | mất 2–3 dB, hoặc không có bản gốc nhưng nhạc nền tụt rõ so với chỗ nghỉ giọng bên cạnh | Nghe `worst_segments`, xin thêm bản gốc nếu thiếu |
| `no_ducking_evidence` | mất dưới 2 dB, hoặc bản phối gốc vốn đã nhường chỗ cho giọng (xem `reason`) | Xem pumping |
| `insufficient_data` | thiếu dữ liệu, xem `reason` | Nói rõ cần file nào |

- `lost_under_voice_db` là con số chính. Nó so nhạc nền với phần còn lại của bản gốc sau khi trừ năng lượng giọng. Đừng so thẳng nhạc nền với mức của bản gốc: bản gốc to lên khi có giọng, nên lúc nào cũng trông như bị ducking.
- Demucs tách tốt vẫn mất khoảng 1,2–1,6 dB (đo trên 3 đoạn tách bằng `htdemucs`), nên mức đó không phải lỗi. Các mốc 2 và 3 dB dựa trên số ít mẫu này, chưa đối chiếu bằng tai.
- Giọng còn sót nhiều trong nhạc nền cũng làm con số này tăng. Nếu nghe nhạc nền vẫn thấy rõ giọng, nguyên nhân có thể là sót giọng chứ không phải hụt nhạc.

**Pumping** (`pumping.verdict`): gain của bản final so với nguồn, từng giây. `steady_gain` là ổn; `slight_gain_movement` là dao động 1,5–3 dB; `likely_pumping` là trên 3 dB, hoặc có chỗ lệch trên 3 dB kéo dài 3 giây (`largest_3s_jump_db`), thường do loudnorm chế độ động, compressor hoặc limiter. Fade và chỗ chủ ý chỉnh âm lượng cũng hiện ra ở đây, nên đối chiếu `worst_moments`. Cách sửa: loudnorm hai lượt với `linear=true`, hoặc master bằng ATR-REMASTER ở −14 LUFS.

**Cờ khác** (`flags`): khoảng lặng trên 0,8 giây giữa bài (ở nhạc nền, đoạn chỉ có giọng cũng hiện ra như vậy), một kênh to hơn kênh kia trên 1,5 dB, True Peak trên −1 dBTP, khác sample rate hay số kênh. Demucs luôn xuất 44,1 kHz, nên stem lệch với bản gốc 48 kHz là bình thường; bản final lệch thì cần hỏi.

Nhận xét theo thứ tự: kết luận, bằng chứng (số và mốc thời gian), nguyên nhân, một cách sửa nhỏ nhất. Thử cách sửa trên đoạn tệ nhất khoảng 15 giây trước khi render lại cả bài.

## Đề xuất thông số ATR-REMASTER

Bắt đầu từ `auto_fix_settings` của **bản gốc**. Master lại từ bản gốc, không chồng lên file đã master.

| Trường | Nhãn trên app | Khoảng | Tác động |
|---|---|---|---|
| `lowDb` | Trầm | −6…6 dB | shelf 90 Hz |
| `mudDb` | Cắt đục | −6…0 dB | 300 Hz |
| `presenceDb` | Rõ giọng | −6…6 dB | 3 kHz |
| `airDb` | Độ thoáng | −6…6 dB | shelf 12 kHz |
| `deEss` | Giảm chói AI | 0…1 (0–100%) | 6,5–10 kHz |
| `widthDb` | Độ rộng | 0…6 dB | side trên 5 kHz |
| `warmth` | Độ ấm | 0…1 (0–100%) | bão hòa |
| `humanizeVocal` | Làm mượt giọng AI | 0…100% | cả bản nhạc, thu hẹp stereo 350 Hz–3 kHz |
| `targetLufs` | Độ lớn đích | −18…−8 | trần cố định −1 dBTP |

- Có cặp file: nếu bản master vẫn `harsh` hoặc `mud`, tăng mức đã dùng thêm một nấc nhỏ (Giảm chói +10–15%, Cắt đục −1 dB). Nếu dải Chói đã giảm mà giọng 2–4 kHz cũng tụt hoặc lời kém rõ, giảm De-esser. Không biết mức đã dùng thì hỏi.
- Chỉnh Trầm, Rõ giọng, Độ thoáng, Làm mượt giọng AI là theo gu: ghi rõ "tùy gu, thử A/B", mỗi lần không quá 1,5 dB.
- Bài đã ổn thì nói ổn và để nguyên. Không tìm lỗi cho có.

## Mẫu nhận xét

Viết tiếng Việt, ngắn, đúng thứ tự này:

> **Kết luận:** một câu: đã cân bằng chưa, việc đáng làm nhất là gì.
>
> **Số đo:** bảng LUFS, True Peak, Crest Factor, bốn dải tần, Stereo Correlation (có cặp file thì thêm cột Gốc, Master, Chênh lệch).
>
> **Đục / Chói / Vỡ tiếng / Mono:** mỗi mục một dòng, có số và mốc thời gian nên nghe lại.
>
> **Độ rõ lời:** kết quả Whisper, hoặc lý do bỏ qua.
>
> **Đề xuất ATR-REMASTER:** chỉ các thanh cần đổi, ghi bằng nhãn trên app, kèm lý do.
>
> Nhận xét dựa trên số đo và biểu đồ, không phải nghe trực tiếp.

Gửi kèm ảnh biểu đồ. Nhạc của người dùng là riêng tư: không đưa file, tên bài, lời hay ảnh biểu đồ vào repo.

## Sửa skill

Đổi mốc trong `src/audio/audioAnalyzer.ts` thì sửa `app_tone`, `app_diagnosis` và bảng ở trên theo. Sau khi sửa script, chạy `scripts/test_audio_inspect.py` và `scripts/test_stem_inspect.py` bằng Python của venv.
