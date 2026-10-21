import type { LanguageCode } from './types';

export const UI_TRANSLATIONS: Record<string, Record<LanguageCode, string>> = {
  skyStarBand_evening: { IT: 'In serata', EN: 'In the evening', FR: 'En soirée', DE: 'Am Abend', ES: 'Al anochecer', PT: 'Ao anoitecer' },
  skyStarBand_night: { IT: 'Di notte', EN: 'At night', FR: 'Dans la nuit', DE: 'In der Nacht', ES: 'De noche', PT: 'À noite' },
  skyStarBand_afterMidnight: { IT: 'Dopo mezzanotte', EN: 'After midnight', FR: 'Après minuit', DE: 'Nach Mitternacht', ES: 'Tras medianoche', PT: 'Após meia-noite' },
  skyStarBand_beforeDawn: { IT: 'Prima dell’alba', EN: 'Before dawn', FR: 'Avant l’aube', DE: 'Vor Tagesanbruch', ES: 'Antes del alba', PT: 'Antes da aurora' },
  skyStarNightBetween: { IT: 'Notte tra {start} e {end}', EN: 'Night between {start} and {end}', FR: 'Nuit du {start} au {end}', DE: 'Nacht vom {start} auf den {end}', ES: 'Noche del {start} al {end}', PT: 'Noite de {start} para {end}' },
  tavolaDiscoveryStar: { IT: 'Stella da scoprire', EN: 'Star to discover', FR: 'Étoile à découvrir', DE: 'Stern entdecken', ES: 'Estrella por descubrir', PT: 'Estrela a descobrir' },
  skyStarEmpty: { IT: 'Nessuna delle sei stelle offre una buona finestra osservativa in questa notte.', EN: 'None of the six stars offers a good observing window tonight.', FR: 'Aucune des six étoiles ne présente une bonne fenêtre d’observation cette nuit.', DE: 'Keiner der sechs Sterne bietet in dieser Nacht ein gutes Beobachtungsfenster.', ES: 'Ninguna de las seis estrellas ofrece una buena ventana de observación esta noche.', PT: 'Nenhuma das seis estrelas oferece uma boa janela de observação nesta noite.' },
  skyStarEstimate: { IT: 'Stima astronomica per la regione selezionata, nella notte della data scelta. Orari Europe/Rome; meteo, ostacoli e luce urbana non inclusi.', EN: 'Astronomical estimate for the selected region and date’s night. Europe/Rome times; weather, obstructions and light pollution are not included.', FR: 'Estimation astronomique pour la région et la nuit choisies. Heures Europe/Rome ; météo, obstacles et pollution lumineuse non pris en compte.', DE: 'Astronomische Schätzung für Region und Nacht des gewählten Datums. Zeiten Europe/Rome; Wetter, Hindernisse und Lichtverschmutzung nicht berücksichtigt.', ES: 'Estimación astronómica para la región y la noche seleccionadas. Horas Europe/Rome; no incluye tiempo, obstáculos ni contaminación lumínica.', PT: 'Estimativa astronómica para a região e a noite selecionadas. Horas Europe/Rome; não inclui meteorologia, obstáculos ou poluição luminosa.' },
  skyStarIllustration: { IT: 'Incisione simbolica, non una fotografia o una rappresentazione della superficie stellare.', EN: 'Symbolic engraving, not a photograph or a depiction of the stellar surface.', FR: 'Gravure symbolique, non une photographie ou une représentation de la surface stellaire.', DE: 'Symbolischer Stich, kein Foto oder Abbild der Sternoberfläche.', ES: 'Grabado simbólico, no una fotografía ni una representación de la superficie estelar.', PT: 'Gravura simbólica, não uma fotografia nem uma representação da superfície estelar.' },
  tavolaCelestialEvents: { IT: 'Appuntamenti celesti', EN: 'Celestial events', FR: 'Rendez-vous célestes', DE: 'Himmelsereignisse', ES: 'Citas celestes', PT: 'Encontros celestes' },
  skyEventToday: { IT: 'Oggi nel cielo', EN: 'Today in the sky', FR: 'Aujourd’hui dans le ciel', DE: 'Heute am Himmel', ES: 'Hoy en el cielo', PT: 'Hoje no céu' },
  skyEventUpcoming: { IT: 'Prossimo evento', EN: 'Next event', FR: 'Prochain événement', DE: 'Nächstes Ereignis', ES: 'Próximo evento', PT: 'Próximo evento' },
  skyEventEmpty: { IT: 'Nessun appuntamento verificato per questo periodo.', EN: 'No verified events for this period.', FR: 'Aucun événement vérifié pour cette période.', DE: 'Keine verifizierten Ereignisse für diesen Zeitraum.', ES: 'Sin eventos verificados para este periodo.', PT: 'Sem eventos verificados para este período.' },
  skyEventNight: { IT: 'Notte', EN: 'Night', FR: 'Nuit', DE: 'Nacht', ES: 'Noche', PT: 'Noite' },
  skyEventPeak: { IT: 'Massimo', EN: 'Maximum', FR: 'Maximum', DE: 'Maximum', ES: 'Máximo', PT: 'Máximo' },
  skyEventObservable: { IT: 'Osservabile', EN: 'Observable', FR: 'Observable', DE: 'Beobachtbar', ES: 'Observable', PT: 'Observável' },
  skyEventConditional: { IT: 'Visibilità limitata', EN: 'Limited visibility', FR: 'Visibilité limitée', DE: 'Begrenzt sichtbar', ES: 'Visibilidad limitada', PT: 'Visibilidade limitada' },
  skyEventNotVisible: { IT: 'Non osservabile', EN: 'Not observable', FR: 'Non observable', DE: 'Nicht beobachtbar', ES: 'No observable', PT: 'Não observável' },
  skyEventUnverified: { IT: 'Visibilità da verificare', EN: 'Visibility unverified', FR: 'Visibilité à vérifier', DE: 'Sichtbarkeit ungeprüft', ES: 'Visibilidad sin verificar', PT: 'Visibilidade por verificar' },
  skyEventSource: { IT: 'Fonte astronomica', EN: 'Astronomical source', FR: 'Source astronomique', DE: 'Astronomische Quelle', ES: 'Fuente astronómica', PT: 'Fonte astronómica' },
  skyEventIllustration: { IT: 'Incisione simbolica della categoria, non della configurazione reale.', EN: 'Symbolic category engraving, not the actual configuration.', FR: 'Gravure symbolique de la catégorie, non de la configuration réelle.', DE: 'Symbolische Darstellung der Kategorie, nicht der tatsächlichen Konfiguration.', ES: 'Grabado simbólico de la categoría, no de la configuración real.', PT: 'Gravura simbólica da categoria, não da configuração real.' },
  tavolaDiscoverPlanets: {
    IT: 'Scopri i pianeti', EN: 'Discover the planets', FR: 'Découvrir les planètes', DE: 'Planeten entdecken', ES: 'Descubre los planetas', PT: 'Conhecer os planetas',
  },
  tavolaBackToMoon: {
    IT: 'Torna alla Luna', EN: 'Back to the Moon', FR: 'Revenir à la Lune', DE: 'Zurück zum Mond', ES: 'Volver a la Luna', PT: 'Voltar à Lua',
  },
  tavolaMoonFace: {
    IT: 'Luna del giorno', EN: 'Moon of the day', FR: 'Lune du jour', DE: 'Mond des Tages', ES: 'Luna del día', PT: 'Lua do dia',
  },
  tavolaVisiblePlanets: {
    IT: 'Pianeti visibili', EN: 'Visible planets', FR: 'Planètes visibles', DE: 'Sichtbare Planeten', ES: 'Planetas visibles', PT: 'Planetas visíveis',
  },
  tavolaSkyNavigation: {
    IT: 'Facciate del Cielo', EN: 'Sky pages', FR: 'Pages du ciel', DE: 'Himmelsseiten', ES: 'Páginas del cielo', PT: 'Páginas do céu',
  },
  tavolaPreviousFace: {
    IT: 'Facciata precedente', EN: 'Previous page', FR: 'Page précédente', DE: 'Vorherige Seite', ES: 'Página anterior', PT: 'Página anterior',
  },
  tavolaNextFace: {
    IT: 'Facciata successiva', EN: 'Next page', FR: 'Page suivante', DE: 'Nächste Seite', ES: 'Página siguiente', PT: 'Página seguinte',
  },
  tavolaSkyEstimateShort: {
    IT: 'stima', EN: 'estimate', FR: 'estimation', DE: 'Schätzung', ES: 'estimación', PT: 'estimativa',
  },
  tavolaSkyRegion: {
    IT: 'Regione astronomica di riferimento', EN: 'Reference sky region', FR: 'Région astronomique de référence', DE: 'Astronomische Bezugsregion', ES: 'Región astronómica de referencia', PT: 'Região astronómica de referência',
  },
  tavolaSkyEstimate: {
    IT: 'Stima astronomica per la regione selezionata; orari Europe/Rome. Meteo, ostacoli e luce urbana non inclusi.',
    EN: 'Astronomical estimate for the selected region; Europe/Rome times. Weather, obstructions and light pollution are not included.',
    FR: 'Estimation astronomique pour la région choisie ; horaires Europe/Rome. Météo, obstacles et pollution lumineuse non pris en compte.',
    DE: 'Astronomische Schätzung für die gewählte Region; Zeiten Europe/Rome. Wetter, Hindernisse und Lichtverschmutzung werden nicht berücksichtigt.',
    ES: 'Estimación astronómica para la región seleccionada; horas Europe/Rome. No incluye tiempo, obstáculos ni contaminación lumínica.',
    PT: 'Estimativa astronómica para a região selecionada; horas Europe/Rome. Não inclui meteorologia, obstáculos ou poluição luminosa.',
  },
  tavolaNoVisiblePlanets: {
    IT: 'Nessun pianeta facilmente osservabile nelle condizioni astronomiche considerate.',
    EN: 'No planets are easily observable under the astronomical conditions considered.',
    FR: 'Aucune planète facilement observable dans les conditions astronomiques considérées.',
    DE: 'Unter den berücksichtigten astronomischen Bedingungen ist kein Planet leicht zu beobachten.',
    ES: 'Ningún planeta fácilmente observable en las condiciones astronómicas consideradas.',
    PT: 'Nenhum planeta facilmente observável nas condições astronómicas consideradas.',
  },
  tavolaSkyCalculating: {
    IT: 'Consulto il cielo…', EN: 'Consulting the sky…', FR: 'Consultation du ciel…', DE: 'Der Himmel wird berechnet…', ES: 'Consultando el cielo…', PT: 'A consultar o céu…',
  },
  tavolaExploreSky: {
    IT: 'Esplora il cielo', EN: 'Explore the sky', FR: 'Explorer le ciel', DE: 'Den Himmel erkunden', ES: 'Explora el cielo', PT: 'Explorar o céu',
  },
  tavolaMoonIlluminated: {
    IT: 'illuminata', EN: 'illuminated', FR: 'éclairée', DE: 'beleuchtet', ES: 'iluminada', PT: 'iluminada',
  },
  share: {
    IT: 'Condividi', EN: 'Share', FR: 'Partager', DE: 'Teilen', ES: 'Compartir', PT: 'Partilhar',
  },
  shareMode: {
    IT: 'Modalità di condivisione', EN: 'Share mode', FR: 'Mode de partage', DE: 'Teilmodus', ES: 'Modo de compartir', PT: 'Modo de partilha',
  },
  shareImage: {
    IT: 'Immagine', EN: 'Image', FR: 'Image', DE: 'Bild', ES: 'Imagen', PT: 'Imagem',
  },
  shareText: {
    IT: 'Testo', EN: 'Text', FR: 'Texte', DE: 'Text', ES: 'Texto', PT: 'Texto',
  },
  shareLink: {
    IT: 'Link', EN: 'Link', FR: 'Lien', DE: 'Link', ES: 'Enlace', PT: 'Ligação',
  },
  shareFormat: {
    IT: 'Formato immagine', EN: 'Image format', FR: 'Format de l’image', DE: 'Bildformat', ES: 'Formato de imagen', PT: 'Formato da imagem',
  },
  shareOutputFormat: {
    IT: 'Formato', EN: 'Format', FR: 'Format', DE: 'Format', ES: 'Formato', PT: 'Formato',
  },
  shareImageTheme: {
    IT: 'Tema dell’immagine', EN: 'Image theme', FR: 'Thème de l’image', DE: 'Bildthema', ES: 'Tema de la imagen', PT: 'Tema da imagem',
  },
  shareBackground: { IT: 'Fondo', EN: 'Background', FR: 'Fond', DE: 'Hintergrund', ES: 'Fondo', PT: 'Fundo' },
  shareBackgroundColour: { IT: 'Colore', EN: 'Colour', FR: 'Couleur', DE: 'Farbe', ES: 'Color', PT: 'Cor' },
  shareBackgroundTexture: { IT: 'Texture', EN: 'Texture', FR: 'Texture', DE: 'Textur', ES: 'Textura', PT: 'Textura' },
  shareTextureNone: { IT: 'Nessuna', EN: 'None', FR: 'Aucune', DE: 'Keine', ES: 'Ninguna', PT: 'Nenhuma' },
  shareLight: {
    IT: 'Chiaro', EN: 'Light', FR: 'Clair', DE: 'Hell', ES: 'Claro', PT: 'Claro',
  },
  shareDark: {
    IT: 'Scuro', EN: 'Dark', FR: 'Sombre', DE: 'Dunkel', ES: 'Oscuro', PT: 'Escuro',
  },
  shareComposition: {
    IT: 'Composizione', EN: 'Composition', FR: 'Composition', DE: 'Komposition', ES: 'Composición', PT: 'Composição',
  },
  shareCardStyle: {
    IT: 'Stile della card', EN: 'Card style', FR: 'Style de la carte', DE: 'Kartenstil', ES: 'Estilo de la tarjeta', PT: 'Estilo do cartão',
  },
  shareStyleBase: {
    IT: 'Base', EN: 'Base', FR: 'Base', DE: 'Basis', ES: 'Base', PT: 'Base',
  },
  shareStyleClassic: {
    IT: 'Classico', EN: 'Classic', FR: 'Classique', DE: 'Klassisch', ES: 'Clásico', PT: 'Clássico',
  },
  shareStyleMaterial: {
    IT: 'Materico', EN: 'Textured', FR: 'Matière', DE: 'Papierstruktur', ES: 'Texturado', PT: 'Texturizado',
  },
  shareEditorial: {
    IT: 'Editoriale', EN: 'Editorial', FR: 'Éditoriale', DE: 'Editorial', ES: 'Editorial', PT: 'Editorial',
  },
  shareSignature: {
    IT: 'Firma', EN: 'Signature', FR: 'Signature', DE: 'Signatur', ES: 'Firma', PT: 'Assinatura',
  },
  shareQuoteVariant: {
    IT: 'Slide della citazione', EN: 'Quote slides', FR: 'Diapositives de la citation', DE: 'Zitatfolien', ES: 'Diapositivas de la cita', PT: 'Slides da citação',
  },
  shareQuoteStandard: {
    IT: 'Standard', EN: 'Standard', FR: 'Standard', DE: 'Standard', ES: 'Estándar', PT: 'Padrão',
  },
  shareQuotePortrait: {
    IT: 'Citazione + ritratto', EN: 'Quote + portrait', FR: 'Citation + portrait', DE: 'Zitat + Porträt', ES: 'Cita + retrato', PT: 'Citação + retrato',
  },
  shareQuotePortraitSequence: {
    IT: 'Slide 1: citazione · Slide 2: ritratto e firma', EN: 'Slide 1: quote · Slide 2: portrait and signature',
    FR: 'Diapositive 1 : citation · Diapositive 2 : portrait et signature', DE: 'Folie 1: Zitat · Folie 2: Porträt und Signatur',
    ES: 'Diapositiva 1: cita · Diapositiva 2: retrato y firma', PT: 'Slide 1: citação · Slide 2: retrato e assinatura',
  },
  sharePortraitX: {
    IT: 'Posizione X', EN: 'Position X', FR: 'Position X', DE: 'Position X', ES: 'Posición X', PT: 'Posição X',
  },
  sharePortraitY: {
    IT: 'Posizione Y', EN: 'Position Y', FR: 'Position Y', DE: 'Position Y', ES: 'Posición Y', PT: 'Posição Y',
  },
  sharePortraitScale: {
    IT: 'Scala immagine', EN: 'Image scale', FR: 'Échelle de l’image', DE: 'Bildgröße', ES: 'Escala de imagen', PT: 'Escala da imagem',
  },
  sharePortraitUnavailable: {
    IT: 'Ritratto non disponibile: puoi condividere la sola citazione.', EN: 'Portrait unavailable: you can share the quote on its own.',
    FR: 'Portrait indisponible : vous pouvez partager la citation seule.', DE: 'Porträt nicht verfügbar: Du kannst das Zitat allein teilen.',
    ES: 'Retrato no disponible: puedes compartir solo la cita.', PT: 'Retrato indisponível: podes partilhar apenas a citação.',
  },
  shareCopy: {
    IT: 'Copia', EN: 'Copy', FR: 'Copier', DE: 'Kopieren', ES: 'Copiar', PT: 'Copiar',
  },
  shareCopied: {
    IT: 'Copiato', EN: 'Copied', FR: 'Copié', DE: 'Kopiert', ES: 'Copiado', PT: 'Copiado',
  },
  shareSaved: {
    IT: 'Download avviato', EN: 'Download started', FR: 'Téléchargement lancé', DE: 'Download gestartet', ES: 'Descarga iniciada', PT: 'Transferência iniciada',
  },
  sharePreparing: {
    IT: 'Preparazione immagine…', EN: 'Preparing image…', FR: 'Préparation de l’image…', DE: 'Bild wird vorbereitet…', ES: 'Preparando imagen…', PT: 'A preparar a imagem…',
  },
  sharePreviewError: {
    IT: 'Anteprima non disponibile.', EN: 'Preview unavailable.', FR: 'Aperçu indisponible.', DE: 'Vorschau nicht verfügbar.', ES: 'Vista previa no disponible.', PT: 'Pré-visualização indisponível.',
  },
  shareRetry: {
    IT: 'Riprova', EN: 'Retry', FR: 'Réessayer', DE: 'Erneut versuchen', ES: 'Reintentar', PT: 'Tentar novamente',
  },
  shareActionError: {
    IT: 'Operazione non riuscita. Riprova.', EN: 'Action failed. Try again.', FR: 'Échec de l’action. Réessayez.', DE: 'Aktion fehlgeschlagen. Erneut versuchen.', ES: 'La acción ha fallado. Inténtalo de nuevo.', PT: 'A ação falhou. Tenta novamente.',
  },
  sharePreviousPage: {
    IT: 'Pagina precedente', EN: 'Previous page', FR: 'Page précédente', DE: 'Vorherige Seite', ES: 'Página anterior', PT: 'Página anterior',
  },
  shareNextPage: {
    IT: 'Pagina successiva', EN: 'Next page', FR: 'Page suivante', DE: 'Nächste Seite', ES: 'Página siguiente', PT: 'Página seguinte',
  },
  audioMomentsTitle: {
    IT: 'Momenti musicali', EN: 'Musical moments', FR: 'Moments musicaux',
    DE: 'Musikalische Momente', ES: 'Momentos musicales', PT: 'Momentos musicais',
  },
  audioProgress: {
    IT: 'Avanzamento del brano', EN: 'Track progress', FR: 'Progression du morceau',
    DE: 'Titelfortschritt', ES: 'Progreso del tema', PT: 'Progresso da faixa',
  },
  almanac: {
    IT: 'Effemeridi', EN: 'Almanac', FR: 'Éphémérides', DE: 'Almanach', ES: 'Efemérides', PT: 'Efemérides'
  },
  authorBornMale: {
    IT: 'Nato in questo giorno nel {year}.', EN: 'Born on this day in {year}.', FR: 'Né en ce jour en {year}.',
    DE: 'An diesem Tag im Jahr {year} geboren.', ES: 'Nacido en este día en {year}.', PT: 'Nascido neste dia em {year}.',
  },
  authorBornFemale: {
    IT: 'Nata in questo giorno nel {year}.', EN: 'Born on this day in {year}.', FR: 'Née en ce jour en {year}.',
    DE: 'An diesem Tag im Jahr {year} geboren.', ES: 'Nacida en este día en {year}.', PT: 'Nascida neste dia em {year}.',
  },
  authorDiedMale: {
    IT: 'Scomparso in questo giorno nel {year}.', EN: 'Died on this day in {year}.', FR: 'Disparu en ce jour en {year}.',
    DE: 'An diesem Tag im Jahr {year} gestorben.', ES: 'Fallecido en este día en {year}.', PT: 'Falecido neste dia em {year}.',
  },
  authorDiedFemale: {
    IT: 'Scomparsa in questo giorno nel {year}.', EN: 'Died on this day in {year}.', FR: 'Disparue en ce jour en {year}.',
    DE: 'An diesem Tag im Jahr {year} gestorben.', ES: 'Fallecida en este día en {year}.', PT: 'Falecida neste dia em {year}.',
  },
  authorBirthAnniversary: {
    IT: 'Nell’anniversario della nascita ({year}).', EN: 'On the anniversary of birth ({year}).', FR: 'En ce jour anniversaire de naissance ({year}).',
    DE: 'Zum Jahrestag der Geburt ({year}).', ES: 'En el aniversario del nacimiento ({year}).', PT: 'No aniversário do nascimento ({year}).',
  },
  authorDeathAnniversary: {
    IT: 'Nell’anniversario della scomparsa ({year}).', EN: 'On the anniversary of death ({year}).', FR: 'En ce jour anniversaire de disparition ({year}).',
    DE: 'Zum Jahrestag des Todes ({year}).', ES: 'En el aniversario del fallecimiento ({year}).', PT: 'No aniversário do falecimento ({year}).',
  },
  moon: {
    IT: 'Luna:', EN: 'Moon:', FR: 'Lune:', DE: 'Mond:', ES: 'Luna:', PT: 'Lua:'
  },
  fullMoon: {
    IT: 'Luna piena:', EN: 'Full moon:', FR: 'Pleine lune:', DE: 'Vollmond:', ES: 'Luna llena:', PT: 'Lua cheia:'
  },
  daylight: {
    IT: 'Luce del giorno:', EN: 'Daylight:', FR: 'Lumière du jour:', DE: 'Tageslicht:', ES: 'Luz del día:', PT: 'Luz do dia:'
  },
  planets: {
    IT: 'Pianeti osservabili', EN: 'Observable planets', FR: 'Planètes observables', DE: 'Beobachtbare Planeten', ES: 'Planetas observables', PT: 'Planetas observáveis'
  },
  readingSky: {
    IT: 'Calcolo del cielo…', EN: 'Reading the sky…', FR: 'Lecture du ciel…', DE: 'Himmel wird berechnet…', ES: 'Leyendo el cielo…', PT: 'Lendo o céu…'
  },
  noPlanets: {
    IT: 'Nessuno ben osservabile stanotte', EN: 'None clearly observable tonight', FR: 'Aucune bien observable ce soir', DE: 'Heute Nacht keine gut sichtbar', ES: 'Ninguno claramente observable esta noche', PT: 'Nenhum claramente observável esta noite'
  },
  dayTitle: {
    IT: 'Il giorno da custodire', EN: 'A day to keep', FR: 'Un jour à garder', DE: 'Ein Tag zum Bewahren', ES: 'Un día para guardar', PT: 'Um dia para guardar'
  },
  dayHeroSubtitle: {
    IT: 'Parole, immagini e memorie scelte per attraversare il giorno.',
    EN: 'Words, images and memories chosen to accompany you through the day.',
    FR: 'Des mots, des images et des souvenirs choisis pour traverser la journée.',
    DE: 'Worte, Bilder und Erinnerungen, die durch den Tag begleiten.',
    ES: 'Palabras, imágenes y recuerdos elegidos para recorrer el día.',
    PT: 'Palavras, imagens e memórias escolhidas para atravessar o dia.'
  },
  daySubtitle: {
    IT: 'Ogni giorno porta con sé qualcosa da non perdere: una frase, una poesia, un’immagine, una parola, una memoria, un passaggio di fede. Uno spazio per raccoglierli, leggerli con calma e custodirli sulla carta o nel cuore.',
    EN: 'Every day carries something worth keeping: a line, a poem, an image, a word, a memory, a passage of faith. A quiet space to gather them, read slowly, and keep them on paper or in the heart.',
    FR: 'Chaque jour apporte son lot de choses à ne pas manquer : une phrase, un poème, une image, un mot, un souvenir, un passage de foi. Un espace pour les rassembler, les lire calmement et les garder sur le papier ou dans le cœur.',
    DE: 'Jeder Tag bringt etwas Wertvolles mit sich: eine Zeile, ein Gedicht, ein Bild, ein Wort, eine Erinnerung, eine Glaubenspassage. Ein stiller Ort, um sie zu sammeln, langsam zu lesen und auf Papier oder im Herzen zu bewahren.',
    ES: 'Cada día trae consigo algo digno de guardar: una frase, un poema, una imagen, una palabra, un recuerdo, un pasaje de fe. Un espacio tranquilo para reunirlos, leer lentamente y guardarlos en papel o en el corazón.',
    PT: 'Cada dia traz consigo algo que vale a pena guardar: uma frase, um poema, uma imagem, uma palavra, uma memória, uma passagem de fé. Um espaço tranquilo para recolhê-los, ler devagar e guardá-los no papel ou no coração.'
  },
  contentNotReadyTitle: {
    IT: 'Questa pagina è ancora bianca.',
    EN: 'This page is still blank.',
    FR: 'Cette page est encore blanche.',
    DE: 'Diese Seite ist noch unbeschrieben.',
    ES: 'Esta página aún está en blanco.',
    PT: 'Esta página ainda está em branco.'
  },
  contentNotReadyMessage: {
    IT: 'Stiamo raccogliendo parole, immagini e tracce di questo giorno. Torna più tardi: il giorno prenderà forma qui.',
    EN: 'We’re gathering words, images, and traces of this day. Come back later: the day will take shape here.',
    FR: 'Nous rassemblons les mots, les images et les traces de cette journée. Revenez plus tard : la journée prendra forme ici.',
    DE: 'Wir sammeln Worte, Bilder und Spuren dieses Tages. Komm später wieder: Hier nimmt der Tag Gestalt an.',
    ES: 'Estamos reuniendo palabras, imágenes y huellas de este día. Vuelve más tarde: el día tomará forma aquí.',
    PT: 'Estamos a reunir palavras, imagens e vestígios deste dia. Volta mais tarde: o dia ganhará forma aqui.'
  },
  contentNotReadyKicker: {
    IT: 'DAY ATLAS', EN: 'DAY ATLAS', FR: 'DAY ATLAS', DE: 'DAY ATLAS', ES: 'DAY ATLAS', PT: 'DAY ATLAS'
  },
  contentNotReadyNote: {
    IT: 'Ci ritroviamo qui, più tardi.',
    EN: 'We’ll meet here again, later.',
    FR: 'Retrouvons-nous ici, un peu plus tard.',
    DE: 'Wir treffen uns später hier wieder.',
    ES: 'Nos reencontramos aquí, más tarde.',
    PT: 'Voltamos a encontrar-nos aqui, mais tarde.'
  },
  contentNotReadyArchive: {
    IT: 'Sfoglia i giorni custoditi',
    EN: 'Browse saved days',
    FR: 'Parcourir les jours conservés',
    DE: 'In früheren Tagen blättern',
    ES: 'Explora los días guardados',
    PT: 'Folhear os dias guardados'
  },
  contentLoadErrorTitle: {
    IT: 'Non siamo riusciti ad aprire questa pagina.',
    EN: 'We couldn’t open this page.',
    FR: 'Impossible d’ouvrir cette page.',
    DE: 'Diese Seite konnte nicht geöffnet werden.',
    ES: 'No hemos podido abrir esta página.',
    PT: 'Não foi possível abrir esta página.'
  },
  contentLoadErrorMessage: {
    IT: 'Riprova tra poco.',
    EN: 'Please try again shortly.',
    FR: 'Réessayez dans un instant.',
    DE: 'Bitte versuche es in Kürze erneut.',
    ES: 'Vuelve a intentarlo dentro de un momento.',
    PT: 'Tenta novamente daqui a pouco.'
  },
  correspondencesTitle: {
    IT: 'Per iniziare', EN: 'A place to begin', FR: 'Pour commencer', DE: 'Zum Einstieg', ES: 'Para empezar', PT: 'Para começar'
  },
  correspondencesKicker: {
    IT: 'Coordinate del giorno', EN: 'Today’s coordinates', FR: 'Repères du jour', DE: 'Koordinaten des Tages', ES: 'Coordenadas del día', PT: 'Coordenadas do dia'
  },
  correspondencesLead: {
    IT: 'La parola di oggi è', EN: 'Today’s word is', FR: 'Le mot du jour est', DE: 'Das Wort des Tages ist', ES: 'La palabra de hoy es', PT: 'A palavra de hoje é'
  },
  authorIntro: {
    IT: 'La figura di oggi è',
    EN: 'Today’s figure is',
    FR: 'La figure du jour est',
    DE: 'Die Persönlichkeit des Tages ist',
    ES: 'La figura de hoy es',
    PT: 'A figura de hoje é'
  },
  correspondencesCopy: {
    IT: 'Parole, immagini e storie si raccolgono intorno alla figura del giorno.', EN: 'Words, images, and stories gather around the figure of the day.', FR: 'Mots, images et histoires se rassemblent autour de la figure du jour.', DE: 'Worte, Bilder und Geschichten versammeln sich um die Persönlichkeit des Tages.', ES: 'Palabras, imágenes e historias se reúnen en torno a la figura del día.', PT: 'Palavras, imagens e histórias reúnem-se em torno da figura do dia.'
  },
  correspondencesFollow: {
    IT: 'Inizia a leggere', EN: 'Start reading', FR: 'Commencer la lecture', DE: 'Jetzt lesen', ES: 'Empieza a leer', PT: 'Começar a ler'
  },
  correspondencesDownload: {
    IT: 'Scarica la tavola', EN: 'Download the plate', FR: 'Télécharger la planche', DE: 'Tafel herunterladen', ES: 'Descargar la lámina', PT: 'Descarregar a prancha'
  },
  correspondencesPreparing: {
    IT: 'Preparo la tavola', EN: 'Preparing the plate', FR: 'Préparation de la planche', DE: 'Tafel wird vorbereitet', ES: 'Preparando la lámina', PT: 'A preparar a prancha'
  },
  correspondencesDownloadAria: {
    IT: 'Scarica la tavola delle corrispondenze in formato verticale', EN: 'Download the correspondences plate in vertical format', FR: 'Télécharger la planche des correspondances au format vertical', DE: 'Die Korrespondenztafel im Hochformat herunterladen', ES: 'Descargar la lámina de correspondencias en formato vertical', PT: 'Descarregar a prancha de correspondências em formato vertical'
  },
  socialStories: {
    IT: 'Scarica Stories', EN: 'Download Stories', FR: 'Télécharger les Stories', DE: 'Stories herunterladen', ES: 'Descargar Stories', PT: 'Descarregar Stories'
  },
  socialStoriesTitle: {
    IT: 'Le tre Stories del giorno', EN: 'The three Stories of the day', FR: 'Les trois Stories du jour', DE: 'Die drei Stories des Tages', ES: 'Las tres Stories del día', PT: 'As três Stories do dia'
  },
  socialStoryAllInOne: {
    IT: 'All-in-one', EN: 'All-in-one', FR: 'Tout-en-un', DE: 'Alles-in-einem', ES: 'Todo en uno', PT: 'Tudo-em-um'
  },
  socialStoryThings: {
    IT: 'Le cose del giorno', EN: 'The things of the day', FR: 'Les choses du jour', DE: 'Die Dinge des Tages', ES: 'Las cosas del día', PT: 'As coisas do dia'
  },
  socialStoryCarry: {
    IT: 'Da portare con sé', EN: 'To carry with you', FR: 'À emporter avec soi', DE: 'Zum Mitnehmen', ES: 'Para llevar consigo', PT: 'Para levar consigo'
  },
  socialStoryDownload: {
    IT: 'Scarica PNG', EN: 'Download PNG', FR: 'Télécharger PNG', DE: 'PNG herunterladen', ES: 'Descargar PNG', PT: 'Descarregar PNG'
  },
  socialStoryDownloadAll: {
    IT: 'Scarica tutte', EN: 'Download all', FR: 'Télécharger tout', DE: 'Alle herunterladen', ES: 'Descargar todas', PT: 'Descarregar todas'
  },
  socialStoryPreparing: {
    IT: 'Preparo le Stories…', EN: 'Preparing Stories…', FR: 'Préparation des Stories…', DE: 'Stories werden vorbereitet…', ES: 'Preparando Stories…', PT: 'A preparar as Stories…'
  },
  socialStoryPageTitle: {
    IT: 'Anteprima delle Stories', EN: 'Stories preview', FR: 'Aperçu des Stories', DE: 'Stories-Vorschau', ES: 'Vista previa de Stories', PT: 'Pré-visualização das Stories'
  },
  socialStoryMusicAdvice: {
    IT: 'CONSIGLIO MUSICALE', EN: 'MUSICAL RECOMMENDATION', FR: 'CONSEIL MUSICAL', DE: 'MUSIKTIPP', ES: 'RECOMENDACIÓN MUSICAL', PT: 'SUGESTÃO MUSICAL'
  },
  socialStorySkyOfDay: {
    IT: 'CIELO DEL GIORNO', EN: 'SKY OF THE DAY', FR: 'CIEL DU JOUR', DE: 'HIMMEL DES TAGES', ES: 'CIELO DEL DÍA', PT: 'CÉU DO DIA'
  },
  socialCarryPoemSource: {
    IT: 'Raccolta e riferimento', EN: 'Collection and reference', FR: 'Recueil et référence', DE: 'Sammlung und Referenz', ES: 'Colección y referencia', PT: 'Coleção e referência'
  },
  socialStoryImageUnavailable: {
    IT: 'Immagine non disponibile', EN: 'Image unavailable', FR: 'Image indisponible', DE: 'Bild nicht verfügbar', ES: 'Imagen no disponible', PT: 'Imagem indisponível'
  },
  socialStoryPlanets: {
    IT: 'Pianeti visibili', EN: 'Visible planets', FR: 'Planètes visibles', DE: 'Sichtbare Planeten', ES: 'Planetas visibles', PT: 'Planetas visíveis'
  },
  correspondenceAuthor: {
    IT: 'Figura del giorno', EN: 'Figure of the day', FR: 'Figure du jour', DE: 'Persönlichkeit des Tages', ES: 'Figura del día', PT: 'Figura do dia'
  },
  correspondenceReadMore: {
    IT: 'Leggi →', EN: 'Read →', FR: 'Lire →', DE: 'Lesen →', ES: 'Leer →', PT: 'Ler →'
  },
  correspondenceOpen: {
    IT: 'Apri', EN: 'Open', FR: 'Ouvrir', DE: 'Öffnen', ES: 'Abrir', PT: 'Abrir'
  },
  correspondenceReadAuthor: {
    IT: 'Scopri la figura →', EN: 'Discover the figure →', FR: 'Découvrir la figure →', DE: 'Persönlichkeit entdecken →', ES: 'Descubre la figura →', PT: 'Descobre a figura →'
  },
  correspondenceWord: {
    IT: 'Parola di oggi', EN: 'Today’s word', FR: 'Mot du jour', DE: 'Wort des Tages', ES: 'Palabra de hoy', PT: 'Palavra do dia'
  },
  correspondencePoem: {
    IT: 'Poesia del giorno', EN: 'Poem of the day', FR: 'Poème du jour', DE: 'Gedicht des Tages', ES: 'Poema del día', PT: 'Poema do dia'
  },
  correspondenceBible: {
    IT: 'Passaggio biblico', EN: 'Biblical passage', FR: 'Passage biblique', DE: 'Bibelstelle', ES: 'Pasaje bíblico', PT: 'Passagem bíblica'
  },
  correspondenceSaint: {
    IT: 'Santo del giorno', EN: 'Saint of the day', FR: 'Saint du jour', DE: 'Heiliger des Tages', ES: 'Santo del día', PT: 'Santo do dia'
  },
  correspondenceTrace: {
    IT: 'Traccia del giorno', EN: 'Trace of the day', FR: 'Trace du jour', DE: 'Spur des Tages', ES: 'Rastro del día', PT: 'Rasto do dia'
  },
  visiblePlanetsInSky: {
    IT: 'Pianeti visibili nel cielo', EN: 'Visible planets in the sky', FR: 'Planètes visibles dans le ciel', DE: 'Sichtbare Planeten am Himmel', ES: 'Planetas visibles en el cielo', PT: 'Planetas visíveis no céu'
  },
  nakedEye: {
    IT: 'A occhio nudo', EN: 'Naked eye', FR: 'À l’œil nu', DE: 'Mit bloßem Auge', ES: 'A simple vista', PT: 'A olho nu'
  },
  binocularsRecommended: {
    IT: 'Meglio con binocolo', EN: 'Binoculars recommended', FR: 'Jumelles conseillées', DE: 'Fernglas empfohlen', ES: 'Mejor con prismáticos', PT: 'Binóculos recomendados'
  },
  correspondenceArtwork: {
    IT: 'Opera del giorno', EN: 'Artwork of the day', FR: 'Œuvre du jour', DE: 'Kunstwerk des Tages', ES: 'Obra del día', PT: 'Obra do dia'
  },
  correspondenceMusic: {
    IT: 'Musica', EN: 'Music', FR: 'Musique', DE: 'Musik', ES: 'Música', PT: 'Música'
  },
  correspondenceSky: {
    IT: 'Cielo', EN: 'Sky', FR: 'Ciel', DE: 'Himmel', ES: 'Cielo', PT: 'Céu'
  },
  correspondenceApod: {
    IT: 'Foto astronomica', EN: 'Astronomy picture', FR: 'Photo astronomique', DE: 'Astronomisches Bild', ES: 'Foto astronómica', PT: 'Foto astronómica'
  },
  correspondenceArtworkUnavailable: {
    IT: 'L’opera sta arrivando', EN: 'The artwork is on its way', FR: 'L’œuvre arrive', DE: 'Das Kunstwerk folgt', ES: 'La obra está llegando', PT: 'A obra está a caminho'
  },
  correspondencePortraitUnavailable: {
    IT: 'Ritratto non disponibile', EN: 'Portrait unavailable', FR: 'Portrait indisponible', DE: 'Porträt nicht verfügbar', ES: 'Retrato no disponible', PT: 'Retrato indisponível'
  },
  correspondenceMusicCoverUnavailable: {
    IT: 'Copertina non disponibile', EN: 'Cover unavailable', FR: 'Pochette indisponible', DE: 'Cover nicht verfügbar', ES: 'Portada no disponible', PT: 'Capa indisponível'
  },
  seasonalArtwork: {
    IT: 'L’opera stagionale sullo sfondo', EN: 'The seasonal artwork in the background', FR: 'L’œuvre saisonnière en arrière-plan', DE: 'Das saisonale Kunstwerk im Hintergrund', ES: 'La obra estacional del fondo', PT: 'A obra sazonal ao fundo'
  },
  tavolaSeasonalArtwork: {
    IT: 'Opera stagionale', EN: 'Seasonal artwork', FR: 'Œuvre saisonnière', DE: 'Saisonales Kunstwerk', ES: 'Obra estacional', PT: 'Obra sazonal'
  },
  seasonalArtworkOpen: {
    IT: 'Entra nella sala dell’opera', EN: 'Enter the artwork room', FR: 'Entrer dans la salle de l’œuvre', DE: 'Den Kunstsaal betreten', ES: 'Entra en la sala de la obra', PT: 'Entrar na sala da obra'
  },
  museumGuidedObservation: {
    IT: 'Osservazione guidata', EN: 'Guided observation', FR: 'Observation guidée',
    DE: 'Geführte Betrachtung', ES: 'Observación guiada', PT: 'Observação guiada',
  },
  museumEnlargeArtwork: {
    IT: 'Ingrandisci l’opera', EN: 'Enlarge the artwork', FR: 'Agrandir l’œuvre',
    DE: 'Kunstwerk vergrößern', ES: 'Ampliar la obra', PT: 'Ampliar a obra',
  },
  museumReduceArtworkZoom: {
    IT: 'Riduci l’ingrandimento', EN: 'Reduce magnification', FR: 'Réduire l’agrandissement',
    DE: 'Vergrößerung reduzieren', ES: 'Reducir la ampliación', PT: 'Reduzir a ampliação',
  },
  museumObserveDetail: {
    IT: 'Osserva un dettaglio', EN: 'Observe a detail', FR: 'Observer un détail', DE: 'Ein Detail betrachten', ES: 'Observar un detalle', PT: 'Observar um detalhe'
  },
  museumObserveDetails: {
    IT: 'Osserva i dettagli', EN: 'Observe the details', FR: 'Observer les détails', DE: 'Details betrachten', ES: 'Observar los detalles', PT: 'Observar os detalhes',
  },
  museumObservationExpandCard: {
    IT: 'Espandi la scheda', EN: 'Expand the card', FR: 'Développer la fiche', DE: 'Karte erweitern', ES: 'Ampliar la ficha', PT: 'Expandir o cartão',
  },
  museumObservationCollapseCard: {
    IT: 'Riduci la scheda', EN: 'Collapse the card', FR: 'Réduire la fiche', DE: 'Karte einklappen', ES: 'Reducir la ficha', PT: 'Recolher o cartão',
  },
  museumObservationEyebrow: {
    IT: 'Nel particolare', EN: 'In detail', FR: 'Dans le détail', DE: 'Im Detail', ES: 'En el detalle', PT: 'No detalhe'
  },
  museumObservationDocumented: {
    IT: 'Nota documentata · fonte museale', EN: 'Documented note · museum source', FR: 'Note documentée · source muséale', DE: 'Belegte Anmerkung · Museumsquelle', ES: 'Nota documentada · fuente museística', PT: 'Nota documentada · fonte museológica'
  },
  museumObservationVisual: {
    IT: 'Osservazione visiva · sul dipinto', EN: 'Visual observation · in the painting', FR: 'Observation visuelle · sur le tableau', DE: 'Visuelle Beobachtung · im Gemälde', ES: 'Observación visual · en el cuadro', PT: 'Observação visual · na pintura'
  },
  museumObservationTranslationMissing: {
    IT: 'Traduzione non disponibile · testo originale in italiano',
    EN: 'Translation unavailable · original text in Italian',
    FR: 'Traduction indisponible · texte original en italien',
    DE: 'Übersetzung nicht verfügbar · Originaltext auf Italienisch',
    ES: 'Traducción no disponible · texto original en italiano',
    PT: 'Tradução indisponível · texto original em italiano',
  },
  museumReturnToArtwork: {
    IT: 'Torna all’opera', EN: 'Back to the artwork', FR: 'Retour à l’œuvre', DE: 'Zurück zum Kunstwerk', ES: 'Volver a la obra', PT: 'Voltar à obra'
  },
  museumObservationPrevious: {
    IT: 'Precedente', EN: 'Previous', FR: 'Précédent', DE: 'Zurück', ES: 'Anterior', PT: 'Anterior',
  },
  museumObservationNext: {
    IT: 'Successivo', EN: 'Next', FR: 'Suivant', DE: 'Weiter', ES: 'Siguiente', PT: 'Seguinte',
  },
  museumObservationStep: {
    IT: '{current} di {total}', EN: '{current} of {total}', FR: '{current} sur {total}', DE: '{current} von {total}', ES: '{current} de {total}', PT: '{current} de {total}',
  },
  savedPages: {
    IT: 'Cose custodite', EN: 'Saved pages', FR: 'Pages sauvegardées', DE: 'Gespeicherte Seiten', ES: 'Páginas guardadas', PT: 'Páginas salvas'
  },
  savedPagesTitle: {
    IT: 'Cose custodite', EN: 'Kept items', FR: 'Objets gardés', DE: 'Aufbewahrte Dinge', ES: 'Cosas guardadas', PT: 'Coisas guardadas'
  },
  noSaved: {
    IT: 'Non hai ancora custodito nulla. Clicca sull\'icona della piuma o del segnalibro per salvare i tuoi momenti preferiti.',
    EN: 'You haven\'t kept anything yet. Click the feather or bookmark icon to save your favorite moments.',
    FR: 'Vous n\'avez encore rien gardé. Cliquez sur la plume ou le signet pour sauvegarder vos moments préférés.',
    DE: 'Sie haben noch nichts gespeichert. Klicken Sie auf das Feder- oder Lesezeichensymbol, um Ihre Lieblingsmomente zu speichern.',
    ES: 'Aún no has guardado nada. Haz clic en la pluma o en el marcador para guardar tus momentos favoritos.',
    PT: 'Ainda não guardou nada. Clique na pena ou no marcador para guardar os seus momentos favoritos.'
  },
  clearAll: {
    IT: 'Cancella tutto', EN: 'Clear all', FR: 'Tout effacer', DE: 'Alles löschen', ES: 'Borrar todo', PT: 'Limpar tudo'
  },
  visited: {
    IT: 'già consultato', EN: 'already visited', FR: 'déjà visité', DE: 'bereits besucht', ES: 'ya visitado', PT: 'já visitado'
  },
  passportPreview: {
    IT: 'Anteprima del passaporto', EN: 'Passport preview', FR: 'Aperçu du passeport', DE: 'Reisepass-Vorschau', ES: 'Vista previa del pasaporte', PT: 'Visualização del pasaporte'
  },
  keepsake: {
    IT: 'Da conservare', EN: 'Keepsake', FR: 'À conserver', DE: 'Zum Aufbewahren', ES: 'Para conservar', PT: 'Para guardar'
  },
  zineSubtitle: {
    IT: 'Un foglio A4, otto facciate di cultura quotidiana.', EN: 'One A4 sheet, eight pages of daily culture.', FR: 'Une feuille A4, huit pages de culture quotidienne.', DE: 'Ein A4-Blatt, acht Seiten täglicher Kultur.', ES: 'Una hoja A4, ocho páginas de cultura diaria.', PT: 'Uma folha A4, ao longo de oito páginas de cultura quotidiana.'
  },
  printPdf: {
    IT: 'Stampa / Salva PDF', EN: 'Print / Save PDF', FR: 'Imprimer / Sauver PDF', DE: 'Drucken / Als PDF speichern', ES: 'Imprimir / Guardar PDF', PT: 'Imprimir / Salvar PDF'
  },
  close: {
    IT: 'Chiudi', EN: 'Close', FR: 'Fermer', DE: 'Schließen', ES: 'Cerrar', PT: 'Fechar'
  },
  closePreview: {
    IT: 'Chiudi anteprima', EN: 'Close preview', FR: 'Fermer l\'aperçu', DE: 'Vorschau schließen', ES: 'Cerrar vista previa', PT: 'Fechar visualização'
  },
  author: {
    IT: 'Figura', EN: 'Figure', FR: 'Figure', DE: 'Persönlichkeit', ES: 'Figura', PT: 'Figura'
  },
  visitedStamp: {
    IT: 'Visitato', EN: 'Visited', FR: 'Visité', DE: 'Besucht', ES: 'Visitado', PT: 'Visitado'
  },
  foldHint: {
    IT: 'Piega lungo i tratteggi', EN: 'Fold on dashed lines', FR: 'Plier le long des pointillés', DE: 'An den gestrichelten Linien falten', ES: 'Doblar por las líneas discontinuas', PT: 'Dobrar ao longo das linhas tracejadas'
  },
  authorPhoto: {
    IT: 'Ritratto della figura', EN: 'Figure portrait', FR: 'Portrait de la figure', DE: 'Porträt der Persönlichkeit', ES: 'Retrato de la figura', PT: 'Retrato da figura'
  },
  artworkImage: {
    IT: 'Immagine dell’opera', EN: 'Artwork image', FR: 'Image de l\'œuvre', DE: 'Bild des Kunstwerks', ES: 'Imagen de la obra', PT: 'Imagem da obra'
  },
  authorOfTheDay: {
    IT: 'Figura del giorno', EN: 'Figure of the day', FR: 'Figure du jour', DE: 'Persönlichkeit des Tages', ES: 'Figura del día', PT: 'Figura do dia'
  },
  shareCardPreview: {
    IT: 'Anteprima della card da condividere (formato 9:16)', EN: 'Preview of the shareable card (9:16 format)', FR: 'Aperçu de la carte à partager (format 9:16)', DE: 'Vorschau der teilbaren Karte (9:16 Format)', ES: 'Vista previa de la tarjeta para compartir (formato 9:16)', PT: 'Visualização do cartão de partilha (formato 9:16)'
  },
  hide: {
    IT: 'Nascondi', EN: 'Hide', FR: 'Masquer', DE: 'Ausblenden', ES: 'Ocultar', PT: 'Ocultar'
  },
  save: {
    IT: 'Salva', EN: 'Save', FR: 'Sauver', DE: 'Speichern', ES: 'Guardar', PT: 'Salvar'
  },
  generating: {
    IT: 'Generando', EN: 'Generating', FR: 'Génération', DE: 'Wird generiert', ES: 'Generando', PT: 'Gerando'
  },
  createPassport: {
    IT: 'Crea il passaporto del giorno', EN: 'Create today’s passport', FR: 'Créer le passeport du jour', DE: 'Reisepass des Tages erstellen', ES: 'Crear el pasaporte del día', PT: 'Criar o passaporte do dia'
  },
  download: {
    IT: 'Scarica', EN: 'Download', FR: 'Télécharger', DE: 'Herunterladen', ES: 'Descargar', PT: 'Descarregar'
  },
  downloadTicket: {
    IT: 'Scarica il biglietto', EN: 'Download ticket', FR: 'Télécharger le billet', DE: 'Ticket herunterladen', ES: 'Descargar billete', PT: 'Descarregar bilhete'
  },
  downloadTicketAria: {
    IT: 'Scarica il biglietto in PNG ad alta risoluzione', EN: 'Download the ticket as a high-resolution PNG', FR: 'Télécharger le billet en PNG haute résolution', DE: 'Ticket als hochauflösendes PNG herunterladen', ES: 'Descargar el billete en PNG de alta resolución', PT: 'Descarregar o bilhete em PNG de alta resolução'
  },
  ticketReadyTitle: {
    IT: 'Il biglietto è pronto', EN: 'Your ticket is ready', FR: 'Le billet est prêt', DE: 'Das Ticket ist bereit', ES: 'El billete está listo', PT: 'O bilhete está pronto'
  },
  ticketReadySubtitle: {
    IT: 'Tocca qui sotto per salvarlo in alta risoluzione.', EN: 'Tap below to save it in high resolution.', FR: 'Appuyez ci-dessous pour le sauvegarder en haute résolution.', DE: 'Tippen Sie unten, um es in hoher Auflösung zu speichern.', ES: 'Toque a continuación para guardarlo in alta resolución.', PT: 'Toque abaixo para guardá-lo em alta resolução.'
  },
  saveTicket: {
    IT: 'Salva il biglietto', EN: 'Save ticket', FR: 'Sauver le billet', DE: 'Ticket speichern', ES: 'Guardar billete', PT: 'Salvar bilhete'
  },
  openDay: {
    IT: 'Apri il giorno', EN: 'Open the day', FR: 'Ouvrir le jour', DE: 'Tag öffnen', ES: 'Abrir el día', PT: 'Abrir o dia'
  },
  openDayAria: {
    IT: 'Apri il giorno {date}', EN: 'Open {date}', FR: 'Ouvrir le {date}', DE: '{date} öffnen', ES: 'Abrir el día {date}', PT: 'Abrir o dia {date}'
  },
  changeTheme: {
    IT: 'Cambia tema', EN: 'Change theme', FR: 'Changer de thème', DE: 'Thema ändern', ES: 'Cambiar tema', PT: 'Mudar de tema'
  },
  passportTitle: {
    IT: 'Passaporto del Giorno', EN: 'Passport of the Day', FR: 'Passeport du Jour', DE: 'Reisepass des Tages', ES: 'Pasaporte del Día', PT: 'Passaporte do Dia'
  },
  passportSubtitle: {
    IT: 'Una mappa pieghevole da scaricare, stampare e conservare.', EN: 'A foldable map to download, print, and keep.', FR: 'Une carte pliable à télécharger, imprimer et conserver.', DE: 'Eine faltbare Karte zum Herunterladen, Drucken und Aufbewahren.', ES: 'Un mapa plegable para descargar, imprimir y guardar.', PT: 'Um mapa dobrável para descarregar, imprimir e guardar.'
  },
  downloadPdf: {
    IT: 'Scarica PDF', EN: 'Download PDF', FR: 'Télécharger PDF', DE: 'PDF herunterladen', ES: 'Descargar PDF', PT: 'Descarregar PDF'
  },
  openPrint: {
    IT: 'Apri stampa', EN: 'Open print', FR: "Ouvrir l'impression", DE: 'Druckansicht', ES: 'Abrir impresión', PT: 'Abrir impressão'
  },
  quote: {
    IT: 'Citazione', EN: 'Quote', FR: 'Citation', DE: 'Zitat', ES: 'Cita', PT: 'Citação'
  },
  word: {
    IT: 'Parola del Giorno', EN: 'Word of the Day', FR: 'Mot du Jour', DE: 'Wort des Tages', ES: 'Palabra del Día', PT: 'Palavra do Dia'
  },
  saintsTitle: {
    IT: 'I Santi di Oggi', EN: "Today's Saints", FR: "Les Saints d'Aujourd'hui", DE: 'Die heutigen Heiligen', ES: 'Los Santos de Hoy', PT: 'Os Santos de Hoje'
  },
  eventsTitle: {
    IT: 'Accadde Oggi', EN: 'This Day in History', FR: "Ce Jour-là dans l'Histoire", DE: 'Historische Ereignisse', ES: 'Un Día Como Hoy', PT: 'Aconteceu Hoje'
  },
  poemTitle: {
    IT: 'Poesia del giorno', EN: 'Poem of the Day', FR: 'Poème du Jour', DE: 'Gedicht des Tages', ES: 'Poema del Día', PT: 'Poema do Dia'
  },
  bibleTitle: {
    IT: 'Passaggio biblico', EN: 'Biblical passage', FR: 'Passage biblique', DE: 'Bibelpassage', ES: 'Pasaje bíblico', PT: 'Passagem bíblica'
  },
  musicTitle: {
    IT: 'Consiglio Musicale', EN: 'Musical Recommendation', FR: 'Recommandation Musicale', DE: 'Musikempfehlung', ES: 'Recomendación Musical', PT: 'Recomendação Musical'
  },
  artworkTitle: {
    IT: 'Opera del Giorno', EN: 'Artwork of the Day', FR: 'Œuvre du Jour', DE: 'Kunstwerk des Tages', ES: 'Obra del Día', PT: 'Obra do Dia'
  },
  artworkSelectorPrefix: {
    IT: 'Opera d’', EN: 'Artwork of d’', FR: 'Œuvre d’', DE: 'Kunstwerk d’', ES: 'Obra d’', PT: 'Obra d’'
  },
  artworkSelectorSuffix: {
    IT: ' · selezione del giorno', EN: ' · selection of the day', FR: ' · sélection du jour', DE: ' · Auswahl des Tages', ES: ' · selección del día', PT: ' · seleção do dia'
  },
  artworkSelectorSpring: {
    IT: 'Opera di primavera', EN: 'Spring artwork', FR: 'Œuvre de printemps', DE: 'Frühlingskunstwerk', ES: 'Obra de primavera', PT: 'Obra de primavera'
  },
  madeWithLove: {
    IT: 'Realizzato con amore da Antonello.',
    EN: 'Made with love by Antonello.',
    FR: 'Fait avec amour par Antonello.',
    DE: 'Mit Liebe gemacht von Antonello.',
    ES: 'Hecho con amor por Antonello.',
    PT: 'Feito com amor por Antonello.'
  },
  waxSealAria: {
    IT: 'Sigillo di ceralacca del giorno',
    EN: 'Daily wax seal',
    FR: 'Sceau de cire quotidien',
    DE: 'Tägliches Wachssiegel',
    ES: 'Sello de lacre diario',
    PT: 'Selo de lacre diário'
  },
  edition: {
    IT: 'edizione', EN: 'edition', FR: 'édition', DE: 'Edition', ES: 'edición', PT: 'edição'
  },
  of: {
    IT: 'di', EN: 'of', FR: 'de', DE: 'von', ES: 'de', PT: 'de'
  },
  number: {
    IT: 'n.', EN: 'no.', FR: 'n°', DE: 'Nr.', ES: 'n.º', PT: 'n.º'
  },
  footerText: {
    IT: 'Un foglio quotidiano di cultura, memoria e ascolto.',
    EN: 'A daily page of culture, memory, and listening.',
    FR: "Une page quotidienne de culture, de mémoire et d'écoute.",
    DE: 'Ein tägliches Blatt für Kultur, Erinnerung und Zuhören.',
    ES: 'Una página diaria de cultura, memoria y escucha.',
    PT: 'Uma página diária de cultura, memória e escuta.'
  },
  colophon: {
    IT: 'Colophon', EN: 'Colophon', FR: 'Colophon', DE: 'Kolophon', ES: 'Colofón', PT: 'Colofão'
  },
  keepThisDay: {
    IT: 'Porta con te ciò che merita di restare.', EN: 'Take a little of this day with you.', FR: 'Emportez un peu de cette journée.', DE: 'Nimm ein Stück dieses Tages mit.', ES: 'Llévate un poco de este día.', PT: 'Leve consigo um pouco deste dia.'
  },
  colophonBrowse: {
    IT: 'Sfoglia', EN: 'Browse', FR: 'Parcourir', DE: 'Blättern', ES: 'Explorar', PT: 'Explorar'
  },
  colophonElsewhere: {
    IT: 'Altrove', EN: 'Elsewhere', FR: 'Ailleurs', DE: 'Anderswo', ES: 'En otros lugares', PT: 'Noutros lugares'
  },
  colophonContact: {
    IT: 'Restiamo in contatto', EN: 'Stay in touch', FR: 'Restons en contact', DE: 'In Kontakt bleiben', ES: 'Sigamos en contacto', PT: 'Fiquemos em contacto'
  },
  socialLinks: {
    IT: 'Collegamenti social', EN: 'Social links', FR: 'Liens réseaux sociaux', DE: 'Social Links', ES: 'Enlaces sociales', PT: 'Links de redes sociais'
  },
  support: {
    IT: 'Supporta', EN: 'Support', FR: 'Soutenir', DE: 'Unterstützen', ES: 'Apoyar', PT: 'Apoiar'
  },
  quoteCard: {
    IT: 'Citazione', EN: 'Quote', FR: 'Citation', DE: 'Zitat', ES: 'Cita', PT: 'Citação'
  },
  wordCard: {
    IT: 'Parola del giorno', EN: 'Word of the day', FR: 'Mot du jour', DE: 'Wort des Tages', ES: 'Palabra del día', PT: 'Palavra do dia'
  },
  saintsCard: {
    IT: 'I santi di oggi', EN: "Today's saints", FR: "Les saints d'aujourd'hui", DE: 'Die heutigen Heiligen', ES: 'Los saints de hoy', PT: 'Os saints de hoje'
  },
  artworkCard: {
    IT: 'Opera del giorno', EN: 'Artwork of the day', FR: 'Œuvre du jour', DE: 'Kunstwerk des Tages', ES: 'Obra del día', PT: 'Obra do dia'
  },
  dailyTraceCard: {
    IT: 'Traccia del giorno', EN: 'Trace of the day', FR: 'Trace du jour', DE: 'Spur des Tages', ES: 'Rastro del día', PT: 'Rasto do dia'
  },
  dailyTraceKicker: {
    IT: 'Documento / materiale d’archivio', EN: 'Document / archival material', FR: 'Document / matériau d’archive', DE: 'Dokument / Archivmaterial', ES: 'Documento / material de archivo', PT: 'Documento / material de arquivo'
  },
  dailyTraceImageUnavailable: {
    IT: 'Immagine non disponibile', EN: 'Image unavailable', FR: 'Image indisponible', DE: 'Bild nicht verfügbar', ES: 'Imagen no disponible', PT: 'Imagem indisponível'
  },
  eventsCard: {
    IT: 'Accadde oggi', EN: 'This day in history', FR: "Ce jour-là dans l'histoire", DE: 'Historische Ereignisse', ES: 'Un día como hoy', PT: 'Aconteceu hoje'
  },
  poemCard: {
    IT: 'Poesia del giorno', EN: 'Poem of the Day', FR: 'Poème du jour', DE: 'Gedicht des Tages', ES: 'Poema del día', PT: 'Poema do dia'
  },
  bibleCard: {
    IT: 'Passaggio biblico', EN: 'Biblical passage', FR: 'Passage biblique', DE: 'Bibelpassage', ES: 'Pasaje bíblico', PT: 'Passagem bíblica'
  },
  musicCard: {
    IT: 'Consiglio musicale', EN: 'Musical recommendation', FR: 'Recommandation musicale', DE: 'Musikempfehlung', ES: 'Recomendación musical', PT: 'Recomendação musical'
  },
  apodCard: {
    IT: 'Foto astronomica del giorno', EN: 'Astronomy picture of the day', FR: 'Photo astronomique du jour', DE: 'Astronomisches Bild des Tages', ES: 'Foto astronómica del día', PT: 'Foto astronómica do dia'
  },
  archiveTitle: {
    IT: 'Archivio', EN: 'Archive', FR: 'Archives', DE: 'Archiv', ES: 'Archivo', PT: 'Arquivo'
  },
  preparingPageStep1: {
    IT: 'Sfogliando le pagine...',
    EN: 'Turning the pages...',
    FR: 'Feuilletant le carnet...',
    DE: 'Seiten werden umgeblättert...',
    ES: 'Hojando las páginas...',
    PT: 'Folheando as páginas...'
  },
  preparingPageStep2: {
    IT: 'Cercando i pensieri di oggi...',
    EN: "Searching for today's thoughts...",
    FR: 'Recherche des pensées du jour...',
    DE: 'Suche nach den Gedanken von heute...',
    ES: 'Buscando los pensamientos de hoy...',
    PT: 'Buscando os pensamentos de hoje...'
  },
  preparingPageStep3: {
    IT: 'Inchiostrando la carta...',
    EN: 'Inking the paper...',
    FR: 'Encres sur le papier...',
    DE: 'Papier wird beschriftet...',
    ES: 'Entintando el papel...',
    PT: 'Entintando o papel...'
  },
  preparingNotebookAria: {
    IT: 'Il taccuino si sta preparando',
    EN: 'The notebook is being prepared',
    FR: 'Le carnet se prépare',
    DE: 'Das Notizbuch wird vorbereitet',
    ES: 'El cuaderno se está preparando',
    PT: 'O caderno está a ser preparado'
  },
  leaveAPenny: {
    IT: 'Lascia un pensiero',
    EN: 'Leave a thought',
    FR: 'Laisser un mot',
    DE: 'Hinterlasse einen Gedanken',
    ES: 'Deja un pensamiento',
    PT: 'Deixe um pensiero'
  },
  guestbookTitle: {
    IT: 'Registro dei visitatori',
    EN: 'Guestbook',
    FR: "Livre d'or",
    DE: 'Gästebuch',
    ES: 'Libro de visitas',
    PT: 'Livro de visitas'
  },
  guestbookSubtitle: {
    IT: 'Scrivi un pensiero, una nota o un suggerimento ad Antonello. Il tuo messaggio rimarrà privato.',
    EN: 'Write a thought, a note, or a suggestion to Antonello. Your message will remain private.',
    FR: "Écrivez un mot, une note ou une suggestion à Antonello. Votre message restera privé.",
    DE: 'Schreibe einen Gedanken, eine Notiz oder einen Vorschlag an Antonello. Deine Nachricht bleibt privat.',
    ES: 'Escribe un pensamiento, una nota o una sugerencia a Antonello. Tu messaggio seguirá siendo privado.',
    PT: 'Escreva um pensamento, uma nota ou uma sugestão para o Antonello. Sua mensagem permanecerá privada.'
  },
  yourMessage: {
    IT: 'Il tuo messaggio',
    EN: 'Your message',
    FR: 'Votre message',
    DE: 'Deine Nachricht',
    ES: 'Tu mensaje',
    PT: 'Sua mensagem'
  },
  yourSignature: {
    IT: 'La tua firma (opzionale)',
    EN: 'Your signature (optional)',
    FR: 'Votre signature (optionnelle)',
    DE: 'Deine Unterschrift (optional)',
    ES: 'Tu firma (opcional)',
    PT: 'Sua assinatura (opcional)'
  },
  signaturePlaceholder: {
    IT: 'es. Un viandante',
    EN: 'e.g. A wanderer',
    FR: 'ex. Un voyageur',
    DE: 'z.B. Ein Wanderer',
    ES: 'ej. Un caminante',
    PT: 'ex. Um viajante'
  },
  sendButton: {
    IT: 'Spedisci',
    EN: 'Send',
    FR: 'Envoyer',
    DE: 'Senden',
    ES: 'Enviar',
    PT: 'Enviar'
  },
  sendingButton: {
    IT: 'Spedizione in corso...',
    EN: 'Sending...',
    FR: 'Envoi en cours...',
    DE: 'Senden...',
    ES: 'Enviando...',
    PT: 'Enviando...'
  },
  thankYouTitle: {
    IT: 'Messaggio spedito',
    EN: 'Message sent',
    FR: 'Message envoyé',
    DE: 'Nachricht gesendet',
    ES: 'Mensaje enviado',
    PT: 'Mensagem enviada'
  },
  thankYouSubtitle: {
    IT: 'Il tuo pensiero è stato custodito nel registro.',
    EN: 'Your thought has been kept in the register.',
    FR: 'Votre pensée a été conservée dans le registre.',
    DE: 'Dein Gedanke wurde im Register festgehalten.',
    ES: 'Tu pensamiento ha sido guardado en el registro.',
    PT: 'Seu pensamento foi guardado no registro.'
  }
};

export function t(key: keyof typeof UI_TRANSLATIONS, lingua: LanguageCode): string {
  return UI_TRANSLATIONS[key]?.[lingua] ?? UI_TRANSLATIONS[key]?.['EN'] ?? '';
}

const SECTION_KEY_MAP: Record<string, keyof typeof UI_TRANSLATIONS> = {
  autore: 'author',
  citazione: 'quote',
  parola: 'word',
  santi: 'saintsTitle',
  traccia: 'dailyTraceCard',
  avvenimenti: 'eventsTitle',
  poesia: 'poemTitle',
  bibbia: 'bibleTitle',
  apod: 'apodCard',
  musica: 'musicTitle',
  effemeridi: 'correspondenceSky'
};

export function getSectionLabel(id: string, lingua: LanguageCode, fallbackIT: string, fallbackEN: string): string {
  const key = SECTION_KEY_MAP[id];
  if (key) {
    const translation = t(key, lingua);
    if (translation) return translation;
  }
  return lingua === 'IT' ? fallbackIT : fallbackEN;
}
