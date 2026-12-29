# Fűtési statisztika

**v20.2.0 · Casa Glass**

Casa Glass üvegkártyák és arany időszakválasztó. A grafikonok színei és a fűtési számítások változatlanok.

HACS-frissítés után töltsd újra a műszerfalat. A meglévő YAML használható.

Két zónás, helyi Home Assistant műszerfal-kártya, a V18 funkcióival. Magyar és angol nyelven.

## Telepítés HACS segítségével

A GitHub-tároló neve legyen `heating-statistics-card`. A három fájl kerüljön a nyilvános tároló gyökérmappájába. A GitHub-tároló leírását és témáit is add meg (például: home-assistant, lovelace, heating).

1. Home Assistant → HACS → ⋮ → Egyéni tárolók.
2. Add meg a GitHub-tároló URL-jét, kategória: Dashboard (Műszerfal).
3. Telepítsd a Fűtési statisztika kártyát.
4. Ellenőrizd a HACS által létrehozott műszerfal-erőforrást. A korábbi kézi erőforrást a váltás után eltávolíthatod.
5. A meglévő kártya típusát egyszer módosítsd a következőre, az entitásokat a saját beállításaid szerint megadva.

```yaml
type: custom:heating-statistics-card
foldszint: climate.foldszint
emelet: climate.emelet
kulter: weather.otthon
```

Opcionális: `foldszint_jel` és `emelet_jel` külön fűtési igényjelhez.

## Frissítés

A későbbi verziókhoz frissítsd ugyanazt a JavaScript fájlt a tárolóban, és készíts új GitHub-kiadást. A HACS frissíti a telepített fájlt. A kártyatípus marad `custom:heating-statistics-card`.

A rövid, tíz percnél rövidebb, azonos állapotokkal határolt fűtési adathiányokat a kártya becsléssel pótolja és jelöli. A fűtési igény eltérhet a gázégő tényleges üzemidejétől.

## V17 – újdonságok

- Kattintható havi fűtési naptár, napi kazánigénnyel és becslésjelöléssel.
- Hasonló időjárású napok összevetése az előző 30 napból, azonos napszakban, kültérben ±1 °C, a két zóna mért és célhőfokában ±0,5 °C eltéréssel. A hőmérsékleti átlagokhoz legalább 95% adatelérhetőség szükséges. A mutató fűtési igényidőt, nem gázfogyasztást mér.


## V18 – nyelvválasztás / Language selection

A kártya automatikusan követi a Home Assistant felületének nyelvét: magyar nyelvnél magyar, más nyelveknél angol. A nyelv felülbírálható az opcionális `language: hu` vagy `language: en` beállítással. A meglévő YAML és entitások változatlanul működnek.

## Heating Statistics Card — English

A two-zone Home Assistant dashboard card showing temperature history, heat demand, comfort, residual heating, a daily heating calendar and comparisons in similar weather.

### Installation

1. In HACS / Marketplace, add `https://github.com/cia1977/heating-statistics-card` as a custom Dashboard repository.
2. Install the card and reload your browser.
3. Add the card to a panel dashboard, using your own entity IDs:

```yaml
type: custom:heating-statistics-card
foldszint: climate.ground_floor
emelet: climate.upper_floor
kulter: weather.home
language: en
```

The keys remain unchanged for backward compatibility. Optional `foldszint_jel` and `emelet_jel` can specify separate binary heat-demand entities. Omit `language` to follow the HA interface language automatically. English uses decimal points, localized dates and English duration units.

Heat demand is not actual burner runtime or measured energy consumption. Short gaps under ten minutes bounded by identical heating states are estimated and marked.

## V19 – Intelligens fűtéselemzés / Intelligent heating analysis

Új, kétnyelvű elemzőpanel a kiválasztott naphoz: túl hideg/meleg időszakok, továbbmelegedés, rövid termosztátigények és a zónák lehűlésének összevetése. Minimum 4 óra és 90% adatelérhetőség szükséges az ajánlásokhoz; az egyes mutatók további minimum mintaszámot igényelnek. A küszöbök tájékoztató jellegűek, nem gyártói előírások. A becsült fűtési igényeket az elemzés nem használja. A kártya nem módosítja a termosztátokat.

New bilingual advisory panel for the selected day: cold/warm periods, residual heating, short thermostat heat requests and comparative zone cooling. Recommendations require at least 4 hours and 90% data coverage, with additional sample requirements per indicator. Thresholds are illustrative heuristics, not manufacturer specifications. Estimated heat demand is excluded from analysis. No thermostat settings are changed. No YAML changes are required.
