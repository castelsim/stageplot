# Fonti dei dati dei comuni («Professionisti in zona»)

Generati il 13/12/2026. File sorgente unico: `comuni.csv` (istat, nome, provincia, regione, lat, lng); da lui nascono `../comuni.json` e la migrazione `0098` con `node professionisti/dati/genera.mjs`.

## Fonti e licenze
- **ISTAT**, «Elenco dei comuni italiani» aggiornato al 21 febbraio 2026 (https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx): codice comune (6 cifre), denominazione ufficiale, sigla automobilistica, regione. Licenza **Creative Commons Attribuzione 4.0** (regola generale dei contenuti del sito ISTAT; la pagina del file non porta una dichiarazione propria).
- **GeoNames**, codici postali dell'Italia (https://download.geonames.org/export/zip/IT.zip, file del 12/12/2026): coordinate. Licenza **Creative Commons Attribuzione 4.0** (dal readme del file). Attribuzione richiesta: un collegamento a https://www.geonames.org, da mettere nel piede della pagina «Professionisti in zona» (lotto 2).

## Come si è fatto
- Il file GeoNames ha una riga per CAP e luogo (17.749 luoghi, frazioni comprese) e nessun codice ISTAT: le coordinate si abbinano ai comuni ISTAT per **nome e sigla**; centro del comune = media delle coordinate dei CAP del luogo che ha il nome del comune.
- Abbinamenti: 7.648 nome+sigla · 3 senza spazi («San Remo»/«Sanremo») · 58 nome parziale e unico nella sigla (comuni fusi o rinominati) · 101 nome unico nella stessa regione con sigla diversa (nuove province sarde). Il test 5 controlla che nessun comune sia a più di 1,5° dal centro della sua provincia.
- **Senza abbinamento (non inseriti): 84 comuni su 7.894** (1 %), in gran parte comuni nati da fusioni recenti, più alcuni assenti da GeoNames. Si possono aggiungere a mano in `comuni.csv` e rigenerare.

