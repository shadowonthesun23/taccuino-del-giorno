# Footer editoriale — backup e rollback selettivo

Backup del **14 ottobre 2026**, fuso `Europe/Rome`. Questo documento predispone il ripristino: non autorizza né esegue un rollback.

## Versioni da conservare

- Produzione originale: `dd51902fd15bfb273b5057330e5083454cbd5a72`.
- Tag annotato pubblicato: [`backup/footer-original-2026-10-14`](https://github.com/shadowonthesun23/taccuino-del-giorno/tree/backup/footer-original-2026-10-14).
- Deployment originale: `dpl_Gb1EXae8rLtqEnFQHuYsHv8y4rxp`.
- URL originale: <https://taccuino-del-giorno-qsjj5pqkz-shadowonthesun23s-projects.vercel.app>.
- Alias verificato prima del rilascio: <https://dayatlas.vercel.app>, deployment `READY`, `gitSource.ref=main`, SHA corrispondente al backup. Il browser pubblico mostrava il footer con ceralacca.
- Commit funzionale del nuovo footer: **`48d51a657ecfe8f5ea05c188baeff9546219f319`**, `feat: introduce editorial colophon footer`.
- Rifiniture successive del footer: **`dd9e6db05cf4a58be9e03118d775728b4184b58d`**, `fix: refine colophon fade and dark seal` (sfumatura ovale e timbro destro knockout in dark mode).

Il rilascio contiene il commit funzionale, il commit delle rifiniture e i commit documentali. Per ripristinare il footer originale, annullare prima il commit delle rifiniture e poi **soltanto il commit funzionale**; conservare la documentazione come registro del backup.

## Perimetro del commit da annullare

1. `app/components/NotebookColophon.tsx` — markup, trittico dei simboli originali, invito al passaporto e collegamenti.
2. `app/components/NotebookColophon.module.css` — impaginazione, temi e regole responsive del colophon.
3. `app/components/NotebookHome.tsx` — collegamento del componente, misurazione della chiusura e stato degli indicatori.
4. `app/components/NotebookQuickNav.tsx` — indice laterale nascosto nell'area conclusiva.
5. `app/globals.css` — dissolvenza, stati di visibilità e rimozione delle regole esclusive del vecchio footer.
6. `components/ui/ParallaxBackground.tsx` — livello conclusivo sotto gli oggetti, contenitore della sola Home e visibilità della targhetta.
7. `lib/translation.ts` — nuove etichette del colophon nelle sei lingue.

Il commit non modifica `SceneRenderer`, coordinate degli oggetti, algoritmo del parallax, asset, font, Tavola del giorno, esportazioni, pagina `/passaporto`, database o contenuti editoriali. Gli stili condivisi della ceralacca restano invariati. Il tag conserva anche i vecchi stili del footer e gli asset/font necessari.

La simulazione locale `git revert --no-commit` sul commit funzionale è riuscita: i sette file ripristinati coincidono esattamente con il tag di backup. Non è stato creato un commit di rollback e nessun deployment è stato ripristinato.

## Ripristino selettivo, dopo nuova autorizzazione

Operare da un checkout pulito e isolato, aggiornato a `origin/main`. Preservare le modifiche locali. Se il nome del branch o il percorso esistono già, scegliere nomi liberi senza sovrascriverli.

```sh
git fetch origin --tags
git worktree add -b codex/footer-original-rollback /tmp/day-atlas-footer-rollback origin/main
cd /tmp/day-atlas-footer-rollback
git revert --no-commit dd9e6db05cf4a58be9e03118d775728b4184b58d
git revert --no-commit 48d51a657ecfe8f5ea05c188baeff9546219f319
git diff --cached --check
git diff --cached --stat
git diff --cached
```

Controllare ogni hunk: il risultato deve ripristinare il vecchio footer, rimuovere soltanto la dissolvenza e gli stati introdotti dal redesign, e conservare il resto di `main`. Se nel frattempo sono cambiati i file condivisi, adattare il ripristino al codice aggiornato e ripetere le verifiche. In caso di conflitto fermare l'integrazione finché il risultato non è stato riesaminato.

**Non copiare integralmente i file dal tag sopra una versione futura.** In particolare `NotebookHome.tsx`, `ParallaxBackground.tsx`, `globals.css` e `translation.ts` contengono funzionalità condivise. Non eseguire `git reset --hard` sul checkout di lavoro, force push o rollback/promozione del vecchio deployment Vercel: queste operazioni ripristinerebbero anche parti estranee al footer.

## Verifiche prima di ripubblicare

- Build, typecheck, lint dei file coinvolti confrontato con la baseline e test pertinenti di Home, scena, Museo, camera ed esportazione della sala. Nessun nuovo errore o test critico fallito.
- Browser desktop light/dark, mobile e reduced motion: footer originale con ceralacca, Tavola invariata, parallax e oggetti corretti, nessun overflow.
- Apertura/chiusura del Museo, targhetta stagionale, navigazione, social, guestbook e passaporto.
- Nessuna modifica a Supabase o ai contenuti delle giornate.

Per il rilascio iniziale sono stati verificati typecheck, 83 test pertinenti, build di produzione isolata webpack e browser su sei configurazioni. Il lint mirato conserva 3 errori e 7 warning già presenti nel commit originale, senza nuove segnalazioni; i componenti nuovi non hanno segnalazioni. Safari iOS fisico resta da verificare e X può rispondere `403` alle richieste automatiche.

Dopo le verifiche, creare un commit dedicato al ripristino, aggiornare nuovamente il branch rispetto a `origin/main`, rivalidare eventuali modifiche d'integrazione e integrare senza force push. Il push su `main` usa l'integrazione GitHub–Vercel esistente. Attendere `READY` e verificare SHA effettivo, alias `dayatlas.vercel.app` e footer nel browser pubblico. Non avviare un deployment separato se quello automatico è già partito.
