# Room Thermostat for Home Assistant

Egyszerű, letisztult, teljes egészében a **Home Assistant UI-ból (Config Flow + Options Flow)** konfigurálható fűtés/hűtés termosztát integráció, amely kifejezetten `switch` vagy `input_boolean` alapú vezérléshez készült (például split klímák hőmérséklet-trükkel történő kapcsolgatásához, vagy csak fűtést igénylő helyiségekhez), **saját, beépített Lovelace kártyával**.

![Room Thermostat Card – Auto mód](images/card_auto.png)

---

## Főbb funkciók

* **Szobánként választható üzemmódok:** `Ki` (`off`) mindig aktív, mellé opcionálisan választható a `Fűtés` (`heat`), `Hűtés` (`cool`) és `Auto` (`heat_cool`) – **legalább 1 opcionális mód kötelező** (összesen minimum 2 mód). Így csak fűtéses helyiségekhez (pl. `off` + `heat`) is ideális.
* **Beépített egyedi Lovelace kártya (`custom:room-thermostat-card`):**
  * Automatikusan regisztrálódik (nem kell kézzel az erőforrásokhoz adni).
  * **Vizuális kártyaszerkesztő (`getConfigElement()` + `getStubConfig()`):** a főbb beállítások (entitás, név, ikon, `force_row`, méretezés, grafikon-opciók, relatív és abszolút páratartalom-grafikon színválasztók, színek) közvetlenül a Dashboard UI-ban is szerkeszthetők, a YAML nézet szinkronban marad.
  * Követi a Home Assistant aktuális témáját (`backdrop-filter` áttetsző hatással).
  * Dinamikusan csak az engedélyezett üzemmód-gombokat és preseteket jeleníti meg.
  * **`card_mod` nélkül, beépítetten színezi** a kártya hátterét és keretét fűtésnél (narancs) és hűtésnél (kék) – opcionálisan felülírható színekkel.
  * **Skálázható tipográfia és vezérlők:** globális `font_scale`, valamint külön `title_size`, `sensor_size`, `temp_size` és `arrow_size` beállítási lehetőség.
  * **Adaptív és kényszeríthető sor-elrendezés (`force_row`):** egyetlen hőmérséklet-vezérlőnél (`heat` / `cool`) már `260px` konténerszélességtől egymás mellé teszi a szenzorokat és a vezérlőket (dupla `heat_cool` vezérlőnél `340px`-től), és igény szerint `true`/`false` értékkel kézzel is felülbírálható.
  * **Opcionális háttérbe simuló hőmérséklet-grafikon:**
    * Simított, lekerekített SVG görbe a gombok feletti terület mögött (`show_graph: true`), 5 perces cache-eléssel és kíméletes kliensoldali rajzolással (a valódi minimum/maximum értékek megőrzésével).
    * **Opcionális relatív páratartalom-grafikon (`show_graph_humidity: true`):** csak akkor jelenik meg, ha az adott termosztáthoz van páratartalom-szenzor (`humidity_sensor` vagy `%`/páratartalom extra szenzor); saját, testreszabható színnel (`graph_humidity_color`, alapértelmezett `#00bcd4`).
    * **Opcionális abszolút páratartalom-grafikon (`show_graph_absolute_humidity: true`):** a relatív páratartalomtól függetlenül engedélyezhető, csak akkor jelenik meg, ha van abszolút páratartalom-szenzor (`absolute_humidity_sensor` vagy `g/m³` extra szenzor); saját, testreszabható színnel (`graph_absolute_humidity_color`, alapértelmezett `#fdd835`).
    * **Célhőmérséklet-vonalak (`show_graph_target: true`):** szaggatott jelölés `heat`/`cool` módban, valamint alsó-felső határ és komfortzóna `heat_cool` (Auto) módban (`off` módban rejtett).
    * **Visszamenőleges szellőztetési jelölés (`show_graph_ventilation: true`):** egyetlen összevont előzmény-lekéréssel mutatja a múltbeli szellőztetéseket, **4 választható vizuális stílussal** (`graph_ventilation_style`: `gradient`, `bar`, `hatched`, `line`).
  * **Nyitott ablak / szellőztetés élő jelzése:** aktív nyílászáró-érzékelés (`triggered_openings`) vagy `Szellőztetés` preset esetén szaggatott kék keret és fejléc ablakikon-badge.
* **Dinamikus célhőfok-kezelés:**
  * **Auto (`heat_cool`)** módban két célhőmérsékletet (fűtési és hűtési határ) kezel.
  * **Fűtés (`heat`)** és **Hűtés (`cool`)** módban csak egyetlen célhőmérsékletet jelenít meg.
  * **Rugalmas `climate.set_temperature` kezelés (bármilyen módban):** a legtöbb Home Assistant termosztáttal ellentétben ez az entitás nem utasítja el a `climate.set_temperature` hívást akkor sem, ha a paraméterezés nem egyezik meg az aktuális `hvac_mode` által szabványosan használt (1 vagy 2) határértékekkel – beleértve a kikapcsolt (`off`) állapotot is:
    * `temperature`: `off`, `heat` és `heat_cool` módban a fűtési célhőmérsékletet, `cool` módban a hűtési célhőmérsékletet frissíti.
    * `target_temp_low` / `target_temp_high`: bármilyen módban (`off`, `heat`, `cool`, `heat_cool`) elmenti a kapott határértékeket a megfelelő oldalra (a tényleges vezérlés pedig az aktív módhoz tartozó értéket használja).
    * `none` (Normál) presetben a frissített határértékek a `saved_none_low` / `saved_none_high` mezőkbe is bekerülnek, így újraindítás után is megmaradnak.
