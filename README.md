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
* **Rugalmas kapcsolókezelés:** Szobánként külön `switch` vagy `input_boolean` entitást kapcsol `on` / `off` állapotba fűtéshez és hűtéshez.
* **Szenzorok:** Kötelező hőmérséklet-szenzor, opcionális relatív páratartalom-szenzor (egész számra kerekítve jelenik meg a termosztát kártyán) és opcionális abszolút páratartalom-szenzor.
* **Finomhangolható hiszterézis és kompresszorvédelem:** `cold_tolerance` és `hot_tolerance` **0.1 °C-os** lépésekben, valamint `min_cycle_duration` (másodperc) közvetlenül a Config Flow-ból.
* **Szobánként választható presetek (magyar és angol fordítással):**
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
* **Nyílászáró-figyelés ablakonként / ajtónként (ha a `Szellőztetés` preset engedélyezve van):**
  * Egy vagy több `binary_sensor` megadása **külön nyitási** (hány perc után váltson `Szellőztetés` módra) és **zárási** (hány perc után álljon vissza) késleltetéssel.
  * Megjegyzi a szellőztetés előtti presetet (`last_preset`), és ablakzárás után arra áll vissza (az éjszakai ütemezéssel is összhangban).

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

---

## Működési logika

| Üzemmód / Esemény | Viselkedés |
| :--- | :--- |
| **`heat` (Fűtés)** | Bekapcsolja a `heater` entitást, ha `hőmérséklet <= cél_low - cold_tolerance`. Kikapcsolja, ha `hőmérséklet >= cél_low + hot_tolerance`. |
| **`cool` (Hűtés)** | Bekapcsolja a `cooler` entitást, ha `hőmérséklet >= cél_high + hot_tolerance`. Kikapcsolja, ha `hőmérséklet <= cél_high - cold_tolerance`. |
| **`heat_cool` (Auto)** | Mindkét határértéket figyeli; ha az egyik kapcsoló bekapcsol, biztosítja, hogy a másik ki legyen kapcsolva. |
| **`Normál` preset** | Az UI-on módosított célhőfokokat elmenti, és újraindítás után is visszaállítja. |
| **Egyéb presetek** | Aktiváláskor mindig a Config/Options Flow-ban megadott fix értékeket veszik fel. |
| **Éjszakai ütemezés (este)** | A *holnapi* nap típusa alapján `night_start_time_workday` vagy `night_start_time_weekend` időpontban `Normál` → `Éjszaka` (`off` módban is). |
| **Éjszakai ütemezés (reggel)** | A *mai* nap típusa alapján `night_end_time_workday` vagy `night_end_time_weekend` időpontban `Éjszaka` → `Normál` (`off` módban is). |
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