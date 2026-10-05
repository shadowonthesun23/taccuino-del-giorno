import { createBibleSharePayload } from './bible.ts';

// Exact read-only snapshot from /api/oggi?data=2026-10-04.
// Notes remain in the source record but are never part of the Bible share payload.
export const DEV_BIBLE = createBibleSharePayload({
  bibbia: {
    "nota": "Gesù rovescia la domanda su chi meriti di essere considerato prossimo: il centro non è stabilire chi appartiene al nostro gruppo, ma diventare noi stessi prossimi di chi incontriamo. Proprio il Samaritano, l'altro e lo straniero, riconosce la sofferenza, si avvicina e si prende cura. È la stessa apertura all'alterità evocata dalla frase di Sepúlveda.",
    "fonte": "Luca 10,25-37 — CEI 2008",
    "testo": "Ed ecco, un dottore della Legge si alzò per metterlo alla prova e chiese: \"Maestro, che cosa devo fare per ereditare la vita eterna?\". Gesù gli disse: \"Che cosa sta scritto nella Legge? Come leggi?\". Costui rispose: \"Amerai il Signore tuo Dio con tutto il tuo cuore, con tutta la tua anima, con tutta la tua forza e con tutta la tua mente, e il tuo prossimo come te stesso\". Gli disse: \"Hai risposto bene; fa' questo e vivrai\".\nMa quello, volendo giustificarsi, disse a Gesù: \"E chi è mio prossimo?\". Gesù riprese: \"Un uomo scendeva da Gerusalemme a Gerico e cadde nelle mani dei briganti, che gli portarono via tutto, lo percossero a sangue e se ne andarono, lasciandolo mezzo morto. Per caso, un sacerdote scendeva per quella medesima strada e, quando lo vide, passò oltre. Anche un levita, giunto in quel luogo, vide e passò oltre. Invece un Samaritano, che era in viaggio, passandogli accanto, vide e ne ebbe compassione. Gli si fece vicino, gli fasciò le ferite, versandovi olio e vino; poi lo caricò sulla sua cavalcatura, lo portò in un albergo e si prese cura di lui. Il giorno seguente, tirò fuori due denari e li diede all'albergatore, dicendo: \"Abbi cura di lui; ciò che spenderai in più, te lo pagherò al mio ritorno\". Chi di questi tre ti sembra sia stato prossimo di colui che è caduto nelle mani dei briganti?\". Quello rispose: \"Chi ha avuto compassione di lui\". Gesù gli disse: \"Va' e anche tu fa' così\"."
  },
}, {
  date: '2026-10-04',
  url: 'https://dayatlas.vercel.app/?data=2026-10-04#bibbia',
});