* **Rugalmas kapcsolókezelés:** Minden termosztát külön `switch` vagy `input_boolean` entitást kapcsol `on` / `off` állapotba fűtéshez és hűtéshez. Ezzel bármilyen hűtő vagy fűtő hardver triggerelése megoldható.
* **Szenzorok:** Kötelező hőmérséklet-szenzor, opcionális relatív páratartalom-szenzor (egész számra kerekítve jelenik meg a kártyán) és opcionális abszolút páratartalom-szenzor.
* **Finomhangolható hiszterézis és kompresszorvédelem:** `cold_tolerance` és `hot_tolerance` **0.1 °C-os** lépésekben, valamint `min_cycle_duration` (másodperc) közvetlenül a Config Flow-ból.
* **Választható presetek (magyar és angol fordítással):**
  * `Normál` (`none`) – mindig aktív, **emlékszik** az utoljára beállított fűtési és hűtési célhőfokra.
  * `Eco` (`eco`) – opcionális, fix értékeket tölt be a beállításokból.
  * `Távol` (`away`) – opcionális, fix értékeket tölt be a beállításokból.
  * `Szellőztetés` (`ventilation`) – opcionális, fix értékeket tölt be a beállításokból.
  * `Éjszaka` (`night`) – opcionális, fix értékeket tölt be a beállításokból.
  * `Felfűt` (`boost`) – opcionális, fix értékeket tölt be a beállításokból.
* **Automatikus éjszakai ütemezés (ha az `Éjszaka` preset engedélyezve van):**
  * Külön beállítható az esti `Éjszaka` mód kezdete **munkanap előtti** és **hétvége/szabadnap előtti** estékre (`night_start_time_workday`, `night_start_time_weekend`).
  * Külön beállítható a reggeli `Normál` módra való visszaállás **munkanapra** és **hétvégére/szabadnapra** (`night_end_time_workday`, `night_end_time_weekend`).
  * Opcionális `weekend_sensor` (ma) és `next_day_weekend_sensor` (holnap) `binary_sensor` támogatás ünnepnapokhoz, szabadságokhoz – hiányukban a naptári szombat–vasárnapot használja.
  * **OFF állapotban is átváltja a presetet:** az ütemező a `hvac_mode`-tól függetlenül vált a `Normál` és az `Éjszaka` preset között, így ha egy külső automatizmus reggel kapcsolja be a termosztátot, az már a megfelelő presetben és célhőfokon indul.
  * Csak `Normál` módból vált `Éjszaka` módra, illetve csak `Éjszaka` módból áll vissza `Normál` módra (nem írja felül pl. a `Távol`, `Eco` vagy `Felfűt` módot).
  * **Felülbíráló kapcsolók (`switch`):** ha a `night` preset engedélyezve van, két alapértelmezett `on` állapotú, állapotmegtartó (`RestoreEntity`) kapcsoló jelenik meg az eszközhöz (**Auto Night Start** és **Auto Night End**). Ezekkel ideiglenes helyzetekben (pl. vendégszobás használat) a konfiguráció elállítása nélkül tiltható le az automatikus éjszakai belépés vagy kilépés.
* **Nyílászáró-figyelés ablakonként / ajtónként (ha a `Szellőztetés` preset engedélyezve van):**
  * Egy vagy több `binary_sensor` megadása **külön nyitási** és **zárási** késleltetéssel (hány perc után váltson `Szellőztetés` módra, az ablak(ok) bezárása után hány perccel álljon vissza).
  * Megjegyzi a szellőztetés előtti presetet (`preset_before_ventilation`), és ablakzárás után arra áll vissza (az éjszakai ütemezéssel is összhangban).
* **Visszamenőleges fűtés/hűtés aktivitás-sáv (`show_graph_hvac_action: true`):** a grafikon legalsó, vékony idővonalában jelzi, mikor volt ténylegesen aktív a `heating` vagy `cooling` kimenet (élő horgonyzással, testreszabható színekkel: `graph_heating_color`, `graph_cooling_color`).
---

## Telepítés HACS-on keresztül

1. Nyisd meg a **HACS**-ot a Home Assistantban.
2. Kattints a jobb felső sarokban lévő **⋮** (három pötty) menüre → **Custom repositories** (Egyéni tárolók).
3. Add meg az alábbiakat:
   * **Repository:** `https://github.com/bbkbarbar/room-thermostat`
   * **Category:** `Integration`
4. Kattints az **Add** gombra, majd keresd meg a listában a **Room Thermostat** integrációt és telepítsd.
5. **Indítsd újra a Home Assistantot** (a kártya betöltéséhez frissítsd a böngészőt `Ctrl+F5`-tel).

---

## Konfiguráció (UI)

1. Menj a **Beállítások → Eszközök és szolgáltatások → Integráció hozzáadása** menübe.
2. Keresd ki a **Room Thermostat** integrációt.
3. Kövesd a több lépéses varázslót:
   * **Alapbeállítások:** termosztát neve, hőmérséklet-, (opcionális) páratartalom- és (opcionális) abszolút páratartalom-szenzor, fűtés/hűtés kapcsolók (`switch` vagy `input_boolean`), min/max hőmérséklet, `cold_tolerance`, `hot_tolerance`, `min_cycle_duration`, **engedélyezett üzemmódok** (`off` + legalább 1 mód) és **engedélyezett presetek**.
   * **Preset hőmérsékletek:** dinamikusan csak az engedélyezett presetekhez és csak a kiválasztott üzemmódokhoz kér be fűtési és/vagy hűtési célértéket (ha nincs opcionális preset bejelölve, a lépést átugorja).
   * **Éjszakai mód ütemezése (csak ha az `Éjszaka` engedélyezve van):** engedélyezés, mai/holnapi hétvégi `binary_sensor` kiválasztása, külön esti indulási és reggeli visszaállási időpontok.
   * **Nyílászárók (csak ha a `Szellőztetés` engedélyezve van):** adj hozzá egy vagy több ablak/ajtó `binary_sensor`-t külön nyitási és zárási késleltetéssel.

