import { createQuoteSharePayload } from './quote.ts';

// Exact read-only snapshots of saved Day Atlas records; no quotation text is invented.
export const DEV_QUOTE = createQuoteSharePayload({
  "autore_giorno": "Denis Diderot",
  "breve_descrizione": "Filosofo, scrittore, enciclopedista e critico d’arte francese, Denis Diderot nacque a Langres il 5 ottobre 1713. Figura centrale dell’Illuminismo europeo e principale artefice, insieme a d’Alembert, dell’Encyclopédie, attraversò con la sua opera filosofia, narrativa, teatro e critica d’arte. Concepisce la conoscenza non come semplice accumulo di nozioni, ma come strumento per comprendere l’uomo e trasformare la società. Nei suoi scritti sull’arte emerge con particolare forza l’idea che la rappresentazione debba interrogare moralmente chi guarda: rendere visibile la virtù, riconoscere la sofferenza e scuotere l’indifferenza. Morì a Parigi nel 1784.",
  "citazione": {
    "fonte": "Essai sur la peinture, 1765",
    "testo": "Rendere la virtù amabile, il vizio odioso, il ridicolo evidente: ecco il progetto dell’uomo onesto che prende la penna, il pennello o lo scalpello.",
    "autore": "Denis Diderot"
  }
}, {
  date: '2026-10-05', url: 'https://dayatlas.vercel.app/?data=2026-10-05',
});

export const DEV_LONG_QUOTE = createQuoteSharePayload({
  "autore_giorno": "Stanisław Lem",
  "breve_descrizione": "Nato in questo giorno nel 1921, Stanisław Lem ha trasformato la narrativa speculativa in uno strumento filosofico per interrogare i limiti della conoscenza umana. Nei suoi romanzi e saggi, l’incontro con l’ignoto, la tecnologia e forme di intelligenza radicalmente altre diventa un modo per mettere in discussione il nostro antropocentrismo, con uno sguardo lucido, ironico e profondamente scettico sulle certezze dell’uomo.",
  "citazione": {
    "fonte": "Solaris, trad. Eva Bolzoni, Editrice Nord, 1973",
    "testo": "Non siamo in cerca d'altro che di uomini. Non ci servono altri mondi. Ci servono degli specchi. Ci occorre capire che cosa succederebbe di noi se ci trovassimo in contatto con una Natura che è grande e non sa che noi esistiamo, che è sorda e cieca nei nostri confronti.",
    "autore": "Stanisław Lem"
  }
}, {
  date: '2026-09-12', url: 'https://dayatlas.vercel.app/?data=2026-09-12',
});

export const DEV_QUOTE_CASES = [
  { key: 'diderot', label: 'Denis Diderot · Essai sur la peinture · 5 ottobre 2026', payload: DEV_QUOTE },
  { key: 'lem', label: 'Stanisław Lem · Solaris · 12 settembre 2026', payload: DEV_LONG_QUOTE },
] as const;
