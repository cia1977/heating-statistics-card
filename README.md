# Fűtési statisztika

Két zónás, helyi Home Assistant műszerfal-kártya, a V17 funkcióival.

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

Az első kiadás javasolt verziószáma: v16.0.0.

A rövid, tíz percnél rövidebb, azonos állapotokkal határolt fűtési adathiányokat a kártya becsléssel pótolja és jelöli. A fűtési igény eltérhet a gázégő tényleges üzemidejétől.

## V17 – újdonságok

- Kattintható havi fűtési naptár, napi kazánigénnyel és becslésjelöléssel.
- Hasonló időjárású napok összevetése az előző 30 napból, azonos napszakban, kültérben ±1 °C, a két zóna mért és célhőfokában ±0,5 °C eltéréssel. A hőmérsékleti átlagokhoz legalább 95% adatelérhetőség szükséges. A mutató fűtési igényidőt, nem gázfogyasztást mér.
