# Scent Metaball · yarım labirent (WebXR / Quest 3 + masaüstü)

Altı toplu bir metaball, ortadan ikiye kesilmiş hali: **yarım labirent**.

- **Toplar:** 3 tek koku (nane, lavanta, adaçayı) ve aralarındaki 3 ikili karışım. Altıgen üzerinde dizili.
- **Kesit:** Metaball'un her eşdeğer katmanı (iso-seviye) kesitte bir **perde** halkasına dönüşür. Perdeler göz hizasının üstünde: dışta 2,4 m, içte 3,8 m.
- **Perdeler:**
  - Kumaş gibi kıvrımlı; alt kısımları üst kısımlarından daha çok salınır.
  - Dokununca perde dalgalanır.
- **Çatı:** Labirentin üstü yarı saydam bir perdeyle kapalı. Çatının yüksekliği metaball'u izler; topların ortasında yükselir.
- **Geçişler:**
  - Her halkada 2 geçiş var ve geçişler katman katman döner.
  - Perde geçişte kesilmez; yumuşakça kemer gibi yukarı toplanır, yani geçiş kesintisizdir.
- **Ortam:** Dümdüz siyah. Ayağının altında koyu bir zemin var; havada ince toz ve kokuların partikülleri uçuşur.
- **Karıştırma:** Masaüstünde sol paneldeki karıştırıcıyla, VR'da sol elindeki ekranla yapılır.

## Kural: katmanlar ve çaplar

| | Katman sayısı = miktar × algılanan baskınlık | Çap = fiziksel yayılım | Açılış / kalış |
|---|---|---|---|
| Nane | 7 (en yoğun) | en dar | yavaş / en uzun |
| Lavanta | 6 | orta | orta |
| Adaçayı | 5 (en seyrek) | en geniş | hızlı / çabuk söner |

- **Katman sayısı:**
  - Kaydırıcıyı azalttıkça katman sayısı düşer.
  - Nane hem koku hem serinlik reseptörü (TRPM8) üzerinden algılanır.
  - Karışımda güçlü koku zayıfı bastırır.
- **Çap:**
  - Koku yayıldıkça büyür; adaçayının çapı en hızlı büyür.
  - Moleküller havada hemen hemen aynı hızla yayılır. Fark, ne kadarının buharlaştığından gelir.
  - Ölçümde nane en yavaş buharlaşıyor, lavanta yaklaşık 3 kat, biberiye (adaçayına benzer) yaklaşık 11 kat daha hızlı.
- **Sönme:** EEG'de adaçayı ve lavanta ilk 20 saniyede yükselip sonra düşüyor; nane sabit kalıyor.

## Dikkat ve meditasyon canlı değişir

- **Yürürken:** Değerler bulunduğun noktadaki koku karışımına göre hesaplanır, üstüne EEG benzeri hafif bir dalgalanma eklenir.
- **Genel bakışta:** Değerler bütün karışıma göre hesaplanır.
- **Perdelerin tepkisi:** Dikkat arttıkça perdeler hızlanır, meditasyon arttıkça daha geniş ve yumuşak salınır.

## Beyin verisi (Student_A)

| Oda | Dikkat | Meditasyon | Okuma |
|---|---|---|---|
| Nane | 48,8 | 44,4 | uyanık, rahat |
| Lavanta | 33,9 | 42,4 | gevşeme |
| Adaçayı | 37,7 | 28,7 | kısa uyanış, sonra düz |
| Nane + Lavanta * | 42,7 | 43,6 | rahat odak |
| Nane + Adaçayı * | 45,4 | 39,5 | net, serin odak |
| Adaçayı + Lavanta * | 35,4 | 37,0 | içe dönük, dingin |
| Üçü * | 41,6 | 40,5 | nötr denge |

\* Tahmin. Tek kokuların değerleri, algılanan baskınlığa göre (nane 1 · lavanta 0,7 · adaçayı 0,45) ağırlıklandırılarak hesaplandı.

**Sınırlar:**
- Tek katılımcı, tek kayıt.
- Kayıtta koku işaretleri yok, bu yüzden 4 eşit parçaya bölündü.
- Farklar istatistiksel olarak anlamlı değil (dikkat p = 0,72, meditasyon p = 0,19).
- Değerler tasarım eğilimi olarak kullanıldı. Ham EEG bu pakette yok; yalnızca ortalamalar var.

## Kontroller

- **Karıştırma:** 3 kaydırıcı + 7 hazır oda. VR'da sol elini kaldır, ekranı sağ işaret parmağınla kullan. **Odaya git** seni en güçlü odanın ortasına taşır.
- **Duvarlar:** Tıkla ya da parmağınla dokun; o noktadaki koku karışımının partikülleri yayılır. Duvarlar yürümeyi engeller, kapılardan geçersin. Bu engellemeyi paneldeki kutucukla kapatabilirsin. Sesi kokuya göre değişir: lavanta deniz, adaçayı orman, nane sessizlik.
- **Yürüme:**
  - Başparmak + işaret parmağı: yürü.
  - Başparmak + serçe parmak: sağa dön. Başparmak + yüzük parmağı: sola dön.
  - Klavye: W/S, A/D, Shift. R ile odaya gidersin.

## Yükleme (GitHub Pages)

1. Yeni bir **Public** depo oluştur ve klasörün içindekileri yükle: `index.html`, `js/`, `tests/`, `README.md`, `.nojekyll`.
2. **Settings → Pages → main → /(root) → Save**.
3. Quest 3'te: El takibi'ni aç, linki Quest Browser'da aç ve **VR'a gir**'e bas.

Bilgisayarda sunucusuz açmak için tek dosya sürümünü kullan: `Scent-Metaball.html`.

**Testler:** `node tests/run-tests.mjs` (43 test).

**Henüz test edilmedi:** Gerçek Quest 3. El ekranı, simüle edilmiş ellerle test edildi.
