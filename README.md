# Room Thermostat for Home Assistant

Egyszerű, letisztult, teljes egészében a **Home Assistant UI-ból (Config Flow + Options Flow)** konfigurálható fűtés/hűtés termosztát integráció, amely kifejezetten `switch` vagy `input_boolean` alapú vezérléshez készült (például split klímák hőmérséklet-trükkel történő kapcsolgatásához, vagy csak fűtést igénylő helyiségekhez), **saját, beépített Lovelace kártyával**.

![Room Thermostat Card – Auto mód](images/card_auto.png)

---

## Főbb funkciók

* **Szobánként választható üzemmódok:** `Ki` (`off`) mindig aktív, mellé opcionálisan választható a `Fűtés` (`heat`), `Hűtés` (`cool`) és `Auto` (`heat_cool`) – **legalább 1 opcionális mód kötelező** (összesen minimum 2 mód). Így csak fűtéses helyiségekhez (pl. `off` + `heat`) is ideális.
* **Beépített egyedi Lovelace kártya (`custom:room-thermostat-card`):**
  * Automatikusan regisztrálódik (nem kell kézzel az erőforrásokhoz adni).
  * **Vizuális kártyaszerkesztő (`getConfigElement()` + `getStubConfig()`):** a főbb beállítások (entitás, név, ikon, `force_row`, téma, olcsó energia jelzés, méretezés, grafikon-opciók, overlay entitás, páratartalom-grafikon színválasztók, színek) közvetlenül a Dashboard UI-ban is szerkeszthetők, a YAML nézet szinkronban marad.
  * Követi a Home Assistant aktuális témáját (`backdrop-filter` áttetsző hatással, luminancia-alapú témafelismeréssel, külön világos/sötét kiemeléssel).
  * Dinamikusan csak az engedélyezett üzemmód-gombokat és preseteket jeleníti meg, egyedi feliratokkal (`mode_labels`, `preset_labels`).
  * **`card_mod` nélkül, beépítetten színezi** a kártya hátterét és keretét fűtésnél (narancs) és hűtésnél (kék) – opcionálisan felülírható színekkel.
  * **Független „olcsó energia” külső jelzés (`cheap_energy_entity`, `cheap_energy_color`, `cheap_energy_style`):** a `hvac_mode` és `hvac_action` állapottól függetlenül külső ragyogással (`glow`), kerettel (`border`) vagy mindkettővel (`both`) jelzi az olcsó áramú időszakot.
  * **Skálázható tipográfia és vezérlők:** globális `font_scale`, valamint külön `title_size`, `sensor_size`, `temp_size` és `arrow_size` beállítási lehetőség.
  * **Adaptív és kényszeríthető sor-elrendezés (`force_row`):** egyetlen hőmérséklet-vezérlőnél (`heat` / `cool` / single-setpoint `auto`) már `260px` konténerszélességtől egymás mellé teszi a szenzorokat és a vezérlőket (dupla `heat_cool` / dual-setpoint `auto` vezérlőnél `340px`-től), és igény szerint `true`/`false` értékkel kézzel is felülbírálható.
  * **Opcionális háttérbe simuló hőmérséklet-grafikon:**
    * Simított, lekerekített SVG görbe a gombok feletti terület mögött (`show_graph: true`), 5 perces cache-eléssel és kíméletes kliensoldali rajzolással (a valódi minimum/maximum értékek megőrzésével).
    * **Közös skálás overlay grafikon (`graph_overlay_entity`, `graph_overlay_color`):** tetszőleges numerikus entitás megjelenítése szaggatott vonallal a hőmérséklet-görbe skáláján, élő pont horgonyzással.
    * **Opcionális relatív páratartalom-grafikon (`show_graph_humidity: true`):** csak akkor jelenik meg, ha az adott termosztáthoz van páratartalom-szenzor (`humidity_sensor` vagy `%`/páratartalom extra szenzor); saját, testreszabható színnel (`graph_humidity_color`, alapértelmezett `#00bcd4`).
    * **Opcionális abszolút páratartalom-grafikon (`show_graph_absolute_humidity: true`):** a relatív páratartalomtól függetlenül engedélyezhető, csak akkor jelenik meg, ha van abszolút páratartalom-szenzor (`absolute_humidity_sensor` vagy `g/m³` extra szenzor); saját, testreszabható színnel (`graph_absolute_humidity_color`, alapértelmezett `#fdd835`).
    * **Célhőmérséklet-vonalak (`show_graph_target: true`):** szaggatott jelölés single-setpoint módban, valamint alsó-felső határ és komfortzóna dual-setpoint módban (`off` módban rejtett).
    * **Visszamenőleges szellőztetési jelölés (`show_graph_ventilation: true`):** egyetlen összevont előzmény-lekéréssel mutatja a múltbeli szellőztetéseket, **4 választható vizuális stílussal** (`graph_ventilation_style`: `gradient`, `bar`, `hatched`, `line`).
  * **Nyitott ablak / szellőztetés élő jelzése:** aktív nyílászáró-érzékelés (`triggered_openings`) vagy `Szellőztetés` preset esetén szaggatott kék keret és fejléc ablakikon-badge.
