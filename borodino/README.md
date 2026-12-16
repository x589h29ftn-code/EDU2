# Borodino, 1812 — openingsscène in realtime 3D

Een losstaand project, los van het Sneek-spel in de map erboven. Het is een
filmische openingsscène van zo'n anderhalve minuut over de slag bij Borodino,
zoals Pierre Bezoechov die in *Oorlog en vrede* van Lev Tolstoj meemaakt: de
nevel boven de Kolotsja bij zonsopgang, Pierre op de heuvel bij Gorki, een
colonne op weg naar de batterij, de Rajevski-schans in de kruitdamp en tot
slot een kraanshot boven het slagveld.

De scène is geïnspireerd op de openingsscène uit de BBC-serie (2016), maar
neemt daar niets uit over: geen beelden, geen acteurs of gezichten en geen
muziek. Alles is opnieuw opgebouwd naar de beschrijving in het boek (dat
rechtenvrij is). Ook alles wat je ziet en hoort wordt live berekend: er worden
geen foto's, modellen, video's of geluidsbestanden geladen.

## Starten

1. Dubbelklik op **`Start Scène.bat`**, of open `index.html` in Chrome of Edge.
2. Kies zo nodig een lagere beeldkwaliteit (op een oudere laptop: *licht*).
3. Klik op **Afspelen**. Zet het geluid aan; een koptelefoon is het mooist.

Er is geen installatie of internet nodig; Three.js zit in `lib/`.

| Toets | Actie |
|---|---|
| Spatie | pauze / verder |
| ← / → | 5 seconden terug / vooruit |
| F | volledig scherm |
| M | geluid uit / aan |
| H | tijd en uitleg verbergen |

## De shots

| Tijd | Shot |
|---|---|
| 0–6 s | titel: *Borodino — 26 augustus 1812* |
| 6–18 s | dageraad: tegen de opkomende zon in, over het nevelige dal naar de witte kerk van Borodino; het dorp brandt al |
| 18–32 s | Pierre (witte hoed, groene rok) op de heuvel bij Gorki; het beeld zoomt in op de verre batterij waar de eerste rookwolkjes opbollen, de knal komt pas later |
| 32–44 s | een infanteriecolonne in kapotjassen marcheert tegen het licht in naar de batterij, met trommels |
| 44–62 s | op de schans: Pierre loopt tussen de vurende kanonnen door, inslagen, kruitdamp |
| 62–78 s | de camera stijgt op boven de batterij; Franse colonnes rukken op door de rook |
| 78–84 s | aftiteling: *Oorlog en vrede* |

## Techniek

- Three.js r149, gewone scripts zonder bouwstap, dus het werkt ook vanaf schijf (`file://`).
- **Licht en lucht**: fysisch gebaseerde hemel (Rayleigh- en Mie-verstrooiing) met wolken,
  een laagstaande zon met zachte schaduwen, omgevingslicht uit de hemel en hoogtenevel die
  dezelfde hemelkleur gebruikt, zodat de horizon naadloos overloopt. De ochtendnevel trekt
  in de loop van de scène op.
- **Nabewerking**: HDR-beeld met multisampling, bloei, scherptediepte (scherpstellen op Pierre
  en dan op de verte), ACES-tonemapping, kleurgradatie, vignet, filmkorrel en breedbeeld (2,39 : 1).
- **Rook**: ruim tienduizend deeltjes met zelfschaduw en tegenlicht-verstrooiing, die zacht
  overgaan in de grond. Elke baan is een functie van de tijd, daardoor kun je vrij spoelen.
- **Landschap** (`js/world.js`): terrein van 14 × 14 km rond de echte plattegrond (Gorki, de
  Kolotsja, Borodino, de Rajevski-schans als lunet met borstwering, schanskorven en gracht),
  tienduizenden bomen in drie detailniveaus, gras dat meebeweegt in de wind, en houten izba's.
- **Mensen** (`js/people.js`): duizenden soldaten met loop- en werkanimaties in de
  vertex-shader (ook in de schaduw), kanonnen met terugslag, vaandels die wapperen.
- **Geluid** (`js/audio.js`): alles gesynthetiseerd met WebAudio. Kanonschoten komen met
  geluidssnelheid aan (343 m/s), dus verre schoten hoor je pas na de rookwolk. Daarbij wind,
  vogels, geweervuur, trommels en sobere strijkersachtige muziek.
- **Regie** (`js/director.js`): de shots, de zon, de nevel en de titels.

Om een los beeld te maken (handig bij het testen): `index.html?t=52` toont direct het beeld
op 52 seconden, en `&q=licht` kiest de beeldkwaliteit.