| Codice ISTAT | Comune | Sigla | Regione |
|---|---|---|---|
| 001235 | Samone | TO | Piemonte |
| 001317 | Val di Chy | TO | Piemonte |
| 001318 | Valchiusa | TO | Piemonte |
| 002170 | Alto Sermenza | VC | Piemonte |
| 004063 | Cerretto Langhe | CN | Piemonte |
| 006192 | Alluvioni Piovera | AL | Piemonte |
| 006193 | Lu e Cuccaro Monferrato | AL | Piemonte |
| 008003 | Aquila d'Arroscia | IM | Liguria |
| 008023 | Cosio d'Arroscia | IM | Liguria |
| 008068 | Montalto Carpasio | IM | Liguria |
| 013253 | Alta Valle Intelvi | CO | Lombardia |
| 013254 | Centro Valle Intelvi | CO | Lombardia |
| 013256 | Uggiate con Ronago | CO | Lombardia |
| 017158 | Puegnago del Garda | BS | Lombardia |
| 018193 | Colli Verdi | PV | Lombardia |
| 020057 | San Giorgio Bigarello | MN | Lombardia |
| 020072 | Borgo Mantovano | MN | Lombardia |
| 020073 | Borgocarbonara | MN | Lombardia |
| 022035 | Calliano | TN | Trentino-Alto Adige/Südtirol |
| 022106 | Livo | TN | Trentino-Alto Adige/Südtirol |
| 022235 | Altavalle | TN | Trentino-Alto Adige/Südtirol |
| 022236 | Altopiano della Vigolana | TN | Trentino-Alto Adige/Südtirol |
| 022240 | Castel Ivano | TN | Trentino-Alto Adige/Südtirol |
| 022242 | Contà | TN | Trentino-Alto Adige/Südtirol |
| 022244 | Porte di Rendena | TN | Trentino-Alto Adige/Südtirol |
| 022245 | Primiero San Martino di Castrozza | TN | Trentino-Alto Adige/Südtirol |
| 022246 | Sella Giudicarie | TN | Trentino-Alto Adige/Südtirol |
| 022247 | Tre Ville | TN | Trentino-Alto Adige/Südtirol |
| 022248 | Vallelaghi | TN | Trentino-Alto Adige/Südtirol |
| 022249 | Ville d'Anaunia | TN | Trentino-Alto Adige/Südtirol |
| 022250 | San Giovanni di Fassa-Sèn Jan | TN | Trentino-Alto Adige/Südtirol |
| 022251 | Terre d'Adige | TN | Trentino-Alto Adige/Südtirol |
| 022253 | Novella | TN | Trentino-Alto Adige/Südtirol |
| 022254 | Ville di Fiemme | TN | Trentino-Alto Adige/Südtirol |
| 024079 | Pojana Maggiore | VI | Veneto |
| 024123 | Val Liona | VI | Veneto |
| 024124 | Barbarano Mossano | VI | Veneto |
| 024125 | Valbrenta | VI | Veneto |
| 024126 | Colceresa | VI | Veneto |
| 025072 | Alpago | BL | Veneto |
| 025073 | Val di Zoldo | BL | Veneto |
| 025074 | Borgo Valbelluna | BL | Veneto |
| 025075 | Setteville | BL | Veneto |
| 026096 | Pieve del Grappa | TV | Veneto |
| 027019 | Jesolo | VE | Veneto |
| 027036 | San Stino di Livenza | VE | Veneto |
| 028107 | Borgo Veneto | PD | Veneto |
| 028108 | Santa Caterina d'Este | PD | Veneto |
| 030090 | Reana del Rojale | UD | Friuli-Venezia Giulia |
| 030138 | Campolongo Tapogliano | UD | Friuli-Venezia Giulia |
| 030189 | Sappada | UD | Friuli-Venezia Giulia |
| 030191 | Treppo Ligosullo | UD | Friuli-Venezia Giulia |
| 033049 | Alta Val Tidone | PC | Emilia-Romagna |
| 034050 | Polesine Zibello | PR | Emilia-Romagna |
| 035033 | Reggio nell'Emilia | RE | Emilia-Romagna |
| 035046 | Ventasso | RE | Emilia-Romagna |
| 037062 | Alto Reno Terme | BO | Emilia-Romagna |
| 038028 | Terre del Reno | FE | Emilia-Romagna |
| 038029 | Riva del Po | FE | Emilia-Romagna |
| 038030 | Tresignana | FE | Emilia-Romagna |
| 041035 | Monte Grimano Terme | PU | Marche |
| 041041 | Peglio | PU | Marche |
| 041069 | Colli al Metauro | PU | Marche |
| 041070 | Terre Roveresche | PU | Marche |
| 043058 | Valfornace | MC | Marche |
| 047024 | San Marcello Piteglio | PT | Toscana |
| 048054 | Barberino Tavarnelle | FI | Toscana |
| 049021 | Rio | LI | Toscana |
| 078029 | Cassano all'Ionio | CS | Calabria |
| 078157 | Corigliano-Rossano | CS | Calabria |
| 080053 | Montebello Jonico | RC | Calabria |
| 080063 | Reggio di Calabria | RC | Calabria |
| 081025 | Misiliscemi | TP | Sicilia |
| 082025 | Castronovo di Sicilia | PA | Sicilia |
| 096088 | Valdilana | BI | Piemonte |
| 097093 | Valvarrone | LC | Lombardia |
| 098062 | Castelgerundo | LO | Lombardia |
| 099030 | Montecopiolo | RN | Emilia-Romagna |
| 099031 | Sassofeltrio | RN | Emilia-Romagna |
| 103078 | Borgomezzavalle | VB | Piemonte |
| 103079 | Valle Cannobina | VB | Piemonte |
| 113006 | Berchidda | OT | Sardegna |
| 113012 | La Maddalena | OT | Sardegna |
| 113021 | San Teodoro | OT | Sardegna |