Minden beállítás utólag bármikor módosítható az integráció kártyáján lévő **Beállítások (Configure)** gombbal.

---

## Dashboard kártya használata (`custom:room-thermostat-card`)

A kártya a Dashboard szerkesztőjében vizuális űrlappal is konfigurálható (`sensors` lista továbbra is YAML-ben adható meg).

| Aktív fűtés | Aktív szellőztetés | Auto (`heat_cool`) |
| :---: | :---: | :---: |
| ![Aktív fűtés mód](images/card_heating.png) | ![Aktív szellőztetés mód](images/card_ventilation.png) | ![Auto mód](images/card_auto.png) |

### Alap példa (extra szenzorokkal, alapértelmezett színekkel)
```yaml
type: custom:room-thermostat-card
entity: climate.nappali
name: Nappali
icon: mdi:air-conditioner
show_action: false
sensors:
  - name: Jelenleg
    entity: sensor.nappali_termosztat_action
  - name: Szellőztetés
    entity: sensor.nappali_szelloztetes
  - name: Ma
    entity: sensor.nappali_futes_ma
  - name: Kint
    entity: sensor.udvar_homerseklete
```

### Teljes példa egyedi színekkel, méretezéssel és háttérgrafikonnal
```yaml
type: custom:room-thermostat-card
entity: climate.nappali
name: Nappali
icon: mdi:air-conditioner
step: 0.1
show_header: true
show_action: true
show_humidity: true
font_scale: 1.1
force_row: auto # auto | true | false
title_size: 1.45rem
sensor_size: 1.05rem
temp_size: 2rem
arrow_size: 34px
show_graph: true
show_graph_target: true
show_graph_ventilation: true
show_graph_humidity: true
graph_humidity_color: "#00bcd4"
show_graph_absolute_humidity: true
graph_absolute_humidity_color: "#fdd835"
graph_ventilation_style: gradient # gradient | bar | hatched | line
graph_hours: 8
graph_entity: sensor.nappali_homerseklet
graph_opacity: 0.35
# graph_color: "#ff9800" # opcionális, különben automatikus szín
heating_bg: "rgba(247, 142, 96, 0.45)"
heating_border: "2px solid #F44336"
cooling_bg: "rgba(73, 109, 171, 0.45)"
cooling_border: "2px solid #2196F3"
idle_border: "1px solid rgba(255, 255, 255, 0.15)"
show_graph_hvac_action: true
graph_heating_color: "#ff7043"
graph_cooling_color: "#2196f3"
mode_labels:
  auto: "Készenlét"
graph_overlay_entity: sensor.padlofutes_effektiv_celhomerseklet_2
graph_overlay_color: "#ff7043"
sensors:
  - name: Szellőztetés
    entity: sensor.nappali_szelloztetes
  - name: Ma
    entity: sensor.nappali_futes_ma
  - name: Kint # (a régebbi `label:` kulcs továbbra is támogatott fallbackként)
    entity: sensor.kulso_homerseklet
    unit_precision: 1
```

### Kártya opciók

