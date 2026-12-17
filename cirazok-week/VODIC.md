# Cirazok Week – vodič (17.–20. 12.)

## Šta je u paketu

| Fajl | Za šta služi |
|---|---|
| `dist/bucket_packs/CZ1_huss2.mcpack` … `CZ6_trend_master.mcpack` | **Jedan resource pack po videu.** Beba = Bucket of Axolotl, Baka = Bucket of Cod, drže se u rukama i plešu. Novi likovi (kape gdje treba). |
| `dist/CZ_stari_likovi.zip` | Isti packovi, ali s tvojim starim likovima iz Huss 2 (Beba smanjena na ~3/4 Bake). |
| `dist/CirazokWeek.mcaddon` | Bine (Božićna soba, Disko, Arena), turnir i kamere. Treba za pozadinu i za video 7. |
| `dist/preview_plesova.mp4` | Kako koreografije izgledaju. |

## 1. Instalacija (jednom)

1. Otvori svaki `.mcpack` / `.mcaddon` (dupli klik na PC-u) → Minecraft ih sam uveze.
2. **Settings → Global Resources**:
   - `CirazokBlocks - Huss Huss 2` mora ostati upaljen (on drži kante u obje ruke, ±6.5, lijeva ruka preko experimental opcije kao i do sad).
   - Iznad njega upali **samo jedan** CZ pack, za video koji snimaš. Redoslijed: CZ pack **gore**, Huss Huss 2 **ispod**.
3. Za bine i turnir: u svijetu (Creative, Cheats ON) dodaj `CirazokWeek` behavior pack.

## 2. Snimanje videa sa kantama (videi 1–6)

1. (Neobavezno) Pozadina: `/function cz/setup`, pa `/function cz/stage/christmas` (ili `cz/stage/disco`). Bina se pravi ispred tebe, a komanda te postavi u sredinu, okrenutog prema kaminu, i sakrije HUD. Vrati HUD: `/function cz/pov_off`.
2. Desna ruka: **Bucket of Axolotl** (Beba), lijeva: **Bucket of Cod** (Baka).
3. Ples ide po satu svijeta, zato su Beba i Baka **uvijek sinhronizovane**, bez obzira kad si uzeo kantu. Ples se vrti u krug (~28 s). Snimaj ~1 minutu i u CapCutu presjeci tamo gdje krene ispočetka (oba se vrate u početnu pozu).
4. Tempo je fiksan po packu (tabela ispod). Ako se ne poklapa s tvojom pjesmom: u CapCutu **Speed** 0.9–1.1x na snimku.

| # | Pack | Šta rade | BPM | Kape |
|---|---|---|---|---|
| 1 | CZ1_huss2 | **Nova HUSS koreografija**: pump rukama, ruke gore, ljuljanje, jumping jacks, pokazivanje, okret i V-poza | 120 | ne |
| 2 | CZ2_jingle | **Jingle Bell Brazil stil**: ukrštanje ruku, tapšanje po prsima, funk kukovi, „zvončići“ gore, disko point | 128 | da |
| 3 | CZ3_trend_try | **Pokušaj trend plesa**: obje kasne, zbune se, stanu i gledaju se; Beba sjedne na guzu, Baka se zanese na okretu | 120 | da |
| 4 | CZ4_gangnam | **Gangnam**: konjski korak, laso, bočni korak, „hey“ ruke | 132 | ne |
| 5 | CZ5_huss_fail | **Grandma tries HUSS HUSS**: Beba pleše savršeno, Baka kasni jedan takt, krivom rukom, ne može ruke gore (leđa), ne skače, **padne na leđa**, ustane, okret je zavrti, završi krivom rukom | 120 | ne |
| 6 | CZ6_trend_master | **Mastered**: isti trend ples, savršeno i sinhronizovano | 120 | da |

## 3. Pjesma za 3 i 6

