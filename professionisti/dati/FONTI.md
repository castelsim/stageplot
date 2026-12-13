# Fonti dei dati dei comuni («Professionisti in zona»)

Generati il 13/12/2026. File sorgente unico: `comuni.csv` (istat, nome, provincia, regione, lat, lng); da lui nascono `../comuni.json` e la migrazione `0098` con `node professionisti/dati/genera.mjs`.

## Fonti e licenze
- **ISTAT**, «Elenco dei comuni italiani» aggiornato al 21 febbraio 2026 (https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx): codice comune (6 cifre), denominazione ufficiale, sigla automobilistica, regione. Licenza **Creative Commons Attribuzione 4.0** (regola generale dei contenuti del sito ISTAT; la pagina del file non porta una dichiarazione propria).
- **GeoNames**, dump principale dell'Italia (https://download.geonames.org/export/dump/IT.zip, scaricato il 13/12/2026): coordinate. Licenza **Creative Commons Attribuzione 4.0** (dal readme del file). Attribuzione richiesta: un collegamento a https://www.geonames.org, da mettere nel piede della pagina «Professionisti in zona» (lotto 2).

## Come si è fatto
- **Aggiornato il 13/12/2026 dopo la rilettura Opus della PR #297.** La prima versione abbinava i comuni ISTAT al file dei CAP di GeoNames per nome e sigla (media dei CAP del luogo omonimo): 115 comuni avevano il punto sbagliato di oltre 20 km (Lampedusa e Linosa ad Agrigento, 53 comuni sardi sullo stesso segnaposto, Borgo Chiese su Borgo Valsugana…) e 65 comuni erano esclusi. **Ora** il centro di ogni comune è il punto del record **ADM3 del dump principale di GeoNames con lo stesso codice ISTAT** (colonna admin3): abbinamento per codice, niente più nomi, niente CAP.
- Copertura: **7.894 comuni su 7.894.** 7.893 con il punto ADM3; **Castegnero Nanto (024129)**, che nel dump non ha codice ISTAT, tiene il punto della versione precedente (abbinato per nome, controllato). Nessun comune escluso, nessuna coordinata inventata. Elenco dei «non abbinati»: **vuoto**.
- Il test «comuni 7» controlla un campione (Lampedusa, Pantelleria, Teulada, Seulo, Nurri, Borgo Chiese, Jesolo, Reggio nell'Emilia, Reggio di Calabria) entro 5 km da coordinate di riferimento; il «comuni 8» vieta un punto condiviso da più di 2 comuni; il «comuni 5» (nessun comune a più di 1,5° dal centro della sua provincia) ha l'unica eccezione di Lampedusa e Linosa.
- Lo script di unione e quello di confronto stanno nella cartella di lavoro (`STAGEPLOT/analisi/2026-12-12_PROFESSIONISTI/_lavoro/script/unisci_adm3.py`, non nel repo); il dump non è nel repo.