* **Dinamikus célhőfok-kezelés:**
  * **Dual-setpoint (`heat_cool` vagy `target_temp_low` / `target_temp_high` attribútummal rendelkező `auto`)** módban két célhőmérsékletet (fűtési és hűtési határ) kezel.
  * **Single-setpoint (`heat`, `cool`, illetve dual-setpoint attribútum nélküli `auto`)** módban egyetlen célhőmérsékletet jelenít meg (hiányzó `temperature` esetén `current_temperature` / `22` fallbackkel).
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
* **Automatizmus-barát Éjszakai preset gomb (`button.set_night_preset`):**
  * Ha a `night` preset engedélyezve van, az eszközhöz létrejön a **Set Night Preset** gomb entitás (`button.py`), amely a kézi preset-állítással szemben automatizmusokból is biztonságosan kérheti az `Éjszaka` módot.
  * Ha a termosztát **nem** `ventilation` módban van (pl. `none`, `away`, `eco`, `boost`), azonnal `night` presetre vált.
  * Ha **szellőztetés (`ventilation`)** módban van, nem szakítja meg a szellőztetést, hanem a `preset_before_ventilation` értékét `night`-ra állítja, így az ablak becsukásakor automatikusan `night` presetre tér vissza.
* **Nyílászáró-figyelés ablakonként / ajtónként (ha a `Szellőztetés` preset engedélyezve van):**
  * Egy vagy több `binary_sensor` megadása **külön nyitási** és **zárási** késleltetéssel (hány perc után váltson `Szellőztetés` módra, az ablak(ok) bezárása után hány perccel álljon vissza).
  * Megjegyzi a szellőztetés előtti presetet (`preset_before_ventilation`), és ablakzárás után arra áll vissza (az éjszakai ütemezéssel és a `Set Night Preset` gombbal is összhangban).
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

### Alap példa — Room Thermostat entitással (extra szenzorokkal)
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

### Külső / nem `room-thermostat` `climate` példa (csak fűtésre képes, `auto` móddal és olcsó energia jelzéssel)
Ha a kártyára nem egy saját `room-thermostat` példány kerül, hanem egy külső `climate.*` entitás (például padlófűtés-vezérlő, amely `auto` üzemmódot is kínál, de valójában egyetlen célhőmérsékletű fűtés-only eszköz):