| Paraméter | Kötelező | Alapértelmezett | Leírás |
| :--- | :---: | :--- | :--- |
| `entity` | Igen | – | A `climate.*` entitás azonosítója. |
| `name` | Nem | Entitás neve | A kártya fejlécében megjelenő név. |
| `icon` | Nem | `mdi:air-conditioner` | A fejlécben megjelenő ikon. |
| `step` | Nem | `0.1` | A `+` / `-` gombok hőmérséklet-lépésköze (°C). |
| `show_header` | Nem | `true` | Fejléc (ikon + név + szellőztetés badge) megjelenítése. |
| `show_action` | Nem | `true` | A `Jelenleg:` sor megjelenítése (pl. `Fűtés`, `Hűtés`, `Készenlét`). |
| `show_humidity` | Nem | `true` | A `Pára:` sor megjelenítése (ha van páratartalom-szenzor). |
| `font_scale` | Nem | `1` | Globális méretezési szorzó minden szöveghez és ikonhoz (pl. `1.15` = 15%-kal nagyobb). |
| `force_row` | Nem | `"auto"` | A szenzorok és a hőmérséklet-vezérlők elrendezése: `"auto"` (egyetlen vezérlőnél `260px`-től, dupla `heat_cool` vezérlőnél `340px`-től egymás mellett), `true` (mindig egymás mellett), `false` (mindig egymás alatt). |
| `title_size` | Nem | `calc(1.25rem * font_scale)` | A fejléc (név) betűmérete, ha a `font_scale`-től függetlenül szeretnéd állítani. |
| `sensor_size` | Nem | `calc(0.92rem * font_scale)` | A szenzor sorok (`Aktuális`, `Jelenleg`, extra szenzorok, `Pára`) betűmérete. |
| `temp_size` | Nem | `calc(1.6rem * font_scale)` | A beállított célhőmérséklet-értékek betűmérete. |
| `arrow_size` | Nem | `calc(26px * font_scale)` | A felfelé / lefelé hőmérséklet-állító nyilak ikonmérete. |
| `show_graph` | Nem | `false` | Háttérbe simuló, simított hőmérséklet-grafikon megjelenítése a gombok feletti területen. |
| `show_graph_target` | Nem | `false` | Célhőmérséklet szaggatott vonalainak megjelenítése a grafikonon (`off` módban rejtett; ha kívül esik a tartományon, a szélére rögzül). |
| `show_graph_ventilation` | Nem | `false` | Visszamenőleges szellőztetési időszakok jelölése a grafikonon. |
| `show_graph_humidity` | Nem | `false` | Opcionális relatív páratartalom-grafikon a háttérben (csak ha van páratartalom-szenzor a termosztáthoz/kártyához). |
| `graph_humidity_color` | Nem | `"#00bcd4"` | A relatív páratartalom-grafikon vonal- és kitöltésszíne (HEX vagy CSS szín). |
| `show_graph_absolute_humidity` | Nem | `false` | Opcionális abszolút páratartalom-grafikon a háttérben (a relatív párától függetlenül, csak ha van `g/m³` / abszolút pára szenzor). |
| `graph_absolute_humidity_color` | Nem | `"#fdd835"` | Az abszolút páratartalom-grafikon vonal- és kitöltésszíne (HEX vagy CSS szín). |
| `graph_ventilation_style` | Nem | `"gradient"` | A szellőztetés-jelölés stílusa: `"gradient"` (lágy szélű, fentről halványuló kék pára), `"bar"` (vékony alsó státuszcsík), `"hatched"` (átlós vonalkázás), `"line"` (a görbe színe vált kékre). |
| `graph_hours` | Nem | `12` | Hány óra előzményét rajzolja ki a grafikon (6–8 órás ablakban is részletes). |
| `graph_entity` | Nem | `entity` | Opcionális külön `sensor.*` entitás a grafikonhoz (ajánlott, ha a `climate.*` helyett közvetlenül a szoba hőmérőjét adnád meg). |
| `graph_opacity` | Nem | `0.35` | A grafikon vonalának átlátszósága (0.0 – 1.0); a vonal alatti kitöltés ennek finom, halvány aránya (~25%). |
| `graph_color` | Nem | *automatikus* | Egyedi vonal- és kitöltésszín (pl. `"#ff9800"`). Üresen hagyva az állapot/mód szerint színez (fűtés: narancs, hűtés: kék, egyéb: téma szövegszín). |
| `sensors` | Nem | `[]` | Extra infósorok listája (`name` vagy `label`, `entity`, opcionális `unit_precision` és `format`). |
| `heating_bg` | Nem | `rgba(235, 141, 26, 0.3)` | Háttérszín aktív fűtés közben. |
| `heating_border` | Nem | `2px solid #eb8d1a` | Keret aktív fűtés közben. |
| `cooling_bg` | Nem | `rgba(33, 150, 243, 0.3)` | Háttérszín aktív hűtés közben. |
| `cooling_border` | Nem | `2px solid #2196F3` | Keret aktív hűtés közben. |
| `idle_border` | Nem | `1px solid var(--divider-color, rgba(255, 255, 255, 0.12))` | Keret készenléti / kikapcsolt állapotban. |
| `show_graph_hvac_action` | Nem | `false` | Visszamenőleges fűtés/hűtés kimenet-aktivitás jelzése vékony alsó sávban a grafikonon. |
| `graph_heating_color` | Nem | `"#ff7043"` | A fűtési aktivitás-sáv színe a grafikon alján (HEX vagy CSS szín). |
| `graph_cooling_color` | Nem | `"#2196f3"` | A hűtési aktivitás-sáv színe a grafikon alján (HEX vagy CSS szín). |
| `theme` | Nem | `"auto"` | Témafelismerés módja: `"auto"` (DOM-luminancia alapú), `"light"` vagy `"dark"`. |
| `light_heating_bg` | Nem | *krém/narancs réteg* | Háttér aktív fűtés közben világos témában. |
| `light_cooling_bg` | Nem | *világoskék réteg* | Háttér aktív hűtés közben világos témában. |
| `graph_overlay_entity` | Nem | *-* | Bármilyen egyéb a kártya grafikonján megjelnítendő számértéket tartalmazó adat. |
| `graph_overlay_color` | Nem | *-* | Háttér aktív hűtés közben világos témában. |
: sensor.kulso_homerseklet
graph_overlay_color: "#ab47bc"

---

## Működési logika

| Üzemmód / Esemény | Viselkedés |
| :--- | :--- |
| **`heat` (Fűtés)** | Bekapcsolja a `heater` entitást, ha `hőmérséklet <= cél_low - cold_tolerance`. Kikapcsolja, ha `hőmérséklet >= cél_low + hot_tolerance`. |
| **`cool` (Hűtés)** | Bekapcsolja a `cooler` entitást, ha `hőmérséklet >= cél_high + hot_tolerance`. Kikapcsolja, ha `hőmérséklet <= cél_high - cold_tolerance`. |
| **`heat_cool` (Auto)** | Mindkét határértéket figyeli; ha az egyik kapcsoló bekapcsol, biztosítja, hogy a másik ki legyen kapcsolva. |
| **`Normál` preset** | Az UI-on módosított célhőfokokat elmenti, és újraindítás után is visszaállítja. |
| **Egyéb presetek** | Aktiváláskor mindig a Config/Options Flow-ban megadott fix értékeket veszik fel. |
| **Éjszakai ütemezés (este)** | Ha az `Auto Night Start` kapcsoló `on`, a *holnapi* nap típusa alapján `night_start_time_workday` vagy `night_start_time_weekend` időpontban `Normál` → `Éjszaka` (`off` módban is). |
| **Éjszakai ütemezés (reggel)** | Ha az `Auto Night End` kapcsoló `on`, a *mai* nap típusa alapján `night_end_time_workday` vagy `night_end_time_weekend` időpontban `Éjszaka` → `Normál` (`off` módban is). |
| **Ablak/ajtó nyitva** | A megadott *nyitási késleltetés* letelte után elmenti az aktuális presetet, és átvált `Szellőztetés` módra. |
| **Minden ablak zárva** | A megadott *zárási késleltetés* letelte után visszaáll a szellőztetés előtti presetre (ha közben nem történt kézi váltás). |

---

## Extra entitás-attribútumok

