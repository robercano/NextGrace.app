# Next Grace — project status and roadmap

Domain: **nextgrace.app** (Cloudflare Registrar; custom domain of the Worker; Email Routing `admin@nextgrace.app` → Rob's Gmail). The project was called "Tarnished Ledger" until 2 Nov 2026; the GitHub repo was renamed to NextGrace.app on 2 Nov 2026.

Continuity document: what exists, why it is the way it is, and what is left. Read it whole before changing anything; `README.md` covers setup and `docs/ARCHITECTURE.md` the code layout and the recipes for extending it.

## What it is

A reader for Elden Ring PC saves (`ER0000.sl2`) to prepare the next session from a phone: a character sheet in the style of the game's menus, inventory with icons, smithing planner, progress (graces, bosses, unique items), a map with what is pending, an optional Steam account to sync marks, and an "advisor" that writes a report with Claude. Public since Nov 2026 (Cloudflare Access removed); the advisor is still a closed beta (`ADVISOR_MODE = "closed"`). Goal: a community-editable map.

Owner: Rob (moderator). Developed against two of his characters: a high-level Astrologer with almost everything done and a mid-game Prophet. Interface language: Spanish or English (ES/EN toggle in the header; `?lang=en`, stored in `localStorage` `tl.lang`); item names always in English (the wiki's).

## Por probar (Rob)

Lo que ya está publicado y falta comprobar con un save real, ordenado por prioridad. Cada hilo que publique algo que necesite
tu prueba añade aquí una línea con la versión, qué abrir y qué mirar. Al probarlo: marca `[x]` con la fecha y muévelo a «Ya comprobado»,
o escribe debajo qué falló (eso abre el arreglo).

### Prioridad alta
- [ ] **Objetos de Pidia, solo en su balcón** (`tl-v327`, 2026-12-31). Ripple Blade, Black Leather Shield, Ash of War: Carian Retaliation, Glintstone Craftsman's Cookbook [7] y Weathered Map salían desde `tl-v322` en tres sitios a nombre de Seluvis: los datos juntaban a los dos personajes. Ahora Pidia tiene su página y su sitio. **Mira**: busca Ripple Blade en el mapa; un solo pin, junto a la gracia Manor Lower Level.
- **Lo que Rob ha validado queda protegido** (`tl-v327`): `tests/validated.json` + `tools/validated.mjs`; una prueba falla si cambia un texto o un pin confirmado. Pasan a definitivas (ok) seis rutas ya marcadas como probadas el 21-12: Ritual Shield Talisman, Graven-Mass Talisman, Erdtree's Favor +2, Haligdrake Talisman (+0 y +2) y Armorer's Cookbook [3].
- [ ] **Rutas que salían de una gracia a otra altura** (`tl-v326`, 2026-12-31, borradores). Textos «dónde se consigue» rehechos con la altura y la dirección de los datos del juego y el camino contrastado con la wiki. Prueba los que tengas pendientes: Talisman of the Dread (desde Castle Front), Carian Knight's Sword (Foot of the Four Belfries), Bondstone (Viaduct Minor Tower), Tooth Whip (Bonny Village), Lightning Perfume Bottle (Cerulean Coast), Glintstone Craftsman's Cookbook [1] (Liurnia Lake Shore), set Nomadic Merchant (Cathedral of the Forsaken), set de Igon (tras Bayle), Venomous Fang, Wrath from Afar. Dime cuál falla y en qué paso. Beast Claw, Malformed Dragon, Iron Whetblade y Viridian Hidden Tear solo ganan distancia o altura; Meteor Bolt sigue igual, sin ruta contrastada.
- [ ] **Datos del juego en lugar de la wiki** (`tl-v325`, 2026-12-31). Vuelve a leer la partida y mira: (1) con Leyndell en cenizas, lo que solo había en la capital y no cogiste (Raging Wolf, Lionel, Alberich, Coded Sword, Black Bow, Sanctified Whetblade… 32 objetos) sale como «ya no se puede conseguir»; Raging Wolf y Gelmir's Fury, también cuando Bernahl se despide tras Rykard. (2) FP de los hechizos: Vyke's Dragonbolt 35, Placidusax's Ruin 62; Founding Rain of Stars, 2 huecos. (3) La carga máxima de la ficha coincide con el menú del juego (cambia entre 26 y 59 de Endurance). (4) **Solo en Beta**, en la guía y en el popup del mapa: a qué distancia y cuántos metros por encima o por debajo queda cada objeto de su gracia más cercana. Dime si esa línea ayuda o estorba.
- [ ] **Objetos de PNJ o evento, vendedores que se mudan y armas con ceniza montada** (`tl-v322`, 2026-12-31). (1) 86 objetos más salen en el punto exacto donde se entregan (el cuerpo o bulto que se recoge, el PNJ, el invasor): mira Scaled Armor (Istvan, en Limgrave), Hoslow's Armor (Shack of the Lofty), Raging Wolf (Fortified Manor), Rogier's Rapier (Mesa Redonda), Academy Glintstone Staff (Schoolhouse Classroom) y el set Night's Cavalry (Consecrated Snowfield). Si el objeto es recompensa de una misión con marcador propio, sigue saliendo el de la misión. (2) Lo que vende un PNJ que cambia de sitio (Corhyn, Seluvis, D, Thiollier, Ymir) sale en todos sus sitios; ya no hace falta que el texto de la wiki lo nombre. Boc no cuenta (solo altera). (3) Backhand Blade, Dueling Shield y Great Katana, con su ceniza montada, salen en su tesoro. **Sigue sin marcador**: 177 de botín aleatorio (propuesta «Sin punto fijo», pendiente del OK de Rob), 23 sin fuente en el juego y unos 20 por resolver a mano (Rold Medallion, Forager Brood Cookbook 1-7, Great-Jar's Arsenal, Seluvis's Introduction, Hole-Laden Necklace, Black Syrup, las campanas de Patches, Moore e Ymir, el set Leather de Patches, 4 lágrimas del DLC, Miniature Ranni).
- [ ] **Modo Beta y lista «Sin punto fijo»** (`tl-v324`, 2026-12-31, solo en Beta). Con tu cuenta (administrador) sale un botón **Beta** en la cabecera, junto a tu nombre, en ficha, mapa y guía: al tocarlo pasa a **Producción** (lo que ve todo el mundo) y recarga; se recuerda por dispositivo. En Beta, Mapa → Filtros → Objetos → fila «Origen»: botón **Sin punto fijo (N)** con los pendientes de botín aleatorio agrupados por enemigo (quién lo suelta, % y cuántos hay); **Ver dónde hay** cierra la lista, pinta en azul dónde están esos enemigos, centra el mapa donde hay más juntos (cambia de región si hace falta) y deja arriba un aviso con «Cerrar». En Beta esos objetos ya no tienen el marcador que les daba el texto de la wiki. Mira: Cleanrot Helm (pantano de Aeonia), Celebrant's Rib-Rake (Dominula), y que en Producción todo sigue como antes. Los nombres de enemigo están puestos a mano por modelo: di si alguno está mal. Los enemigos de dentro de mazmorras sin calibrar salen en la entrada.
- [ ] **Objetos que suelta un jefe, un escarabajo, un invasor o un enemigo único, en su sitio exacto** (`tl-v317`, servido desde `tl-v319`, 2026-12-31). 451 objetos del catálogo (165 no tenían marcador; 287 lo tenían por el texto de la wiki, 27 de ellos a más de 300 m) salen ahora donde está quien los suelta, leído de los archivos del juego. Abre el mapa con objetos pendientes y mira: Charge Forth (escarabajo al norte de Fallen Ruins of the Lake), Storm Wall, Cragblade, Barrier of Gold (escarabajo en Leyndell), el botín de un jefe de mazmorra (debe salir en el jefe, no en la entrada) y un objeto de probabilidad (Fire Prelate Helm: el aviso dice el porcentaje). Informe: `/mnt/project-files/auditoria-objetos/`. **Queda fuera** (siguientes pasos): 167 objetos de PNJ o evento, vendedores con varios sitios, 267 de botín aleatorio, 75 sin resolver y las 18 armas con ceniza montada (Backhand Blade, Dueling Shield…), que necesitan repetir la extracción de tesoros en Hoppie.
- [ ] **Ruta del set Battlemage** (`tl-v318`, 2026-12-31, borrador): partía de Road of Iniquity Side Path, que queda justo debajo del Battlemage (Rob). Ahora parte de Windmill Village, unos 320 m al este-sureste de él según los archivos del juego. Falta que Rob confirme que desde ahí se llega sin obstáculos.
- [x] **Ruta del Crimson Tear Scarab** (`tl-v317`, 2026-12-31): el texto decía «y sigue» sin decir por dónde; ahora lleva los pasos desde Temple of Eiglay que Rob probó ese día.
- [ ] **Cenizas de guerra que salían en Hewg** (`tl-v315`, 2026-12-31). 63 cenizas (Storm Wall, Hoarfrost Stomp, Cragblade…) tenían el pin en Smithing Master Hewg porque su texto dice que él las duplica. Ahora 44 salen en el lugar que nombra su texto; las otras 19 no tienen pin hasta situarlas. **Mira**: con Arcano, en "Pendiente" → Cenizas de guerra, Storm Wall cerca de Stormhill Shack y Cragblade en Redmane Castle; en Hewg no debe quedar ninguna.
- [ ] **Guía: pasos para llegar a los jefes de campo** (`tl-v303`, 2026-12-27). Con «✎ Borradores», en Guía → Jefes, los 177 jefes que faltaban tienen «Cómo llegar» en borrador: la gracia de la que partir (fuera de mazmorras y sin usar la gracia que se enciende tras el combate) y hacia dónde está el jefe en línea recta, o la entrada de la mazmorra o del evergaol. Los nocturnos llevan el aviso «solo de noche». **Mira**: unos cuantos que conozcas (p. ej. Night's Cavalry de Limgrave, Bloodhound Knight Darriwil, Deathbird de Liurnia). Son menos detallados que los de los jefes principales: dime cuáles quieres más explícitos. **Corregidos en `tl-v313`** (2026-12-31): 20 jefes de zonas con varios niveles partían de una gracia de otra altura o por la que no se llega (p. ej. Mohg, the Omen; Ancestor Spirit; Mimic Tear; Godskin Noble; Demi-Human Queen Maggie); ahora llevan la ruta de una guía web, igual que Loretta (Haligtree) y Valiant Gargoyles, cuya línea recta despistaba. **Mira** alguno que te falte. **`tl-v314`** (2026-12-31): Scadutree Avatar parte de Church District Entrance (antes, Hinterland), y los pins de Ancestor Spirit y Regal Ancestor Spirit están en los templos Hallowhorn Grounds desde los que se entra (antes, el de Regal salía sobre Valiant Gargoyles). **Mira** esos dos pins en el mapa subterráneo.
- [ ] **Guía: debilidades de los jefes y textos de los jefes principales** (`tl-v302`, 2026-12-27, lo pediste). En https://nextgrace.app/guide.html → **Jefes**, abre cualquiera (p. ej. Godrick, Malenia, Rennala). **Mira**: la sección «Debilidades y resistencias» con los 8 tipos de daño (verde = le entra bien, rojo = lo aguanta), la línea Mejor/Peor, «Inmune a…» y las resistencias a estados. Los 16 jefes humanos (Gideon, Vyke, Patches…) no enseñan cifras de daño porque dependen de su armadura. Con «✎ Borradores»: 27 jefes principales más con texto propio (cómo llegar, qué saber), que se suman a los 5 del piloto.

- [ ] **La ruta en el pin del jefe** (`tl-v300`, 2026-12-27, elegido por Rob: «Pasos a la vista»). Si el jefe tiene página propia en la
  Guía (`data/pages.json`), su pin enseña «Cómo llegar» mientras está pendiente y el enlace «Ver en la Guía»; vencido, solo el
  enlace. Hoy: Ulcerated Tree Spirit (Mt. Gelmir) y, con «✎ Borradores», cinco más. En el móvil las fichas ya no se abren debajo de los
  botones de zoom. **Mira**: con Arcano, el pin del Ulcerated Tree Spirit de Mt. Gelmir, en el móvil, y Margit con Borradores activado.
- [ ] **Objetos repetidos en el mapa** (`tl-v296`, 2026-12-26). En "Me faltan", el Armorer's Cookbook [5] de Redmane Castle
  sale una sola vez (en el cadáver de la sala del atajo). Lo mismo para otros tres libros con el mismo fallo: Missionary's
  Cookbook [3] y Perfumer's Cookbook [1] y [2]. Los tesoros que salían dos veces en el mismo sitio (Leyndell y DLC) ahora salen
  una vez. Los conjuntos de armadura de un cadáver salen en un solo pin con todas las piezas (p. ej. los
  conjuntos Drake Knight, Night u Oathseeker Knight). **Mira**: si ves algún otro objeto dos veces, dime su nombre y la zona.
- [ ] **Objetos comprados a mercaderes ya no salen pendientes** (`tl-v284`, 2026-12-25, lo pediste). El mapa solo miraba si tienes
  el objeto ahora; si lo compraste y luego lo vendiste o lo alteraste, seguía pendiente. Ahora lee también la marca de compra del
  save (410 objetos de venta única, comprados al mercader o a las Twin Maiden Husks). Guarda la partida una vez para que se
  vuelva a leer.
  - **Lo que vendía un mercader muerto, en la Mesa Redonda** (`tl-v286`, 2026-12-25, elegido por Rob). Si entregaste su campana, lo
    que te falta de su lista sale en un solo pin en las Twin Maiden Husks (al suroeste de Limgrave, donde la Mesa Redonda), con
    el precio y la campana. **Mira**: con Arcano, p. ej. Hefty Scimitar, Torch y el set Steel están ahí y ya no en Limgrave.
    Desde `tl-v290` (2026-12-26) se mueve toda su lista, también lo ya comprado (✓ con «Mostrar: Todo»): junto a Bellum Church no
    debe quedar nada del mercader. El set Silver Grooved y su escudo salen en las Twin Maiden Husks como pendientes.
  - **Mercader vivo, muerto o campana sin recoger** (`tl-v292`, 2026-12-26). El save dice si cada uno de los 19 mercaderes está
    muerto y si recogiste su campana; el conector MCP lo indica en los objetos que faltan, junto con lo comprado que ya no tienes.
  **Mira** también: los pines de los mercaderes que mataste; si queda alguno que recuerdas haber comprado, dime cuál.
- [ ] **El mapa se recarga solo cuando hay versión nueva** (`tl-v294`, 2026-12-26, lo pediste). Una pestaña abierta seguía con el
  código antiguo. Ahora mira la versión al volver a la pestaña y cada 5 min, y se recarga con todo cerrado y 10 s sin tocar el mapa.
  Recarga una vez a mano para tener esta versión. **Mira**: tras la siguiente publicación, que conserve posición, zoom, capa,
  filtros, búsqueda y personaje.
- [ ] **Filtrar objetos por origen: drops** (`tl-v280`, 2026-12-25). Mapa → Filtros → Objetos: debajo de los tipos hay una fila
  "Origen" con Todos · Drops · Sin drops y sus contadores. Elige Drops (y si quieres un tipo, p. ej. Armas): solo quedan los
  objetos que suelta un enemigo o un jefe (p. ej. el Sacrificial Axe del Deathbird junto a Castle Morne). **Mira**: que no se
  cuele algo que no es drop ni falte alguno que sí lo es (se deduce del texto de la wiki), y que se recuerde al recargar.
  - **Disponibilidad: lo que puedes conseguir ahora, lo que espera a una misión y lo perdido** (`tl-v291`, 2026-12-26, lo pediste).
    Debajo de "Origen" hay otra fila: Todos · Disponibles · Pendientes de misión · Perdidos. Para ir al 100% de lo posible: estado
    Pendiente + Disponibles. Los pendientes de misión llevan pin morado con candado; al pulsarlo sale de qué misión dependen, tu
    siguiente paso y un botón para verla. Las recompensas de misión que no tenían pin salen donde se entregan (Mesa Redonda,
    Enir-Ilim…). Vuelve a leer la partida una vez para que cuenten bien las recompensas nuevas. "Disponibles" no sabe si ya puedes
    llegar a la zona o vencer al jefe. **Mira**: con Arcano, que en Disponibles no salga nada que dependa de una misión a medias, y
    que en Perdidos esté lo de Seluvis, Rya y Leda. Sin pin queda solo Warrior Jar Shard (solo cae matando a Alexander).
  - **Las prendas alteradas ya no son pendientes** (`tl-v293`, 2026-12-26, lo pediste). Una prenda alterada y su original cuentan como
    la misma: basta con tener una. Las 89 alteradas no tienen pin, ni salen en «No tengo», ni cuentan en la Colección ni en el
    porcentaje; siguen en la Guía. **Mira**: con Arcano, que no quede ningún «(Altered)» en el mapa ni en «No tengo», y que la
    original de una prenda que alteraste salga como conseguida (en la Guía pone «Lo tienes en su versión alterada»). Cinco se
    consiguen aparte, no alterando la original (Banished Knight Helm y Armor, Festive Garb, Aristocrat Garb, Commoner's
    Headband): de momento van como las demás; dilo si quieres contarlas.
  - **La ceniza Ancient Dragon Florissax ya cuenta** (`tl-v297`, 2026-12-26, aprobado por ti). Estaba oculta como «no obtenible» y es
    una recompensa de la Dragon Communion Priestess. Ahora sale en el mapa, en «No tengo», en la Colección y en la Guía, con los pasos.
    Corregido también que tener el Dragonbolt of Florissax la diera por perdida (y al revés): las dos salen de la misma rama; lo
    excluyente es el Flowerstone Gavel. **Mira**: vuelve a leer el save; con Arcano (te quedaste el Gavel) debe salir como perdida.
  - **Sin spoilers: ningún pin de objeto en zonas ocultas** (`tl-v291`, 2026-12-26, lo pediste). Antes los objetos que ya tenías sí
    salían en zonas sin descubrir. **Mira**: con el modo activado, que no haya pines de objetos en lo oscuro.
- [ ] **Ranking de armas por AR** (`tl-v270`, 2026-12-21, lo pediste). Ficha → Build → «Ranking de armas», al final.
  Todas las armas (menos bastones y sellos) ordenadas por el AR que tendrían con tus atributos actuales, cada una con su
  mejor afinidad; «▸ N afinidades» despliega las demás. Por defecto al nivel de tu arma más mejorada (las somber a su
  equivalente) y a una mano, solo las que puedes usar. **Mira**: que el AR de una arma tuya coincide con el del menú del
  juego al mismo nivel y afinidad; los interruptores (dos manos, todas las afinidades, las que no puedo usar con «faltan N
  FUE», solo las que tengo, DLC), el buscador y el tipo; y que al tocar una fila se carga en el planificador de arriba.
  No incluye sangrado ni otros estados (fase 2).
- [ ] **Filtros del mapa en el PC como en el móvil** (`tl-v269`, 2026-12-21, opción 1 a dos columnas). Abre el mapa en el
  ordenador. **Mira**: arriba solo quedan la búsqueda, el embudo con el número de capas, «📍 ¿Dónde estoy?» y «+ Añadir».
  El embudo despliega un panel bajo el botón con Región, Mostrar y Leyenda a la izquierda y las Capas (con sus opciones)
  a la derecha. Se cierra con un clic fuera, Esc o «Listo». En el móvil sigue igual (hoja desde abajo).
  - **Los filtros se recuerdan** (`tl-v279`, 2026-12-25, lo pediste). Cambia capas, tipos de objeto o de lugar, Mostrar, tipo de
    jefe, región o misión y recarga. **Mira**: que todo sigue igual, también al salir a la ficha y volver con la pestaña Mapa.
    Un enlace con filtros propios (p. ej. «Ver en el mapa» de un objeto) abre con los suyos y no toca los tuyos, salvo que
    cambies alguno a mano ahí.
- [ ] **Guía: páginas propias de jefes, lugares y PNJ, piloto de Limgrave** (`tl-v267`, 2026-12-21, lo pediste). Abre https://nextgrace.app/guide.html con «✎ Borradores» activado. Hay dos listas nuevas, **Jefes** (154) y **Lugares** (220), con buscador. Las páginas con texto propio llevan ✎. Piloto en borrador: PNJ Kalé, Varré, Boc, Roderika y Sellen; jefes Margit, Godrick, Tree Sentinel, Grafted Scion y Leonine Misbegotten; lugares Stormveil Castle, Church of Elleh, Murkwater Cave, Stormfoot Catacombs y Fort Haight. **Mira**: que los pasos «Cómo llegar» cuadran con el juego (sobre todo el arbusto de Boc al este de Agheel Lake North y la entrada de Murkwater Cave), que las gracias, jefes y personajes de cada lugar son los que tocan, y si el formato te vale para hacer el resto. Con «Sin spoilers» activo, las listas solo enseñan lo que ya has tocado.
- [ ] **Guía: navegación y cabecera común** (`tl-v211`, `tl-v272`) La Guía ya se abre desde la ficha y el mapa y comparte su cabecera.
  - **Guía en la navegación** (`tl-v211`, 2026-12-19). En la ficha (con un save cargado) y en el mapa, la fila de pestañas
    es ahora Ficha · Mapa · Guía, y el menú ☰ tiene una entrada «Guía». Mira que en el móvil caben las tres pestañas.
  - **La Guía con la misma cabecera que Ficha y Mapa** (`tl-v272`, 2026-12-21, lo pediste). Abre la Guía: arriba sale la barra
    de siempre (Next Grace, tu cuenta, ☰, el personaje y Ficha · Mapa · **Guía** con la Guía marcada en dorado). **Mira**: que
    cambiar de personaje desde el chip recalcula los ✓ «lo tienes», que el idioma y el modo sin spoilers están en el ☰, y que tu
    botón «✎ Borradores» sigue arriba del contenido.
- [ ] **Mapa: objetos con varios pins, revisados uno a uno** (`tl-v306`, `tl-v312`, 2026-12-31, lo pediste). Unos 60 objetos de drop seguro salían en todos los lugares que nombra su texto; ahora solo donde se consiguen (`data/overrides/item_places.json`). Conservan varios pins los que de verdad tienen varios sitios (p. ej. Devourer's Scepter, Great Omenkiller Cleaver, Hoslow's Petal Whip). También arreglado: Artist's Shack (Limgrave y Liurnia) e Isolated Merchant's Shack (Weeping Peninsula y Dragonbarrow) se fundían en un solo punto, con sus gracias y sus objetos. **Mira**: busca Reduvia (solo Murkwater Cave), Gargoyle's Black Axe (solo Grand Lift of Rold) y Artist's Shack (dos gracias, cada una en su sitio). **Segunda parte** (`tl-v312`): Dexterity-knot Crystal Tear salía también donde el juego conserva un tesoro desactivado; quitado, igual que en otros 13 casos (Cracked Pot, Ash of War: Royal Knight's Resolve, Glovewort Picker's Bell Bearing [3]…). Revisados también los otros 137 objetos con varios pins (farmeo, tiendas, misiones): se quedan todos los sitios donde se consiguen. **Mira**: Dexterity-knot Crystal Tear (solo el islote al noroeste de Scenic Isle), Godrick's Great Rune (solo Godrick) y Horse Crest Wooden Shield (Murkwater Cave, Scenic Isle y Volcano Manor).
- [ ] **Guía: invasión de Knight Leontiel** (`tl-v298`, `tl-v305`, 2026-12-26, borrador). Set de Leontiel y Leontiel's Greatsword: pasos desde los datos del juego (m60_52_39). La invasión exige el flag 6953 (contenido Tarnished Edition, no lo activa ningún evento) y el 9415 (Radahn vencido y tocada su gracia). Ni Arcano ni Gabriell tienen la Idus Sword (también 6953): comprobar si su copia tiene ese contenido. **Mapa** (`tl-v305`, 2026-12-31): los cinco objetos salían con dos pins (Wailing Dunes y War-Dead Catacombs) y ahora solo con el de Wailing Dunes, aproximado: el juego pone la invasión en la zona justo al norte de ese pin. **Mira**: busca Leontiel en el mapa y comprueba que cada pieza sale en un solo sitio.
- [x] (25 Dic, Rob: correcto) **Guía: ruta al balcón de Pidia (Caria Manor)** (`tl-v287`, 2026-12-25, borrador). Ripple Blade, Ash of War: Carian Retaliation, Black Leather Shield, Glintstone Craftsman's Cookbook [7] y Weathered Map: tras Loretta, desde la gracia Royal Moongazing Grounds hacia Three Sisters, a la izquierda por el borde del acantilado hasta un Cerulean Teardrop Scarab, bajar por muro, plataformas y escalera al balcón sobre la gracia Manor Lower Level.
- [ ] **Guía: ruta de la Idus Sword** (`tl-v285`, 2026-12-25, borrador). Rob no la encontraba. Según el juego está al noroeste de la gracia Liurnia Lake Shore, antes de llegar a Laskyar Ruins (más cerca de la gracia del lago), en un cadáver apoyado en un árbol. Su objeto depende del flag 6953 (contenido de la Tarnished Edition).
- [ ] **Guía: lote de prueba de rutas reescritas con datos del juego** (`tl-v283`, 2026-12-25, borrador). 24 talismanes del mundo abierto: cada ruta parte de la gracia más cercana según el juego, con la dirección (brújula) calculada desde la posición real del objeto y si es cofre o suelo. Ojo con Stalwart Horn Charm: el juego lo pone al suroeste de la gracia Mausoleum Compound y la ruta antigua iba al norte. Abre p. ej. Arrow's Reach Talisman, Lance Talisman o Stalwart Horn Charm.
- [ ] **Mapa: la ficha de «Me faltan» muestra los pasos propios de la Guía** (`tl-v282`, 2026-12-25). Si un objeto tiene pasos en data/obtain.json, la ficha los enseña en lista numerada en vez del texto de la wiki. Los borradores solo se ven con «✎ Borradores» activado en la Guía (admin); los revisados (ok), para todos. Abre el mapa con Borradores activado y pulsa un pin de objeto que te falte.
- [ ] **Guía y mapa: ruta del cofre de Godskin Prayerbook y Godslayer's Seal** (`tl-v281`, 2026-12-25, borrador). Rob no encontraba el cofre. Ruta nueva en pasos desde la gracia Liftside Chamber: patio, pegado a la pared derecha, escalera que baja, cuatro ratas, muro de niebla (Stonesword Key) y dos cofres (el Prayerbook en el de la derecha). Comprueba en el juego que la escalera y el lado del cofre cuadran.
- [ ] **Guía: rutas paso a paso de todos los objetos (borradores)** (`tl-v208`, `tl-v210`, `tl-v223`, `tl-v233`, `tl-v236`, `tl-v238`, `tl-v239`, `tl-v240`, `tl-v252`, `tl-v253`, `tl-v254`, `tl-v255`, `tl-v256`, `tl-v257`, `tl-v259`, `tl-v260`, `tl-v261`, `tl-v262`, `tl-v264`, `tl-v304`, `tl-v307`, `tl-v308`, `tl-v310`, `tl-v311`, `tl-v313`) Una sola prueba para los 17 lotes: con «✎ Borradores» activado, cuando busques algo en el juego mira su ruta en la Guía (o en el popup del mapa) y dime las que no cuadren. Las que confirmes pasan a definitivas. Detalle de cada lote:
  - **Guía y mapa: Oracle Envoy Ashes y otras rutas que partían de la gracia equivocada** (`tl-v313`, 2026-12-31, borrador). Rob no
    sabía llegar: los pasos mandaban a Haligtree Promenade, que solo se enciende tras Loretta. Ahora parten de Haligtree Town. El mismo
    fallo (gracia más cercana en el plano, sin contar la altura) estaba en Hookclaws, Curved Sword Talisman, Prince of Death's Pustule
    (Stormveil) y Bone Bow (Belurat). Las rutas nuevas salen de guías web (Fextralife; Bone Bow, de Kotaku). **Mira**: con Oracle Envoy
    Ashes, la escalera al este de la gracia y la rama pequeña con hongos a la izquierda; si cuadra, pasa a revisada.
  - **Guía y mapa: atuendos de Torrent y Rogier's Rapier** (`tl-v311`, 2026-12-31, borrador). Los tres atuendos del Tarnished Pack (Tree
    Sentinel, Silver of Caria, Funereal Night) no tenían texto: ahora tienen pasos (el sitio sale de los datos del juego; los detalles
    de la sala o del monumento, de guías web). Rogier's Rapier y el set Spellblade explican qué hacer si Rogier está dormido o ha
    muerto; según los eventos del juego, lo que deja no se pierde al quemar el Erdtree. **Mira**: los tres atuendos y, con Arcano, el
    balcón de Roundtable Hold.
    - **Misión de Rogier** (datos, 2026-12-31): salía «completada» con su botín sin recoger, porque el juego activa solo la marca de la
      carta. Ahora sigue abierta hasta recoger el set y la rapier. **Mira**: guarda la partida con Arcano y abre Progreso → Misiones.
  - **Guía y mapa: resto de Sellia Hideaway** (`tl-v310`, 2026-12-31, borrador). Crystalian Ashes (y sus mejoras), Crystal Torrent,
    Stars of Ruin y la página del jefe Putrid Crystalian Trio, que mandaba desde Fort Faroth: ahora entran por Church of the Plague
    con los pasos ya confirmados de la Crystal Spear. **Mira** lo que es solo de la wiki: la bajada por la izquierda del tercer cristal
    hasta la sala de los hechiceros (Crystalian Ashes) y el túnel del suroeste hasta la niebla del jefe.
  - **Guía y mapa: ruta de Ash of War: Rain of Arrows** (`tl-v307`, 2026-12-31, borrador). Rob se mataba bajando el acantilado. La bajada
    es la suya (31 Dic): por las raíces, montado en Torrent, pegado a la base de la raíz grande que se ve primero. El pintor está al
    sur del Minor Erdtree de Dragonbarrow (posición del objeto en los datos del juego). **Mira**: que cuadre lo que Rob no ha confirmado,
    el sitio del cuadro en Sellia y la vasija grande que marca dónde empiezan las raíces; si es así, pasa a revisada.
  - **Guía y mapa: ruta de la Greathood** (`tl-v304`, 2026-12-31, borrador). Rob no la encontraba con los pasos antiguos y dio con ella
    en el puente «de arriba». Ruta nueva: cuadro «Sorcerer» en Castle Sol y puente junto a la Shack of the Lofty, distinguido de los otros
    dos de la zona (posición del objeto en los datos del juego). **Mira**: que los pasos del cuadro dentro de Castle Sol y el lado del
    puente (este, a la izquierda viniendo del norte) cuadren; si es así, pasa a revisada.
  - **Guía: «Dónde se consigue» con texto propio, piloto de talismanes** (`tl-v208`, 2026-12-19). Abre
    https://nextgrace.app/guide.html con tu cuenta, pulsa el botón «✎ Borradores» de la cabecera (solo lo ves tú, como
    administrador; se queda activado en ese navegador; `tl-v210`), filtra «Talismanes» y abre unos cuantos (p. ej. Sacrificial Twig, Golden Braid,
    Erdtree's Favor, Cerulean Amber Medallion +2). Arriba sale nuestro texto (etiqueta «borrador») y el de la wiki plegado
    debajo. Dime si el formato y la longitud te valen (en español y con `?lang=en`) y si ves algún dato mal; si te convence,
    los marco como revisados y sigo con armas, hechizos, armaduras y objetos.
  - **Guía: rutas paso a paso, lote 1 de armas** (`tl-v223`, 2026-12-20). Abre https://nextgrace.app/guide.html con el
    modo «✎ Borradores» activado, filtra armas y mira de Alabaster Lord's Sword a Envoy's Horn (por orden alfabético; p. ej.
    Brick Hammer, Blade of Calling, Bolt of Gransax, Carian Sorcery Sword, Cranial Vessel Candlestand). Cada una tiene pasos
    numerados en español (y en inglés con `?lang=en`). **Mira**: si el formato en pasos te vale, si algún paso no cuadra con el
    juego, y cuánto ha subido tu medidor de uso desde el 14 % para decidir el siguiente lote.
    (Rob, 2026-12-20: formato aprobado; ~1 % de uso por lote.)
  - **Guía: rutas paso a paso, lote 2 de armas** (`tl-v233`, 2026-12-20). Igual que el lote 1, de Envoy's Long Horn a
    Leontiel's Greatsword (100 textos, 131 objetos con variantes de afinidad). **Mira**: unas cuantas al azar en modo borradores.
  - **Guía: rutas paso a paso, lote 3 de armas** (`tl-v236`, 2026-12-20). Resto de armas cuerpo a cuerpo, de Lightning
    Perfume Bottle a Zweihander (136 textos, 185 objetos). Con esto todas las armas cuerpo a cuerpo tienen texto propio salvo
    Sword of Milos (el texto de la wiki está cortado; se queda el de la wiki). **Mira**: unas cuantas al azar en modo borradores.
  - **Guía: rutas paso a paso, escudos y armas a distancia** (`tl-v238`, 2026-12-20). 150 textos (231 objetos): arcos,
    ballestas, bastones, sellos, escudos y antorchas. Sin texto propio aún: Dueling Shield y Verdigris Greatshield (texto de la
    wiki cortado) y Silver Grooved Shield (datos de la wiki dudosos). **Mira**: unas cuantas al azar en modo borradores.
  - **Guía: rutas paso a paso, hechizos** (`tl-v239`, 2026-12-20). 207 textos (211 objetos): todos los conjuros y hechizos.
    Sin texto propio: Magma Shot (texto de la wiki cortado) y Land of Shadow (no se obtiene). **Mira**: unos cuantos al azar.
  - **Guía: rutas paso a paso, Ashes of War** (`tl-v240`, 2026-12-20). 114 textos (229 objetos, con las variantes): todas las
    Ashes of War, con un último paso para duplicarlas con Hewg. **Mira**: unas cuantas al azar en el modo borrador.
  - **Guía: rutas paso a paso, armaduras (1)** (`tl-v252`, 2026-12-20). 100 textos (177 piezas): primeros sets (Kaiden, Drake Knight, Alberich, Black Knife, Banished Knight, Nox, Aristocrat…); las piezas alteradas llevan el paso de alterar. **Mira**: unas cuantas en borradores.
  - **Guía: rutas paso a paso, armaduras (2)** (`tl-v253`, 2026-12-20). 96 textos (162 piezas): sets de Enia (Godfrey, Radahn, Malenia…), Crucible, Lusat/Azur, Academia (coronas), Volcano Manor. **Mira**: unas cuantas en borradores.
  - **Guía: rutas paso a paso, armaduras (3)** (`tl-v254`, 2026-12-20). 96 textos (158 piezas): Confessor, Preceptor, Bandit, Battlemage, Snow Witch, cabezas de diablillo, soldados… **Mira**: unas cuantas en borradores.
  - **Guía: rutas paso a paso, armaduras (4, fin)** (`tl-v255`, 2026-12-21). 104 textos (185 piezas): caballeros y soldados, escarabajos, y los sets del DLC. Sin texto propio: contenido cortado y textos de la wiki incompletos (Verdigris/Moore, Caterpillar, Freyja) o dudosos (Broken Gold Mask, Silver Grooved, Leontiel, Steel). **Mira**: unas cuantas del DLC en borradores.
  - **Guía: rutas paso a paso, objetos clave (1)** (`tl-v256`, 2026-12-21). 92 textos (101 objetos): Grandes Runas, medallones, llaves, objetos de misión, libros de hechizos y Bell Bearings. Sin texto propio aún: los de varias fuentes (Deathroot, Celestial Dew, Larval Tear, Seedbed Curse…) y los mapas. **Mira**: unos cuantos en borradores.
  - **Guía: rutas paso a paso, objetos clave (2)** (`tl-v257`, 2026-12-21). 68 textos (75 objetos): Bell Bearings de mercaderes y mineros, Bell Bearing Hunters, whetblades y libros de recetas (Nomadic Warrior's, Armorer's, Glintstone Craftsman's, Missionary's) con precios de tienda. En `guide.html` con Borradores: abre p. ej. Smithing-Stone Miner's Bell Bearing [1], Iron Whetblade, Armorer's Cookbook [2].
  - **Guía: rutas paso a paso, objetos clave (3)** (`tl-v259`, 2026-12-21). 48 textos (54 objetos): resto de recetarios del juego base (Perfumer's, Ancient Dragon Apostle's, Fevor's, Frenzied's…), Great Rune of the Unborn y todas las lágrimas de cristal del juego base. Corregido: Glovewort Picker's Bell Bearing [1] está en Mt. Gelmir (Wyndham Catacombs), no en Mountaintops. Abre p. ej. Strength-knot Crystal Tear o Perfumer's Cookbook [2].
  - **Guía: rutas paso a paso, objetos clave del DLC** (`tl-v260`, 2026-12-21). 69 textos: Bell Bearings en tinajas colgadas (hay que romperlas a distancia), recetarios del DLC, lágrimas de los Furnace Golem, llaves y objetos de misión. Abre p. ej. Herbalist's Bell Bearing o Forager Brood Cookbook [4].
  - **Guía: rutas paso a paso, cenizas de espíritu** (`tl-v261`, 2026-12-21). 81 textos (891 objetos contando los +1…+10, que llevan un primer paso «mejóralas con Roderika»). Sin texto propio: Battlemage Hugues, Spider Scorpion Ashes (wiki vaga) y Ancient Dragon Florissax (texto añadido en `tl-v297`: sí se obtiene). Corregido Fevor's Cookbook [2]: el Isolated Merchant está al sureste de la gracia Main Academy Gate. Abre p. ej. Lone Wolf Ashes +3 o Radahn Soldier Ashes.
  - **Guía: rutas paso a paso, herramientas** (`tl-v262`, 2026-12-21). 171 textos (260 objetos): recuerdos de jefes (Remembrances), Prattling Pates, notas de mercaderes, dedos y objetos de misión, y todo lo fabricable (paso 1: el recetario que lo enseña; paso 2: Crafting Kit; más las tiendas que lo venden, con precio). Sin texto propio: consumibles de muchas fuentes (Golden Runes, Rune Arc, Glintstone Scrap, Starlight Shards…). Abre p. ej. Remembrance of the Grafted, Hefty Fire Pot o Stanching Boluses.
  - **Guía: rutas paso a paso, flechas, gestos y notas** (`tl-v264`, 2026-12-21). 132 textos (158 objetos): flechas y virotes (tiendas con precio o el recetario que los enseña), gestos, cartas, cuadros, mensajes del DLC y notas de tutorial. Sin texto propio: drops aleatorios (Golem's arrows, Perfumer's Bolt…), contenido cortado, gestos de reserva y los de varias fuentes (Calm Down!, Imp Shades). Abre p. ej. Arrow, Curtsy o "Prophecy" Painting.
- [ ] **Mapa: objetos (filtro por tipo, sitio exacto, textos en español y enlaces desde la Guía)** (`tl-v219`, `tl-v220`, `tl-v221`, `tl-v222`, `tl-v224`, `tl-v225`, `tl-v227`, `tl-v229`, `tl-v232`, `tl-v234`, `tl-v235`) Todo se mira en la capa de objetos del mapa.
  - **Objetos en el mapa sin «Me faltan»** (`tl-v232`, `tl-v234`, `tl-v235`, 2026-12-20). El chip «Me faltan» ya no está: los objetos se filtran
    con la fila «Objetos:» (Todos, Armas, Escudos… y «Ninguno» para ocultarlos) y con Todo/Pendiente/Hecho, como gracias y
    jefes (los conseguidos salen en gris). Un pin con un solo objeto lleva su icono. **Mira**: en la Guía, Brick Hammer →
    «Ver en el mapa»: se abre con el filtro Armas, el pin con el icono del martillo y su popup abierto. Prueba también
    Pendiente/Hecho con varios tipos y que el mapa no queda demasiado cargado con «Todo».
  - **Filtrar "Me faltan" por tipo** (`tl-v219`, 2026-12-20). En el mapa, con "Me faltan" activo sale una fila de chips debajo:
    Todos, Armas, Escudos, Armadura, Talismanes, Cenizas de guerra, Cenizas de espíritu, Hechizos, Objetos clave, cada uno con
    cuántos te faltan en esa capa. Toca uno (o varios) y solo quedan los pines y las líneas de popup de esos tipos; "Todos" lo
    quita. **Mira**: que los números cuadran con lo que ves y que los chips sin nada en la capa desaparecen.
  - **Objetos del mapa en su sitio exacto** (`tl-v220`, 2026-12-20). Abre el mapa con "Me faltan": el Dragoncrest Shield
    Talisman y el Cinquedea salen ahora encima de tus dos marcadores de la cornisa de Bestial Sanctum (el talismán a ~3 px, el
    Cinquedea a ~11 px), no en el pin de Bestial Sanctum, y el Lance Talisman a ~12 px de tu marcador del norte de Stormhill. Lo mismo para casi todos los objetos de cofres, cadáveres y suelo:
    antes solo 130 de 3.672 tenían pin exacto (ids con la tabla de categorías vieja), ahora 3.660. **Mira**: dos o tres zonas
    que conozcas bien (p. ej. Limgrave y Caelid) y dime si algún pin cae en un sitio raro o si se ve demasiado cargado.
  - **Pines de objetos que caían en el castillo** (`tl-v222`, 2026-12-20). Un nombre corto dentro de otro largo ("Castle Morne"
    dentro de "Castle Morne Rampart", "Stormhill" en "Stormhill Shack", "Altus Tunnel" en "Old Altus Tunnel"…) ponía un segundo pin
    falso: 96 objetos lo tenían. Ahora solo cuenta el nombre largo. Abre el mapa con "Me faltan": el Crimson Amber Medallion ya no sale
    en el pin de Castle Morne, solo en la gracia Castle Morne Rampart, y su texto explica dónde está esa gracia. **Mira**: el pin del
    castillo y el de la gracia en Weeping Peninsula.
  - **Textos de "dónde se consigue" en español** (`tl-v221`, 2026-12-20). Con la web en español, abre el mapa con "Me faltan" y
    toca varios pines: cada objeto lleva ahora su texto en español (también los pines exactos de cofres y cadáveres, que antes no
    traían texto). Mira también la ficha (detalle de un objeto e Inventario → faltan) y la Guía. Los nombres de objetos, sitios
    y PNJ siguen en inglés, como en el resto de la web. **Mira**: si alguna frase suena rara o dice algo que no cuadra con el juego.
  - **"Ver en el mapa" de la guía abre la capa correcta** (`tl-v224`–`tl-v229`, 2026-12-20). Antes, con un objeto del DLC (p. ej.
    Carian Sorcery Sword), el mapa se abría en las Tierras Intermedias y no salía nada. Ahora cambia solo a la capa donde está el
    pin (Reino de las Sombras o Subsuelo) y se acerca a él. `tl-v225`: si el modo sin spoilers lo tapaba, la búsqueda lo
    destapa en esa visita; si tu partida dice que ese cofre ya se abrió (o no queda pin pendiente), el mapa va igualmente a su
    sitio exacto con un popup que lo explica. `tl-v227`: el enlace de la guía usa ahora `map.html#item=<id>` (el mismo que
    Progreso): abre la capa y el cofre/sitio exacto con su popup («conseguido» o «pendiente»), lo tengas o no.
    `tl-v229`: la causa real era una copia caducada de `pickups_pos.json` (la de antes del arreglo de ids de tl-v220) en la caché
    del navegador y del edge (antes hasta 4 h). Ahora `/gamedata/` no pasa por la caché del edge, se sirve con `no-cache` (etag →
    304) y el service worker pide `/gamedata/` y `/data/` revalidando siempre.
    **Mira**: Guía → Carian Sorcery Sword → «Ver en el mapa» (cierra y abre la app antes).
- [ ] **Objetos perdidos por misiones fallidas (talismanes, armas, armaduras y hechizos)** (`tl-v241`, `tl-v245`) Vuelve a leer el save de Arcano y mira «No lo tengo» y Progreso → Misiones.
  - **Talismanes perdidos por misiones** (`tl-v241`, 2026-12-20). Cada misión sabe ahora qué talismanes da; si falla (o se
    salta el paso que lo da), el talismán pasa a «ya no se puede conseguir» con el motivo. Vuelve a leer el save de Arcano (o
    deja que suba el companion). **Mira**: Inventario → No tengo → Talismanes: Magic Scorpion Charm (Seluvis), Daedicar's Woe
    (Rya) y los dos Crossed-Tree (Leda) salen tachados con su motivo, además de Warrior Jar Shard y Millicent's Prosthesis.
    En Progreso → Misiones, Seluvis, Rya, Leda, Nepheli, Millicent, Volcano Manor, Alexander, Jar-Bairn, Thiollier, Queelign
    e Ymir muestran «Recompensas:» con ✓ (la tienes) o ✕ (perdida). Si alguno no cuadra con lo que pasó en tu partida, dímelo.
  - **Armas, armaduras y hechizos perdidos por misiones** (`tl-v245`, 2026-12-20). Lo mismo que los talismanes, ahora con
    138 recompensas en 35 misiones (armas, armaduras, hechizos y cenizas). Vuelve a leer el save de Arcano. **Mira**: en No
    tengo deben salir como perdidos Goldmask's Rags, Gold Bracelets y Gold Waistwrap (Goldmask), Diallos's Mask (Diallos),
    Nepheli Loux Puppet y Dung Eater Puppet (Seluvis), Sword of Night (elegiste las cenizas de Jolán), Queelign's Greatsword
    (elegiste sus cenizas) y Dragonbolt of Florissax y Ancient Dragon Florissax (te quedaste el Flowerstone Gavel). En
    Progreso → Misiones salen con ○ las que aún puedes recoger: sets de Lusat y Azur (Sellen), set de Spellblade (Rogier),
    Magma Whip Candlestick (Patches, tras Tragoth), Cherishing Fingers (Ymir) y lo de Ansbach y Thiollier tras Radahn.
    Dudoso: Diallos (las guías no dicen qué pasa con su máscara si muere fuera de cámara).
- [ ] **Guía: tiendas y personajes** (`tl-v185`, `tl-v189`, `tl-v194`, `tl-v196`) Todo está en guide.html → «Tiendas y personajes».
  - **Guía: tiendas y personajes** (`tl-v185`, 2026-12-17). Abre https://nextgrace.app/guide.html → "Tiendas y personajes":
    busca "Kalé" → su página: sitio en el mapa (el pin debe caer en la Church of Elleh), lo que vende con precio y cuántas
    unidades. Prueba también Twin Maiden Husks (abajo, "Con las campanas de otros comerciantes": lo que venden con la campana
    de cada uno), Finger Reader Enia (armaduras "tras vencer a…" y armas "a cambio de Recuerdo…"), un Comerciante nómada
    (lleva el nombre de la gracia más cercana) y algún NPC con misión (Sellen, Patches: enlace a Progreso y a los pasos en el
    mapa). En la ficha de un objeto que se compra (p. ej. Furlcalling Finger Remedy) debe salir "Lo vende: …" con enlaces.
    Dime si falta algún comerciante o algún precio no cuadra.
  - **Guía: huecos de tiendas y personajes cerrados** (`tl-v189`, 2026-12-17). En https://nextgrace.app/guide.html →
    "Tiendas y personajes": Twin Maiden Husks, cada fila suya dice qué la desbloquea ("al darles la Smithing-Stone Miner's
    Bell Bearing [1]", "cuando ya tengas el tuyo", "si no lo conseguiste en su sitio"); comprueba que cuadra con lo que ves
    en la Roundtable. Nuevas páginas: Melina (Spectral Steed Whistle), Ancient Dragon Florissax (pin en el Grand Altar of
    Dragon Communion, enlace a su misión) y Mausoleo errante (duplicar recuerdos; desde el 18-12 con sus 7 sitios en el mapa:
    comprueba que los pines caen donde los ves en el juego, 6 en la superficie y 1 en Deeproot Depths).
  - **Husks: Glintstone Scrap y Reverse-Bladed Sword** (`tl-v194`, 2026-12-18). En la página de las Twin Maiden Husks,
    Glintstone Scrap dice «al darles la Smithing-Stone Miner's Bell Bearing [1] o Somberstone Miner's Bell Bearing [1]» y
    Reverse-Bladed Sword «añadido con la Tarnished Edition» (igual que el set Steel, la Hefty Scimitar y el set Silver
    Grooved en sus comerciantes). Comprueba en el juego que la Scrap aparece con solo una de las dos campanas.
  - **Guía: todas las filas dicen qué las desbloquea** (`tl-v196`, 2026-12-18). Ya no queda ninguna «tras una condición».
    Mira Sellen, Miriel o Corhyn («tras entregarle Conspectus Scroll», etc.), Boc («tras entregarle Gold Sewing Needle»),
    Hewg («cuando ya tengas el tuyo»), Gowry (Pest Threads «si llevas Valkyrie's Prosthesis»), la Cathedral of Dragon
    Communion (Magma Breath «tras vencer a Magma Wyrm (Mt. Gelmir)») y Patches o Moore («según avance su historia»).
- [ ] **Guía de objetos y descripciones oficiales** (`tl-v146`, `tl-v148`)
  - **Guía de objetos** (`tl-v148`). Hoja → pie de página "Guía" (o en el detalle de un objeto, "Ver ficha en la guía").
    Busca algo en español y en inglés ("daga", "dagger", "piedra de forja"), prueba el filtro de categoría y "Solo lo que me
    falta". Abre varias fichas (un arma, un hechizo, una ceniza, algo del DLC): nombre y descripción oficiales, requisitos,
    "Lo tienes / Te falta", precio de tienda, "Ver en el mapa" cuando hay sitios exactos. Dime si algún dato no cuadra.
  - **Nombre y descripción oficiales en el detalle de cada objeto** (`tl-v146`). Inventario o Equipo → toca varios
    objetos (un arma, un talismán, uno del DLC) con la web en ES y luego en EN: sale la descripción del juego en ese idioma, y en
    ES también el nombre oficial en español.
- [ ] **Mapa: jefes (arena, región y flags alternativos)** (`tl-v159`, `tl-v160`, `tl-v186`, `tl-v289`)
  - **54 jefes de campo que faltaban** (`tl-v289`, 2026-12-26), en su posición exacta.
    Lo viste con el Deathbird de Castle Morne: de los jefes con nombre repetido solo salía el primero. De 154 a 208 jefes.
    Vuelve a leer la partida (hasta entonces los 54 salen pendientes). **Mira**: en el mapa, busca «Deathbird»: 4 pines, el de
    Weeping Peninsula donde lo encontraste, con «🌙 solo de noche»; en Progreso → Jefes de campo, los repetidos llevan «cerca
    de…» y cada uno abre su propio pin; y que no salga pendiente ninguno que ya hayas vencido. El % de completado cuenta los 208.
  - **Jefes en su arena** (`tl-v186`, 2026-12-17). Los 154 jefes salen ahora en el sitio donde los pone el juego (leído
    de sus mapas), no en la gracia o el centro de la región. Mira en el mapa, capa Jefes: Divine Beast Dancing Lion junto a
    Theatre of the Divine Beast, Promised Consort Radahn en lo alto de Enir-Ilim, Midra junto a Discussion Chamber (DLC);
    los dos Death Knight (Fogrift y Scorpion River Catacombs), Glintstone Dragon Smarag y Death Rite Bird en Liurnia, y
    Agheel, Tree Sentinel o Night's Cavalry en Limgrave en su sitio y no amontonados en el centro de la región. Pulsa uno:
    "Jefe · <región>", sin "cerca de". Elden Beast sigue en el Elden Throne. De paso, 18 tesoros de casillas grandes del
    mapa (los que estaban fuera del mapa o en una esquina) quedan en su sitio.
  - **Nombre de región en el mapa** (`tl-v160`, 2026-12-16). Abre en el mapa un jefe de zona sin pin propio, p. ej.
    Progreso → Morgott, the Omen King → mapa: la ventana debe decir "Jefe · en Leyndell, Royal Capital · Región", no
    "PlaceNameLeyndell…". (Siluria ya no sirve de ejemplo: desde `tl-v160` se pinta en su gracia, no en la región.)
  - **Lansseax y Necromancer Garris: flags alternativos** (`tl-v159`, 2026-12-16). Vuelve a leer el save (o deja que
    sincronice el companion). Si mataste a Lansseax en su primer sitio (Abandoned Coffin), en Arcano debe salir vencida, y
    Garris también si ya lo mataste. Si alguno sigue pendiente, abre
    `https://nextgrace.app/#flags=1037510800,1037510810,1041520800,1041520820,9249,31190850`, carga el .sl2 y pega la caja.
- [ ] **Mapa: gracias (subterráneas, mazmorras grandes y Leyndell tras las cenizas)** (`tl-v169`, `tl-v194`)
  - **Gracias subterráneas en el mapa** (datos). Las 19 que faltaban (Siofra, Nokron, Deeproot, Mohgwyn, Astel) y Fractured
    Marika ya tienen pin: 396/396. Capa subterránea: mira Deeproot (Siluria debe salir junto a The Nameless Eternal City, una ruta
    a ella ya pinta el pin), Siofra y Mohgwyn; las de Ainsel/Nokstella se han movido a su sitio. Los tesoros de Siofra y Nokron
    salen en su punto exacto en vez de agrupados en la entrada. Elden Beast se pinta en el Elden Throne. Desde `tl-v169` la gracia
    Deeproot Depths (y Altus Plateau, Consecrated Snowfield) ya no queda tapada por la etiqueta de región del mismo nombre: en
    Deeproot deben salir 6 gracias sobre lo dibujado. Si alguna cae lejos, dime cuál.
  - **Gracias de mazmorras grandes en el mapa** (datos). 104 gracias nuevas (Leyndell, Capital Ceniza, Farum Azula, Haligtree,
    Volcano Manor…) colocadas con WorldMapLegacyConvParam del juego: 376/396. Mira en el mapa East Capital Rampart (al sur-sureste de
    Capital Rampart) y alguna de Farum Azula. Faltan 19 subterráneas (Siofra, Nokron, Deeproot, Ainsel) y la arena de Elden Beast.
  - **Gracias de Leyndell tras las cenizas** (`tl-v194`, 2026-12-17). Al arder Leyndell el juego borra las gracias de la
    Royal Capital y enciende las de la Ashen Capital; ahora, en cuanto hay una gracia de la Ashen Capital, las 9 de la Royal
    Capital cuentan como hechas (también las 4 que no tienen pareja en cenizas: ya no se pueden alcanzar y el save no dice cuáles
    visitaste). Se aplica al volver a leer el save (el companion lo hace solo en cuanto el juego guarda). Mira Progreso →
    Gracias → Pendientes: no debe quedar ninguna de "Leyndell, Royal Capital".
- [ ] **Misiones del juego base con Arcano (pasos, bloqueos y dependencias)** (`tl-v139`, `tl-v145`, `tl-v152`, `tl-v153`) Vuelve a leer el save (o deja que suba el companion) y repasa Progreso → Misiones de NPC con los dos personajes. Puntos concretos:
  - **Misiones de NPC del juego base** (`tl-v139`–`tl-v145`, 33 NPC). Lo mismo con los dos personajes (el Astrólogo
    avanzado y el Profeta a medias). Fíjate sobre todo en:
    - Seluvis: ¿se marca el paso de dar la poción (a Nepheli o a Gideon)? Es el flag menos seguro.
    - Yura y Rogier: no tienen página en la guía de referencia, solo están revisados contra los scripts del juego.
    - Dung Eater, paso "celda": ¿se marca después de abrir su celda en la Ciudad Subterránea (flag 35008564)? Si no, hay
    que cambiar la condición.
    - Millicent, "Commander O'Neil": debe marcarse al matar al jefe, no al recibir la aguja reparada.
    - Millicent y Gowry (datos, 15-12): Millicent tiene ahora 11 pasos como la guía (iglesia, aguja a Gowry, curarla, hablar
    con ella curada, cabaña de Gowry, prótesis…). Con Arcano, Gowry ya no debe mandarte a la cabaña a ver a Millicent:
    con Arcano la misión de Gowry debe salir completada (Rob vio el 15-12 que Gowry ya solo se lamenta: los pasos de
    la cabaña y la prótesis son opcionales desde assets 11815d0).
  - **Misiones contrastadas con Fextralife y Let Me Guide You** (datos, 2026-12-15, sin versión de la web). Progreso →
    Misiones de NPC: Gurranq tiene ahora 9 Deathroot (faltaba la sexta) con la recompensa de cada una; Hornsent marca el
    Cross Map al hablar con él en Three-Path Cross; en Freyja ya no sale un "regalo" suelto (el escudo va con la carta).
    Dudas donde las fuentes no coinciden y el juego no lo aclara del todo, por si lo has visto jugando:
    - Fia: ¿te pidió el favor de la daga al llegar a Altus (Kat) o al empezar el festival de Radahn (Fextralife)?
    - Blaidd: ¿acabó encerrado en el evergaol al darle la blade a Ranni (lo que tenemos) o nada más vencer a Radahn?
    - Leda: ¿apareció en Highroad Cross nada más entrar en Scadu Altus o solo después de Rellana?
    - Thiollier: tras beber el néctar de St. Trina, ¿te invadió él? Si es así añado ese paso.
    - Nepheli: ¿hizo falta vencer a Morgott para que se sentara en el trono de Stormveil?
  - **Bloqueos de misiones** (`tl-v153`). Progreso → misiones: Nepheli, Goldmask, Volcano Manor y Rya muestran "⛔ Bloqueo:" y
    Boggart "Depende de:" (hablar antes con Rya). Con un personaje que mató a Rykard sin terminar a Rya, su misión sale «fallida».
    Si sabes de otro bloqueo, dímelo y lo añado a la base (gamedata/quest_locks.json).
  - **Kenneth y Gostoc dependen de Nepheli** (datos, 2026-12-17, assets 46c45a4, sin versión de la web). Vuelve a leer el
    save (o deja que sincronice el companion). En Arcano, Nepheli, Kenneth Haight y Gatekeeper Gostoc deben salir como
    fallidas con "⛔ Bloqueo:". Sacado de los scripts del juego: Kenneth (evento 3599) y Gostoc (3279) solo se mudan al trono
    cuando Nepheli está sentada en él. Kenneth además exige hablar con él en Fort Haight (ese paso ya no es opcional).
    Además, nuevos avisos "Depende de:" sacados del juego en Rya, Jar-Bairn, Diallos, Gowry, Leda, Sellen, Hyetta e
    Irina & Edgar: mira que el texto tenga sentido con lo que viviste en tu partida.
  - **Thops: paso de la llave** (datos, 2026-12-17, assets 2eca863, sin versión de la web). Vuelve a leer el save (o deja
    que sincronice el companion). En Arcano, Thops debe marcar "Darle la segunda Academy Glintstone Key" hecho y pedir
    "Encontrarlo en la Academia" (cadáver junto a Schoolhouse Classroom: Thops's Barrier). Antes usaba un flag temporal del
    diálogo que el juego borra al volver a hablarle.
  - **Flags de diálogo que el juego borra** (datos, 2026-12-17, assets b42e2c5). Revisados Boc, Roderika, Rogier, Leda,
    Hornsent, Florissax y Gideon. Solo fallaban dos: Boc "Encontrarlo junto a Bellum Church" (ahora cuenta lo que oíste
    allí o haberlo visto ya en Altus/Leyndell) y la recompensa del Hornsent (también cuenta tener la Furnace Visage). El
    resto ya tenía un flag permanente de respaldo. Tras releer el save, mira esos dos pasos en Arcano.
  - **Paso de Astel en la misión de Ranni** (`tl-v152`). Recarga la web (sin volver a abrir el .sl2) con Arcano → Progreso →
    Ranni: "Vencer a Astel" sale ✓ o ✓* (deducido), no ○.
  - **Bloqueo de Nepheli Loux** (datos, sin versión de la web). Progreso → misión de Nepheli: el aviso menciona el bloqueo al
    quemar el Árbol Áureo y al vencer a Maliketh sin The Stormhawk King; en un personaje que la haya perdido así sale como
    «fallida».
  - **Texto del paso de la puerta de Hyetta** (datos). Progreso → Hyetta → "Reunirte con ella ante la puerta": ahora dice
    Mohg, the Omen (Cathedral of the Forsaken) y el altar detrás del cofre, no Mohg, Lord of Blood.
- [ ] **Misiones del DLC (Leda, Ymir y Jolán, Ansbach)**
  - **Aliados de Leda tras Enir-Ilim** (datos, 2026-12-16, assets d346448). Tras releer el save, en Arcano deben salir
    completas Freyja (su paso de Enir-Ilim cuenta también si la venciste: su espadón + Leda's Sword), Moore (nuevo paso final:
    Moore's Bell Bearing; el Black Syrup pasa a opcional) y Leda (el combate final es ahora un paso obligatorio).
  - **Ymir y Jolán: pasos tras Metyr** (datos, 2026-12-16, assets 2e01cf7, sin versión de la web). Vuelve a leer el save
    (o deja que sincronice el companion). En Arcano, Count Ymir & Jolán debe marcar "Vencer a Metyr" hecho y pedir "Vencer a
    Jolán y a Ymir" (trono de Ymir → invasión de Jolán → Ymir); después "Elegir con Jolán" (descansa, está desplomada en su
    columna). Se detectan por objetos: drops de Ymir y Sword of Night o sus cenizas.
  - **Ansbach en Enir-Ilim** (datos, assets `2ae069a`, 2026-12-19, sin versión de la web). Progreso → Misiones de NPC →
    Sir Ansbach → paso "Reencontrarlo en Enir-Ilim": pasos numerados (gracia Divine Gate Front Staircase → bajar las escaleras,
    está junto al ascensor) y pin en esa gracia en la capa "Misiones" (tu marcador "ansbach" cae ahí; el MSB del juego lo pone
    en el mismo sitio). Mira que el pin y el texto cuadran con lo que ves.
- [ ] **Lore, borradores del piloto** (`tl-v151`). Abre https://nextgrace.app/guide.html?draft=1 → "Historia y personajes":
  Godrick, Rennala, Ranni, Radahn y Malenia, en ES y EN. Revisa que los hechos sean correctos (puedes contrastar con
  Grace Given) y el tono. Dime cuáles apruebas (pasan a públicos) y qué cambiarías.
  Desde `tl-v271` están reescritos como crónica del propio mundo (sin mencionar el juego ni los objetos como fuente) y con
  tono más grave; la frase de la ropa de Rennala ya no existe. Voz aprobada por Rob el 21 dic.
  Segunda tanda (`tl-v273`, borradores): Morgott, Godfrey, Mohg, Maliketh y Rykard. Revísalos; si están bien, se escribe el resto
  de seguido. Los nombres en español siguen los textos del propio juego (Torre sagrada, putrefacción roja, Caballeros
  Imputrescibles, Muerte Escrita…).
- [ ] **Modo sin spoilers (web, consejero, Claude y lore)** (`tl-v188`, `tl-v195`, `tl-v274`) Necesita un personaje que no haya descubierto todo; con tus partidas actuales no se puede probar bien.
  - **Modo sin spoilers** (`tl-v188`, 2026-12-17). Rob (21 dic): no puede probarlo con el mapa ya descubierto entero; pendiente de un personaje nuevo o de una prueba aquí con un save sintético. Menú (☰) → "Modo sin spoilers" → activado. En Progreso, abre Jefes
    principales y Jefes de campo: los pendientes de zonas a las que aún no has llegado no deben salir (en su lugar "🔒 N
    pendientes ocultos" con "Mostrar"); los de zonas donde ya has tocado una gracia sí. Lo mismo en Gracias y Objetos únicos.
    En el mapa, los pines pendientes lejos de tus gracias desaparecen (barra "Modo sin spoilers: N ocultos" con "Mostrar
    todo"). En Misiones de NPC, al desplegar una solo salen los pasos hechos y el siguiente. En la Guía, un resumen de lore
    sale tapado hasta pulsar "Mostrar". Dime si el radio (lo que cuenta como "cerca" de una gracia) se queda corto o largo.
  - **Sin spoilers también en el consejero y en Claude (MCP)** (`tl-v195`, 2026-12-18). Con sesión iniciada, abre la web:
    si ya tenías el modo activado en ese navegador, se guarda solo en tu cuenta (compruébalo en otro dispositivo o en el mapa:
    el interruptor sale igual). Consejero: con el modo activo, el informe sale como "desactualizado"; regenéralo y mira que no
    nombre jefes, zonas ni PNJ que no hayas visto (pistas vagas sí, tipo "hay un jefe opcional cerca de…") y que la ruta solo
    use sitios conocidos. "Pregunta tú a una IA" → Copiar: el texto empieza con la regla y el contexto con "# Modo sin
    spoilers ACTIVADO". En Claude con el conector: `pending_bosses`, `missing_items` y `find_places` solo devuelven lo de
    tus zonas descubiertas y dicen cuántos ocultan; pregúntale "¿qué jefes me quedan?" y mira que no se salga de ahí.
    Desactiva el modo y comprueba que todo vuelve a salir.
  - **Lore según tu partida, modo sin spoilers** (`tl-v274`). Activa "Sin spoilers" en el menú y abre en la Guía (modo borrador)
    una ficha de lore: el nombre sale siempre; si no has vencido al personaje avisa de que aún no lo conoces y muestra solo la
    descripción general; lo demás queda en bloques "Estas páginas siguen selladas" que se pueden desplegar. Con un save que ya
    venció a Morgott, Rykard, etc., esos párrafos salen abiertos. Sin el modo, todo el texto se ve como antes. Dime si los
    cortes de cada ficha están donde toca.
- [ ] **Planificador de builds (arma, armadura y talismanes)** (`tl-v147`, `tl-v149`)
  - **Planificador de builds, fase 1** (`tl-v147`). Hoja → pestaña "Build" con cada personaje. Mira que:
    - Sale tu arma de la mano derecha con su afinidad y nivel, y "Ahora" da el mismo AR que el juego (con y sin "a dos manos").
    - Elige otra afinidad o +N y el AR "Con el plan" cambia; compara una o dos con lo que dice el juego al infusionar/mejorar.
    - "Optimizar AR" con, por ejemplo, 10 niveles y tu Vigor actual: los puntos van a los atributos con los que escala el arma.
    - Elige un arma que no tengas (de "Todas las armas"): "Qué te falta" dice dónde está, con "Ver en el mapa", y las piedras.
    - Una afinidad cuya piedra de afilar no tienes dice cuál falta. Cambia de personaje y vuelve: cada uno guarda su plan.
  - **Planificador de builds, fase 2: armadura y talismanes** (`tl-v149`). Pestaña "Build" → "Armadura y talismanes":
    - Con "Usar lo que llevas puesto", la carga (peso / máximo y tipo de rodada) debe coincidir con la del juego, y la
    poise, la absorción y las resistencias de la armadura con lo que marca el juego (las resistencias del juego suman
    además las del nivel: aquí solo la parte de la armadura).
    - Pon un Radagon's Soreseal o un Arsenal Charm: suben los atributos/carga y el AR del plan cambia.
    - Elige piezas o talismanes que no tienes: "Qué te falta" dice dónde están. Un talismán en un hueco que no tienes
    pide Talisman Pouch.
- [ ] **Máximos en la hoja** (`tl-v142`). Hoja → recuadro del personaje: talismanes "n (4)", Grandes Runas "n (6)",
  cargas de frasco "n (14)", mejora del frasco "+n (+12)", ranuras de memoria "n (10)", Scadutree "n (20)", Ceniza
  venerada "n (10)". Vida, PM, aguante y carga siguen como "actual / máx".
- [ ] **Companion y ficha de la cuenta** (`tl-v150`, `tl-v156`)
  - **Partida más antigua que la de la cuenta** (`tl-v156`). Abre en la web una copia vieja del .sl2 (la de Steam Cloud
    antes de que se sincronice): sale en rojo "Esta partida es más antigua que la de tu cuenta…", el diario ya no muestra horas
    ni niveles negativos, y al recargar vuelve la ficha de la cuenta.
    **Tu nota (2026-12-22)**: no salía el aviso. Corregido en `tl-v275`: se escribía en la portada, que se oculta al mostrar la
    ficha. Ahora sale encima de la ficha y la partida vieja se queda en pantalla hasta que recargas. **Vuelve a probarlo.**
  - **Ficha y progreso tras el cambio interno de lectura** (`tl-v150`). Abre el .sl2 en la web como siempre: la hoja,
    Progreso (jefes, gracias, misiones de NPC) y "No tengo" (objetos ya imposibles) salen igual que antes.

### Prioridad media

- [ ] **Consejero: llaves e informe automático** (`tl-v135`, `tl-v192`)
  - **Consejero: llaves que no se gastan** (`tl-v192`, 2026-12-17). El consejero decía que faltaba abrir "el cofre de
    Rennala's Full Moon" porque Gabriell aún tiene la Discarded Palace Key. Ahora la línea de objetos clave dice qué abre cada
    llave que se queda en el inventario y si su recompensa ya está (Discarded Palace Key → Dark Moon Ring), y el prompt avisa de
    que las recompensas de los recuerdos solo salen de Enia (si tienes el Carian Regal Scepter, elegiste eso en vez de Rennala's
    Full Moon). Pide un informe nuevo de Gabriell (*Otra opinión* o al abrir el save): no debe mandarte a ese cofre.
  - **Consejero automático y cola** (`tl-v135`). Abre un save nuevo: el informe empieza solo. Cierra la pestaña a mitad,
    vuelve a los 2 minutos: el informe está guardado (lo termina el servidor).
- [ ] **Retirar un marcador tuyo** (`tl-v134`). Mapa → abre un marcador que hayas propuesto → "Retirar mi marcador": desaparece.
  **Tu nota (2026-12-22)**: ponía "Borrar marcador", porque como administrador veías siempre ese texto. Corregido en `tl-v275`: en
  los tuyos pone "Retirar mi marcador"; en los de otros sigue "Borrar marcador". **Falta confirmar** que desaparece al pulsarlo.
- [ ] **Gracias del sur y este del DLC**. Cuando descubras Cerulean Coast, Jagged Peak o Rauh, mira si sus gracias caen en
  su sitio en el mapa; si no, coloca ahí anclas (como hiciste con las cinco primeras).

### Pendiente de ti (no son pruebas)

- [x] Límite de gasto mensual en Anthropic (Rob, 2026-12-21).
- [x] Regla de rate limiting de Cloudflare en `/api/advice*` (Rob, 2026-12-21: 3 peticiones pasan y la 4.ª da 429).
- [x] Hotlink Protection en Cloudflare (Rob, 2026-12-21: activada).

### Ya comprobado

Lo que ya probaste (con la fecha y lo que dijiste), para no perderlo de vista.

- [x] **Ruta de la Crystal Spear** ✓ 2026-12-31 («me cuadra») (`tl-v308`, `tl-v309`, 2026-12-31, lo pediste). Pasos desde la gracia
  Sellia Hideaway (o desde Church of the Plague) hasta el muro ilusorio junto al cadáver con Preserving Boluses. Marcada ok en
  `data/obtain.json`: ya la ven todos, sin «✎ Borradores».
- [x] **Ruta al Minor Erdtree de Mt. Gelmir** ✓ 2026-12-27 («sí he llegado») (`tl-v299`, 2026-12-27, lo pediste). Pasos desde la gracia
  Road of Iniquity (en Torrent, al este, ladera abajo; no se entra por Seethewater Cave) en Leaden Hardtear y Cerulean Hidden Tear
  (`data/obtain.json`, marcados ok, y texto del mapa) y en la página de Guía del Ulcerated Tree Spirit (Mt. Gelmir). Las dos
  lágrimas cuentan ahora como drops en el filtro «Origen» del mapa. El último tramo no tiene más referencias: no las inventamos.
- [x] **Las cenizas mejoradas ya no son pendientes** ✓ 2026-12-26 («ya no salen como +1, perfecto») (`tl-v295`, 2026-12-26, lo pediste). Cada ceniza de espíritu cuenta una sola vez y
  vale tenerla a cualquier nivel. Fallaban dos por cómo escribe el juego sus nombres: Miranda Sprout Ashes +1 y Winged Misbegotten
  Ashes de la +1 a la +10 (y, si subías esta última, la básica salía pendiente). **Mira**: con Arcano, que en Caelid Catacombs
  no salga Miranda Sprout Ashes +1 y que en «No tengo» → Cenizas no haya ninguna con «+».
- [x] **Mapa a resolución completa** ✓ 2026-12-22 (marcado en la lista de pruebas) (teselas `20261212`). Abre el mapa y haz zoom máximo en Limgrave, Leyndell y el Reino
  de las Sombras, y luego en el subterráneo (Siofra, Raíz Profunda, Nokron, Mohgwyn): todo nítido, sin cuadros blancos,
  sin casillas desplazadas ni un Leyndell quemado, y los pines de gracias y jefes encima de su dibujo.
- [x] **Boggart bloqueado por Rya** ✓ 2026-12-22 (marcado en la lista de pruebas) (datos, 2026-12-17, assets bd5c85c, sin versión de la web). Vuelve a leer el save (o
  deja que sincronice el companion). En Arcano, Boggart debe salir **fallida** con "⛔ Bloqueo:" (no hablaste con Rya en
  Liurnia antes de que se fuera al Volcano Manor; sin eso Boggart solo ofrece "Leave"). Con otro personaje que sí hablara
  con Rya, Boggart debe pedir "Pedirle el collar de Rya" y luego las gambas.
- [x] **Misiones de NPC del DLC** ✓ 2026-12-22 (marcado en la lista de pruebas) (`tl-v143`, `tl-v145`). Abre el .sl2 con el personaje que tiene el DLC → Progreso →
  "Misiones de NPC" → filtro DLC. Para Leda, Ansbach, Thiollier, Hornsent, Moore, Freyja, Igon, Ymir y Jolán, Florissax y
  Queelign, mira que los pasos en ✓ son los que ya hiciste y que "siguiente" es lo que te toca. Ojo con Queelign: ¿sus dos
  invasiones se marcan al vencerlo o ya al hablar con él? Con un personaje sin DLC, no debe salir ninguna misión del DLC.
- [x] **Pasos de misión que ya no se pueden hacer** ✓ 2026-12-22 (marcado en la lista de pruebas) (`tl-v157`). Con el Profeta (Arcano): Progreso → Misiones de NPC →
  D, Hunter of the Dead debe salir completada 3/3, con "Darle la Weathered Dagger" tachado, ✕ y la etiqueta "ya no se
  puede". Mira si alguna otra misión pasa a completada o muestra un ✕ donde no toca (eso sería un paso opcional mal
  ordenado en los datos).
- [x] **Patches tras unirte al Volcano Manor** ✓ 2026-12-22 (marcado en la lista de pruebas) (datos). Scenic Isle pasa a opcional: si te unes al Manor antes, Patches se lo
  salta. Recarga el save: Progreso → Patches debe pedir "Verlo en el Volcano Manor" (vestíbulo, cerca de Tanith). Habla con él,
  descansa y búscalo en el pasillo ante la sala de Elemer (The Shaded Castle) para las Dancer's Castanets.
- [x] **Final de Boc** ✓ 2026-12-22 (marcado en la lista de pruebas) (datos). Recarga el save: Progreso → Boc ahora pide "Darle la Gold Sewing Needle" (no las Golden Tailoring
  Tools, que era un error) y tiene los pasos opcionales "Dejar que te llame señor", "Oírle hablar de renacer" y "Decidir su final:
  Larval Tear o You're Beautiful".
- [x] **Final de Florissax** ✓ 2026-12-22 (marcado en la lista de pruebas) (datos). El último paso ("Volver con ella tras Bayle") ahora cuenta también el final sin brebaje
  (Priestess Heart en el Grand Altar) y sus cenizas. Recarga el save: debe salir completada.
- [x] **Companion sin bloqueo de Bitdefender** ✓ 2026-12-22 (marcado en la lista de pruebas) (companion 0.3.0, `tl-v158`). En Frostbite, descarga otra vez el compañero
  (Cuenta → "Subida automática desde el PC") encima del anterior y ejecuta `node nextgrace-sync.mjs --install`: debe decir
  "Quitado el arranque antiguo (NextGrace-sync.vbs)", "Instalado…" y "Arrancado ya en segundo plano". Quita las excepciones de
  Bitdefender si las añadiste, reinicia sesión de Windows y comprueba que Bitdefender no avisa, que en el Administrador de
  tareas hay un `node.exe` y que `%APPDATA%\NextGrace\companion.log` muestra "Vigilando la partida en segundo plano (tarea programada)" (0.3.1;
  `schtasks /Query /TN "NextGrace sync"` confirma que la tarea existe). Juega y guarda: sale "Subido".
- [x] **Texto de Scorpion's Stinger** ✓ 2026-12-22 (marcado en la lista de pruebas) (`tl-v218`, 2026-12-20). Ficha del objeto: "It inside the small shrine" → "It is inside"
  (la errata venía de la wiki; corregida con un override en data/overrides/locations.json para que no vuelva al re-descargar).
- [x] **Subida automática con el compañero de escritorio** ✓ 2026-12-14 (en el chat: «el companion ha funcionado con once»; está instalado en Frostbite y sube solo cada vez que guardas) (`tl-v150`). En Hoppie (necesita Node 20+): descarga
  `nextgrace-sync.mjs` desde Cuenta → "Subida automática desde el PC", ejecuta `node nextgrace-sync.mjs --once`, entra
  con Steam y pulsa Permitir: debe decir "Subido: <tus personajes>". Después `node nextgrace-sync.mjs --install`, reinicia
  sesión de Windows, juega un rato y descansa en una gracia: en `%APPDATA%\NextGrace\companion.log` sale una línea
  "Subido" por cada guardado, y en el móvil el diario y el consejero reflejan lo último. Mira también que en Cuenta →
  Conexiones aparece "Next Grace companion (HOPPIE)" y que Revocar lo para.
- [x] **El móvil muestra lo que sube el PC** ✓ 2026-12-17 (resuelto: la ficha y el mapa del móvil cargan solos lo último que sube el PC; lo comprobaste con «La ficha se actualiza sola», tl-v164) (`tl-v154`). En Hoppie vuelve a descargar el compañero (Cuenta → "Subida
  automática desde el PC"; la versión 0.2.0 sube también la ficha completa) encima del anterior y reinicia sesión de Windows
  (o ejecuta `node nextgrace-sync.mjs --once`). Juega, guarda, y abre nextgrace.app en el móvil con la sesión iniciada: la
  ficha pasa sola a lo último del PC y abajo pone "Ficha de tu cuenta, subida el …". Al volver a la pestaña tras otra
  partida, se actualiza sin recargar.
- [x] **Tick verde de conseguido en los objetos del mapa** ✓ 2026-12-21 (Rob: «parece que funcionan») (`tl-v266`, 2026-12-21, lo pediste). En el mapa, capa de objetos, abre el popup de un sitio con algo que ya tienes. **Mira**: «✓ conseguido» sale en verde (antes gris), y los marcados a mano («✓ marcado a mano») también en verde.
- [x] **Mapa en el móvil más despejado** ✓ 2026-12-21 (Rob: «me encanta») (`tl-v258`, 2026-12-21, opciones 1+3). Abre el mapa en el móvil. **Mira**: arriba
  solo quedan la búsqueda, «Filtros (n)» y 📍. «Filtros» abre una hoja desde abajo con región, estado, tipo de jefe, capas,
  tipos de objeto, el selector de misión y la leyenda; se cierra con «Listo» o tocando fuera. El + redondo abajo a la
  derecha añade marcador (toca el mapa después). Al arrastrar o pellizcar el mapa se esconden la cabecera, la barra y la
  ruta del consejero, y vuelven con «▾ Mostrar controles» arriba; el mapa no debe dar saltos al esconderse o volver. En el
  ordenador todo sigue igual. Dime si prefieres que se escondan también al tocar el mapa, o que no se escondan solos.
  `tl-v263` (Rob: + descentrado, pines que parpadean al hacer zoom): el + es ahora un icono centrado, y los pines
  superpuestos ya no se reordenan durante la animación de zoom (también en el ordenador).
  `tl-v265` (Rob: icono de filtros, hoja caótica): el botón es un embudo con el número de capas; la hoja va por secciones:
  Región y Mostrar como botones seguidos, Capas con un interruptor por capa y sus opciones justo debajo (tipo de jefe,
  tipos de lugar, tipos de objeto, misión), y la Leyenda plegada al final.
  `tl-v268` (Rob: al cargar se veían un momento los filtros antiguos): el diseño móvil se aplica con CSS desde el
  primer pintado, sin esperar a que carguen los datos. **Mira**: al abrir el mapa ya no aparece la barra vieja.
- [x] **Golden Seeds y Sacred Tears en el mapa** ✓ 2026-12-21 (`tl-v249`, 2026-12-20, lo pediste). Vuelve a leer el save (o deja que
  suba el companion). **Mira**: en el mapa, el chip «Mejoras» (antes «Bendiciones») pinta en las Tierras Intermedias un pin
  por cada Golden Seed (42) y Sacred Tear (12): dorado si sigue ahí, apagado si ya lo cogiste. Comprueba un par que sepas que
  cogiste (p. ej. la de la Fourth Church of Marika o la del camino a Stormhill Shack) y que salgan apagados. En Progreso hay
  dos casillas nuevas, Golden Seeds y Sacred Tears, con la lista por región. Cinco salen con «posición aproximada» (semillas
  de Stormveil, Leyndell ×2, Ainsel/Lake of Rot y Haligtree):
  si ves alguna lejos de su sitio, márcala en el mapa y la corrijo.
- [x] **Mapa: objetos que ya no se pueden conseguir** ✓ 2026-12-21 (`tl-v247`, 2026-12-20, Rob vio talismanes perdidos en el mapa sin
  aviso). En los pines de objetos, lo que ya no puedes conseguir sale en gris con borde rojo discontinuo y, en el popup,
  «✕ ya no se puede conseguir» con el motivo, sin el texto de dónde se consigue ni el botón de marcar. **Mira**: Magic
  Scorpion Charm o Daedicar's Woe en el mapa con Arcano (tras volver a leer el save).
- [x] **Claw Talisman paso a paso** (`tl-v238`, 2026-12-20, confirmado por Rob en el juego; texto marcado ok). Ruta nueva desde
  Rampart Tower por el tejado del pilar roto (la de la wiki no llevaba allí).
- [x] **Ruta Crimson Amber Medallion +2** (`tl-v242`, 2026-12-20): reescrita en pasos con lo que contó Rob (rejilla abierta al suroeste de la gracia Leyndell, Capital of Ash, y caer hasta la viga). Confirmada por Rob.
- [x] **Pines de los Minor Erdtree** ✓ 2026-12-21 (`tl-v251`, 2026-12-20, Rob: Leaden Hardtear / Cerulean Hidden Tear). La wiki llama igual a los 11 Minor Erdtree y todos caían en el de Limgrave; ahora cada objeto va al árbol de la región que nombra su texto (44 objetos). Las dos lágrimas de Mt. Gelmir con pasos desde la gracia Road of Iniquity (al este). **Mira**: las dos lágrimas en Mt. Gelmir, y alguna de Caelid/Liurnia en su árbol.
- [x] **Objetos de tienda en el mapa, en el comerciante** ✓ 2026-12-21 (`tl-v250`, 2026-12-20, Rob: Armorer's Cookbook [3] mal situado). Los objetos que vende un solo NPC nombrado en el texto (404) ahora salen en el sitio exacto del comerciante (gamedata/npcguide.json), no en el lugar del texto (antes Fort Haight). Armorer's Cookbook [3] con pasos desde la gracia Fort Haight West. **Mira**: Me faltan → Armorer's Cookbook [3] al norte de la gracia, no en el fuerte.
- [x] **Ruta Ritual Shield Talisman** ✓ 2026-12-21 (`tl-v248`, 2026-12-20): pasos desde la gracia West Capital Rampart (escalinata al sur-suroeste, Valiant Gargoyle, puerta del Royal Colosseum). **Mira**: si la ruta lleva al cadáver.
- [x] **Ruta Graven-Mass Talisman** ✓ 2026-12-21 (`tl-v246`, 2026-12-20): pasos desde la gracia Inner Consecrated Snowfield, con cómo romper el sello de Albinauric Rise (Bewitching Branch o Crystal Darts sobre un Fanged Imp). **Mira**: si se abre el sello y está arriba.
- [x] **Ruta Erdtree's Favor +2** ✓ 2026-12-21 (`tl-v244`, 2026-12-20, Rob: «muy vago»): pasos desde la gracia Forbidden Lands (ascensor a la ciudad, puerta oeste, ascensor de madera, patio con tres Ulcerated Tree Spirits, rama en el suelo). **Mira**: si la ruta lleva al talismán.
- [x] **Haligdrake Talisman (+0, +1, +2) paso a paso** ✓ 2026-12-21 (`tl-v237`, 2026-12-20, Rob: «tampoco está bien explicado»). Pasos
  numerados desde una gracia: +0 desde Seaside Ruins bajando a la playa con Torrent por la corriente de viento; +1 desde
  Leyndell Catacombs (ascensor, dos muros ilusorios; **confirmada por Rob** el 20-12, tl-v243: salida sureste y a la derecha); +2 desde Dynasty Mausoleum Entrance (tumbas junto al lago de sangre,
  bajo un cuervo gigante). En la guía y en el popup del mapa. **Mira**: que los pasos cuadran con el juego.
- [x] **Pearldrake Talisman +3 paso a paso** (`tl-v231`, confirmado por Rob en el juego el 2026-12-20; texto marcado ok, 2026-12-20, Rob: «no menciona ninguna gracia»). En el mapa
  (popup del pin) y en la guía, ahora son 5 pasos: palanca del séptimo piso, gracia Storehouse, Fourth Floor, barandilla al
  este, salto a los pies de la estatua y caída a su cabeza (tercer piso). Texto propio en `data/overrides/locations.json`
  (en) + `data/locations_es.json` (es) + `data/obtain.json`; datos contrastados con Fextralife (solo hechos). En el mapa, los
  textos con pasos «1. … 2. …» salen ahora uno por línea. **Mira**: que los pasos cuadran con el juego.
- [x] **El mapa se actualiza solo con tu último save** ✓ 2026-12-21 (`tl-v230`, 2026-12-20). Recarga una vez (https://nextgrace.app/sw.js debe
  decir `tl-v230`). Con la sesión de Steam iniciada, deja el mapa abierto en la capa "Me faltan" y coge un talismán en
  Frostbite hasta que el juego guarde: en 1 minuto como mucho (hasta 5 si llevabas rato sin cambios) sale arriba «Mapa
  actualizado con tu última partida…» y su pin desaparece, sin que se muevan el zoom, la posición, la capa ni los filtros. Si
  tienes un popup abierto o estás escribiendo en el buscador, espera a que lo cierres. Con la ficha y el mapa abiertos a la
  vez en el mismo navegador, se actualizan los dos (solo uno de ellos pregunta al servidor).
- [x] **Búsqueda por palabras sueltas** ✓ 2026-12-21 (`tl-v228`, 2026-12-20). En la guía (objetos y personajes), el mapa, el inventario y los
  listados de Progreso, escribe `Carian Sword` (o `sword carian`, o `sorc sw`): debe salir Carian Sorcery Sword. Todas las
  palabras tienen que estar en el nombre, en cualquier orden; no importan mayúsculas ni tildes (`hechiceria` = `hechicería`).
- [x] **¿Dónde estoy?** ✓ 2026-12-21 (`tl-v207`, 2026-12-19). Deja que el companion suba el save (o vuelve a abrirlo) y abre el mapa:
  botón "📍 ¿Dónde estoy?" junto a "+ Añadir". Llévalo al sitio de la última gracia en la que descansaste, con un pin blanco
  que late y un popup "Tu última gracia"; cambia de capa sola si estás en el Subsuelo o en el DLC. En la ficha, fila nueva
  "Última gracia" debajo de Muertes: tócala y abre el mapa ahí. **Lo que hay que confirmar**: que la gracia que sale es
  de verdad la última en la que descansaste (el save la guarda como id de entidad + 1000; si sale otra, dímelo con el nombre
  de las dos). El consejero también la nombra ahora ("Última gracia de descanso"); antes esa línea no salía nunca.
- [x] **Scadutree Fragments y Revered Spirit Ashes** ✓ 2026-12-21 (`tl-v193`, 2026-12-17). Deja que el companion suba el save (o vuelve a
  abrirlo) → Progreso: dos casillas nuevas, "Scadutree Fragments X / 50" y "Revered Spirit Ashes Y / 25". Tócalas: lista de
  los que faltan por zona, cada uno "Cofre / En el suelo / Lo suelta un enemigo · cerca de <gracia>", con tu bendición actual
  y los que tienes sin usar. Toca una fila: abre el mapa del DLC con su popup. En el mapa, capa "Bendiciones": dorado =
  pendiente, apagado = cogido; ×2 si da dos. 13 de los 69 sitios (drops de enemigos y algunos sueltos) están en posición
  aproximada (lo dice el popup): dime si alguno cae lejos de donde está de verdad. Comprueba que el X / 50 cuadra con lo que
  has gastado + lo que llevas. Desde Claude, `missing_items` con categoría "scadutree fragment" o "revered spirit ash".
  `tl-v197` (18 dic): el fragmento "cerca de Ellac River Downstream" era el Shadowpot del cementerio de Scorched Ruins; ahora
  sale junto a esa gracia (al este), igual que el de Cliffroad Terminus (al suroeste).
  `tl-v198` (18 dic): cada fila (y cada popup del mapa) dice ya con texto propio dónde está: cruz de Miquella, estatua de
  Marika, altar, cadáver, Shadowpot, Lesser Golden Hippopotamus, cómo llegar (data/overrides/blessings.json, contrastado con
  las listas de la comunidad). El de "cerca de Dragon's Pit" son los 2 de la estatua de la Church of Consolation; el de
  "Lamenter's Gaol" lo lleva un Lesser Golden Hippopotamus delante de su entrada. 15 textos llevan "(por confirmar)" porque
  hay dos sitios muy juntos y no sé cuál es cuál: dime cuáles cuadran.
  `tl-v201` (18 dic, Rob): el fragmento de la cueva al norte de Cerulean Coast West es el flag 2047407100 (su marcador cae
  encima); el que estaba ahí era el del Lesser Golden Hippopotamus de Charo's Hidden Grave (pin aproximado). Intercambiados. `tl-v202`: el hipopótamo, en el sitio del marcador de Rob.
  `tl-v203` (18 dic, Rob: "muy breves"): los 12 que le faltan a Arcano (7 fragmentos, 5 cenizas) con pasos numerados desde
  una gracia; cada fila y popup lleva "Buscar vídeo" (búsqueda en YouTube del objeto + gracia). `tl-v204`: los 69 sitios
  con pasos numerados desde una gracia.
  `tl-v205`: la etiqueta "cerca de" es la gracia desde la que empiezan los pasos. `tl-v206`: tres cenizas de Scadu Altus
  reasignadas. `tl-v212` (19 dic): el fragmento de la estatua tapada (Belurat, flag 20007820) empezaba en First Rise; ahora
  la ruta sale de Spiral Rise por las cornisas hasta el patio de Belurat. `tl-v213`: pasos reescritos con los de Rob (confirmado).
  `tl-v214`: el Shadowpot de Rauh (flag 2046477960) no está en una cueva: ruta por el edificio de los dos faroles → puerta
  alta → agujero cuadrado. Rob lo encontró y puso marcador (pin movido ahí). `tl-v215`: ceniza del Shadowpot de Rauh oeste
  (2044467950): está arriba del ascensor, no el Shadowpot de abajo. `tl-v216`: pasos de Rob del tramo Bloodfiends → ascensor y
  pin en su marcador (confirmado).
  `tl-v217`: cueva de Cerulean Coast West: dos cadáveres, el fragmento en el del fondo (Rob lo confirmó; tenía cogido el de
  la entrada, por eso parecía un fallo del flag).
- [x] **Progreso → mapa: gracias, jefes y objetos** ✓ 2026-12-21 (Rob confirmó las gracias) (`tl-v191` + `tl-v194`, 2026-12-18). En la ficha → Progreso, el nombre de
  una gracia, un jefe (principales, de campo, remembranzas) o un objeto único ya no abre la wiki: abre el mapa centrado en él
  con su popup ("Gracia · zona · visitada/pendiente", "Jefe · zona · vencido/pendiente", "Objeto · Cofre/en el suelo ·
  conseguido/pendiente"); el título del popup es el que lleva a la wiki. Mira en concreto Margit y Godrick (hay gracias con
  su nombre: debe salir "Jefe"). Una gracia sin coordenadas cae en el pin de su zona; un objeto sin posición extraída del
  juego sigue yendo a la wiki directamente.
- [x] **% de completado y logros de Steam** ✓ 2026-12-21 (Rob ya estaba al 100%) (`tl-v187`, 2026-12-17). Con la sesión de Steam iniciada, abre la ficha →
  Progreso. Arriba, "Completado": un % global del personaje (media de gracias, jefes, objetos únicos, zonas de mapa,
  misiones y colección, todas con el mismo peso) con su desglose. Abajo del todo, "Logros de Steam": X / 42 y el %, los
  pendientes de más a menos comunes (con el % de jugadores de Steam que lo tienen), los ocultos plegados (spoilers) y los
  desbloqueados con su fecha. En un logro de jefe pendiente debe decir si este personaje ya lo venció y enlazar al mapa; los
  "Legendary…" llevan a lo que falta en Inventario. Comprueba que el número cuadra con tu perfil de Steam. Si sale "los
  detalles de juego de tu perfil son privados", es la privacidad de Steam (Perfil → Editar → Privacidad).
- [x] **Todos los pasos de misión en el mapa** (✓ Rob, 17 dic) (`tl-v170`, 2026-12-17). Capa "Misiones" con el filtro "Todo": salen todos
  los pasos con lugar (azul = pendiente, azul brillante = siguiente, verde ✓ = hecho, rojo ✕ = fallido o ya imposible).
  "Pendiente" deja solo los siguientes pasos y "Hecho" los hechos y fallidos. Elige una misión en el desplegable de debajo
  (o "Ver solo esta misión" en un popup): pines numerados, línea punteada en orden, y debajo los pasos sin lugar en ese
  mapa (los de otra capa se pueden pulsar). En Progreso, cada misión tiene "Ver los pasos en el mapa".
- [x] **Misiones en el mapa del móvil** (✓ Rob, 17 dic) (`tl-v169`, 2026-12-17). En el móvil, con la sesión de Steam iniciada y sin pasar
  por la ficha, abre el mapa: debe salir tu personaje (el que subió el companion) y la capa "Misiones" con sus pines.
  También vale la ventana de un jefe de región, p. ej. Progreso → Morgott, the Omen King → mapa: "Jefe · en Leyndell,
  Royal Capital · Región".
- [x] **Objetos clave entregados cuentan como conseguidos** (✓ Rob, 17 dic) (`tl-v167`–`tl-v170`, 2026-12-17). También en Progreso → Objetos únicos → Pendientes, en el mapa y en la guía. Incluye bell bearings dadas
  a las Twin Maiden Husks y libros de oraciones y pergaminos dados a Corhyn, Miriel, Sellen o Seluvis. Deja que el companion suba el save de
  Arcano (o vuelve a abrirlo) → Inventario → "No tengo" → Clave: ya no salen Alexander's Innards, Dark Moon Ring,
  Fingerslayer Blade, Cursemark of Death, Valkyrie's Prosthesis, Weathered Dagger, Seedbed Curse, Deathroot, Shabriri
  Grape… En "Tengo" → Clave llevan borde y ↪ dorados (`tl-v171`, Rob eligió la etiqueta dorada) y el detalle muestra el chip "Entregado" y a quién se lo diste. Si algún objeto
  de la lista lo tienes de verdad en el inventario, o alguno que diste sigue en "No tengo", apúntalo aquí.
- [x] **Diallos tras Rykard** (✓ Rob, 17 dic) (datos, assets 8117c0c, 2026-12-17, sin versión de la web). Vuelve a leer el save de Arcano
  (o deja que el companion lo suba) → Progreso → Misiones de NPC: Diallos sale en "Fallidas" con "⛔ Bloqueo: Si vences a
  Rykard antes de que Diallos se mude al Volcano Manor…" y ya no te manda a Academy Gate Town. En Gabriell y en partidas
  nuevas la misión muestra el aviso "Hazla antes de vencer a Rykard".
- [x] **Gideon tras Maliketh** (✓ Rob, 17 dic) (datos, assets 9493e60, 2026-12-17, sin versión de la web). Vuelve a leer el save de
  Arcano (o deja que el companion lo suba) → Progreso → Misiones de NPC: Gideon sale en "Fallidas" con "⛔ Bloqueo: Al vencer
  a Maliketh…", y en Nepheli el paso "Preguntar a Gideon por ella" sale tachado (✕) si no lo hiciste. Las pistas de Gideon
  dicen ahora dónde está (Roundtable Hold, su sala de estudio, con Ensha en la puerta).
- [x] **La ficha se actualiza sola sin mover la vista** (✓ Rob, 17 dic) (`tl-v164`, 2026-12-17). Con la sesión de Steam iniciada, deja la
  ficha abierta en el portátil y juega en Frostbite hasta que el juego guarde (el companion sube el resumen). En un minuto
  como mucho debe salir "Ficha actualizada…" y cambiar los datos sin recargar: misma pestaña, mismo personaje, el filtro y
  la búsqueda del inventario intactos, lo desplegado (misiones, armas al máximo, explicaciones del glosario) sigue abierto y
  el scroll no se mueve. Si estás escribiendo en un campo o tienes abierto el panel de cuenta, espera a que termines.
  Antes de probar, recarga una vez la web para coger la versión nueva (https://nextgrace.app/sw.js debe decir `tl-v164`).
- [x] (2026-12-17, Rob: funciona bien) **Motivo del fallo en las misiones fallidas** (`tl-v165`, 2026-12-17). Recarga la web (sw.js debe decir `tl-v165`) y
  vuelve a leer el save (o deja que sincronice el companion; coge el código nuevo en 15 min como mucho). En Arcano, despliega
  una misión del grupo "Fallidas" (Nepheli, Kenneth, Boggart…): arriba del todo debe salir en rojo "✕ Motivo del fallo:" con
  el bloqueo que se cumplió en tu partida, y ese bloqueo ya no se repite abajo como "⛔ Bloqueo:". Si sale "Vuelve a leer la
  partida para ver el motivo", es que la ficha viene de antes de esta versión.
- [x] **Capa "Misiones" del mapa** (✓ Rob, 17 dic) (`tl-v140`). `map.html` → activa la capa Misiones: cada misión activa tiene un pin donde
  está su siguiente paso, y el pin abre la misión correcta.
- [x] **Boc tras la Ashen Capital** (datos; Rob lo confirmó en el juego el 14-12). No se bloquea: sigue en East Capital Rampart aunque no salga en el mapa; activa esa
  gracia de la Ashen Capital y habla con él. El paso "Hablar con él en Leyndell" ya lo explica.
- [x] **Textos de ubicación que solo puedes dar tú** (resuelto con Rob el 17 dic: Erdtree Prayerbook, The Carian Oath y Fugitive Warrior's Recipe [5] son contenido recortado; Meeting Place Map, en la entrada de Raya Lucaria; ya en data/overrides/locations.json) (hilo "Review unsure location texts"): dónde se consigue cada uno de
  estos 12: Erdtree
  Prayerbook, The Carian Oath, Fugitive Warrior's Recipe [5],
  Meeting Place Map.

## Architecture

- **Everything in the browser** to read the save: `src/ersave.js` (parser), `src/rules.js` (game rules, pure), `src/icons.js` (item pictures), `src/app.js` (sheet UI), `map.html` (map), `src/marks.js` (manual marks, localStorage), `src/cloud.js` (account layer), `src/glossary.js` (explanations + wiki links, `es`/`en`), `src/i18n.js` (translation: Spanish strings are the keys, `T("text", …args)` with `{0}`; in HTML `data-i18n`, `data-i18n-ph`, `data-i18n-title`; `I18N.apply()` on load, `I18N.locale()` for numbers and dates). PWA (`sw.js`; bump `VERSION` on every change; currently `tl-v270`).
- **Deployment**: Cloudflare **Worker with static assets** (not Pages): `wrangler.toml` + `worker/index.js`, which routes `/api/*` to the handlers in `functions/api/**` (written in the Pages Functions shape, in case it goes back to Pages) and serves the rest as files (`html_handling = "none"`, `/` → `index.html` in the worker). `.assetsignore` excludes code, tools and docs. Automatic deploy on every push to `main` (Workers Builds, `npx wrangler deploy`). Bindings live in `wrangler.toml`: D1 `DB` (`tarnished-ledger`), R2 `ICONS`, e-mail `EMAIL`. Secrets in the dashboard: `ANTHROPIC_API_KEY`, `STEAM_API_KEY`, `ADMIN_EMAIL`, `ADMIN_STEAMIDS`.
- **Database (D1)**: `db/schema.sql` (+ `db/migrations/`). Tables: `users`, `sessions` (hashed token, cookie `tl_session` 30 days), `characters` (`char_key = <steamid>:<slot>`, JSON summary; never the .sl2), `marks` (manual marks per character), `markers` (community; `pending|approved|rejected`), `advice` and `advice_log` (advisor), `history` and `advice_jobs` (created lazily by the Worker).
- **Auth**: Steam OpenID (public identity only; name and avatar from the public profile XML, no Web API key). A character can only be synced by the Steam account that owns the save.
- **Game data**: `data/reqs.json` (requirements/scaling from the wiki; workflow `reqs`), `data/locations.json` (where-to-find texts from the wiki; workflow `locations`, monthly; applied to `items.json` `loc` by `tools/apply_locations.py`), `data/overrides/` (manual corrections that always win), `data/items.json` (4184 items, from SaveForge + ER-Save-Editor), `data/flags.json` (event-flag BST; 396 graces, 154 bosses, 318 unique items, 271 map regions), `data/places.json` + `data/map.json` (markers of the eldenring.wiki.gg interactive map, CC BY-SA 4.0), `data/progression.json` (curated table: zones, levels, soft caps, stones, bell bearings), `data/user_markers.json` (legacy static markers). Workflow logs are committed (`tools/*_log.txt`) because Actions logs cannot be read from every environment.
- **Art**: `icons/*.webp` (2858 icons from the wiki) and `icons/map/*.webp` (4K backgrounds). FromSoftware's art: private repo only; the icon workflows refuse to run on a public repo. Must be purged from the history before opening the repo.

## Save format (what was hard to find)

- BND4, header 0x300; 10 slots × (MD5 0x10 + 0x280000); UserData10 after them (active slots +0x1954, profiles +0x195E stride 0x24C: name, level +34, playtime +38; SteamID +4).
- Slot: GaItem map (0x1400 entries), PlayerGameData 0x1B0 (attributes, runes, UTF-16 name, class, keepsake, +0xBE talisman pouches, +0xBF a spirit-ash level (it went 0→3→4 while Godrick's rune stayed equipped; it was misread as the Great Rune until 2026-11-04). The equipped Great Rune is in EquippedItems+0x84 (goods handle 0xB0000000 | 191–196, 0 if none; right after the pouch), not in the equipment id table (slot 10 reads 0xFFFFFFFF) nor in event flags 9800–9809 (those pick random NPC placements; misread as the rune until 2026-12-11), +0xF7 rune active, +0xF9/+0xFA flasks), equipment blocks, inventory (12-byte records), spells, quick slots and pouch (as GaItem handles), storage, 29 bytes of scalars (deaths, last grace = BonfireWarpParam bonfireEntityId + 1000, flags.json graces[].ent), event flags 0x1BF99F.
- Event flags: `block = id/1000 → pos` (SaveForge's BST table); byte = pos·125 + (id%1000)/8; bit = 7 − (id%1000)%8.
- Weapon id = base·10000 + affinity·100 + level; somber max +10, normal +25.

## Decisions

- The save is never uploaded: only a summary per character (level, attributes, gear, weapons with level, stones, spells, talismans, ashes, key items, progress). `Cloud.summarize` is the complete list.
- Steam Cloud: there is no download API for third parties (ICloudService only works for your own AppID; download ids are opaque). Solution: a button that opens `store.steampowered.com/account/remotestorageapp/?appid=1245620` plus "Open .sl2". No credentials, no scraping.
- Map: MapGenie's idea (glyphs by type, filters, states), never its icons or data.
- Moderation: proposals stay pending until a moderator approves; moderators publish directly (with a checkbox to send as pending, for testing).
- Advisor: not an MCP that queries Claude, but a report the Worker generates with the API and caches in D1 (1 h between reports, 5/day; moderators unlimited). Default model `claude-opus-5-5` (`ADVICE_MODEL`; lab of 2 Nov: Opus finishes in 2.5–4.3k output tokens with clearly better reports, Sonnet 5.5 burns 8k+ thinking and often returns nothing). `ADVICE_MOCK=1` locally returns the context without spending.
- Advisor, when it runs: automatically after uploading a save whose summary changed (the browser starts it after saving the summary, only for the character on screen; switching character meanwhile queues it). Cache key = hash of summary + language + `PROMPT_VERSION` (bump it when the prompt or the context changes and the next save regenerates by itself). With the same save the button becomes "Another opinion" (asks for confirmation and sends `force: true`). One job per character at a time (`advice_jobs`, the queue; another tab sees "generating…" and polls every 5 s). The POST runs the job right away and streams it; if the page is closed and the Worker dies, the cron (every minute) resumes it, so the report is saved anyway.
- Advisor access, mode: `ADVISOR_MODE` in `wrangler.toml`. **`closed`** (current, access on approval: open to anyone who signs in, each account approved once): only accounts a moderator approves; the gate screen asks for access (e-mail + note) and the Steam library check is shown to the moderator as a hint (`users.owns`). `owners`: every account that owns Elden Ring on Steam is enabled automatically, manual activation for the rest. The rest of the site is open to everyone (Cloudflare Access removed, Nov 2026).
- Advisor access (2 Nov 2026): a Steam login is free, so the right to spend the Claude key is tied to **owning Elden Ring on Steam** (Steam Web API at login) with **manual activation** as the fallback (private game list / false negative: e-mail + note, moderator queue, mail to the admin). Plus caps: global 60/day, 5/day per user, 1 h per character, `max_tokens` 8000, sanitized summaries; outside the code, an Anthropic monthly spend limit and a Cloudflare rate-limiting rule. The advisor never works without a Steam login (Elden Ring on PC is Steam-only, so nobody is excluded).
- Icons: today from the wiki (13 without a page). For the public site they are replaced by icons extracted from Rob's copy of the game (see "Public beta").

## Done (chronological)

1. Parser + sheet (status, equipment, inventory, smithing) and character picker.
2. Wiki icons (PC script + workflow), wiki links, have / don't-have filter.
3. Progress from event flags; map with graces, bosses, places, pending items by place, marker editor.
4. Redesign in the style of the game's menus; hierarchy save → character → Sheet/Map → tabs.
5. Glyphs by type on the map, place filters, visited/pending states, manual marks per character.
6. Equipped Great Rune (EquippedItems+0x84 since 2026-12-11; earlier +0xBF and flags 9800–9807 were wrong).
7. Alpha with account: Steam OpenID, D1, marks sync, character summaries, community markers with moderation; conversion to Worker with assets.
8. Glossary with explanations and links on the sheet; moderation with the "send as pending" checkbox.
9. Progress with tappable tiles → pending/done/all lists by region and link to the filtered map (`map.html#l=boss&t=main&s=todo`); All/Pending/Done selector on the map.
10. Advisor (tab + API + migration 002); streamed answer with heartbeats; report links to the map (`#focus=`).
11. Status: "Unused upgrades" (seeds, unconsumed runes, remembrances, books/scrolls, bell bearings, gloveworts, dragon stones) and level planner (real cost per level, soft caps, runes in items). Smithing: spirit ashes with gloveworts. Progress: session diary (`history` table; snapshot per distinct playtime).
12. "Can I use it?": `tools/fetch_reqs.py` + workflow `reqs` → `data/reqs.json` (requirements, scaling, type, skill, FP/slots; 740/748 weapons). Red/yellow/orange marks (not met / two-handed only / only with equipment bonuses) in inventory, equipment and smithing, usability filter, requirements in the detail, and the advisor receives per-weapon requirements, scaling and usability.
13. English translation of the whole site (sheet, map, glossary, error messages) and of the advisor's report (`SYSTEM_EN`; cache per language).
14. Automatic advisor after uploading a new save, prompt version in the hash, "Another opinion" with confirmation, "generating" state shared between tabs.
15. Public-beta groundwork (see below): location texts from the wiki replacing Fextralife's, manual overrides, GPL-3.0 + credits/legal page, read-only notice, privacy policy and community-marker terms, account deletion, `src/rules.js`/`src/icons.js` split, `docs/ARCHITECTURE.md`, documentation in English.
16. Boss flags fix (11 Dec 2026): Borealis the Freezing Fog stayed pending after the kill because ER-Save-Editor's flag (1054560800) is not the one the game sets; it is 1254560800 (large m60 tile, like the Night's Cavalry Duo; Souls Modding event-flag list). Also dropped 13 more ER-Save-Editor duplicates of SaveForge bosses whose names only differ in spelling (dungeon bosses listed twice, Godfrey's golden shade); flags.json now has 154 bosses. Both live in `tools/extract_flags.py` (`DUPLICATES`, `FLAG_FIX`). Summaries already uploaded keep the old list until the save is read again.
17. Great Rune fix (11 Dec 2026, `tl-v132`; confirmed by Rob with all six runes on 12 Dec 2026): the equipped rune is read from EquippedItems+0x84 (goods handle 0xB0000000 | 191–196) instead of event flags 9800–9809, which turned out to be random NPC placements; every rune now shows by name. `tl-v135`: the sheet restored from the browser (last save kept in localStorage) still had the old flag-based rune; a copy kept before tl-v132 now says "open the .sl2 again" instead. The Borealis/boss fix above shipped in `tl-v131`.
18. DLC blessings on the sheet (11 Dec 2026, `tl-v133`, `PROMPT_VERSION` 8): Scadutree Blessing (PlayerGameData +0xF4, 0–20) and Revered Spirit Ash Blessing (+0xF5, 0–10), offsets from er-save-manager and fromsoftware-rs (right before the Rune Arc byte at +0xF7). Shown in the character box with glossary entries once the save has them or owns DLC items; in the summary as `blessings` and in the advisor/MCP context. Summaries already uploaded get them when the save is read again. Both levels confirmed against Rob's save on 12 Dec 2026.
19. Advisor queue (11 Dec 2026, `tl-v135`): `advice_jobs` is now a D1 queue with owner, attempt id (`run_id`) and `attempts`. The POST still runs the job at once and streams it to the page; if that Worker dies (page closed mid-run, heartbeat silent for 40 s) the job stays queued and a Worker cron (`* * * * *`, `processQueue`) resumes it, up to 3 attempts, with the character's current summary. Only the attempt that owns the job may store the report. The page shows "interrupted, the server will resume it" while it waits.
20. Maximums on the sheet (12 Dec 2026, `tl-v142`, asked by Rob): every counter with a known in-game cap shows it as "value (max)" (muted, tooltip "Maximum obtainable"): talisman slots (4), Great Runes held (the six shardbearer runes), total flask charges (14 = Golden Seeds), flask upgrade (+12 = Sacred Tears, read from the flask item's +N), memory slots (2 + Memory Stones, 10; spells show "memorized / slots"), Scadutree (20) and Revered Spirit Ash (10). HP/FP/SP and equip load keep "current / max". Status: shipped, pending Rob's check on a real save.
21. Alternative boss flags (16 Dec 2026, `tl-v159`): a boss entry in `data/flags.json` can carry `alt` flags; any one set
   counts as defeated (`bossDone` in `src/pipeline.js`, also used by quests and unobtainable rules). Lansseax: 1041520800
   (killed at Rampartside Path) or 1037510800 (killed at her first spot, Abandoned Coffin); Necromancer Garris: 9249 or the
   map's 31190850. Sources: SoulSplitter `Boss.cs`, er-save-manager `event_flags.json`. Rob reported both pending though done.
22. Live sheet refresh (17 Dec 2026, `tl-v164`, asked by Rob): while the tab is visible the sheet checks `/api/sheets` once a
   minute (plus on returning to the tab) and, when the companion has uploaded a newer sheet, re-paints it in place
   (`refreshInPlace` in `src/app.js`): keeps tab, character, inventory filter/search, planner points, open `<details>` and
   glossary tips, inner scrolls and the page scroll. Waits while a field is focused or the account/Drive sheet is open.
   Status: shipped, pending Rob's check.
23. Why a quest failed (17 Dec 2026, `tl-v165`, asked by Rob): `Quests.evaluate` adds `why` to a failed quest (ids of the
   `quest_locks.json` locks whose `when` holds; `[]` = only the quest's own `fail`), `reconcile` keeps it. The quest pane shows
   it in red at the top of the expanded quest ("✕ Motivo del fallo:") and drops that lock from the "⛔ Bloqueo:" list. Results
   from before this version have no `why` and ask to re-read the save. Advisor summary unchanged. Status: done, Rob checked it 17 Dec.
24. DLC blessings (17 Dec 2026, `tl-v193`, asked by Rob): `tools/game/blessings_from_lots.py` (runs in the cloud from the
   assets repo) lists every Scadutree Fragment (50, 46 spots) and Revered Spirit Ash (25, 23 spots) from ItemLotParam_map/_enemy
   `getItemFlagId`, placed from `pickups_pos.json`, the boss reward table (Golden Hippopotamus: 2 fragments) or, for enemy drops
   and unplaced treasures, approximately (m61 tile fit / legacy-dungeon centroid; 13 spots, `approx`). Writes
   `gamedata/blessings_pos.json` (assets → R2) and `data/flags.json` `blessings` (`[flag, count, nearest grace, how]`).
   `prep` stores the picked flags in `progress.bless`; Progress has two tiles (sum of counts) with a list by region (rows open
   `map.html#bless=<flag>`), the map a "Bendiciones" layer (`#b=frag|ash`), marks accept kind `bless`, MCP `missing_items`
   answers category "scadutree fragment" / "revered spirit ash". Summaries read before this show "?" until the save is read
   again. The old hand-made `bolstering` lists in flags.json are unused (12017460 there is an armour piece, not a fragment).
   Status: shipped, pending Rob's check.
25. "¿Dónde estoy?" (19 Dec 2026, `tl-v207`, asked by Rob): the save's last grace (`lastGrace`, the 29 scalars after deaths)
   is the grace's BonfireWarpParam `bonfireEntityId` + 1000, not its event flag, so the advisor's "Última gracia de descanso"
   line never matched until now. `tools/game/graces_from_param.py` writes `entity` into `graces_world.json` and, with `--flags`,
   `graces[].ent` into `data/flags.json` (all 396 filled, unique; extracted on Hoppie). The map has a "📍 ¿Dónde estoy?" button
   and a pulsing pin on that grace (`#here=1` opens on it; a grace with no pin falls back to its region, none at all says so),
   the sheet a "Última gracia" row linking there, the advisor names it (PROMPT_VERSION 14, so cached reports refresh).
   Status: shipped, pending Rob's check (whether +1000 is right is only proven with a real save).

26. Missing items by type (20 Dec 2026, `tl-v219`, asked by Rob): a chip row under "Me faltan" on the map (`#missTypes`,
   `MISS_TYPES`/`MISS_OF` in map.html) filters treasure pins and place pins by item type, several at once, with per-layer counts
   (after search and spoiler fog). Status: shipped, pending Rob's check.

27. Word search (20 Dec 2026, `tl-v228`, asked by Rob): every search box (guide items and NPCs, map, inventory, Progress lists)
   and the MCP tools owned_items / missing_items / find_places match when every typed word appears in the name, in any order
   and as part of a word ("Carian Sword" → Carian Sorcery Sword); case and accents ignored. `I18N.matcher(q)(...texts)` in
   src/i18n.js (same logic copied into functions/mcp.js). No typo tolerance (not asked). Status: shipped, pending Rob's check.

28. Live map refresh (20 Dec 2026, `tl-v230`, asked by Rob: picked-up talismans stayed on the map until a reload; the map only
   asked for the account's sheet on load). `Cloud.watchSheets` (src/cloud.js) is shared by the sheet and the map: while a tab
   is visible it asks `/api/sheets` (metadata only) after 1 min, then 2, 4… up to 5 min while nothing changes, back to 1 min
   after an upload. The poll state lives in localStorage `tl.sheetsPoll`, so one check covers every tab of the browser; the tab
   that downloads a newer sheet writes `tl.last` and the others pick it up through the `storage` event (no network). The map
   swaps the character data and re-paints (zoom, position, layer, filters, search and chosen quest kept; toast "Mapa
   actualizado…"); it waits while a popup or panel is open, a field has the focus or a marker is being placed. The sheet keeps
   `refreshInPlace`. Push (Durable Object + WebSocket) considered and left out: ~30 s gain for more moving parts. Status:
   shipped, pending Rob's check.
29. Item pins without "Me faltan" (20 Dec 2026, `tl-v232`, `tl-v234`, `tl-v235`, asked by Rob: the guide's Brick Hammer link showed a popup but no
   pin/icon). The "Me faltan" chip is gone: the item pins are driven by the "Objetos" chip row (`#missTypes`: Todos / types /
   Ninguno) and the Todo/Pendiente/Hecho selector like every other pin (collected items as dim pins, `.pin.miss.got`). A pin
   with one item shows its icon. `#item=<id>` (guide, Progress) selects that item's type, state Todo, lifts the spoiler fog and
   opens the item's own pin; `#focus=…&q=<item>` selects its type too. With no save, `#item` draws a pin of its own with the
   item's icon. A redraw (icons arriving, live refresh) reopens the item popup that was open. Hash `k=weapon,…` sets the types; `l=item` = `l=miss`.
   Status: shipped, pending Rob's check.
30. Quest rewards (20 Dec 2026, `tl-v241`, asked by Rob: talismans lost to failed quests). `quests.json` quests carry
   `rewards: [{item, flag, step, lost, why}]` (flag = the reward's item-lot flag from gamesrc/itemlots.json, so a sold item
   still counts as received). `Quests.evaluate` adds `got`/`lost`; `pipeline.js` merges `lost` into `c.gone` with
   `Quests.lostWhy` (failure locks, else the reward's own `why`); the quest row shows "Recompensas:". 19 talismans linked
   across 11 quests (every talisman given by a quest NPC; the remembrance trades and invader drops are not quests).
   `tl-v245` (Rob: "sí"): weapons, armour, spells and spirit ashes too, 138 rewards in 35 quests (assets 06c32cb), from the
   400xxx item lots of gamesrc/itemlots.json. `nofail: true` = an NPC death drop that a failed quest does not lose (the NPC can
   still be killed); exclusive endings (Jolán, Queelign, Florissax) use `lost` with the other ending's flag. Left out: Yura's
   Ronin set and Nagakiba (whether they are lost depends on how Yura died; not decoded), Dolores puppet, Jolán and Anna.
   Status: shipped, pending Rob's check.
31. Golden Seeds and Sacred Tears on the map (20 Dec 2026, `tl-v249`, asked by Rob). `tools/game/blessings_from_lots.py`
   now also lists every Golden Seed (42 sources) and Sacred Tear (12) from ItemLotParam_map/_enemy `getItemFlagId`, placed
   like the DLC blessings (treasure positions, boss rewards, m60 tile fit / legacy-dungeon centroid when unplaced: 6
   `approx`). Roderika's seed (lot 101910, flag 400191, talk script t320…) sits at Stormhill Shack; lot 112200 (flag
   400220) is referenced by nothing and is left out. Same file `gamedata/blessings_pos.json` (assets → R2), new
   `data/flags.json` `flask`, `progress.flask` in the summary (`prep`). The map layer "Bendiciones" is now "Mejoras" and draws
   seeds/tears on the Lands Between (`#b=seed|tear`, `#bless=<flag>` switches layer); Progress has two more tiles (Golden
   Seeds, Sacred Tears) with the list by region; MCP `missing_items` answers category "golden seed" / "sacred tear".
   No own-words step texts yet (rows say "Retoño dorado · cerca de <grace>"). Summaries read before this show "?" until the
   save is read again. 25 Dec (`tl-v276`, Rob asked about the "Ruin-Strewn Precipice" tear): Sacred Tear lot 39200170 (flag
   39207170) is the only m39_20 lot no map treasure uses and the game has 12 tears (one per church), so it is left out as
   unused. `tl-v277` (Rob: the Golden Seed near Minor Erdtree Church drops from a "wyrm" in the camp): the five unplaced seeds are
   map lots awarded on an enemy's death (event 90005300 in their map's events = the Lesser Ulcerated Tree Spirits), now
   `how: drop` ("Lo suelta un enemigo") instead of "Retoño dorado"; the Capital Outskirts one has its own steps (from the
   Outer Wall Phantom Tree grace south to the unmarked camp). `tl-v278` (Rob): the Farum Azula seed by Beside the Great Bridge
   is reached from Dragon Temple Rooftop (own steps, flag 13007980). Status: shipped, pending Rob's check.
32. **Map on mobile without clutter** (`tl-v258`, 21 Dec, Rob picked options 1+3 of the coordinator's proposal). At ≤700 px the
   top bar keeps only search, «Filtros (n)» (n = layers on) and 📍; region, state, boss type, layer chips, place and item types,
   the quest selector and the legend move (the same nodes, handlers kept) into a bottom sheet; «+ Añadir» becomes a floating
   + button; a drag or pinch hides the header and the controls (`body.imm`, the map stays still on screen) until
   «▾ Mostrar controles». The advisor's route panel was already foldable; it hides too while the controls are hidden.
   Desktop unchanged. tl-v263: markers stack by map position (Leaflet's fractional zoom-animation z-index flickered), centred
   + icon. tl-v265: funnel icon with a badge; the sheet is sectioned (Region and Show as segmented buttons driving the hidden
   selects, layer switch rows each followed by its own options, legend in a <details>). Status: done, tested by Rob 21 Dec.
   tl-v269: desktop uses the same panel (controls always live in #filtSheet), dropping from the funnel button in two
   columns (region, state, legend | layers); legend no longer on the map. Status: shipped, pending Rob's check.

33. Guide phase 2, shops and NPCs (17–18 Dec, `tl-v185`, `tl-v189`, `tl-v194`, `tl-v196`): `guide.html#npc=` pages, "Lo vende"
   on every item, exact NPC pins; every shop row says what unlocks it (Twin Maiden Husks bell bearings, "give", "quest").
   Status: shipped, pending Rob's check (see Por probar).
34. Map and Progress, 17–18 Dec: every boss at its arena (`tl-v186`, 154/154 from the MSB); completion % and Steam achievements
   (`tl-v187`, checked); spoiler-free mode (`tl-v188`, `tl-v195` advisor + MCP; Rob can't test it with a fully explored save);
   Royal Capital graces count once Leyndell burns (`tl-v190`/`tl-v194`); grace, boss and item names in Progress open the map
   (`tl-v191`, checked); advisor knows reusable keys (`tl-v192`).
35. DLC blessings step by step (18–19 Dec, `tl-v199`–`tl-v204` + data commits): own numbered routes from a grace for the 69
   Scadutree Fragment / Revered Spirit Ash spots, several corrected with Rob's in-game markers (Cerulean Coast West cave,
   Charo's hippo, Belurat, Rauh Shadowpots). Checked by Rob 21 Dec.
36. "¿Dónde estoy?" (`tl-v207`, item 25) and the Guide tab in the app shell next to Ficha/Mapa (`tl-v211`, 19 Dec).
37. Own "where to get it" texts (19–21 Dec): talisman pilot (`tl-v208`), admin-only draft mode (`tl-v210`), then 17 batches
   (`tl-v223`–`tl-v264`) covering every category, 3,632 items; numbered steps in guide and map popups; routes Rob reported as
   vague rewritten from his in-game notes (Pearldrake +3, Claw, Haligdrake, Crimson Amber +2, Erdtree's Favor +2, Graven-Mass,
   Ritual Shield). All drafts until Rob checks them in game. See "Own step-by-step" in Pending / ideas.
38. Map items, 20 Dec: filter by type (`tl-v219`); exact treasure positions again (`tl-v220`, ids fixed); Spanish location texts
   (`tl-v221`, 2,289 texts); no false pins from short place names (`tl-v222`); guide "Ver en el mapa" opens the right layer and
   spot (`tl-v224`–`tl-v229`); `/gamedata/` never served stale; "Me faltan" chip removed (`tl-v232`–`tl-v235`, item 29);
   items lost to failed quests shown as unobtainable (`tl-v247`, checked); shop items pinned at the merchant (`tl-v250`,
   checked); each Minor Erdtree with its own pin (`tl-v251`, checked); green "obtained" tick in item popups (`tl-v266`, checked).
39. Guide: own boss, place and NPC pages, Limgrave pilot of 15 drafts (21 Dec, `tl-v267`). Pending Rob's check before the rest.
40. Build: weapon ranking by AR with the character's stats (21 Dec, `tl-v270`). Pending Rob's check.
41. Guide in the shared header (21 Dec, `tl-v272`, Rob approved the preview): `guide.html` mounts `Shell` (`current: "guide"`)
   instead of its own "← Ficha / EN" header; the character chip switches `tl.cur` and reloads, language and spoiler switch live
   in the drawer, the admin "✎ Borradores" button sits above the content. Status: shipped, pending Rob's check.
42. Map filters remembered across reloads (25 Dec, `tl-v279`): `localStorage` `tl.mapFilters`; links with their own filters win for
   that visit. Status: shipped, pending Rob's check.
43. Item pins by origin (25 Dec, `tl-v280`, asked by Rob while hunting the Deathbird's drop): an "Origen" row under the item types
   (`#missOrig`, Todos · Drops · Sin drops) filters item pins by whether an enemy or boss drops them, read from the wiki
   location text (`DROP_RE` in map.html: Drop / Guaranteed Drop / dropped by / upon defeating; an item also sold or looted
   elsewhere counts as a drop). Combines with the type row, counts follow it, remembered across reloads. Status: shipped,
   pending Rob's check.

## Public beta: legal review and plan (1 Nov 2026)

Inventory of what the repo contains and what Rob decided about each item. Not legal advice.

| Material | Origin and situation | Decision |
|---|---|---|
| `icons/*.webp` (2858) and `icons/map/*.webp` (4K backgrounds) | FromSoftware/Bandai Namco art, downloaded from the wiki. Realistic risk: a takedown notice (DMCA), not a lawsuit. | Extract from Rob's own copy of the game (`tools/extract_icons_game.py`, `tools/EXTRACT.md`), keep them in a **separate private repo** and serve them from the server (R2 bucket behind the Worker, fed by a workflow of the private repo). Risk accepted by Rob. "Not affiliated" notice + takedown contact. Never in the public repo or its history; the site works without icons (shows the name). |
| `items.json → loc` (3629 location texts) and `places.json` (derived) | **Fextralife** prose copied by SaveForge (`item_text_generated.go`, betrayed by "[Map Link]"). Fextralife does not license its content. | Replaced by the Location/Acquisition section of eldenring.wiki.gg (MediaWiki API, batches of 50), accepting gaps: 2599 of 2886 names (90 %) → 3765 of 4184 items with text. Repeatable workflow `locations` (fills gaps on later runs, never deletes) + manual `data/overrides/locations.json` that always wins. `reqs` uses the same scheme. Log in `tools/locations_log.txt`. |
| `reqs.json`, `map.json`, new location texts | eldenring.wiki.gg: **CC BY-SA 4.0** (checked in the wiki footer; the README used to say BY-NC-SA, a mistake). The figures are facts about the game. | Attribution on the credits page with a link to the licence; those data files are CC BY-SA 4.0. Does not affect the code or the reports. |
| `src/ersave.js`, `flags.json`, `items.json` (ids/names) | Written/extracted with SaveForge (GPL-3.0), ER-Save-Editor and EldenRing-Save-Manager as references. Leaflet BSD-2. Cinzel and EB Garamond (Google Fonts, free). | Project under **GPL-3.0** (`LICENSE`), credits to the three projects with their licences, Leaflet and fonts notices. Reading the save format by reverse engineering: risk accepted; **read-only** disclaimer (the save is never modified, the game and anti-cheat are never touched) on the start screen and on the legal page. No Elden Ring logo or typefaces. |
| User data: SteamID, name and avatar, character summaries, markers, Cloudflare logs | Rob becomes the data controller (GDPR). The character summary is sent to Anthropic for the report (never the save or the Steam identity). | Privacy page (what, why, how long, processors: Cloudflare and Anthropic, how to delete), **account and data deletion from the site**, minimal terms for community markers + takedown contact. **No analytics** → no cookie banner (session and localStorage are strictly necessary). Contact address to be chosen by Rob (`src/site.js`). Steam login uses OpenID + the public profile, not the Web API, so no "Powered by Steam" requirement. |
| `progression.json`, glossary, advisor reports, the name "Next Grace" | Our own / allowed by the API terms. | No change. |

### Tasks (one commit each, so they can be tested one by one)

1. [x] `tools/fetch_locations.py` + workflow `locations` (manual and monthly): location texts from wiki.gg into `data/locations.json`, gap log, fetch date in the file. Never deletes what exists if the wiki has no text.
2. [x] `data/overrides/locations.json` (and `reqs`): manual corrections that win over the wiki; `reqs` keeps previous entries and merges overrides (`--apply-only`).
3. [x] Run `locations` in Actions, review the log, regenerate `places.json` and retire the Fextralife texts (`apply=1` run; 0 "[Map Link]" left).
4. [x] `LICENSE` GPL-3.0 + credits/legal page (`about.html`) linked from the sheet and the map; README fixed (CC BY-SA).
5. [x] Read-only notice on the start screen.
6. [x] Privacy page (ES/EN) and community-marker terms (`privacy.html`); contact in `src/site.js`.
7. [x] Account and data deletion (`DELETE /api/me`: users, sessions, characters + history, marks, advice, advice_log; approved markers re-attributed to the placeholder user `deleted`, pending ones removed) from the account sheet.
8. [x] "Powered by Steam": not required (OpenID + public profile only); Valve trademark cited on the credits page.
9. [x] Own icons: extracted with `extract_icons_game.py` from Rob's game files (6,838 icons) → private repo `nextgrace-assets` (workflow `sync-r2`) → R2 bucket `nextgrace-assets` → served by the Worker (`functions/_icons.js`, edge cache in front; `api/admin/icons.js` for one-off uploads).
10. [x] Art purged from the whole history (`git filter-repo`, 2026-11-03: `icons/*.webp`, `icons/map/`, stray screenshots), icon workflows removed, `.gitignore` + `guard` workflow against images in `icons/`. Cloudflare Access removed (Nov 2026): the site is public.
11. [x] All Markdown in English (`README.md`, `ROADMAP.md`, `docs/ARCHITECTURE.md`, `tools/EXTRACT.md`, `icons/README.md`; Spanish summary in `README.es.md`).
12. [x] Code structure pass for maintainers: `src/rules.js` (pure game rules, sources noted), `src/icons.js`, section index in `app.js`, file headers, `docs/ARCHITECTURE.md` with recipes.

Site open (Cloudflare Access removed, Nov 2026). Before opening the advisor (`ADVISOR_MODE = "owners"`), Rob still has to: set the Anthropic spend limit and the Cloudflare rate-limiting rule on `/api/advice*`, and turn on Hotlink Protection (if not done yet). Secrets, contact address, icons: done.

## Game data extraction plan (decided 2026-11-10)

What the game's own files can give the site, in order of value (all extracted on the owner's PC from the UXM-unpacked game
with Smithbox / soulstruct; see `tools/game/README.md`; everything extracted stays in the private assets repo and is served
from R2 under `/gamedata/`, like the icons):

1. [~] **Graces with coordinates** (`BonfireWarpParam`): every site of grace, DLC included, pinned on the map → routes can
   stop at any grace. Published 25 Nov 2026: 272 of 396 graces placed (overworld 14 px mean error, Stormveil, Nokstella,
   32 dungeon entrances at the wiki pin, the DLC inset by eye ±50 px). DLC map (m61) calibrated 30 Nov 2026 with 5 hand anchors
   placed by Rob on the site map (`data/overrides/map_anchors.json`; mean error 9 px, worst 14 px; the old by-eye inset was
   off by ~100 px, its scale 0.95 instead of ~1.0). Pending: the south and east of the DLC are extrapolated (no anchors
   past Gravesite Plain / Fort of Reprimand yet: add Cerulean Coast, Jagged Peak, Rauh when discovered), the
   underground frames (done 17 Dec 2026: WorldMapLegacyConvParam has m12 rows too, 396/396 graces placed) and the legacy dungeons (Leyndell, Farum Azula, Haligtree,
   Volcano Manor, Raya Lucaria, DLC dungeons): 3 pins per frame in `data/overrides/map_anchors.json`.
2. [~] **Item positions** (map `.msb` treasures + `ItemLotParam_map`): exact pin per treasure instead of the wiki's location
   text, and "picked up" by flag per item. Published 26 Nov 2026: 1,347 maps read, 3,850 treasures (3,672 with a lot in
   `ItemLotParam_map`; the rest presumably use other lot tables) → 2,003 at their exact spot (overworld, Stormveil, Nokstella;
   the DLC with its hand anchors since 30 Nov 2026), plus the treasures of caves, catacombs, tunnels and
   towers with a single anchor placed at that place's entrance pin (`entrance` = place name; the map shows one marker per
   entrance listing what is inside). soulstruct 2.6 cannot read the current MSBs (list version 74; it asserts 73), so
   `tools/game/pickups_from_msb.py` has its own minimal reader (layout from SoulsFormats); soulstruct only decompresses the DCX.
   The map keeps the place-based markers (wiki location text) for every item no treasure covers (boss drops, shops, maps
   without calibration), so nothing disappears when `pickups_pos.json` is published. Pending: anchors for the legacy dungeons
   and underground frames (same as the graces), lots outside `ItemLotParam_map` (`ItemLotParam_enemy`?).
   **20 Dec 2026 (`tl-v220`)**: the published `pickups_pos.json` still carried the pre-12-Dec category table (weapons as armour,
   talismans as goods…), so only 130 of 3,672 ids matched `items.json` and the map fell back to the wiki place for the rest
   (found with Rob's markers for the Dragoncrest Shield Talisman and the Cinquedea: the game positions were right).
   `calibrate_map.py --fix-ids` rewrote the ids (3,660 match), and `calibrate_map.py` now does it to a stale
   `pickups_world.json` too; `itemguide.json` regenerated (items with spots 692 → 916). Still to do on Hoppie: rerun
   `pickups_from_msb.py` so `pickups_world.json` itself is current.
   **26 Dec 2026 (`tl-v296`)**: items shown twice (Rob: Armorer's Cookbook [5], Redmane Castle). Causes: (1) four dummy goods
   in `items.json` with the same location text as the real book ("Armorer's Cookbook (5)", "Missionary's Cookbook (3)",
   "Perfumer's Cookbook (1)/(2)", placeholder game text "Expands crafting repertoire") → `f: 1`; (2) 272 treasures repeated
   once per map variant (m61 `_00`/`_10`, Leyndell `m11_00`/Ashen `m11_05`) → `clean_pickups`; (3) 5 pins at a frame's origin
   (MSB part at 0,0,0) → dropped; (4) only the first `ItemLotParam_map` row of a treasure was read, so the rest of an armour set
   or a "found alongside" item got a second pin at the wiki place → `chain_lots` (lot+1, lot+2…; 108 rows). `calibrate_map.py`
   does all of it on a full run; `--patch [pickups_world.json]` fixes the published file from the cloud.
3. [ ] **Full equipment params** (`EquipParamWeapon`, `ReinforceParamWeapon`, `CalcCorrectGraph`, `AttackElementCorrectParam`,
   `EquipParamProtector`, `EquipParamAccessory`, `Magic`): exact requirements and scaling for everything incl. DLC, and a real
   attack-rating calculator for the smithing planner and the advisor. Site side done: `tools/game/equip_from_params.py` reads
   the Smithbox CSVs → `gamedata/ar.json` (lean) + `gamedata/equip.json`; `src/ar.js` computes the AR (base × reinforce rate,
   scaling × CalcCorrectGraph curve per element, −40 % per unmet requirement, two-handed 1.5× STR) and the smithing planner
   shows "Poder de ataque" now / at the target level, one- and two-handed, with the scaling letters, as soon as `ar.json` is in
   the bucket. Done 25 Nov 2026 from `regulation.bin` (`tools/game/params_from_regulation.py`, no Smithbox needed). AR in the advisor context (2 Dec 2026, `PROMPT_VERSION` 6): the
   browser computes each weapon's AR (one- and two-handed, effective stats) when it uploads the summary (`TL_AR`, it waits for
   `ar.json`) and the summary's scaling letters are the game's for that affinity and level instead of the wiki's; the advisor
   gets "AR N" per weapon and is told it excludes status build-up and skills. Requirements from the params (2 Dec 2026): weapon
   (`proper*`) and spell (`Magic`, now in `ar.json`) requirements and the weapon scaling letters come from the game whenever
   `ar.json` is loaded (`Rules.reqOf`, `AR.weaponReq` / `AR.spellReq`); `data/reqs.json` (wiki) stays for weight, type, skill,
   FP, slots and effect and as the fallback. The wiki differed on 4 weapons (Ripple Crescent Halberd, Madding Hand, Visage
   Shield, Black Bow) and 1 spell (Bestial Sling). Next: status build-up (bleed/poison… needs `SpEffectParam` extracted),
   armor/talisman numbers.
4. [x] **Smithing costs** (30 Nov 2026): the stones in `src/rules.js` already match `EquipMtrlSetParam` exactly (every upgradable
   weapon uses set 0 = normal or 2200 = somber, checked level by level). New: the upgrade cost in runes in the planner,
   `AR.upgradeRunes` = Σ `reinforcePrice` × `reinforcePriceRate` of each level reached, checked in game (Black Knife +0→+1 =
   160, Black Knife +2→+3 = 320 with a Somber Smithing Stone [3], Lordsworn's Straight Sword +1→+2 = 300); `ar.json` now carries both fields (`equip_from_params.py`).
5. [ ] **Shops and bell bearings** (`ShopLineupParam`): where each item is bought and what each bearing unlocks.
6. [ ] **Crafting** (`EquipMtrlSetParam` + cookbooks): what the character can craft with what it carries.
7. [ ] **Game text** (`.fmg`): official Spanish names (full Spanish UI, English kept as alias for the wiki) and item
   descriptions; served from R2 like the icons.
   - [x] Extraction (2026-12-12): `tools/game/text_from_msg.py` → `nextgrace-assets/gamesrc/text/<en|es>/<Table>.json`
     (47.8k en / 47.3k es entries, not synced, not served).
   - [ ] Decide with Rob how the site uses it (official Spanish names, lore in item details, advisor context…), then copy
     what is needed to `gamedata/` and add it to `GAMEDATA_PUBLIC`.
8. [ ] **Bosses and enemies with positions** (`.msb`), DLC Scadutree / Revered Spirit Ash fragment positions. Bosses done
   (17 Dec 2026, `tl-v186`): `tools/game/bosses_from_msb.py` ties each boss flag of flags.json to its enemy in the map files
   (field bosses: entity id = flag; the rest through the map event that sets the flag, also via common_func calls) →
   `gamedata/bosses_world.json` (never committed); `calibrate_map.py` → `gamedata/bosses_pos.json` (154/154). Other enemies
   and the fragments: pending.
9. [ ] **NPC quests** (`.esd` talk scripts + `.emevd` events, decompiled): per-NPC state chains from flag checks, labelled by
   hand with the dialogue text → a real quest tracker. A project of its own; after 1–3.
   - [x] Pilot (2026-12-11, `tl-v139`, `PROMPT_VERSION` 9): Ranni, Blaidd, Millicent, Sellen and Fia. Milestone steps written
     for Next Grace (es/en) in `nextgrace-assets/gamedata/quests.json` (served as `/gamedata/quests.json`), each with a
     condition: event flag, boss defeated or item owned; `src/quests.js` evaluates them while the save's flags are in memory
     (a required step also counts when a later one is done: "✓*"). Progress tab: "Misiones de NPC" pane (next step, warning,
     full list folded as spoilers, link to the NPC's page on Kat's "Let Me Guide You" guide). The summary carries
     `quests` (done/total/next) → advisor context and MCP `get_character`. Flags were cross-checked between community flag
     logs (er-save-manager's quest log, EldenRingTool, elden-map); nothing copied from them or from the guide.
   - [x] Interface that scales to every NPC (2026-12-11, `tl-v140`, design agreed with Rob): "Ahora mismo" (in-progress
     quests with a next step, at most 5, most urgent first: a step marked `choice`, then quests with a warning, then the
     closest to the end), one compact row per quest that unfolds the steps, filters (status, base/DLC, "con elección"),
     completed and failed quests folded; map layer "Misiones" with a pin at each active quest's next step (`at` per step);
     optional quest-level `fail` condition (status "fallida"), no data for it yet.
   - [x] Five more NPCs (2026-12-11, `tl-v141`): Iron Fist Alexander, Nepheli Loux, Goldmask & Brother Corhyn (fails once
     Maliketh is dead without the revelation: `{not: cond}` added to the conditions), Dung Eater, Hyetta (the Frenzied
     Flame is an optional "choice" step, not needed to close her story).
   - [x] Stale quest steps on a kept save (2026-12-13, Rob's report: Ranni's "Vencer a Astel" showed ○ although the quest was
     complete): `tl.last` keeps results computed with an older quests.json (the Astel step came later), so a step added since
     was missing. `Quests.reconcile` rebuilds done/next from the confirmed steps when a kept save is shown (sheet and map); tl-v152.
   - [x] Missed quest steps (2026-12-15, Rob's report: D, Hunter of the Dead stayed "in progress" with the Weathered Dagger
     pending although D is dead and his brother has the armour): a required step the save never confirmed is "missed" (✕,
     "ya no se puede", counts towards completion) when a later optional step is done, or when the step's own `miss`
     condition holds (D's dagger: brother flag or the Twinned set / D's Bell Bearing owned). `missed` in the results, `x`
     in the summary, "(n ya imposibles)" in the advisor context (PROMPT_VERSION 10). tl-v157.
   - [x] Quest locks database (2026-12-13, Rob asked for a source of truth of quest dependencies): `gamedata/quest_locks.json`
     in nextgrace-assets, one entry per fact (kind lock / dep / none, status game / community / rejected, condition, evidence,
     date, who asked). The tracker merges it at load (`Quests.withLocks`) and shows the texts in each quest ("Bloqueo:",
     "Depende de:"). Migrated: Nepheli (Erdtree, Maliketh, gone), Goldmask (Maliketh), Volcano Manor (Rykard), Dung Eater
     (checked: does not lock), plus Rya (Rykard before talking to her in her room: from guides; her own scripts do not check
     Rykard) and Boggart (needs Rya's first talk, game; Rykard does not lock him, game). tools/game/quest_check.py also checks
     the lock flags (342 flags, 1 without setter: Dung Eater's cell). tl-v153. To add a fact: append an entry, run
     quest_check.py, push nextgrace-assets.
   - [x] Gideon after Maliketh (2026-12-17, Rob's report on Arcano; assets 9493e60): common event 3979 (states 3965-3968,
     dead 3963) sets 3968 when Maliketh (9116) is down and m11_10 event 11100791 removes him from the Roundtable Hold then
     (he is the Ashen Capital boss, 9106). Lock gideon-maliketh {3968, 3963, 9116}; Nepheli's "gideon" step gets the same
     `miss`; every Gideon hint names his study (Ensha at the door).
   - [x] Diallos after Rykard (2026-12-17, Rob's report on Arcano; assets 8117c0c): common event 3459 (states 3440-3444,
     sub-states 3445-3457) sets 3457 + 3443 (dead) when Rykard (9122) is down while Diallos is still at 3445-3447
     (Roundtable / Academy Gate Town, before the Roundtable talk 11109430); Academy Gate Town and Roundtable events then
     disable him. Lock diallos-rykard {3457 or (9122 and not 11109430)} + quest warning.
   - [x] Miriel's required step (2026-12-17, Rob asked; assets 1be6689): "About absolution" (1037469261) is only offered
     after atoning in the basin (t330016000 → 1037469289 → event 1037460719 → 1037469277), which needs a hostile NPC
     (1037469280-88). Now optional; new required step "dew" (Show Celestial Dew, persistent 1037469263, unlocks "About the
     miracle").
   - [x] Boggart and Rya (2026-12-17, Rob asked; assets c5da9a8 then bd5c85c): first fix (necklace optional) was wrong;
     Rob saw only "Leave". t331006000 runs x45 until 1036439205, whose choices are "Give me the necklace" (needs Rya's
     1037429209) and "Leave"; the shop opens only after that choice. New required step `ask`; lock boggart-rya when
     1037429209 is off and Rya is in 3427-3431 (moved to Volcano Manor). Move to Leyndell (common/4159): 1036439213
     (purchase after the 1036439209 "piss off" talk unlocks Boiled Prawn, shop row 100160) + Altus (3063) + Dung Eater
     moat invasion not pending. Ambush ending `miss` on Dung Eater 4248/4249/4251.
   - [x] Kenneth/Gostoc depend on Nepheli (2026-12-17, Rob asked; assets 46c45a4): common events 3599 (Kenneth, states
     3580-3587) and 3279 (Gostoc, 3260-3270) move them to the throne only when Nepheli is in 4229, so 4223 before their throne
     state = lock. Death locks 3583 / 3263. Kenneth's Fort Haight talk (1046369205) is required; "accept" is 1045389222 only.
     Scan of common.json state events for other NPCs' state flags: reviewed the same day; dep entries for Rya (Manor talk
     queue), Jar-Bairn, Diallos, Gowry, Leda, Sellen/Jerren, Hyetta, Irina & Edgar; Fia/D already covered; 3049 (Roundtable
     NPC bookkeeping), Yura and merchant events (3299/4999) not turned into entries.
   - [x] Nepheli Loux lock (2026-12-13, Rob asked): confirmed in the game's common event 4239. She disappears (state 4223)
     if the Erdtree is burned (flag 110, set at the Forge of the Giants) while she is still before the Omenkiller at the
     Village of the Albinaurics (states 4225–4227), or if Maliketh is beaten (9116) in state 4228 without The Stormhawk
     King (11109921). Added as her `fail` condition plus the warning text (quests.json, assets f031508).
   - [x] Batches 3 and 4 (2026-12-12, `tl-v142`): Irina & Edgar, Rya, Tanith & Volcano Manor (fails if Rykard dies
     before the third contract), Boc, Kenneth Haight, Roderika, Patches, Latenna, White Mask Varre, Yura, Rogier. Every
     flag checked with `tools/game/quest_check.py` against the game's talk scripts, events and item lots (gamesrc/):
     182 flags, only Dung Eater's cell-door flag has no script setter (kept, with talk flags as alternatives).
   - [x] Batches 5 and 6, Shadow of the Erdtree (2026-12-12, `tl-v143`): Needle Knight Leda, Sir Ansbach, Thiollier,
     Hornsent, Moore, Redmane Freyja, Igon, Count Ymir & Jolán, Ancient Dragon Florissax. Talk scripts identified by
     their lines (t414 Hornsent, t415 Moore, t416 Ansbach, t417 Freyja, t418 Leda, t419 Thiollier, t420 Ymir, t409
     Jolán, t403 Igon, t406 Florissax); steps from first-talk flags per place, the scripts' item lots and bosses. DLC
     quests are hidden on saves without the DLC and left out of the summary until started. 30 NPCs, 236 flags.
   - [x] Batch 7, minor NPCs (2026-12-12, `tl-v144`): Gideon, Gowry, Diallos, Jar-Bairn, Thops, Bernahl, Blackguard
     Boggart, Gurranq, Miriel, Gatekeeper Gostoc, D (both). Same method (quest_check.py): 41 quests, 311 flags, every
     new flag has a setter in the game's scripts/events.
   - [x] Review pass against the reference guide (Let Me Guide You, link + credit only, our own wording)
     (2026-12-12, `tl-v145`): per NPC compare steps, order, fail states, cross-quest dependencies, choices and area-reset hints;
     add Seluvis and Queelign. Every new flag checked with quest_check.py.
     Done: pilot + batch 2 (10 NPCs: reset hints, Ranni/Astel and Alexander/Fire Giant steps, warnings);
     batches 3-4 (Boc gains Bellum/tools/Leyndell steps, Juno is in the Mountaintops not Gelmir, choice hints;
     Yura and Rogier have no page in the guide); DLC (Leda/Hornsent/Ansbach duel choices as warnings, Ymir bells,
     Florissax concoction branch, Moore's Kindred of Rot); minor NPCs (D's brother step, Thops key route, Jar-Bairn
     needs Alexander at the Fire Giant). New: Preceptor Seluvis (potion choice, secret room, Amber Draught) and Fire
     Knight Queelign (DLC: two invasions, Prayer Room, Iris choice). 43 quests, 327 flags, all with a game setter.
   - [x] Second review pass, Fextralife wiki + Let Me Guide You (2026-12-15, Rob asked; facts only, own wording, data only,
     no web version): 41 NPCs compared with both (Millicent, Gowry and D were being fixed in their own threads), conflicts
     settled with the game's talk scripts / item lots. Fixed: Gurranq was missing the sixth Deathroot (400233, Stone of
     Gurranq) and now lists each reward; Hornsent gives the Cross Map at Three-Path Cross on the second talk (t414 x42, lot
     106100), Highroad Cross only re-gives it; Freyja's Golden Lion Shield comes with Ansbach's letter (t417 x53), not as an
     early gift; Nepheli's move to Stormveil does not need Kenneth (common/4239 never checks his flags); Rya's spot in the
     Boggart dependency (east of Scenic Isle, not Lake-Facing Cliffs). Warnings: Seluvis (Amber Draught to Ranni can be
     undone with absolution; the blade turns him into a puppet), Sellen/Thops (attacking them → absolution), Ranni (festival
     started → she is away until Radahn), Hyetta (Miquella's Needle), Moore (second Kindred → invasion), Leda/Hornsent/
     Ansbach gold signs (Leda leaves Highroad Cross until Enir-Ilim, her quest does not end). New locks (community):
     Latenna (left medallion half from Niall before showing her), Seluvis (blade before the Amber Draught), Moore (second
     Kindred). 366 flags checked. Open doubts in "Por probar".
   - [ ] Rob: check the NPCs against real saves (he will review them all at the end) (a step that is wrong → fix its flag in `quests.json`).
   - [ ] Remaining: Melina (story, tied to endings), Dryleaf Dane and Hornsent Grandam (DLC, too few steps to track); fail states
     driven by NPC death flags (the guide's lock conditions are in the warnings for now).
   - [x] Extraction pipeline from the game itself (2026-12-11/12; tools/game/README.md §5; game unpacked first with UXM:
     `msg`, `event`, `script`, `regulation.bin`; the Spanish folder is `msg\spaes`). Everything in
     `nextgrace-assets/gamesrc/` (not synced to the bucket, not served). Run by Rob on 2026-12-12, no errors:
     - [x] Text en/es, base + DLC (`text_from_msg.py` → `gamesrc/text/`): 47,832 en / 47,258 es entries, 45–46 tables.
     - [x] Event scripts (`events_from_emevd.py` → `gamesrc/events/`): 589 files, 4,908 events, 10,295 flags indexed,
       parameterised calls resolved.
     - [x] Talk scripts (`talk_from_esd.py` → `gamesrc/talk/`): 365 NPC scripts, flags set/checked per script, dialogue
       4,336 lines en / 4,144 es (via TalkParam + TalkMsg).
     - [x] Item lots and shops (`itemlots_from_params.py` → `gamesrc/itemlots.json`): lot → items + pickup flag, flag → lots.
   - [x] Ten NPCs checked against the game (2026-12-12, `tools/game/quest_check.py`): 93 of 94 flags in `quests.json` are set
     where the step says (the NPC's own talk script, an event, the end of an event, or the lot of the item the step names).
   - [x] Fix (2026-12-12, assets 5ae0a79): Millicent "Defeat Commander O'Neil" used 400310, which is Gowry handing over the
     repaired needle (lot 103100) → now `{boss: "Commander O'Neil"}`.
   - [x] Fix (2026-12-15, assets 102580d, Rob: "la app me manda a ver a Gowry pero Millicent no está"): Millicent rebuilt
     from her talk script (t348006000) and Gowry's (t349006000), in the guide's order: meet at the Church of the Plague
     (1050389256), needle to Gowry (1050389210/211), cure (1050389255), talk once cured (1050389257/258), talk at Gowry's
     Shack (1050389266), prosthesis (meet at Erdtree-Gazing Hill first). Gowry's "Millicent is cured" talk (1050389215/219)
     only exists while she is at his shack, and the prosthesis talk (1050389221) only until her story ends (then he only
     laments, state 4168; Rob confirmed) → both optional (assets 11815d0).
   - [ ] Dung Eater step "cell" (flag 35008564): no talk script, event or item lot sets it; probably a door/object flag.
     Rob confirms on a save whether it marks after opening the cell; otherwise swap it for another condition.
   - [ ] Next NPCs: write their steps from `gamesrc` (dialogue + flags per talk script) and check with `quest_check.py`.

## Pending / ideas

- [x] Spanish "where to get it" texts (2026-12-20, tl-v221; Rob: the missing-item descriptions on the map are all in English).
  All 2,289 wiki location texts (`data/items.json` `loc`, CC BY-SA) translated to Spanish in `data/locations_es.json`
  (keyed by FNV-1a 32 of the English text; `tools/locations_es.py` lists untranslated ones and imports new ones). With the
  site in Spanish, `I18N.loc()` shows them in map popups (place and exact-spot ones: these now carry the text too), sheet
  item detail/inventory/Progress rows and the guide. Own reviewed texts (`data/obtain.json`) still win in the guide. When the
  monthly `locations` workflow changes a text, it falls back to English until re-translated (test warns under 95 %).
- [x] Own step-by-step "where to get it" texts for every item, by batches (2026-12-20, Rob asked for a budget, then one batch
  to measure his plan usage: 14 % before starting). Budget given: ~2,154 wiki texts left, ~0.10–0.15 $ each at API prices
  (~250–350 $ all). Batch 1 done (tl-v223): 100 melee-weapon texts (alphabetical, Alabaster Lord's Sword → Envoy's Horn),
  197 items with affinity variants, in `data/obtain.json` as numbered steps (`en`/`es` arrays, rendered as a list in
  guide.html), status draft. Facts from the wiki.gg text + game data (pins → nearest grace, shops, lots); no Fextralife
  lookups in this batch. Batch 1 cost ~1 % of Rob's usage meter; he approved the format and more batches (report every
  few batches with usage). Batch 2 done (tl-v233): Envoy's Long Horn → Leontiel's Greatsword, 100 texts / 131 items.
  Batch 3 done (tl-v236): rest of the melee weapons, 136 texts / 185 items (Sword of Milos skipped: truncated wiki text).
  Batch 4 done (tl-v238): shields, ranged weapons, catalysts and torches, 150 texts / 231 items (skipped: Dueling
  Shield, Verdigris Greatshield, Silver Grooved Shield). Rob's meter: 16 % after batches 1–3. Batch 5 done (tl-v239): sorceries + incantations,
  207 texts / 211 items (skipped Magma Shot, Land of Shadow). Batch 6 done (tl-v240): all ashes of war, 114 texts / 229 items.
  Rob's meter: 17 % after batches 5–6. Batch 7 done (tl-v252): armour part 1, 100 texts / 177 pieces. Batch 8 done (tl-v253): armour part 2, 96 texts / 162 pieces (cut content skipped). Batch 9 done (tl-v254): armour part 3, 96 texts / 158 pieces. Rob's meter: 18 % after batches 7–9. Batch 10 done (tl-v255): rest of armour, 104 texts / 185 pieces. Batch 11 done (tl-v256): key items part 1, 92 texts / 101 items. Batch 12 done (tl-v257): key items part 2, 68 texts / 75 items (bell bearings, whetblades, cookbooks). Batch 13 done (tl-v259): key items part 3, 48 texts / 54 items (base-game cookbooks, crystal tears). Batch 14 done (tl-v260): DLC key items, 69 texts. Own texts now cover every category except skipped items (multi-source materials, Map items, cut content, truncated/dubious wiki texts). Batch 15 done (tl-v261): spirit ashes, 81 texts / 891 items. Batch 16 done (tl-v262): tools, 171 texts / 260 items (crafted items point to their cookbook + shops from npcguide). Batch 17 done (tl-v264): arrows/bolts, gestures, info, 132 texts / 158 items. All categories covered except skipped items. Finished 21 Dec: own text for 3,632 items; about 300 left out on purpose (multi-source materials, generic runes, random drops, cut content, incomplete wiki entries). Whole job: Rob's usage meter 14 % → 19 %. Everything is still `draft`: Rob checks routes in game, reports the wrong ones, and confirmed ones go to `ok`. Godskin Prayerbook / Godslayer's Seal route rewritten as steps (tl-v281, draft).
- [~] Own guide / wiki built from the game data (proposal doc 2026-12-12). Decided by Rob on 2026-12-12: publishing option B
  (our text + the official item description on each item page, served from the bucket; no full dialogue transcripts),
  moving to C (full dialogue + search) later if all goes well; our own text under CC BY-SA 4.0 in the public repo; drafts
  written in this project's Claude threads from `gamesrc` (not the advisor's API), checked against the game and, as
  reference only, other sources, and reviewed by Rob before publishing. Phases:
  - [x] 1. Item and equipment pages. Done: official name + description en/es in every item detail
    (`tools/game/itemtext_from_gamesrc.py` → `gamedata/itemtext_<en|es>.json`, 4,150 of 4,184 items, public through
    `GAMEDATA_PUBLIC`; tl-v146). Done: "Guía" page `guide.html` (tl-v148): search over every item (owned or not, es/en
    names, category filter, "only what I'm missing"), one page per item (`#id=`) with official name and description,
    category, weight, requirements and scaling, have/missing for the current character, where to get it (wiki text) and
    facts from the game data (`tools/game/itemguide_from_gamesrc.py` → `gamedata/itemguide.json`: shop prices, exact spots
    with a map link, handed out by an NPC or an event; 1,740 items). Linked from every item detail ("Ver ficha en la
    guía") and the sheet footer. Phase 1 done; pending Rob's check.
  - [x] 2. Shop and NPC pages (2026-12-17, `tl-v185`): `tools/game/npcs_from_msb.py` reads the enemy parts of every map file
    (NpcParam row + talk id + position: the NPC ↔ talk script link), `npcguide_from_gamesrc.py` writes
    `gamedata/npcguide.json` (86 NPCs, 43 with a shop, 46 linked to their quest, 776 items sold; tools/game/README.md §6).
    `guide.html`: "Tiendas y personajes" list with search, one page per NPC (`#npc=<slug>`: official name es/en, every
    spot with an exact map pin (`map.html#pin=`), quest link (Progress, map steps, Let Me Guide You), stock with price,
    currency (runes, dragon hearts, starlight shards, lost ashes, Heart of Bayle, or an exchange such as Enia's
    remembrances), stock count and "after beating X" from the release flag; the Twin Maiden Husks also list each NPC's
    stock they sell once given their Bell Bearing; items their talk scripts hand out). Item pages: "Lo vende: X (price)"
    and "Te lo da: X". Generic merchants get one page each, named by the nearest grace. Gaps closed in `tl-v189`
    (`npcguide_from_gamesrc.py --patch` runs in the cloud: it keeps names, talk ids and spots of the current file and redoes
    the rest): the Twin Maiden Husks' own rows name what unlocks them (the Bell Bearing given to them, from common event
    60701 and checked row by row; "once you have your own" for the four Roundtable restocks; "if you missed it" for the
    safety-net items: Spirit Calling Bell, Lone Wolf Ashes, Flask of Wondrous Physick, Crafting Kit, Whetstone Knife,
    Talisman Pouch); new pages Melina (gives the Spectral Steed Whistle, note, no fixed spot), Ancient Dragon Florissax
    (quest link, pin at the Grand Altar, gifts) and Wandering Mausoleum (the seven t603 scripts: remembrance duplication,
    two without demigods); overlapping ranges list a row once (Seluvis had 3 duplicates). The other shop scripts with no
    placed NPC (rows 123000+, 600401+, 600501+, 122050+, 129050+) have no rows in ShopLineupParam (cut content) and
    t000001000's 111000+ is "Alter garment" at graces, not a shop. `tl-v194`: the last two Husks rows
    are named too: Glintstone Scrap opens with Smithing-Stone Miner's [1] or Somberstone Miner's Bell Bearing [1] (the
    Husks' own talk script sets 11109781 from either flag), and flag 6953 (Reverse-Bladed Sword at the Husks, plus the Steel
    set, Hefty Scimitar and Silver Grooved set at three merchants) is never set by events or talk: it marks the content added
    with the Tarnished Edition update (common event 6911 removes it when off; wiki: no other condition). The seven Wandering
    Mausoleums are on the map since assets `cf60306` (2026-12-18): `npcs_from_msb.py` keeps the unnamed t603 talking parts
    (six overworld, one in Deeproot Depths) and the guide pins them. `tl-v196`: no shop row says "after a
    condition" any more. `talk_conditions()` reads the talk scripts: a flag set next to a state that takes an item from you
    is "after giving them X" (scrolls and prayerbooks for Sellen, Miriel, Corhyn, Seluvis; Gold Sewing Needle for Boc;
    Seluvis's Potion), goods ranges in calls (Miriel's CALL_x50) map item → flag; Hewg's duplicates are "once you have your
    own" (common events 65810/65910); Gowry's Pest Threads "while you carry Valkyrie's Prosthesis" and the Cathedral's
    Magma Breath "after beating Magma Wyrm (Mt. Gelmir)" by hand (MANUAL_AFTER, wiki-checked); every other flag some talk
    or event sets is "as their story moves on" (Patches, Moore/Thiollier, Bernahl, Blackguard, Iji, Gostoc, Ymir…).
    Pending Rob's check.
  - [x] 3. Quests: 43 NPCs in `quests.json` (ROADMAP item 9, tl-v139–tl-v145).
  - [ ] 4. Boss and place pages (enemies and bosses with positions, ROADMAP item 8).
  - [~] 5. Lore summaries by character and region. Started 2026-12-13 (Rob asked): `tools/game/lore_sources.py` +
    `tools/game/lore_subjects.json` gather, per subject, every item caption and dialogue line of the game that names it
    (source packs in `nextgrace-assets/gamesrc/lore/`, private). Summaries in our own words, es/en, in `data/lore.json`
    (CC BY-SA 4.0) with the items that back them; shown in `guide.html` ("Historia y personajes", `#lore=<slug>`), public
    only once Rob marks them `ok`, drafts visible with `guide.html?draft=1`. Pilot (tl-v151, drafts): Godrick, Rennala,
    Ranni, Radahn, Malenia. Rob can cross-check facts in the book "Grace Given" (facts only, never copied). Voice
    (Rob, 2026-12-21, `tl-v271`): a chronicle found inside the world, grave in tone; never names the game, the player or
    item descriptions as a source. The five pilots were rewritten that way (same facts), still drafts. Second batch `tl-v273` (drafts): Morgott,
    Godfrey, Mohg, Maliketh, Rykard. Spanish names are checked against `gamesrc/text/es` (the game's own wording), never
    from memory. Spoiler-free mode (`tl-v274`, Rob's idea):
    each paragraph has a gate in `data/lore.json` (`gates`: null or `{boss: [ids]}`, `met` for "not met yet"); unmet
    paragraphs sit in sealed folds the reader can open; the gate is never named. Next: Rob's
    review, then more characters and regions.

- Collection / checklist (decided 2026-11-05, inspired by CyberGiant's Automatic Checklist; no new tab, no checkboxes — the save decides):
  - [x] Progress tab: "Colección" pane, one bar per collectible category (weapons, shields, armor, talismans, ashes of war, spirit ashes, sorceries, incantations) with owned / total, DLC counted apart once the save has the DLC; tapping a row opens the inventory in "No tengo" for that group.
  - [x] Inventory "No tengo": items that can no longer be obtained in this playthrough are marked ✕ (grey) with the reason in the detail and a link to hide/show them; rules in `data/unobtainable.json` (`{"boss": name}` = closed once that boss is dead, `{"owns": item}` = exclusive reward). Seeded with the documented cases (Volcano Manor contracts after Rykard, Seluvis's puppets after Astel, Bolt of Gransax after Maliketh, Millicent's choice, Alexander's shard); the Sellen/Jerren rewards were checked against a finished save and are NOT exclusive. Grow the table as cases are confirmed (DLC: Leda/Ansbach/Thiollier/Jolán choices).
  - [x] Key items used up or handed to an NPC (2026-12-17, `tl-v167`): the save no longer holds them (Alexander's Innards given
    to Jar-Bairn, Dark Moon Ring, Fingerslayer Blade, Cursemark of Death…), so "No tengo" listed them as missing. Rules in
    `data/unobtainable.json` → `spent` (`when` = quest hand-over flag from gamedata/quests.json, `{boss}`, `{item}`);
    `Pipeline.computeSpent` → `c.spent`; they count as obtained (out of "No tengo", dimmed "usado o entregado" in "Tengo"),
    the summary carries `spentItems` (MCP `missing_items`/`owned_items`, advisor context, PROMPT_VERSION 11).
    `tl-v168`: bell bearings given to the Twin Maiden Husks (flag 11109700+(id−8900), DLC 11109790+(id−2008900), from their
    talk script and ShopLineupParam release flags) and prayerbooks/scrolls given to Corhyn, Miriel, Sellen or Seluvis (their
    shop release flags, gamesrc/itemlots.json) are marked the same way: 96 key items in all.
    `tl-v170`: also in Progreso → "Objetos únicos del mundo", the map's missing-item pins and the guide's have/missing
    (map.html and guide.html now read the slimmed sheet's `enriched` lists too: `all` is not kept in tl.last).
  - [x] Inventory "No tengo · Todo": one folding header per category with its count; armor and key items start folded. (Consumables were never in that list: the catalog only holds collectibles.)
- [x] MCP server (2026-11-07): `/mcp` with OAuth 2.1 over the Steam login (`functions/_oauth.js`, `functions/mcp.js`); read tools + route-writing tools; connections listed/revoked in the account sheet; moderators only (`MCP_BETA` in `functions/_oauth.js`; `"advisor"` opens it to everyone with the advisor). Works as a remote connector from claude.ai, the Claude app and Claude Code; this replaced the old `/mcp/<token>` idea and the "OAuth of our own" item. Ideas: resources (the report as a resource), prompts ("plan my hour"), per-connection scopes chosen on the consent page.
- [x] Routes on the map (2026-11-07): per-character ordered stops in D1 (`routes`), the advisor's report ends with a ```route block (PROMPT_VERSION 4) that becomes the route; map panel with numbered pins, dashed line, tick/delete, 30 s refresh; advisor tab links to it. The MCP server writes routes too (`set_route` / `add_stop` / `mark_stop` / `clear_route`).
- [x] "Ask an AI yourself" (2026-11-06): the advisor context + report packed for the user's own chat (Open in Claude / copy); moderators only. Followed by the MCP server (2026-11-07, above).
- [x] Google Drive sync (2026-11-05): the browser downloads the save from the user's Drive (`src/drive.js`, scope `drive.file`, Picker), checks every minute while open; moderators only (`DRIVE_BETA`) until the OAuth consent screen is verified. Roadmap: Dropbox/OneDrive the same way; a "live" badge in the header.
- [x] Player profile for the advisor (2026-12-10, `PROMPT_VERSION` 7): per character, any of completionist / speedrunner / no-hit / permadeath / max damage per hit / low level / no summons / no spirit ashes / story / PvP + a free note; table `profiles` (migration 006, also created on the fly), `functions/_profile.js` (catalogue + guidance per tag), box at the top of the Advisor tab, first section of the context, part of the cache hash; MCP `get_character` includes it; account deletion now also removes routes and profiles. Ideas: weigh the route stops by profile in the map, more presets (e.g. "one weapon type only", "no upgrades") if the free note keeps being used for them.
- [x] Map popups link to the wiki page of what was linked (2026-12-10, `tl-v130`): the `#focus=` popup (advisor/report links) titles and links the boss, grace or item (`&q=`) itself instead of the place it is drawn at, which moves to the second line with its own wiki link; the "no coordinates" popup, route stops and the missing-items place markers link too; the "no save"/"no progress" notes no longer replace a focus popup.
- [x] DLC: Scadutree Blessing / Revered Spirit Ash levels on the sheet (2026-12-11, `tl-v133`; see item 18 above).
- [ ] Advisor, paid tier / bring-your-own-key: let a user paste their own Anthropic key (kept in their browser, calling Anthropic directly) to use the advisor free of charge for the site, and/or charge for the service using the site's key. Decided as the future model if the advisor is to be monetised; not now.
  - Monetisation analysis (2026-12-27, analysis only, nothing implemented; awaiting Rob's decision): what to charge for, payment type, price range and competitor prices in https://claude.ai/artifact/2TKikbjz9DBdpAE3Ft8bLS. Proposal: everything public today stays free; one-time "Pro" (~9.99 EUR) with the advisor, automatic report per session and MCP plus a quota of reports, top-up packs, bring-your-own-key free. Before pricing: measure the cost per report from `advice_log`, test the advisor on Sonnet 5.6 / Haiku 5.5, read the Steam Web API terms on commercial use.
- [ ] Advisor: wiki tool (check scaling/requirements before recommending weapons); maybe "what to do today in 1 hour".
- [ ] Map: boss pins (2 Dec 2026: 32 of 35 main bosses, 154 of 167 in all after dropping 6 duplicate bosses from flags.json and giving 4 field bosses their region; regions whose name differs from the wiki place via `_regions`; the DLC ones and the Ashen Capital at the grace of
  their area via `data/overrides/boss_places.json`, "near X" when it is not the arena; several bosses at one spot fanned out;
  route stops that name a boss are pinned too). Since 17 Dec 2026 (`tl-v186`) every boss (154/154) is first pinned where
  the game itself places it (`gamedata/bosses_pos.json`, item 8 of the game-files list; map, routes and MCP): Dancing Lion,
  Promised Consort Radahn and Midra included; the rest below is the fallback when that file is missing. Since tl-v160 a boss is pinned most-precise-first (its own pin, its own `boss_places.json`
  alias, its area's place, the region centre last; same order in `functions/_routes.js`) and a region pin says "Región"
  instead of the wiki's group id (`PlaceNameDeeproot`). Crucible Knight Siluria is aliased to The Nameless Eternal City (placed since 17 Dec 2026 with
  the underground conversion); Elden Beast at Fractured Marika (drawn at the Elden Throne), Gideon and Hoarah Loux at the Elden Throne.
  Per-item icons on community markers (done 2 Dec 2026: a marker that names an item shows its icon, `Icons` from src/icons.js); boss-type filter: done 2 Dec 2026 (selector next to the state one, shown while the boss layer is on; #t= still works).
- [x] Account management: a user can withdraw a marker of their own, approved ones included (2026-12-11, `tl-v134`): `DELETE /api/markers/:id` lets the author delete any status, `GET /api/markers` flags the caller's own with `mine`, the map popup shows "Withdraw my marker"; privacy page says so.
- [x] Full-resolution map (11–12 Dec 2026, live). The backgrounds were one 4096 px image per layer for a 9645×9119 frame
  (blurry when zooming). Rob wants the art only from his own copy of the game, never downloaded from the wiki. Steps:
  - [x] Site side (`tl-v137`): `map.html` uses `L.tileLayer` (`icons/map/tiles/<rev>/<layer>/<z>/<x>/<y>.webp`) when
    `icons/map/tiles/manifest.json` exists, otherwise the single image; manifest with a short cache (`_icons.js`, `sw.js`).
  - [x] `tools/game/tile_map.py`: registers each game image against the old backgrounds (only as reference) and writes the
    pyramid + manifest. First real check (12 Dec): the game map is 1:1 with the frame (10496 px grid, scale 1.000).
  - [x] `tools/game/stitch_maptiles.py` reads `Game\menu\71_maptile.tpfbhd/.tpfbdt` directly (own BHF4 reader, no
    WitchyBND) → `nextgrace-assets/mapsrc/M00|M01|M10|M11.webp`. 28 469 tiles, 0 errors on Rob's PC.
  - [x] Fixes from the first real run: tile rows are bottom-up; the mask in the tile name is a bit set of map fragments
    (00000000 = unrevealed, the underground came out empty), so the revealed variant is picked.
  - [x] Bit previews (`--dump-bits`, 12 Dec): bits 0x1–0x2000 are the map fragments, 0x8000–0x100000 the ocean areas
    (matches the Nexus article "Elden Ring Map Assembly: Technical Details"), but several cells carry unused/junk variants
    (a white debug tile, a burnt Leyndell drawn next to the real one), so no bit rule is enough.
  - [x] Final stitch (12 Dec, assets `6381f5c`): each cell takes the game variant most like the current background at that
    spot (the old image only chooses, no pixel is copied; offsets measured with `tile_map.py`: M00/M01 ≈ (2, 2.5) units,
    M10 (−650, −272)). Clean Lands Between and Realm of Shadow.
  - [x] Tiles `20261212` (assets `8bf0f6a`, 5 476 WebP, 49 MB, zoom −3..0 = native): the underground is an overlay on the
    darkened Lands Between (black texels and 80 cells unlike the reference fall back to the fill, `overlay_alpha`).
  - [x] `sync-r2` (12 Dec) → live on nextgrace.app: the map loads `icons/map/tiles/20261212/…` from R2. M11 (16×10
    tiles) is still unidentified and unused.
- [x] Location gaps (reviewed 11 Dec 2026, `tl-v138`): most of the 263 "(unsure)" drafts were names the wiki reader could not find, because eldenring.wiki.gg titles tiered items without brackets ("Golden Rune [1]" → `Golden Rune 1`); `title_variants` now tries that, and the locations run filled 177 of them with wiki text. `data/overrides/locations.json` now holds 100 hand-checked texts: generic tiers the wiki leaves as "Loot." (Golden/Hero's Runes, Somber Smithing Stones, Grave/Ghost Gloveworts with their bell bearing), map fragments, DLC spirit ashes and gear, arrows, and items that are cut content (Ragged set, Millicent's Tunic, Holy Water Grease…, marked as such). The 12 left for Rob are closed (17 Dec 2026): The Carian Oath and Fugitive Warrior's Recipe [5]: cut content, per Rob; Fetal Position: cut gesture, agreed with Rob; Golden Order Principles: a separate, cut id next to Erdtree Prayerbook/Codex, not the Golden Order Principia; Erdtree Prayerbook: cut content, per Rob; items marked cut content now also carry `f` so they leave the 'No tengo' catalogue; Small Red Effigy: Limgrave Colosseum too; Duelist's Furled Finger: Limgrave Colosseum, per Rob; colosseums now have their own map filter instead of sitting under Evergaols; Carian Knight's Bloody Shield: the Blood-affinity Carian Knight's Shield, its id says so; Land of Shadow: the DLC region name, not an item, hidden with `f`; Jolán and Anna: Cathedral of Manus Metyr, per Rob; Ancient Dragon Florissax: Rob confirmed it is an enemy, so it is hidden from the catalogue with `f` and says so. Meeting Place Map: entrance of the Academy of Raya Lucaria, per Rob and Fextralife. The remaining `(unsure)` drafts stay unpublished (`apply_locations.py` skips them).
- [ ] Location gaps, rest: about 100 names still without text (altered armor, DLC stubs…); fill through monthly runs and `data/overrides/locations.json`.
- [ ] Ideas to become the reference Elden Ring app (12 Dec 2026, agreed with Rob; all built on reading the save):
  - [~] Build planner on the character: pick weapon and talismans, see AR, requirements and where to put the levels, with
    what the save has or is missing and where to get it (thread "Build a build planner from the save").
    - [x] Phase 1 (`tl-v147`): "Build" tab on the sheet (`src/build.js`): a weapon (owned or any), affinity, upgrade level, stat
      points with +/-, AR one/two-handed from `gamedata/ar.json`, an optimizer that spends N levels on the most AR with a
      minimum Vigor, the AR of every affinity, and what is missing (weapon, whetblade, stones, runes) with where to get it.
    - [x] Phase 2 (`tl-v149`): armor and talismans in the plan: four armor pickers and four talisman pickers (owned or any;
      slots past the character's pouches marked locked), equip load and roll class with the planned Endurance and load
      talismans, poise, damage negation (multiplied like the game) and resistances now → plan, attribute boosts of the planned
      gear feed the planned AR and the optimizer, and missing pieces / Talisman Pouch / overload in "what is missing".
      Armor numbers: `gamedata/armor.json` (51 KB, `tools/game/equip_from_params.py --armor-only` from equip.json; assets
      `d4f6139`). Other talisman effects (damage %, defense…) are not modelled: they live in SpEffectParam, not extracted.
  - [~] Automatic save upload (thread "Upload the save automatically"). Chrome refuses files under `%APPDATA%`, where the
    save lives (File System Access blocklist: `DIR_ROAMING_APP_DATA` is `kBlockAllChildren`), so a browser-only watcher
    would still need something on the PC; a desktop companion was chosen instead.
    - [x] `src/pipeline.js` (`tl-v150`): `prep` (save → enriched characters, progress, unobtainable, quests) and the
      `TL_*` globals `Cloud.summarize` reads, out of `app.js`, so the same code runs in the page and in Node.
    - [x] OAuth scope `sync` (open to every account, not only the MCP beta): the token can only `PUT /api/characters`
      (`/mcp` answers 403, `/api/me` sees no user). History: uploads within 3 h of the last snapshot update that row, so
      autosaves do not add a diary row each.
    - [x] `companion/nextgrace-sync.mjs` (Node 20+, no dependencies): finds the newest `%APPDATA%\EldenRing\*\ER0000.sl2`,
      polls it every 5 s, waits 4 s for the game to finish writing, runs the site's own scripts and data (downloaded from
      nextgrace.app, refreshed every 6 h) in a `vm` context and uploads the summaries; sign-in with PKCE + loopback
      redirect; `--once`, `--install` (a hidden `.vbs` in the Windows Startup folder, log in `%APPDATA%\NextGrace`).
      Download link and instructions in the account sheet (`companion/README.md`); Connections now shown to every user
      so anyone can revoke it.
    - [x] Dry run on Hoppie with the real save (13 Dec): both characters read in 1.4 s, same counts as the sheet (154/135 bosses, 43 quests each), nothing uploaded.
    - [x] Antivirus-friendly start (16 Dec, companion 0.3.0, `tl-v158`): Bitdefender blocked the companion at every log-on;
      the `.vbs` in the Startup folder running a hidden `.cmd` is a classic malware pattern. `--install` now registers a
      scheduled task "NextGrace sync" (logon trigger for the current user, so no elevation; no time limit) that runs
      `node.exe nextgrace-sync.mjs --background`, which starts a hidden detached copy with its output in `companion.log`
      and exits; `--install`/`--uninstall` delete the old `.vbs` and `.cmd`.
      0.3.1 (`tl-v162`): the copy started by the task logs "Vigilando la partida en segundo plano (tarea programada)"
      instead of the hint to use `--install` (env `NEXTGRACE_BACKGROUND`).
      0.3.2 (`tl-v163`): `companion.log` is UTF-8 with a BOM (prepended to an old log), so PowerShell `Get-Content`
      shows "·" instead of "Â·".
    - [ ] Later: a packaged `.exe` (Node SEA) with a tray icon, so players do not need Node; signing to avoid SmartScreen.
    - [x] The phone shows what the PC uploads (14 Dec, `tl-v154`; Rob chose the full sheet over a reduced one built from the
      summary): `Pipeline.slim` (what `tl.last` keeps) is also uploaded gzip-compressed per character to D1 `sheets`
      (`PUT /api/sheet/:char_key`, session or sync token; an older playtime never replaces a newer one) by the sheet when
      a save is opened and by the companion 0.2.0 on each game save. On load and when the tab becomes visible again, the
      sheet asks `GET /api/sheets` and downloads the characters whose stored playtime is ahead of the local copy; the foot
      says "Ficha de tu cuenta, subida el …". Also fixes `c.gone` being lost in `tl.last` (a Map became `{}`).
    - [x] An older save never replaces a newer one (14 Dec, `tl-v156`): Rob loaded a Steam Cloud copy that had not caught
      up with Frostbite's companion upload, and the diary showed −2 h, −2 levels. `PUT /api/characters` now skips a
      character whose playtime is below the stored one (same name; a new character in the slot starts from 0) and answers
      `stale`; the sheet says so ("Esta partida es más antigua que la de tu cuenta…") and the companion logs it; the sheet
      copy follows the summary; `GET /api/history` hides rows whose playtime goes back (the one already stored).
      Fixed 22 Dec (`tl-v275`): the warning was written to `#msg` inside `#dropSec`, hidden once a sheet is shown, so nobody saw
      it (nor any other note over an open sheet). `#msg` now sits between the drop box and the sheet; an older save stays on
      screen with its warning until a reload (`OLD_SAVE` in app.js holds the live refresh).
    - [x] The map fetches the account's sheet itself (17 Dec, `tl-v169`): signed in, `map.html` calls `Cloud.freshSheets`
      (`/api/sheets`, shared with the sheet's `syncSheets`) before reading `tl.last`, so a phone that never opened the sheet
      page sees the character, its quest pins and progress (waits at most 6 s, then falls back to `tl.last`).
  - [x] Completion and achievements (17 Dec, `tl-v187`): progress tab, "Completado" = mean of graces, bosses, unique world
    items, map areas, quest steps and collection (equal weights; DLC collection/quests only when the save has the DLC);
    "Logros de Steam" from `GET /api/achievements` (Steam Web API `GetPlayerAchievements`, live, never stored; schema +
    global rates cached a day), pending ones linked to bosses via `data/achievements.json` (English names) and the
    "Legendary…" ones to the collection. Ideas: link the remaining achievements (endings, Great Rune, Roundtable Hold) to
    quests/items, show the achievement % on the map or in the MCP `get_character`.
  - [x] Spoiler-free mode (2026-12-17, `tl-v188`): menu switch "Modo sin spoilers" (`src/spoilers.js`, `localStorage`
    `tl.nospoil`). "Discovered" = a fog of war: within 600 map px of a grace touched or a boss beaten, same layer (positions
    from `gamedata/graces_pos.json` / `bosses_pos.json`; graces/bosses without a position fall back to the regions visited,
    unique items to `pickups_pos.json`). Hides pending bosses, graces and unique items outside it in Progress ("🔒 N
    ocultos" + "Mostrar" per list), pending map pins outside it ("Mostrar todo" for the visit), future quest steps (only done
    + next) and the guide's lore summaries (behind "Mostrar"). Done things, counters and % always show. Maybe later: hide
    pending Steam achievement names.
  - [x] Spoiler-free mode in the advisor and the MCP (2026-12-18, `tl-v195`, PROMPT_VERSION 13): the switch is stored in the
    account (`users.nospoil`, `PATCH /api/me`; account wins, an account that never chose takes the browser's choice).
    `functions/_spoilers.js` = the same fog on the Worker. Advisor context: pending bosses/graces outside the fog, unvisited
    regions, NPC quests not started and progression zones not reached are left out and counted; header + rule "name only
    what the data shows, vague hints OK"; the switch is part of the report hash (toggling makes it stale). MCP: get_character,
    pending_bosses, pending_graces, missing_items (items by pickup position, blessings by nearest grace) and find_places
    (optional char_key) filter the same way; `initialize` and every answer carry the no-spoilers note. "Pregunta tú a una
    IA" adds the rule too.
  - [ ] Sharing: a public link to a build or to the progress, without personal data.
  - [ ] NG+ and respec planner: what to do before finishing the playthrough (missable items, quest locks) and how many
    Larval Tears are left.
- [ ] Features seen in similar apps (review of 33 apps, 18 Dec 2026, doc "Apps parecidas a Next Grace y features que nos
  faltan": https://claude.ai/artifact/8uXgkGYW6sAAdqQqi5n9aP). Closest rival: Elden Ring Tracker by krut
  (eldenring.krut.top). Rob picks them one by one; none started. Priority / effort in brackets:
  - [ ] 1. Read Seamless Co-op saves (`.co2`) (high / low; krut, RingWatch, Tarnished's Chronicle, Ghostbroker).
  - [x] 2. "¿Dónde estoy?" button: centre the map on the last grace (`lastGrace`, already read) (high / low; krut).
    Shipped `tl-v207` (19 Dec), pending Rob's check: see Done 25.
  - [x] 3. Weapon ranking: every weapon (or only owned ones) sorted by AR for the character's stats, from `ar.json`
    (high / low; eldenring.tclark.io, krut). Shipped `tl-v270` (21 Dec, Rob approved the proposal): Build tab → "Ranking de
    armas" (`Build.rank`, `rkPane` in `app.js`); every affinity, level = most upgraded owned weapon (somber by stone tier) or
    max, one/two hands, unusable ones optional with "N STR short", owned/DLC/type/search filters, tap loads the planner.
    Pending Rob's check (Por probar).
    - [ ] Phase 2: status build-up (bleed, poison, frost…) per weapon and affinity with Arcane scaling: needs SpEffectParam
      extracted into `ar.json` (nextgrace-assets), then a "Bleed" column / sort.
  - [ ] 4. Summon range calculator from level and `matchmakingWpnLvl` (medium / low; ER Companion).
  - [ ] 5. More Collection categories: cookbooks, paintings, gestures, whetblades (medium / low; Ghostbroker, Roundtable).
  - [ ] 6. Share a build or the progress with a link, no personal data (high / medium; = "Sharing" above).
  - [ ] 7. Boss pages: weaknesses, resistances, status effects and "is your build ready?" (high / medium; = guide phase 4;
    Elden Ring Atlas, krut, Guiding Ring).
  - [ ] 8. Console mode: tick bosses, graces and items by hand without a save (PS5/Xbox) (high / high; krut, all checklists).
  - [ ] 9. Companion: text files for OBS and an overlay (deaths, playtime, last boss) (medium / low; Tarnished's Chronicle, ERTools).
  - [ ] 10. Phone notification when a boss falls or the save is uploaded (medium / medium; RingWatch on PC).
  - [ ] 11. Companion: local save backups named after the grace, nothing uploaded (medium / medium; Erdtree Keeper, ER Save Watcher).
  - [ ] 12. Personal notes on any map pin (medium / medium; MapGenie, Guiding Ring).
  - [ ] 13. More languages (FR, DE, IT, PT…) with the game's official texts (medium / medium; krut ~15, ER Companion 20).
  - [ ] 14. Votes and comments on community markers (low / medium; Elden Ring Atlas).
  - [ ] 15. Companion on Linux / Steam Deck (Proton) (low / medium; RingWatch, krut).
  - [ ] 16. Best starting class and runes to the target level (low / low; 8Bit Design).
  - [ ] 17. Nightreign support (low / high; Elden Ring Atlas, ER Companion, krut).
- [~] Guide: our own "where to get it" texts instead of the wiki's (started 19 Dec 2026, Rob asked). Harvest FACTS from
  Fextralife / Let Me Guide You / wikis (locations, unlocks, step order), confirm them with the game data where possible and
  write them in our own words, es + en (CC BY-SA); no copying, close paraphrase or translation. State on 19 Dec: 4,105 items
  show eldenring.wiki.gg text verbatim and in English only (1,735 also have game facts in `itemguide.json`: shop, spots,
  NPC, event; 2,370 have none), 5 old unverified AI drafts, ~20 real gaps (+ 46 hair/body types with nothing to say).
  - [x] Scope and order proposed to Rob: he picked a talisman pilot first (19 Dec).
  - [~] Pilot: all 155 talismans (`tl-v208`). Own texts es/en in `data/obtain.json` (CC BY-SA 4.0, `status` draft|ok), written
    from the game facts (shop rows in npcguide, exact pickup spots + nearest grace, boss/event/talk item lots) with
    wiki.gg/Fextralife as fact references only (Fextralife settled Sacrificial Twig and Golden Braid). `guide.html` shows the
    own text instead of the wiki's, with the wiki's folded under "Texto de la wiki"; drafts only in draft mode until Rob
    marks them `ok`. `tl-v210`: draft mode is admin-only (header button "✎ Borradores", `/api/me` role admin, localStorage
    `tl.draft`; `?draft=1` switches it on for an admin) for these texts and the lore drafts. Data test in `tests/api.test.mjs`. Waiting for Rob's review of the format.
  - [x] Remaining item categories (batches 1–17, `tl-v223`–`tl-v264`, 20–21 Dec; see the "Own step-by-step" item above). Drafts awaiting Rob's in-game checks.
  - [~] Own NPC, boss and place pages (21 Dec 2026, `tl-v267`, Rob approved the proposal: own text on top, game facts below).
    `data/pages.json` (CC BY-SA 4.0, es/en, `status` draft|ok; keys: npcguide slug / flags.json boss id / places.json name;
    fields who, steps, tips, warn). `guide.html` adds Bosses (`#boss=<id>`) and Places (`#place=<name>`) lists and pages built
    from data the site already serves (flags.json, places.json, graces_pos/bosses_pos/npcguide.json): type, map pin, nearest
    graces, graces/bosses/NPCs of a place, items tied to a boss (item loc texts) or a place (places.json items); NPC pages show
    the own block. Spoiler-free mode filters the lists and gates untouched pages. Pilot (Limgrave, 15 pages) in draft,
    waiting for Rob's check; then the rest (~89 NPCs, 154 bosses, 220 places, est. 6–9 % of his usage meter).
    27 Dec (`tl-v302`, Rob: "dale a las páginas de jefes"): boss weaknesses from the game data
    (`tools/game/bossstats_from_params.py` → `gamedata/bossstats.json`: NpcParam damage negation per type and base status
    resistance, 206/208 bosses; `human` = armoured NPC bosses whose numbers are not shown, `crystal` = Crystalian shell note),
    shown as damage chips + best/worst line + immunities (Rob's pick). Own text for 27 more main bosses (draft). Field bosses (177) got generated steps (`gen: auto` in pages.json, /tmp/work/field.py logic: nearest non-dungeon, non-boss grace + compass, dungeon entrance, evergaol; night note) in `tl-v303`. `tl-v313` (31 Dec): the nearest-grace rule ignores height, so 20 of them (legacy dungeons, underground, bosses whose nearest grace was inside another dungeon) got hand routes from Fextralife / Push Square / Game8 and lost `gen: auto` (plus Loretta and the Valiant Gargoyles, right grace but misleading bearing); never use map distance to pick a grace in a multi-level area. Skipped: 9248, 2051450800 (positions are helpers). Fire Giant has no steps (its nearest graces are behind it).
- [ ] Python tools (`tools/*.py`): docstrings and log messages are still in Spanish; translate when touched.
- [x] Self-hosted fonts (2026-12-11, `tl-v134`): Cinzel and EB Garamond (OFL) as variable woff2, latin + latin-ext, in `vendor/fonts/` (`fonts.css` + licences); the pages no longer call Google Fonts and the privacy page says no third-party requests are made on load.
- [x] ~~Optional on PC: watch the .sl2 with the File System Access API~~: not possible, Chrome blocks `%APPDATA%`; replaced by the desktop companion (above).

## How to work

- Locally (`wrangler.toml` is in the repo): `npx wrangler d1 execute DB --local --file db/schema.sql` and `npx wrangler dev --port 8791 [--var ADVICE_MOCK:1]`. To test with a session, insert a user and a session into the local D1 (`sessions.id` = SHA-256 of the cookie token).
- Test saves (outside the repo, `.gitignore`): one from October with Arcano 35 and another with Arcano 44 and Godrick's rune equipped.
- Sources consulted: oisis/EldenRing-SaveForge (Go), ClayAmore/ER-Save-Editor (Rust), Ariescyn/EldenRing-Save-Manager, eldenring.wiki.gg (MediaWiki API and DataMaps).
- Commits in Spanish so far, signed as Rob; bump the service worker `VERSION` with every change to served files.