```yaml
type: custom:room-thermostat-card
entity: climate.padlofutes_3
icon: mdi:radiator
show_action: false
font_scale: 1.1
temp_size: 2rem
arrow_size: 34px
graph_entity: sensor.benti_homerok_minimuma
show_graph: true
graph_hours: 8
graph_opacity: 0.28
graph_color: "#90a4ae" # opcionális: fix szín, hogy auto/készenlét módban se váltson zöldre
show_graph_target: true
show_graph_ventilation: false
graph_ventilation_style: gradient
mode_labels:
  auto: Készenlét
graph_overlay_entity: sensor.padlofutes_effektiv_celhomerseklet_2
graph_overlay_color: "#ff7043"
cheap_energy_entity: binary_sensor.olcso_aram
cheap_energy_color: "#2e7d32"
cheap_energy_style: glow
sensors:
  - entity: sensor.leghidegebb_helyseg
    name: Leghidegebb
  - entity: sensor.udvar_homerseklete
    name: Kint
  - entity: sensor.haz_iot_thermostat_tulfutesi_cel
    name: Túlfűtés
  - entity: sensor.padlofutes_effektiv_celhomerseklet_2
    name: Cél
  - entity: sensor.padlofutes_sum_today
    name: Ma
show_humidity: false
show_graph_humidity: false
show_graph_absolute_humidity: false
graph_humidity_color: "#ffbcff"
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
preset_labels:
  none: "Normál"
graph_overlay_entity: sensor.padlofutes_effektiv_celhomerseklet_2
graph_overlay_color: "#ff7043"
cheap_energy_entity: binary_sensor.olcso_aram
cheap_energy_color: "#2e7d32"
cheap_energy_style: glow # glow | border | both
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
| `force_row` | Nem | `"auto"` | A szenzorok és a hőmérséklet-vezérlők elrendezése: `"auto"` (egyetlen vezérlőnél `260px`-től, dupla vezérlőnél `340px`-től egymás mellett), `true` (mindig egymás mellett), `false` (mindig egymás alatt). |
| `title_size` | Nem | `calc(1.25rem * font_scale)` | A fejléc (név) betűmérete, ha a `font_scale`-től függetlenül szeretnéd állítani. |
| `sensor_size` | Nem | `calc(0.92rem * font_scale)` | A szenzor sorok (`Aktuális`, `Jelenleg`, extra szenzorok, `Pára`) betűmérete. |
| `temp_size` | Nem | `calc(1.6rem * font_scale)` | A beállított célhőmérséklet-értékek betűmérete. |
| `arrow_size` | Nem | `calc(26px * font_scale)` | A felfelé / lefelé hőmérséklet-állító nyilak ikonmérete. |
| `mode_labels` | Nem | `{}` | Egyedi üzemmód-feliratok mapje (pl. `auto: "Készenlét"`). |
| `preset_labels` | Nem | `{}` | Egyedi preset-feliratok mapje. |
| `cheap_energy_entity` | Nem | `""` | `binary_sensor.*` vagy `input_boolean.*` entitás az olcsó áramú időszak jelzéséhez (`on` / `true` / `1`). |
| `cheap_energy_color` | Nem | `"#2e7d32"` | Az olcsó energia jelzés színe (HEX vagy CSS szín). |
| `cheap_energy_style` | Nem | `"glow"` | Megjelenítési mód: `"glow"` (külső ragyogás), `"border"` (külső `outline` keret) vagy `"both"`. |
| `show_graph` | Nem | `false` | Háttérbe simuló, simított hőmérséklet-grafikon megjelenítése a gombok feletti területen. |
| `show_graph_target` | Nem | `false` | Célhőmérséklet szaggatott vonalainak megjelenítése a grafikonon (`off` módban rejtett; ha kívül esik a tartományon, a szélére rögzül). |
| `setpoint_history` | Nem | `"line"` | Célérték-megjelenítés módja: `"off"`, `"line"` (aktuális szaggatott vonal), `"history"` (historikus sorozat) vagy `"both"` (historikus + aktuális). |
| `setpoint_step` | Nem | `true` | Lépcsős (`stepAfter`) illesztés a historikus célérték-sorozathoz, ablakhatár-előtti carry-forward kitöltéssel. |
| `show_abs_humidity_inline` | Nem | `"auto"` | Abszolút páratartalom kiírása a `Pára:` sorban (`"auto"` = ha elfér, `true`, `false`). |
| `abs_humidity_muted` | Nem | `false` | Ha `true`, az inline abszolút páratartalom halványított (`secondary-text-color`) stílust kap; alapból ugyanazzal a színnel jelenik meg, mint a relatív érték. |
| `show_graph_ventilation` | Nem | `false` | Visszamenőleges szellőztetési időszakok jelölése a grafikonon. |
| `show_graph_humidity` | Nem | `false` | Opcionális relatív páratartalom-grafikon a háttérben (csak ha van páratartalom-szenzor a termosztáthoz/kártyához). |
| `graph_humidity_color` | Nem | `"#00bcd4"` | A relatív páratartalom-grafikon vonal- és kitöltésszíne (HEX vagy CSS szín). |
| `show_graph_absolute_humidity` | Nem | `false` | Opcionális abszolút páratartalom-grafikon a háttérben (a relatív párától függetlenül, csak ha van `g/m³` / abszolút pára szenzor). |
| `graph_absolute_humidity_color` | Nem | `"#fdd835"` | Az abszolút páratartalom-grafikon vonal- és kitöltésszíne (HEX vagy CSS szín). |
| `graph_ventilation_style` | Nem | `"gradient"` | A szellőztetés-jelölés stílusa: `"gradient"` (lágy szélű, fentről halványuló kék pára), `"bar"` (vékony alsó státuszcsík), `"hatched"` (átlós vonalkázás), `"line"` (a görbe színe vált kékre). |
| `graph_hours` | Nem | `12` | Hány óra előzményét rajzolja ki a grafikon (6–8 órás ablakban is részletes). |
| `graph_entity` | Nem | `entity` | Opcionális külön `sensor.*` entitás a grafikonhoz (ajánlott, ha a `climate.*` helyett közvetlenül a szoba hőmérőjét adnád meg). |
| `graph_opacity` | Nem | `0.35` | A grafikon vonalának átlátszósága (0.0 – 1.0); a vonal alatti kitöltés ennek finom, halvány aránya (~25%). |
| `graph_color` | Nem | *automatikus* | Egyedi vonal- és kitöltésszín (pl. `"#ff9800"`). Üresen hagyva az állapot/mód szerint színez (fűtés: narancs, hűtés: kék, `heat_cool`/`auto`: zsályazöld, egyéb: téma szövegszín). |
| `graph_overlay_entity` | Nem | `""` | Tetszőleges numerikus entitás, amely szaggatott vonallal jelenik meg a grafikon közös skáláján (élő pont horgonyzással). |
| `graph_overlay_color` | Nem | `"#ab47bc"` | Az overlay vonal színe (HEX vagy CSS szín). |
| `sensors` | Nem | `[]` | Extra infósorok listája (`name` vagy `label`, `entity`, opcionális `unit_precision` és `format`). |
| `heating_bg` | Nem | `rgba(235, 141, 26, 0.3)` | Háttérszín aktív fűtés közben (sötét témában). |
| `heating_border` | Nem | `2px solid #eb8d1a` | Keret aktív fűtés közben. |
| `cooling_bg` | Nem | `rgba(33, 150, 243, 0.3)` | Háttérszín aktív hűtés közben (sötét témában). |
| `cooling_border` | Nem | `2px solid #2196F3` | Keret aktív hűtés közben. |
| `idle_border` | Nem | `1px solid var(--divider-color, rgba(255, 255, 255, 0.12))` | Keret készenléti / kikapcsolt állapotban. |
| `show_graph_hvac_action` | Nem | `false` | Visszamenőleges fűtés/hűtés kimenet-aktivitás jelzése vékony alsó sávban a grafikonon. |
| `graph_heating_color` | Nem | `"#ff7043"` | A fűtési aktivitás-sáv színe a grafikon alján (HEX vagy CSS szín). |
| `graph_cooling_color` | Nem | `"#2196f3"` | A hűtési aktivitás-sáv színe a grafikon alján (HEX vagy CSS szín). |
| `theme` | Nem | `"auto"` | Témafelismerés módja: `"auto"` (DOM-luminancia alapú), `"light"` vagy `"dark"`. |
| `light_heating_bg` | Nem | *krém/narancs réteg* | Háttér aktív fűtés közben világos témában. |
| `light_cooling_bg` | Nem | *világoskék réteg* | Háttér aktív hűtés közben világos témában. |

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
| **Éjszakai preset gomb (`button.set_night_preset`)** | Szellőztetésen kívül azonnal `Éjszaka` módra vált; szellőztetés közben a `preset_before_ventilation` értékét `Éjszaka`-ra írja át, így ablakzáráskor arra tér vissza. |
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