Az integráció az alábbi hasznos attribútumokat publikálja automatizálásokhoz és diagnosztikához:
* `enabled_hvac_modes`: Az adott termosztáton engedélyezett üzemmódok listája (`off` + kiválasztott módok).
* `enabled_presets`: Az adott termosztáton aktív presetek listája.
* `humidity_sensor`: A konfigurált relatív páratartalom-szenzor entitás ID-ja (vagy `null`).
* `absolute_humidity_sensor`: A konfigurált abszolút páratartalom-szenzor entitás ID-ja (vagy `null`).
* `current_absolute_humidity`: Az aktuális abszolút páratartalom értéke (ha van szenzor).
* `saved_none_low`: A `Normál` preset mentett fűtési célhőfoka.
* `saved_none_high`: A `Normál` preset mentett hűtési célhőfoka.
* `preset_before_ventilation`: A szellőztetés előtti preset neve, amelyre ablakzárás után vissza fog állni.
* `triggered_openings`: Azoknak a nyílászáróknak a listája, amelyek jelenleg aktív `Szellőztetés` állapotot tartanak fenn.
* `last_switch_time`: Az utolsó fűtés/hűtés kapcsolás pontos időpontja (ISO formátum).
* `remaining_cycle_lock_seconds`: A `min_cycle_duration` ciklusvédelemből hátralévő másodpercek (`0`, ha azonnal kapcsolhat).
* `night_schedule_enabled`: Aktív-e az automatikus éjszakai ütemezés (`true` / `false`).
* `is_weekend_mode`: Jelenleg (ma) hétvégi/szabadnapos üzemmód van-e érvényben (ha az ütemezés engedélyezve van).
* `is_tomorrow_weekend_mode`: Holnap hétvégi/szabadnapos üzemmód lesz-e (ha az ütemezés engedélyezve van).

---

## Változásnapló (Changelog)

### `v2.0.0` (2026-12-31)
* **Single- vs. dual-setpoint nézet és vezérlés:** az auto mód csak akkor vált két hőfokszabályzóra, grafikon-célvonalra és dual set_temperature hívásra, ha valóban jelen van target_temp_low vagy target_temp_high; fűtés-only / temperature-alapú auto termosztátoknál egyetlen szabályzó jelenik meg.

## `v1.9.9` (2026-12-31)
### Javítva
  - Szellőztetés visszamenőleges jelzése a grafikonon

## `v1.9.8` (2026-12-31)
### Hozzáadva
  - Visszamenőleges fűtés/hűtés kimenet-aktivitás sáv (`show_graph_hvac_action`) a grafikon alján, élő horgonyzással és azonos `history/period` lekérésben feldolgozott `hvac_action` intervallumokkal.
  - Testreszabható `graph_heating_color` (`#ff7043`) és `graph_cooling_color` (`#2196f3`) opciók, színválasztóval és HEX-mezővel a vizuális kártyaszerkesztőben.

## `v1.9.7` (2026-12-31)
### Hozzáadva
  - Témafelismerés átvétele a climate-list-card mintájára: MutationObserver (a documentElement és body style, class, data-theme attribútumain), matchMedia eseményfigyelő és requestAnimationFrame-re ütemezett _syncThemeState() szinkronizálás hozzáadva.
  - Luminancia-alapú témadetektálás: a _detectDisplayedDarkTheme() a ténylegesen alkalmazott color (majd backgroundColor) luminanciáját vizsgálja, hass.themes.darkMode és prefers-color-scheme fallback mellett.
  - Világos témás fűtés/hűtés kiemelés: bevezetve a DEFAULT_LIGHT_HEATING_BG és DEFAULT_LIGHT_COOLING_BG kétrétegű (világos alap + színezett réteg) hátterek, hogy a narancssárgás/kékes kiemelés áttetszőség mellett is olvasható maradjon világos témában; sötét témában a heating_bg / cooling_bg viselkedés változatlan.
  - Témaváltás-érzékeny renderelés: a data-theme attribútum és a _computeRenderKey() kulcsba bekerült az isDark és this._config.theme állapot, a backdrop-filter pedig világos témában blur(4px)-ra mérséklődött.
  - Konfiguráció és vizuális editor: hozzáadva a theme (auto | light | dark), light_heating_bg és light_cooling_bg beállítások a setConfig() alapértékeihez és a RoomThermostatCardEditor űrlapjához.

## `v1.9.5` (2026-12-31)
### Hozzáadva
- `icons.json` fájl a `room_thermostat` preset-állapotaihoz (`mdi:window-open-variant`, `mdi:weather-night`, `mdi:thermostat`, `mdi:leaf`, `mdi:account-arrow-right`, `mdi:fire`).

### Javítva
- A `RoomThermostatEntity` (`climate.py`) átállt `_attr_has_entity_name = True` és `self._attr_name = None` beállításra, így az entitás neve megegyezik az eszköz nevével, és megszűnt a Home Assistant *Javítások* figyelmeztetése.
- Apróbb lokalizációs és névfeloldási finomítások a `climate` és `switch` entitások körül.
* **Éjszakai ütemezés felülbíráló kapcsolók (`switch`):** ha a `night` preset engedélyezve van, két alapértelmezett `on` állapotú kapcsoló jelenik meg az eszközhöz (`Auto Night Start` és `Auto Night End`), amelyekkel a konfiguráció módosítása nélkül tiltható le az automatikus éjszakai módra vagy abból történő visszaváltás.

### `v1.8.9` (2026-12-31)
* **Éjszakai ütemezés felülbíráló kapcsolók (`switch`):** ha a `night` preset engedélyezve van, két alapértelmezett `on` állapotú kapcsoló jelenik meg az eszközhöz (`Auto Night Start` és `Auto Night End`), amelyekkel a konfiguráció módosítása nélkül tiltható le az automatikus éjszakai módra vagy abból történő visszaváltás.

### Javítva
- Apróbb lokalizációs és névfeloldási finomítások a `climate` és `switch` entitások körül.

