# Borodino, 1812 — openingsscène in realtime 3D

Een losstaand project, los van het Sneek-spel in de map erboven. Het is een
filmische openingsscène van ruim anderhalve minuut over de slag bij Borodino,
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

### Op een telefoon of tablet

De scène werkt ook in de browser van een telefoon of tablet (Safari op iOS 15 of
nieuwer, Chrome op Android). Daarvoor is een browser met WebGL 2 nodig.

- Op een telefoon kiest de pagina zelf de kwaliteit **mobiel**.
- Houd de telefoon liggend voor breedbeeld. Staand blijft het hele beeld zichtbaar
  als een smalle filmband.
- Tik op het beeld om de bediening te tonen: pauze, 5 seconden terug of vooruit,
  een tijdbalk om te verschuiven, geluid en volledig scherm (op de iPhone kan Safari
  geen volledig scherm, dan ontbreekt die knop).
- Dubbeltik links of rechts op het beeld om 5 seconden terug of vooruit te gaan.
- Het scherm blijft aan tijdens het afspelen. Ga je naar een andere app, dan pauzeert de scène.
- Loopt het niet vloeiend, dan verlaagt de pagina zelf de resolutie tot het weer
  ongeveer 30 beelden per seconde haalt.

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
| 0–14 s | koude opening, de slag in volle gang: vanaf de heuvel bij Gorki pant de camera (licht schuddend) van links naar rechts over het dal. Beneden rukken linies en colonnes op tussen witte kanonrook, mondingsvuur en hoge donkere rookkolommen; aan de horizon beboste heuvels. Op de voorgrond galopperen ruiters op een bruin paard en twee schimmels voorbij, staat de staf met steken en pluimen bij een vaandel, en marcheert rechts een colonne weg met een officier op een schimmel. De zon staat net boven beeld, achter de wolken |
| 14–20 s | titel: *Borodino — 26 augustus 1812* |
| 20–32 s | dageraad: tegen de opkomende zon in, over het nevelige dal naar de witte kerk van Borodino; het dorp brandt al |
| 32–46 s | Pierre (witte hoed, groene rok) op de heuvel bij Gorki; het beeld zoomt in op de verre batterij waar de eerste rookwolkjes opbollen, de knal komt pas later |
| 46–58 s | een infanteriecolonne in kapotjassen marcheert tegen het licht in naar de batterij, met trommels |
| 58–76 s | op de schans: Pierre loopt tussen de vurende kanonnen door, inslagen, kruitdamp |
| 76–92 s | de camera stijgt op boven de batterij; Franse colonnes rukken op door de rook |
| 92–98 s | aftiteling: *Oorlog en vrede* |

## Techniek

- Three.js r149, gewone scripts zonder bouwstap, dus het werkt ook vanaf schijf (`file://`).
- **Licht en lucht**: fysisch gebaseerde hemel (Rayleigh- en Mie-verstrooiing) met wolken,
  een laagstaande zon met zachte schaduwen, omgevingslicht uit de hemel en hoogtenevel die
  dezelfde hemelkleur gebruikt, zodat de horizon naadloos overloopt. De ochtendnevel trekt
  in de loop van de scène op.
- **Nabewerking**, in deze volgorde:
  - **AO en contactschaduwen**: donkere randen waar dingen elkaar raken en korte, scherpe
    schaduwen onder voeten en wielen, berekend uit de dieptebuffer. Daardoor staan soldaten,
    kanonnen en schanskorven op de grond in plaats van erboven te zweven.
  - **Lichtbundels**: per beeldpunt een paar stappen door de nevel naar de zon, getoetst
    tegen de zonneschaduw (bomen, schans) en tegen de rook.
  - **TAA**: elke frame schuift de camera een fractie van een pixel op. Het beeld wordt over
    de tijd gemiddeld en teruggeprojecteerd, begrensd tot de buren. Randen en gras flikkeren
    daardoor niet meer.
  - **Bewegingsonscherpte** uit de camerabeweging, als bij een filmsluiter van 180°.
  - Daarna bloei, scherptediepte (scherpstellen op Pierre en dan op de verte),
    ACES-tonemapping, kleurgradatie, vignet, filmkorrel en breedbeeld (2,39 : 1).
- **Rook**: ruim tienduizend deeltjes met zelfschaduw en tegenlicht-verstrooiing, die zacht
  overgaan in de grond. Elke baan is een functie van de tijd, daardoor kun je vrij spoelen.
  De rook wordt ook vanuit de zon in een dichtheidskaart getekend. Zo werpt de kruitdamp
  schaduw op de grond, de soldaten en zichzelf, en valt het zonlicht in vlekken door de rook.
- **Kwaliteit**: *hoog*, *normaal*, *mobiel* en *licht* verschillen in resolutie, schaduwkaart,
  aantal bomen, grassprieten en rookdeeltjes, en in het aantal stappen voor AO, contactschaduw,
  lichtbundels en scherptediepte. *Licht* zet de duurste effecten uit.
- **Landschap** (`js/world.js`): terrein van 14 × 14 km rond de echte plattegrond (Gorki, de
  Kolotsja, Borodino, de Rajevski-schans als lunet met borstwering, schanskorven en gracht),
  tienduizenden bomen in drie detailniveaus, gras dat meebeweegt in de wind, en houten izba's.
- **Paarden en massa's** (`js/people.js`): paarden met ruiters, met benen die in galop of
  stap bewegen (knie en hak buigen, het lijf deint mee). De troepenmassa's in het dal zijn
  *crowd cards*: rijen soldaten getekend op doorzichtige vlakken, zodat er tienduizenden man
  kunnen staan zonder dat de telefoon het opgeeft.
- **Mensen** (`js/people.js`): duizenden soldaten met loop- en werkanimaties in de
  vertex-shader (ook in de schaduw): knieën die buigen, een bovenlijf dat voorover leunt,
  en per soldaat een andere bouw en hoofdhouding. De jassen krijgen plooien en weefsel als
  reliëf, wolglans (op *hoog* en *normaal*), vlekken en modder die naar de voeten toe
  toeneemt. Dichtbij hebben de gezichten ogen, wenkbrauwen, oren en een snor. Verder
  kanonnen met terugslag en vaandels die wapperen.
- **Grond**: reliëf van aardkluiten en voetsporen, natte modder en plassen bij de schans,
  langs de wagensporen en aan de oever (glanzend, met de lucht erin), en losse stenen en kluiten.
- **Gras en blad** laten zonlicht door: met de zon erachter gloeien ze op.
- **Wolken** met zelfschaduw: donkerder waar er meer wolk tussen jou en de zon zit, en lichte randen rond de zon.
- **Tonemapping** met AgX in plaats van ACES: hooglichten lopen zachter uit naar wit en
  kleuren verlopen minder, wat dichter bij een filmcamera komt.
- **Geluid** (`js/audio.js`): alles gesynthetiseerd met WebAudio. Kanonschoten komen met
  geluidssnelheid aan (343 m/s), dus verre schoten hoor je pas na de rookwolk. Daarbij wind,
  vogels, geweervuur, trommels en sobere strijkersachtige muziek.
- **Regie** (`js/director.js`): de shots, de zon, de nevel en de titels.

Om een los beeld te maken (handig bij het testen): `index.html?t=52` toont direct het beeld
op 52 seconden, en `&q=licht` kiest de beeldkwaliteit.