### `v2.0.9` (2027-01-02)
* **Módosítva:** Az inline abszolút páratartalom alapértelmezettként a relatív értékével azonos színben jelenik meg; a halványítás külön `abs_humidity_muted` (alapértelmezett: `false`) opcióval kapcsolható be.

### `v2.0.8` (2027-01-02)
* **Hozzáadva:** Historikus és lépcsős (`step`) célérték-megjelenítés a grafikonon (`setpoint_history`: `off` | `line` | `history` | `both`, `setpoint_step`), carry-forward ablakhatár-kitöltéssel és dual-setpoint (`target_temp_low` / `target_temp_high`) támogatással.
* **Hozzáadva:** Inline abszolút páratartalom megjelenítés a `Pára:` sorban (`show_abs_humidity_inline`: `auto` | `true` | `false`, pl. `53% 10,9g/m³`), ha van abszolút páratartalom-szenzor és a kártya mérete engedi.
* **Módosítva:** A vizuális kártyaszerkesztő (`RoomThermostatCardEditor`) és a kártya opciók táblázata frissítve az új beállításokkal.

### `v2.0.7` (2027-01-02)
* **Javítás:** `room-thermostat-card` HVAC-aktivitási és szellőztetési sávok lezárása, valamint a `GRAPH_CACHE` érvénytelenítése élő `hvac_action` / szellőztetés váltáskor; akadásmentesebb, fókuszvesztés-mentes `RoomThermostatCardEditor` (draft-állapot és debounce-olt `config-changed`).

