# Room Thermostat for Home Assistant

Egyszerű, letisztult, teljes egészében a **Home Assistant UI-ból (Config Flow + Options Flow)** konfigurálható fűtés/hűtés termosztát integráció, amely kifejezetten `switch` vagy `input_boolean` alapú vezérléshez készült (például split klímák hőmérséklet-trükkel történő kapcsolgatásához).

---

## Főbb funkciók

* **Csak 4 üzemmód a UI-on:** `Ki` (`off`), `Fűtés` (`heat`), `Hűtés` (`cool`), `Auto` (`heat_cool`) – nincs felesleges dupla módválasztó a termosztát kártyákon.
* **Dinamikus célhőfok-kezelés:**
  * **Auto (`heat_cool`)** módban két célhőmérsékletet (fűtési és hűtési határ) kezel.
  * **Fűtés (`heat`)** és **Hűtés (`cool`)** módban csak egyetlen célhőmérsékletet jelenít meg.
* **Rugalmas kapcsolókezelés:** Szobánként külön `switch` vagy `input_boolean` entitást kapcsol `on` / `off` állapotba fűtéshez és hűtéshez.
* **Szenzorok:** Kötelező hőmérséklet-szenzor és opcionális páratartalom-szenzor (megjelenik a termosztát kártyán).
* **Finomhangolható hiszterézis és kompresszorvédelem:** `cold_tolerance` és `hot_tolerance` **0.1 °C-os** lépésekben, valamint `min_cycle_duration` (másodperc) közvetlenül a Config Flow-ból.
* **Beépített presetek (magyar és angol fordítással):**
  * `Normál` (`none`) – **emlékszik** az utoljára beállított fűtési és hűtési célhőfokra.
  * `Eco` (`eco`) – fix értékeket tölt be a beállításokból.
  * `Távol` (`away`) – fix értékeket tölt be a beállításokból.
  * `Szellőztetés` (`ventilation`) – fix értékeket tölt be a beállításokból.
  * `Éjszaka` (`night`) – fix értékeket tölt be a beállításokból.
* **Nyílászáró-figyelés ablakonként / ajtónként:** Egy vagy több `binary_sensor` megadása **külön nyitási** (hány perc után váltson `Szellőztetés` módra) és **zárási** (hány perc után álljon vissza `Normál` módra) késleltetéssel.

---

## Telepítés HACS-on keresztül

1. Nyisd meg a **HACS**-ot a Home Assistantban.
2. Kattints a jobb felső sarokban lévő **⋮** (három pötty) menüre → **Custom repositories** (Egyéni tárolók).
3. Add meg az alábbiakat:
   * **Repository:** `https://github.com/bbkbarbar/room-thermostat`
   * **Category:** `Integration`
4. Kattints az **Add** gombra, majd keresd meg a listában a **Room Thermostat** integrációt és telepítsd.
5. **Indítsd újra a Home Assistantot.**

---

## Konfiguráció (UI)

1. Menj a **Beállítások → Eszközök és szolgáltatások → Integráció hozzáadása** menübe.
2. Keresd ki a **Room Thermostat** integrációt.
3. Kövesd a több lépéses varázslót:
   * **Alapbeállítások:** termosztát neve, hőmérséklet- és (opcionális) páratartalom-szenzor, fűtés/hűtés kapcsolók (`switch` vagy `input_boolean`), min/max hőmérséklet, `cold_tolerance`, `hot_tolerance`, `min_cycle_duration`.
   * **Preset hőmérsékletek:** külön fűtési és hűtési érték az *Eco*, *Távol*, *Szellőztetés* és *Éjszaka* módokhoz.
   * **Nyílászárók (opcionális):** adj hozzá egy vagy több ablak/ajtó `binary_sensor`-t külön nyitási és zárási késleltetéssel.

Minden beállítás utólag bármikor módosítható az integráció kártyáján lévő **Beállítások (Configure)** gombbal.

---

## Működési logika

| Üzemmód / Esemény | Viselkedés |
| :--- | :--- |
| **`heat` (Fűtés)** | Bekapcsolja a `heater` entitást, ha $T \le T_{\text{low}} - \text{cold\_tolerance}$. Kikapcsolja, ha $T \ge T_{\text{low}} + \text{hot\_tolerance}$. |
| **`cool` (Hűtés)** | Bekapcsolja a `cooler` entitást, ha $T \ge T_{\text{high}} + \text{hot\_tolerance}$. Kikapcsolja, ha $T \le T_{\text{high}} - \text{cold\_tolerance}$. |
| **`heat_cool` (Auto)** | Mindkét határértéket figyeli; ha az egyik kapcsoló bekapcsol, biztosítja, hogy a másik ki legyen kapcsolva. |
| **`Normál` preset** | Az UI-on módosított célhőfokokat elmenti, és újraindítás után is visszaállítja. |
| **Egyéb presetek** | Aktiváláskor mindig a Config/Options Flow-ban megadott fix értékeket veszik fel. |
| **Ablak/ajtó nyitva** | A megadott *nyitási késleltetés* letelte után átvált `Szellőztetés` módra. |
| **Minden ablak zárva** | A megadott *zárási késleltetés* letelte után visszaáll `Normál` módra. |

---

## Extra entitás-attribútumok

Az integráció az alábbi hasznos attribútumokat publikálja automatizálásokhoz és diagnosztikához:
* `saved_none_low`: A `Normál` preset mentett fűtési célhőfoka.
* `saved_none_high`: A `Normál` preset mentett hűtési célhőfoka.
* `triggered_openings`: Azoknak a nyílászáróknak a listája, amelyek jelenleg aktív `Szellőztetés` állapotot tartanak fenn.