### Megjegyzések
- A `climate` More Info menüjében a Home Assistant frontend-verziójától függően előfordulhat, hogy az egyéni preset-ikonok helyett továbbra is pont jelenik meg; a frissítés után teljes újraindítás és `Ctrl+F5` javasolt.

## `v1.9.4` (2026-12-31)
### Javítva
- A `RoomThermostatEntity` (`climate.py`) megkapta a `_attr_translation_key = "room_thermostat"` beállítást, így az egyedi preset-állapotok (`ventilation`, `night`, `boost`, `eco`, `away`, `none`) fordításai helyesen illeszkednek a `translations/*.json` fájlokhoz.
- A `NightScheduleSwitch` (`switch.py`) megkapta a `_attr_translation_key` (`auto_night_start`, `auto_night_end`) beállítást, hogy a kapcsoló-entitások nevei következetesen a nyelvi fájlokból jöjjenek.
- Egységesítve lett a `translations/hu.json` és `translations/en.json` az `entity.switch.auto_night_start` és `entity.switch.auto_night_end` kulcsokkal a meglévő `entity.climate.room_thermostat.state_attributes.preset_mode.state` definíciók mellett.

### Megjegyzések
- A nyelvi fájlok módosítása után teljes Home Assistant-újraindítás és böngészőben kényszerített frissítés (`Ctrl+F5`) javasolt a gyorsítótárazott feliratok frissítéséhez.

### Notes
- A full Home Assistant restart and browser hard refresh (`Ctrl+F5`) are recommended after updating translation files so cached frontend strings refresh.

### `v1.8.9` (2026-12-31)

### `v1.8.8` (2026-12-31)
* **Rugalmas `set_temperature` és `supported_features` kezelés:** a `TARGET_TEMPERATURE` és `TARGET_TEMPERATURE_RANGE` képességek mindig engedélyezettek (így a HA validáció nem dob hibát `heat`/`cool` módban sem), a `target_temp_low` / `target_temp_high` paraméterek pedig bármilyen módban (`off`, `heat`, `cool`, `heat_cool`) a megfelelő oldalra mentődnek, míg a `temperature` paraméter `off`/`heat`/`heat_cool` módban a fűtési, `cool` módban a hűtési célt frissíti.

### `v1.8.7` (2026-12-30)
* **Szellőztetés előtti preset mentése kézi váltáskor is:** a `ventilation` módra történő manuális átváltás megjegyzi az előző presetet (ha még nincs mentve), az összes nyílászáró bezárásakor pedig a visszaállítás után törli a `preset_before_ventilation` értéket, így nem marad beragadt állapot.

### `v1.8.6` (2026-12-30)
* **Szellőztetés előtti preset megőrzése újraindításkor:** a `RestoreEntity` visszaállítás során az `async_added_to_hass()`-ban már a `preset_before_ventilation` attribútumot is visszatölti, így ha szellőztetés közben indul újra a Home Assistant, az ablakok bezárása után továbbra is helyesen áll vissza az előző preset.

### `v1.8.5` (2026-12-30)
#### Javítások:
* **Élő végpont-horgony a grafikonon:** a 5 perces előzmény-cache megőrzése mellett a jobb széli mintát (`_anchorSeriesWithLive`) az aktuális `hass.states` hőmérséklet- és páraértékeihez igazítja, így fűtési ciklus végén nem lóg le a görbe, és élő pont esetén apró végpontjelölőt is kirajzol.
* **Nyitott szellőztetési sáv élő kiterjesztése:** aktív szellőztetésnél a legutolsó intervallum végét rendereléskor a jelenlegi időponthoz (`now`) húzza.
* **Megosztott history-cache és kérés-deduplikáció:** modulszintű `GRAPH_CACHE` (5 perces TTL) és `GRAPH_IN_FLIGHT` deduplikáció került be, valamint `&minimal_response` paraméterrel kéri le az előzményeket, így 8–15 kártyánál is kevesebb a backend/DB terhelés.
* **Stabil SVG ID-k és láthatóság-kezelés:** kikerült a `Math.random()` az SVG definíciókból, a renderelési kulcs finomabban követi az élő horgony és a szellőztetési intervallumok változását, háttérben lévő fülön (`document.hidden`) pedig szünetel a frissítés.

### `v1.8.4`
* **Javítás:** A config flow címkéinek / átláthatóságának javítása.

### `v1.8.3`
* **Javítás:** A config flow javítása az abszolút páratartalom-szenzor mentén.
* **Javítás:** Nyelvi fájl javítások

### `v1.8.2`
* **Újdonság:** Opcionális abszolút páratartalom-szenzor (`absolute_humidity_sensor`) támogatása a `climate.py` entitásban (`extra_state_attributes`, állapotkövetés és értékfrissítés).
* **Újdonság:** A relatív páratartalomtól függetlenül engedélyezhető abszolút páratartalom-grafikon (`show_graph_absolute_humidity`) saját, testreszabható színnel (`graph_absolute_humidity_color`, alapértelmezett `#fdd835`), színválasztóval és HEX-mezővel a vizuális kártyaszerkesztőben.

### `v1.8.1`
* **Újdonság:** Opcionális páratartalom-grafikon (`show_graph_humidity`) a háttérgrafikonon, amely csak akkor rajzolódik ki, ha a termosztáthoz/kártyához tartozik páratartalom-szenzor.
* **Újdonság:** Testreszabható páratartalom-grafikon szín (`graph_humidity_color`, alapértelmezett `#00bcd4`), színválasztóval és HEX-mezővel a vizuális kártyaszerkesztőben.