### `v2.0.6` (2027-01-01)
* **Fejlesztés:** Kártya UI config-ja újragondolva

### `v2.0.5` (2027-01-01)
* **Hozzáadva:** Automatizmusokhoz, script-ekhez szánt `Set Night Preset` gomb entitás (`button.py`, `button.set_night_preset`), amely a `night` preset engedélyezésekor jön létre: szellőztetésen kívül azonnal `night` módra vált, szellőztetés alatt pedig a `preset_before_ventilation` értékét `night`-ra állítja, ezáltal a nyílászáró(k) becsukása után a termosztát már nem az eredeti preset-re vált vissza, hanem az Éjszakai módra.

### `v2.0.4` (2027-01-01)
* **Módosítva:** Runtime entitás-regisztráció (`room_thermostat_entities`) a `climate` és `button` entitások összekötéséhez; javasolt a `Platform.BUTTON` felvétele az `__init__.py` platformjai közé.

### `v2.0.3-4` (2027-01-01)
* **Bug-fix:** Night preset automatikus váltásának hibajavítása (`call_soon_threadsafe` event-loop-biztos ütemezés az `async_track_time_change` és `async_call_later` callbackekben, debug naplózás és catch-up ellenőrzés).

### `v2.0.2` (2027-01-01)
* **Hozzáadva:** Független „olcsó energia” külső jelzés (`cheap_energy_entity`, `cheap_energy_color`, `cheap_energy_style`: `glow` | `border` | `both`), amely a `hvac_mode` és `hvac_action` állapottól függetlenül jeleníti meg az aktív olcsó áramú időszakot.
* **Módosítva:** A külső ragyogás/keret megőrzése érdekében a `ha-card` `overflow: visible`-re váltott, a grafikon/fejléc vágása a `.top-area` konténerbe került; a vizuális kártyaszerkesztő (`RoomThermostatCardEditor`) bővült az olcsó energia beállításaival.

### `v2.0.1` (2027-01-01)
* **Javítva:** A `hasDualSetpointTargets()` / `isValidTempAttr()` szigorúbb ellenőrzése (`null`, üres string, `unavailable`, `unknown`, `none` kiszűrése), hogy a `null` dual-setpoint attribútumokat küldő `auto` termosztátok ne jelenítsenek meg két üres szabályzót.

### `v2.0.0` (2027-01-01)
* **Hozzáadva:** Közös skálás overlay grafikon (`graph_overlay_entity`, `graph_overlay_color`), `auto` mód alapértelmezett támogatása, egyedi `mode_labels` / `preset_labels` feliratok, vizuális szerkesztő bővítés és dual-setpoint képesség-felismerés.
* **Módosítva:** Single- vs. dual-setpoint nézet és vezérlés `auto` módban, hőmérséklet-állítás fallback (`current_temperature` / `22`), előzmény-cache/élő horgonyzás és `_computeRenderKey()` kiegészítése.

