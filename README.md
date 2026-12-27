# Day Atlas — Il giorno da custodire

![Day Atlas — Il giorno da custodire](docs/og-image.png)

**Day Atlas** è un archivio culturale quotidiano, pubblico e gratuito:
ogni giorno una pagina da custodire, costruita intorno a una figura nata
in quel giorno — di solito un autore letterario, talvolta un artista o un
musicista — con la sua opera, una citazione, la parola del giorno con
etimologia e definizione, un versetto biblico, eventi storici e una
galleria di dipinti stagionali in rotazione.

Sito: https://dayatlas.vercel.app

## Il progetto

Day Atlas è mantenuto da un singolo sviluppatore e aggiornato ogni giorno.
I contenuti giornalieri vivono in un database Supabase e vengono generati
da automazioni editoriali con revisione manuale: l'autore del giorno è
preferibilmente nato in quella data, le citazioni sono passi completi e di
senso compiuto, la parola del giorno è scelta perché non scontata, a volte
desueta, mai banale. Le stagioni hanno ciascuna la propria galleria di
dipinti, con schede curatoriali e dettagli ingrandibili delle opere.

## Uno sguardo
![La pagina del giorno](docs/home.jpg)
*La pagina del giorno: figura, parola, poesia, santo e opera stagionale.*
![La cartolina del giorno, fronte](docs/cartolina-fronte.jpg)
![La cartolina del giorno, retro](docs/cartolina-retro.jpg)
*La cartolina del giorno, fronte e retro, scaricabile dal sito.*
![Il piede della pagina con i marchi Day Atlas](docs/footer.jpg)

## Stack tecnico

- **Next.js** (App Router) e **React**, **TypeScript**
- **Tailwind CSS**
- **Supabase** per i contenuti giornalieri e la configurazione del sito
- Deploy su **Vercel**, collegato al repository GitHub
- Suite di test automatizzati a copertura delle logiche editoriali e di
  generazione dei contenuti

## Sviluppo locale

```bash
npm install
npm run dev
```

Servono le variabili d'ambiente per Supabase, da configurare in locale:
nessuna chiave è inclusa nel repository.

## Licenza

Il codice è rilasciato con licenza MIT (vedi `LICENSE`).

I contenuti editoriali, i testi curati e le immagini restano dei rispettivi
titolari: le opere d'arte riprodotte sono in pubblico dominio o usate secondo
le rispettive licenze, e la licenza MIT sul codice non si estende a essi.