### `v1.8.0`
* **Újdonság:** Beépített vizuális kártyaszerkesztő (`<room-thermostat-card-editor>`, `getConfigElement()` és `getStubConfig()`) a Dashboard UI-ból történő kényelmes beállításhoz.
* **Újdonság:** `force_row` (`auto` | `true` | `false`) kártyaopció a szenzorok és a hőmérséklet-vezérlők egymás melletti elrendezésének kézi felülbírálásához.
* **Fejlesztés:** Az `auto` reszponzív `@container` küszöbök `260px`-re (egyetlen vezérlő) és `340px`-re (dupla `heat_cool` vezérlő) módosítva, szűkítés-barát `flex` arányokkal és feszesebb nyílgomb-paddinggal.

### `v1.7.4`
* **Újdonság:** Opcionálisan engedélyezhető **`Felfűt` (`boost`)** preset a Config Flow, Options Flow, a `climate.py`, a fordítások (`hu.json`, `en.json`) és a `room-thermostat-card` (`PRESET_META`, `mdi:heat-wave` ikon) támogatásával.

### `v1.7.3`
* **Fejlesztés:** A `páratartalom` sorra kattintva, a páratartalom sensor részletei nyílnak meg rögtön.

### `v1.7.2`
* **Javítás:** A grafikon színe `heat-cool` mód esetén zöld.

### `v1.7.1`
* **Fejlesztés:** A Config Flow és Options Flow `Preset hőmérsékletek` lépése dinamikusan csak azokat a célértékeket kéri be, amelyek a kiválasztott üzemmódokhoz szükségesek (pl. csak `off` + `heat` módban nem kéri be a hűtési célhőfokokat).
* **Javítás:** A `translations/hu.json` fájlban a `presets` lépés kulcsai frissítve `*_low`/`*_high`-ról `*_heat_temp`/`*_cool_temp`-re, valamint a `translations/en.json` `presets` leírása is aktualizálva lett a dinamikusan megjelenő célhőfokokhoz.

### `v1.7.0`
* **Újdonság:** Szobánként választható, opcionális üzemmódok (`enabled_hvac_modes`) a Config Flow és Options Flow alapbeállításai között:
  * A `Ki` (`off`) üzemmód mindig aktív, a `Fűtés` (`heat`), `Hűtés` (`cool`) és `Auto` (`heat_cool`) módok külön-külön ki/be kapcsolhatók.
  * Kötelező legalább 1 opcionális módot kiválasztani az `off` mellett (összesen minimum 2 mód).
  * A `room-thermostat-card` módsorában dinamikusan csak az engedélyezett gombok jelennek meg, így a csak fűtést vezérlő helyiségekben (`off` + `heat`) csak ez a két gomb látszik.
  * Biztonságos visszaállás `off` módra, ha egy korábban aktív üzemmódot utólag kikapcsolnak; okosabb `async_turn_on()` kezelés (`heat_cool` → `heat` → `cool` sorrendben).
* **Újdonság:** Új diagnosztikai attribútum: `enabled_hvac_modes`.
* **Dokumentáció:** Teljes `README.md` frissítve a kártya előnézeti képeivel (`images/card_auto.png`, `images/card_heating.png`, `images/card_ventilation.png`), valamint magyar (`hu.json`) és angol (`en.json`) fordítások aktualizálva.

### `v1.6.2`
* **Újdonság:** 4 választható stílus a visszamenőleges szellőztetés-jelöléshez (`graph_ventilation_style`):
  * `"gradient"` *(alapértelmezett)* – lágy, vízszintesen elmosott szélű (`feGaussianBlur`), fentről lefelé halványuló kék pára.
  * `"bar"` – vékony, lekerekített alsó státuszcsík (timeline) a gombok felett.
  * `"hatched"` – átlátszó, átlós vonalkázás (sraffozás).
  * `"line"` – maga a hőmérséklet-görbe vált kékre a szellőztetés időszakaiban.
* **Javítás:** A `history/period` API hívásból eltávolítva a `minimal_response`/`no_attributes` paraméterek, valamint robusztusabb lett a sorozatkeresés (`findSeries`), így az attribútumok (`preset_mode: 'ventilation'`) megbízhatóan visszatérnek.

### `v1.6.1`
* **Újdonság:** Célhőmérséklet-vonalak a háttérgrafikonon (`show_graph_target: true`): `heat`/`cool` módban egy-egy szaggatott vonal, `heat_cool` (Auto) módban alsó-felső határ és halvány komfortzóna sáv (`off` módban rejtett). A látható hőmérséklet-tartományon kívül eső célhőfok a grafikon alsó/felső szélére rögzül.
* **Újdonság:** Pontosabb grafikon-simítás: a görbe a vödrözés során megőrzi a teljes idősor valódi minimumát és maximumát, így a görbe érintése pontosan illeszkedik a célhőmérséklet-vonalakhoz.
* **Újdonság:** Nyitott ablak / szellőztetés élő vizuális jelzése a kártyán: aktív `triggered_openings` vagy `Szellőztetés` preset esetén szaggatott kék keret (`#4fc3f7`) és ablakikon-badge jelenik meg a fejlécben.
* **Újdonság:** Visszamenőleges szellőztetési sávok a grafikonon (`show_graph_ventilation: true`): egyetlen összevont `history/period` lekéréssel jeleníti meg a múltbeli szellőztetéseket.

### `v1.6.0`
* **Újdonság:** Opcionális, háttérbe simuló SVG hőmérséklet-grafikon (`show_graph: true`) a gombok feletti területen:
  * Sűrített időalapú simítással (max. 40 pont) és lekerekített Bézier-görbével a 0,1 °C-os szenzorzaj kiszűrésére (6–8 órás ablakban is jól követi a rövidebb fűtési ciklusokat).
  * 5 perces cache-eléssel a `history/period` API hívásokra, így régi tableteken és nagyobb rendszereken is minimális az erőforrás-igénye.
  * Visszafogott, halvány kitöltés a görbe alatt, hogy a vonal domináljon.
  * Új YAML opciók: `show_graph`, `graph_hours`, `graph_entity`, `graph_opacity`, `graph_color`.