### `v1.9.9` (2026-12-31)
* **Javítva:** Szellőztetés visszamenőleges jelzése a grafikonon.

### `v1.9.8` (2026-12-31)
* **Hozzáadva:** Visszamenőleges fűtés/hűtés kimenet-aktivitás sáv (`show_graph_hvac_action`) a grafikon alján, élő horgonyzással és azonos `history/period` lekérésben feldolgozott `hvac_action` intervallumokkal.
* **Hozzáadva:** Testreszabható `graph_heating_color` (`#ff7043`) és `graph_cooling_color` (`#2196f3`) opciók, színválasztóval és HEX-mezővel a vizuális kártyaszerkesztőben.

### `v1.9.7` (2026-12-31)
* **Hozzáadva:** Témafelismerés átvétele a `climate-list-card` mintájára (`MutationObserver`, `matchMedia`, `requestAnimationFrame`-re ütemezett `_syncThemeState()`).
* **Hozzáadva:** Luminancia-alapú témadetektálás (`_detectDisplayedDarkTheme()`) `hass.themes.darkMode` és `prefers-color-scheme` fallback mellett.
* **Hozzáadva:** Világos témás kétrétegű fűtés/hűtés kiemelés (`DEFAULT_LIGHT_HEATING_BG`, `DEFAULT_LIGHT_COOLING_BG`), témaváltás-érzékeny renderelés (`data-theme`, `_computeRenderKey()`) és `theme` / `light_heating_bg` / `light_cooling_bg` beállítások a kártyaszerkesztőben.

### `v1.9.5` (2026-12-31)
* **Hozzáadva:** `icons.json` fájl a `room_thermostat` preset-állapotaihoz (`mdi:window-open-variant`, `mdi:weather-night`, `mdi:thermostat`, `mdi:leaf`, `mdi:account-arrow-right`, `mdi:fire`).
* **Javítva:** `RoomThermostatEntity` (`climate.py`) átállt `_attr_has_entity_name = True` és `self._attr_name = None` beállításra, megszüntetve a Home Assistant *Javítások* figyelmeztetését.
* **Hozzáadva:** Éjszakai ütemezés felülbíráló kapcsolók (`Auto Night Start` és `Auto Night End`) a `night` preset engedélyezésekor.

### `v1.9.4` (2026-12-31)
* **Javítva:** `_attr_translation_key = "room_thermostat"` a `climate.py`-ban és `auto_night_start` / `auto_night_end` fordítási kulcsok egységesítése a `hu.json` és `en.json` fájlokban.
* **Megjegyzés:** A nyelvi fájlok módosítása után teljes Home Assistant-újraindítás és `Ctrl+F5` javasolt.

### `v1.8.9` (2026-12-31)
* **Hozzáadva:** Éjszakai ütemezés felülbíráló kapcsolók (`Auto Night Start` és `Auto Night End`).
* **Javítva:** Apróbb lokalizációs és névfeloldási finomítások a `climate` és `switch` entitások körül.

### `v1.8.8` (2026-12-31)
* **Módosítva:** Rugalmas `set_temperature` és `supported_features` kezelés (`TARGET_TEMPERATURE` és `TARGET_TEMPERATURE_RANGE` mindig engedélyezve; `target_temp_low` / `target_temp_high` bármilyen módban mentődik).

### `v1.8.7` (2026-12-30)
* **Módosítva:** Szellőztetés előtti preset mentése kézi váltáskor is, és `preset_before_ventilation` törlése az összes nyílászáró bezárásakor.

### `v1.8.6` (2026-12-30)
* **Módosítva:** Szellőztetés előtti preset megőrzése újraindításkor (`RestoreEntity` / `async_added_to_hass()`).