Prijedlog: **„Вишневая“ (Mari Sa)**. 10. 12. bila je #1 rastući zvuk na TikToku u Indoneziji (akurat.co), oko 121 hiljadu videa, 22 % iz Indonezije (tokchart.com).
- Koreografija je **moja**, nije originalni TikTok ples. Zato u naslovu piši „try to dance to Вишневая“, a ne „the official dance“.
- **Muzika:** pjesmu dodaj iz **YouTube Shorts biblioteke zvukova** ili iz TikTok aplikacije, ne kao MP3 u CapCutu. Tako izbjegavaš claim kao kod Caramelldansena. Ako je nema u biblioteci, uzmi drugi trending zvuk iz biblioteke; ples radi na bilo kojoj pjesmi od ~120 BPM.
- 3 = „Grandma & Baby TRY …“ (fail), 6 = „… MASTERED it“. Na kraj trojke stavi tekst „part 2: they practiced 💪“.

## 4. Turnir (video 7) – kako radi i kako se snima

**Format:** „Christmas Dance Tournament: Baby vs Grandma vs Grandpa vs Snowman. Pick your fighter!“ Četvero ne stane u dvije ruke, zato je turnir **arena s likovima na stubovima**, a kamera se sama vodi.

1. Stani na ravno mjesto (treba ~25×25 blokova) → `/function cz/stage/arena`. Napravi se arena s jamom i vodom, 4 stuba u bojama, likovi s kapama, i kamera se postavi.
2. Pokreni snimanje ekrana, pa izaberi pobjednika:
   `/function cz/tour/win_baby` (ili `win_grandma`, `win_grandpa`, `win_snowman`).
3. Ide sam ~31 s:
   - 0–7 s **Runda 1** (HUSS): svi plešu, kamera zumira prvog gubitnika, eksplozija, pada u jamu (kamera ga prati).
   - 9–15 s **Runda 2** (Gangnam): drugi pada.
   - 17–23 s **Finale** (Jingle): treći pada.
   - 25 s **Pobjednik**: trend ples, totem čestice, zvuk, kamera se polako primiče; na 31 s slavi.
4. Kraj: `/function cz/cam/clear`. Ponovo: `/function cz/tour/spawn`, pa opet `win_...`.
5. Snimak je 16:9. U CapCutu: Ratio 9:16 i centriraj, likovi su u sredini.
6. Tekst u CapCutu: na 0 s „PICK YOUR FIGHTER 👇“ (+ 4 imena iznad stubova), 0 s „ROUND 1“, 9 s „ROUND 2“, 17 s „FINAL“, 25 s „WINNER 🏆“. Na kraj: „Who did you pick? Comment!“

## 5. Ostale komande (addon)

- Kamere za mobove: `cz/cam/wide | close | push | sweep | low | top | baby | grandma | clear`
- Plesovi za mobove: `cz/dance/<ime>` (huss2, jingle, gangnam, trend_master, cheer, sad …), stop: `cz/dance/stop`
- Kape: `cz/hat/on` / `cz/hat/off`; tempo: `cz/bpm/132`, `cz/bpm/up`, `cz/bpm/down`
- Pomoć u igri: `/function cz/help`

## 6. Dropper – kako ga unaprijediti

1. **Utrka umjesto „Attempt #42“:** Baby vs Grandma skaču u isto vrijeme, „who wins?“ u prve 2 sekunde.
2. **Ispod 30 s**, s rezom odmah na skok (bez hodanja do ruba).
3. **Trending zvuk** iz Shorts biblioteke.
4. **Near-miss** momenti: uspori (CapCut speed 0.5x) pola sekunde prije udarca ili tik pored rupe.
5. Thumbnail/tekst bez grešaka („XMAS“, ne „X-MASS“), bez hashtagova u naslovu.
6. Za kamere koristi `/camera` (kao u addonu) ili aplikaciju **Dropper trka**: ona sama napravi video s kamerom i pobjednikom kojeg izabereš.

## Napomena

Sve sam provjerio u svom 3D previewu i prema službenim Mojang listama komandi i blokova, ali Minecraft nisam mogao pokrenuti. Prvo upali **CZ1** i snimi 30 s probe. Ako lik stoji krivo ili ne pleše, pošalji screenshot.