### `v1.5.8`
* **Újdonság:** Opcionális betűméret- és ikonméret-skálázás a kártyán (`font_scale`, `title_size`, `sensor_size`, `temp_size`, `arrow_size`).
* **v1.5.7:** Bug fix (`config flow` – optional entities can be deleted later)
* **v1.5.6:** Bug fix (`config flow`)
* **v1.5.5:** Bug fix (`const.py`)
* **v1.5.4:** Aktuális állapot megjelenítése a kártyán opcionális (`show_action: false`); `label` renamed → `name` in yaml.
* **v1.5.3:** Páratartalom kerekítése egész számra, FIX: Törölt páratartalom-szenzor „beragadása”
* **v1.5.2:** Card layout fix
* **v1.5.1:** Card lag fixed

### `v1.5.0`
* **Újdonság:** Beépített egyedi Lovelace kártya (`custom:room-thermostat-card`) a `www/room-thermostat-card.js` fájlban, amelyet az integráció automatikusan regisztrál (`__init__.py`).
* **Újdonság:** A kártya követi a Home Assistant aktuális témáját (`backdrop-filter` áttetsző hatással), és `card_mod` nélkül, beépítetten színezi a hátteret és a keretet: fűtésnél narancs, hűtésnél kék tónusú (minden szín felülírható YAML-ből).
* **Újdonság:** Dinamikus preset sor – automatikusan csak az adott termosztát `enabled_presets` listájában szereplő gombokat jeleníti meg.
* **Fejlesztés:** `README.md` kiegészítve a kártya YAML példáival (alap és egyedi színezés) és paramétertáblázatával.

### `v1.4.0`
* **Újdonság:** Szobánként választható, opcionális presetek (`enabled_presets`) a Config Flow és Options Flow alapbeállításai között:
  * A `Normál` preset mindig aktív marad, az `Eco`, `Távol`, `Szellőztetés` és `Éjszaka` módok külön-külön ki/be kapcsolhatók.
  * A varázsló dinamikusan csak az engedélyezett presetek hőmérsékletét kéri be, illetve csak akkor jeleníti meg az ütemezés (`schedule`) és nyílászáró (`openings`) lépéseket, ha az `Éjszaka` / `Szellőztetés` preset engedélyezve van.
  * A `climate.py` csak az engedélyezett preseteket jeleníti meg a termosztát kártyán, és kikapcsolt preset esetén újraindítás/módosítás után biztonságosan `Normál` módra esik vissza.
* **Újdonság:** Új diagnosztikai attribútum: `enabled_presets`.

### `v1.3.0`
* **Újdonság:** Külön esti indulási időpont **munkanap előtti** (`night_start_time_workday`) és **hétvége/szabadnap előtti** (`night_start_time_weekend`) estékre.
* **Újdonság:** Opcionális `next_day_weekend_sensor` (`binary_sensor`) a holnapi nap típusának figyeléséhez (ha nincs megadva, a naptári holnapi nap szombat/vasárnap voltát veszi alapul).
* **Újdonság:** Új diagnosztikai attribútum: `is_tomorrow_weekend_mode`.

### `v1.2.0`
* **Újdonság:** Beépített **éjszakai mód ütemezés** a Config Flow és Options Flow új lépésében (`schedule`):
  * Külön beállítható `night_start_time`, munkanapi `night_end_time_workday` és hétvégi `night_end_time_weekend` időpontok.
  * Opcionális `weekend_sensor` (`binary_sensor`) támogatás ünnepnapokhoz, szabadságokhoz és hétvégékhez (ha nincs megadva, a szombat–vasárnapot használja).
  * Összehangolt működés a `Szellőztetés` móddal: nyitott ablak esetén az ütemező a `preset_before_ventilation` értékét frissíti, így ablakzárás után már a helyes módra tér vissza.
* **Újdonság:** Új diagnosztikai attribútumok: `night_schedule_enabled` és `is_weekend_mode`.

### `v1.1.0`
* **Újdonság:** Szellőztetés előtti preset megjegyzése és automatikus visszaállítása (`last_preset`) – ablakzárás után a termosztát arra a módra áll vissza, amiben a szellőztetés előtt volt (pl. `Eco`, `Távol`, `Éjszaka` vagy `Normál`). Kézi preset váltáskor a mentett érték törlődik.
* **Újdonság:** Új diagnosztikai attribútumok az entitáson:
  * `preset_before_ventilation` – a szellőztetés előtti preset neve.
  * `last_switch_time` – az utolsó fűtés/hűtés kapcsolás pontos időpontja (ISO).
  * `remaining_cycle_lock_seconds` – a `min_cycle_duration` ciklusvédelemből hátralévő másodpercek.
* **Fejlesztés:** Részletesebb `debug` naplózás a nyílászáró-alapú módváltásokhoz.

### `v1.0.4`
* **Fejlesztés:** Teljes magyar (`hu.json`) és angol (`en.json`) feliratozás és súgószövegek (`data_description`) a Config Flow és Options Flow minden lépéséhez.

### `v1.0.3`
* **Javítás:** `const.py`, `config_flow.py` és `climate.py` szinkronizálása és tisztítása (eltávolítva a téves `CONF_CHEAP_POWER_SENSOR` import).

### `v1.0.2`
* **Javítás:** `"config_flow": true` hozzáadva a `manifest.json`-höz, így a Home Assistant már UI-alapú integrációként kezeli a YAML helyett.

### `v1.0.0`
* **Első kiadás:** HACS-kompatibilis `room_thermostat` integráció `OFF`, `Fűtés`, `Hűtés` és `Auto` módokkal, `switch`/`input_boolean` vezérléssel, opcionális páratartalom-mérővel, presetekkel és egyedi késleltetésű nyílászáró-figyeléssel.