### `v1.8.5` (2026-12-30)
* **Javítva:** Élő végpont-horgony a grafikonon (`_anchorSeriesWithLive`), nyitott szellőztetési sáv élő kiterjesztése, megosztott `GRAPH_CACHE` (5 perces TTL) és `GRAPH_IN_FLIGHT` deduplikáció `&minimal_response` paraméterrel, stabil SVG ID-k és háttérfül-szüneteltetés.

### `v1.8.4`
* **Javítva:** Config flow címkék és átláthatóság.

### `v1.8.3`
* **Javítva:** Config flow az abszolút páratartalom-szenzor mentén és nyelvi fájlok.

### `v1.8.2`
* **Hozzáadva:** Opcionális abszolút páratartalom-szenzor (`absolute_humidity_sensor`) és `show_graph_absolute_humidity` / `graph_absolute_humidity_color`.

### `v1.8.1`
* **Hozzáadva:** Opcionális páratartalom-grafikon (`show_graph_humidity`, `graph_humidity_color`).

### `v1.8.0`
* **Hozzáadva:** Beépített vizuális kártyaszerkesztő (`<room-thermostat-card-editor>`) és `force_row` (`auto` | `true` | `false`), frissített `@container` küszöbökkel (`260px` / `340px`).

### `v1.7.4`
* **Hozzáadva:** Opcionális `Felfűt` (`boost`) preset.

### `v1.7.3`
* **Módosítva:** A `Pára` sorra kattintva a páratartalom-szenzor részletei nyílnak meg.

### `v1.7.2`
* **Javítva:** Grafikon színe `heat_cool` módban.

### `v1.7.1`
* **Módosítva:** Dinamikus preset hőmérséklet-bekérés a Config/Options Flow-ban és fordítási kulcsok frissítése.

### `v1.7.0`
* **Hozzáadva:** Szobánként választható üzemmódok (`enabled_hvac_modes`), `enabled_hvac_modes` attribútum és frissített dokumentáció.

### `v1.6.2`
* **Hozzáadva:** 4 stílus a szellőztetés-jelöléshez (`graph_ventilation_style`).
* **Javítva:** `history/period` sorozatkeresés (`findSeries`).

### `v1.6.1`
* **Hozzáadva:** Célhőmérséklet-vonalak (`show_graph_target`), szélsőérték-megőrző simítás, élő nyílászáró-jelzés és visszamenőleges szellőztetési sávok.

### `v1.6.0`
* **Hozzáadva:** Opcionális háttér-grafikon (`show_graph`, `graph_hours`, `graph_entity`, `graph_opacity`, `graph_color`).

### `v1.5.8`
* **Hozzáadva:** Betű- és ikonméret-skálázás (`font_scale`, `title_size`, `sensor_size`, `temp_size`, `arrow_size`).

### `v1.5.1` – `v1.5.7`
* **Javítva:** `config_flow.py` és `const.py` hibajavítások, `show_action: false`, `label` → `name` átnevezés, páratartalom-kerekítés és kártya-lag javítások.

### `v1.5.0`
* **Hozzáadva:** Beépített `custom:room-thermostat-card`, témakövető színezés és dinamikus preset sor.

### `v1.4.0`
* **Hozzáadva:** Szobánként választható presetek (`enabled_presets`) és `enabled_presets` attribútum.

### `v1.3.0`
* **Hozzáadva:** Külön munkanapi/hétvégi esti indulási időpontok és `next_day_weekend_sensor`.

### `v1.2.0`
* **Hozzáadva:** Éjszakai mód ütemezés (`schedule`) és `weekend_sensor`.

### `v1.1.0`
* **Hozzáadva:** Szellőztetés előtti preset mentése/visszaállítása és diagnosztikai attribútumok (`preset_before_ventilation`, `last_switch_time`, `remaining_cycle_lock_seconds`).

### `v1.0.4`
* **Módosítva:** Teljes magyar (`hu.json`) és angol (`en.json`) feliratozás és súgószövegek.

### `v1.0.3`
* **Javítva:** `const.py`, `config_flow.py` és `climate.py` szinkronizálása.

### `v1.0.2`
* **Javítva:** `"config_flow": true` a `manifest.json`-ban.

### `v1.0.0`
* **Első kiadás:** HACS-kompatibilis `room_thermostat` integráció.