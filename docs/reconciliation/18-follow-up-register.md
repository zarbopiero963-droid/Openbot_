# 18 — Registro permanente dei follow-up

Registro centrale di tutti i follow-up, i rilievi delle revisioni, i limiti dichiarati e le attività residue di OpenBot. Creato il 21/12/2026 dalla PR straordinaria di riconciliazione (#91) su mandato del proprietario («Mandato operativo supplementare — riconciliazione organizzativa, censimento integrale dei follow-up e gestione permanente delle attività residue», trascritto integralmente nella Issue #4, commento 7911910123). Le regole permanenti sono in AGENTS.md §14.

## 1. Regole del registro

1. **ID permanenti.** Ogni voce ha un ID univoco `FU-<origine>-<suffisso>` (origine = scheda o area: G01, H01, N03, CI, GOV, DOC, …; suffisso = lettera progressiva o, per voci uniche, un nome breve come NSIS). Un ID non si riusa e non si rinumera. Le voci completate non si eliminano: cambiano stato.
2. **Un significato per ID.** Se un ID è stato usato con due significati, il significato originale resta e l'altro riceve un nuovo ID (esempio: FU-H02-A / FU-H02-B, errata pubblicata sulle issue).
3. **Stati ammessi:** OPEN, PLANNED, IN_PROGRESS, COVERED_BY_EXISTING_CARD, DEDICATED_PR_REQUIRED, BLOCKED, WAITING_EXTERNAL, OWNER_DECISION_REQUIRED, RESOLVED, VERIFIED, DUPLICATE, SUPERSEDED, NOT_APPLICABLE. DUPLICATE, SUPERSEDED e NOT_APPLICABLE richiedono una motivazione. RESOLVED significa corretto con evidenza; VERIFIED significa corretto e confermato da una revisione indipendente sullo SHA mergiato.
4. **Destinazione obbligatoria.** Ogni voce non chiusa indica una scheda o un'issue di destinazione esistente, oppure lo stato OWNER_DECISION_REQUIRED / WAITING_EXTERNAL / BLOCKED con la motivazione.
5. **Priorità.** P0 = rischio di denaro, credenziali o doppio invio; P1 = integrità di ordini ed esposizione o prerequisito del REAL; P2 = correttezza funzionale, CI, tracciabilità rilevante; P3 = qualità, stile, documentazione minore.
6. **Livelli di evidenza** come AGENTS.md §5: un harness con trasporto simulato eseguito sull'artefatto installato è livello 1 (unit/mock) sull'artefatto, non SIM.
7. **Chiusura solo con evidenze**: commit finale, test, revisione indipendente e data. Il rinvio a una scheda non è una risoluzione.
8. **Controllo automatico.** `scripts/reconciliation/check-registers.mjs` (eseguito in CI da `tests/docs/reconciliationRegisters.test.ts`) verifica ID univoci, campi obbligatori, stati ammessi, schede e issue di destinazione esistenti, coerenza con le schede e i conteggi. Una modifica al registro che rompe il controllo fa fallire la CI.
9. **Campi «Commit finale» con valore «da annotare nella PR successiva»**: le voci chiuse dalla PR straordinaria ricevono lo SHA di merge nella prima PR successiva (AGENTS.md §14.4: nessun push diretto su `main`). Le voci chiuse dalla #91 hanno ricevuto lo squash `a592d49` dalla PR di RC-H04. FU-GOV-B, chiusa dalla #92, ha ricevuto lo squash `83aa5cd` dalla PR di RC-H05. FU-H03-A, risolta dalla PR di RC-R01, riceverà lo squash nella PR successiva.
10. **Fonti del censimento del 21/12/2026:** 65 issue, 22 PR, 208 commenti di issue/PR, 49 tra revisioni formali e commenti di revisione censiti (l'API non restituisce revisioni formali sulle PR #77–#87: le revisioni indipendenti sono commenti), commenti inline, 12 rapporti §10, checkpoint della #4, registri `docs/reconciliation/*`, schede, TODO/FIXME/stub nel codice, test saltati, 341 run CI (83 tentativi falliti). Fonti non accessibili o non esaminate integralmente: elencate nel rapporto finale della PR straordinaria.


## 2. Riepilogo

| ID | Titolo | Priorità | Stato | Scheda | Issue |
|---|---|---|---|---|---|
| FU-G01-M | Gestione manuale assistita degli ordini incerti (opzione 3 di M-2) | P1 | VERIFIED | RC-R02 | #89 |
| FU-G01-B | Righe REJECTED legacy senza evidenza non bloccano il reinvio | P2 | VERIFIED | RC-R02 | #89 |
| FU-G01-C | Eccezione in una lettura pre-invio → UNKNOWN permanente | P2 | VERIFIED | RC-R02 | #89 |
| FU-G01-F | Citare la fonte del modello betslip/ordine Magic nella scheda | P3 | VERIFIED | RC-H03 | #22 |
| FU-G01-D | Indentazione irregolare in ExecutionEngine | P3 | COVERED_BY_EXISTING_CARD | RC-Q04 | #74 |
| FU-G01-E | «Rifiuto certo dal provider» non implementato per la maggior parte dei provider | P2 | COVERED_BY_EXISTING_CARD | RC-H06…H13, RC-NP03 | #43–#49, #81 |
| FU-H01-A | ENDPOINT_NOT_EXECUTED irraggiungibile e senza test | P3 | COVERED_BY_EXISTING_CARD | RC-H06 | #43 |
| FU-H01-B | Gli harness in-process non contano esattamente le POST | P2 | COVERED_BY_EXISTING_CARD | RC-G05 | #42 |
| FU-H01-C | Harness di certificazione solo Linux | P3 | COVERED_BY_EXISTING_CARD | RC-G05 | #42 |
| FU-H01-D | Lookup Betfair per customerRef | P1 | BLOCKED | RC-H06, RC-P01 | #43, #61 |
| FU-H01-E | Sito BR: un errore non di protocollo sul primo endpoint rende UNKNOWN tutti gli ordini | P2 | WAITING_EXTERNAL | RC-P01 | #61 |
| FU-H02-A | Istantanea Betional con HTTP 401/403 → NOT_SENT SESSION_UNAVAILABLE prima della POST | P2 | COVERED_BY_EXISTING_CARD | RC-H07 | #44 |
| FU-H02-B | Betional: nessuna riconciliazione al riavvio (assenza di riferimento del cliente) | P1 | COVERED_BY_EXISTING_CARD | RC-H07 | #44 |
| FU-H02-C | Ordine Betional adottato e parzialmente abbinato → ACCEPTED con residuo non tracciato | P1 | VERIFIED | RC-C02, RC-H07 | #15, #44 |
| FU-H02-D | Ipotesi limit=30 e lista ordini non filtrata | P2 | BLOCKED | RC-P03 | #63 |
| FU-H02-E | Adozione di un ordine identico altrui tra istantanea e lookup (rischio residuo M-1 #86) | P2 | BLOCKED | RC-P03, RC-P10 | #63, #70 |
| FU-H02-F | Righe «Test» ed «Evidenze» di DT-004 ferme al giro 1 | P3 | VERIFIED | RC-H03 | #22 |
| FU-H03-A | Magic Markets: riconciliazione al riavvio degli ordini UNKNOWN via tracked/{uuid} | P1 | VERIFIED | RC-R01 | #88 |
| FU-H03-B | MagicApi ripeteva fino a 3 POST /v2/orders/ dopo errore di trasporto | P0 | VERIFIED | RC-H03 | #22 |
| FU-H03-C | Chiave API assente tra betslip e ordine → UNKNOWN invece di NOT_SENT | P3 | VERIFIED | RC-H03 | #22 |
| FU-H03-D | 404 senza envelope trattato come ordine assente | P1 | VERIFIED | RC-H03 | #22 |
| FU-H03-F | Titoli di test e frasi oltre il livello di evidenza (Magic) | P3 | VERIFIED | RC-H03 | #22 |
| FU-H03-E | take_only: ordine Magic recuperato dal lookup chiuso con attesa ricalcolata dal recupero | P3 | COVERED_BY_EXISTING_CARD | RC-H11 | #47 |
| FU-H04-A | 4casters/Golazo: la riconciliazione REAL al riavvio non può confermare un ordine trovato | P1 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-H04-B | 4casters/Golazo: errorType per ordine senza garanzia documentata di non inserimento | P2 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-H04-C | 4casters/Golazo: durata massima dei lookup dopo un esito incerto | P3 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-H04-D | 4casters/Golazo: presenza di userReference nelle righe di getBetByUserReference non verificata sul servizio reale | P2 | BLOCKED | RC-P07 | #67 |
| FU-H04-E | 4casters: rejected_order_too_small non compare tra gli errorType documentati | P3 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-H04-F | 4casters: HTTP 401/403 al place con API key trattato come esito incerto | P3 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-H05-A | 96EX: nessuna riconciliazione al riavvio degli ordini UNKNOWN | P1 | VERIFIED | RC-R02 | #89 |
| FU-H05-B | 96EX: adozione di un'offerta identica altrui tra istantanea e lookup (rischio residuo) | P2 | BLOCKED | RC-P04, RC-P10 | #64, #70 |
| FU-H05-C | 96EX: ipotesi sulla lista myBets (pagina di 50, last/totalElements, filtri) non verificate sul servizio reale | P2 | BLOCKED | RC-P04 | #64 |
| FU-H05-D | 96EX: istantanea pre-invio con HTTP 401/403 non ferma l'invio | P3 | COVERED_BY_EXISTING_CARD | RC-H08 | #45 |
| FU-H05-E | 96EX: helper legacy dell'esito incerto non più usati dal provider | P3 | COVERED_BY_EXISTING_CARD | RC-H08 | #45 |
| FU-H05-F | 96EX: durata massima dell'istantanea e dei lookup dopo un esito incerto | P3 | COVERED_BY_EXISTING_CARD | RC-H08 | #45 |
| FU-R01-A | Magic Markets: ordine purgato upstream (tracked 404 dopo alcuni giorni) → UNKNOWN permanente | P2 | VERIFIED | RC-R02 | #89 |
| FU-R01-B | Magic Markets: nessun identificativo di conto; una riga non porta la chiave con cui è stata inviata | P3 | VERIFIED | RC-R02 | #89 |
| FU-R01-C | Magic Markets: comportamento reale di tracked/{uuid} non verificato (forma, campi, finestra di conservazione) | P2 | BLOCKED | RC-P06 | #66 |
| FU-R01-D | Magic Markets: ordine partial_void con parte abbinata classificato VOIDED dal refresh (esposizione abbinata persa) | P1 | VERIFIED | RC-C02 | #15 |
| FU-N03-A | Lock di avvio: PID riassegnato o EPERM/EACCES/EBUSY permanente → attesa fino a 120 s, poi initialized false | P2 | COVERED_BY_EXISTING_CARD | RC-N02 (principale), RC-M01 | #57, #55 |
| FU-N03-B | Commento e2e impreciso e processi figli non terminati al timeout | P3 | COVERED_BY_EXISTING_CARD | RC-O01 | #59 |
| FU-N03-C | Il test «fresh install» del lock non è una controprova | P3 | COVERED_BY_EXISTING_CARD | RC-N02 | #57 |
| FU-N03-D | Durate di coda del lock sotto carico non riportate nel corpo della PR | P3 | RESOLVED | RC-N03 | #16 |
| FU-B01-A | Login utente accodato a un auto-relogin in corso → fail-closed | P3 | VERIFIED | RC-B05 | #29 |
| FU-B01-B | Epoca di beginUserLogin non azzerata (latente) | P2 | VERIFIED | RC-B05 | #29 |
| FU-B01-C | Auto-relogin partito prima del blocco termina senza togliere il blocco | P3 | NOT_APPLICABLE | RC-B01 | #18 |
| FU-B01-D | Chrome esterno: rimuovere --disable-blink-features=AutomationControlled e l'esclusione di --enable-automation | P2 | VERIFIED | RC-B05 | #78, #29 |
| FU-NP06-A | Validatore Combo per le gambe corsa | P2 | COVERED_BY_EXISTING_CARD | RC-NP06 | #81 |
| FU-UI-A | Testo Golazo in HousePicker «Usuário e senha» → «API Key» (I-17) | P3 | COVERED_BY_EXISTING_CARD | RC-Q01 | #71 |
| FU-CI-NSIS | Crash dell'installer NSIS 0.1.0 (0xC0000005) in windows-install-smoke | P2 | VERIFIED | RC-R03 | #90 |
| FU-R03-A | Versioni di electron-builder diverse tra packaging Linux (26.0.12) e Windows (26.12.1) | P3 | COVERED_BY_EXISTING_CARD | RC-N02 | #57 |
| FU-R03-B | npx electron-builder senza lockfile: dipendenze transitive risolte a ogni build | P2 | COVERED_BY_EXISTING_CARD | RC-N02 | #57 |
| FU-B02-A | Notifica Telegram dell'attivazione del kill switch | P2 | COVERED_BY_EXISTING_CARD | RC-M01 | #55 |
| FU-B02-B | Sessione 4casters/Golazo legacy scaduta: il 401 al place o al cancel attiva il kill switch | P3 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-B04-A | Esposizione REAL: prezzo limite, prezzo inviato e residuo non conservati | P1 | VERIFIED | RC-C02 | #15 |
| FU-B04-B | Limiti operativi non modificabili dalla UI | P2 | COVERED_BY_EXISTING_CARD | RC-Q01 | #71 |
| FU-B04-C | Limiti aggregati per casa e non per conto | P2 | COVERED_BY_EXISTING_CARD | RC-I02 | #53 |
| FU-B04-D | Betfair: ordine LAPSED o CANCELLED con parte abbinata fuori dall'esposizione | P1 | VERIFIED | RC-C02 | #15 |
| FU-A01-A | Avvio senza rete: l'auto-avvio del bot non viene ripetuto | P2 | COVERED_BY_EXISTING_CARD | RC-M01 | #55 |
| FU-B05-A | Chrome che segnala l'automazione non propone di salvare la password | P2 | COVERED_BY_EXISTING_CARD | RC-N01 | #56 |
| FU-B05-B | User agent fisso «Chrome/120 su Windows» nelle pagine Betfair | P3 | COVERED_BY_EXISTING_CARD | RC-N01 | #56 |
| FU-B05-C | Fuse Electron non configurati: il pacchetto accetta --inspect, NODE_OPTIONS e ELECTRON_RUN_AS_NODE | P2 | COVERED_BY_EXISTING_CARD | RC-N02 | #57 |
| FU-B05-D | Motivo del login non confermato attribuito a una richiesta non collegata | P3 | COVERED_BY_EXISTING_CARD | RC-N01 | #56 |
| FU-B05-E | Betfair: richieste da una pagina rifiutata se lo stato è ancora connected | P3 | COVERED_BY_EXISTING_CARD | RC-N01 | #56 |
| FU-B06-A | Token negli indirizzi CSV delle dicas salvati in chiaro nel database | P2 | VERIFIED | RC-C04 | #33 |
| FU-B06-B | Cookie delle sessioni di Chrome su Linux senza portachiavi | P2 | COVERED_BY_EXISTING_CARD | RC-N01 | #56 |
| FU-B06-C | Token Futodds nell'intestazione: verifica con il servizio reale | P2 | COVERED_BY_EXISTING_CARD | RC-E01 | #13 |
| FU-B06-D | Messaggi già scritti nel database da versioni precedenti con una credenziale in chiaro | P2 | VERIFIED | RC-C04 | #33 |
| FU-B06-E | Log dell'app portable Windows non raccolti né controllati per i segreti | P3 | COVERED_BY_EXISTING_CARD | RC-N02 | #57 |
| FU-B06-F | La rimozione di una credenziale attende la verifica in corso; richieste Magic senza tempo massimo | P3 | COVERED_BY_EXISTING_CARD | RC-M01 | #55 |
| FU-B06-G | Aggiornamento del riquadro «Credenciais neste computador» senza test automatico dell'interfaccia | P3 | COVERED_BY_EXISTING_CARD | RC-Q01 | #71 |
| FU-C01-A | Storico degli ordini rimossi, del kill switch, del LIVE e delle modalità non mostrato nell'interfaccia | P3 | COVERED_BY_EXISTING_CARD | RC-Q01 | #71 |
| FU-C01-B | Crescita del database per lo storico append-only: durata delle scritture nel funzionamento H24 | P2 | COVERED_BY_EXISTING_CARD | RC-M01 | #55 |
| FU-C01-C | Eventi scritti dai timer di cancellazione fuori dal lock tra processi | P3 | VERIFIED | RC-C03 | #32 |
| FU-G02-A | Saldo e mercati: una lettura fallita non si distingue da «nessun dato» | P2 | COVERED_BY_EXISTING_CARD | RC-H06 | #43 |
| FU-G02-B | Betional: lettura pubblica degli eventi senza tempo massimo | P3 | COVERED_BY_EXISTING_CARD | RC-H07 | #44 |
| FU-G02-C | Harness RC-H01…H05 rossi dal blocco LIVE di RC-B03 | P2 | COVERED_BY_EXISTING_CARD | RC-G05 | #42 |
| FU-A37-A | Script Agent37 fuori repository e gestione manuale dello spazio disco | P2 | COVERED_BY_EXISTING_CARD | RC-G05, RC-M02 | #42, #58 |
| FU-GOV-A | Conferma del proprietario della trascrizione del mandato del 21/12/2026 | P2 | VERIFIED | — | #4 |
| FU-GOV-B | Priorità di ripresa di una PR sbloccata (BLOCKED) | P3 | VERIFIED | — | #4 |
| FU-GOV-C | Motivazione del nuovo registro 17 da annotare | P3 | VERIFIED | — | #4 |
| FU-DOC-A | Evidenze finali di DT-002 non annotate | P3 | VERIFIED | — | #4 |
| FU-DOC-B | Registri 04 e 07 con stati superati dopo RC-B01, RC-N03, RC-H02, RC-H03 | P2 | VERIFIED | — | #4 |
| FU-DOC-C | Corpo della Issue #4 fermo all'aggiornamento 4 del 20/12/2026 | P2 | VERIFIED | — | #4 |
| FU-DOC-D | Livello di evidenza «SIM / livello 2» attribuito all'harness in-process | P2 | VERIFIED | — | #4 |
| FU-DOC-E | Rapporto §10 della #83 non dichiarava pollReconcileLookup inutilizzato e il «rifiuto certo» NOT IMPLEMENTED | P3 | VERIFIED | — | #4 |
| FU-DOC-F | Issue #18, #19, #20, #21 aperte dopo i merge | P2 | VERIFIED | — | #4 |
| FU-DOC-G | FU-H02-A usato con due significati | P3 | VERIFIED | — | #4 |
| FU-DOC-H | Conteggi e storico superati (13-conteggio, README, 16-nextplay §13.6, issue #30, piè di pagina delle schede) | P3 | VERIFIED | — | #4 |
| FU-DOC-I | Mappatura sfalsata delle osservazioni della #80 e citazioni ambigue o-N senza giro | P3 | VERIFIED | — | #4 |
| FU-C01-D | Margine ridotto del limite di 15 minuti di windows-install-smoke | P2 | COVERED_BY_EXISTING_CARD | RC-N02 | #57 |
| FU-R02-A | Betfair: nomi dei campi di lato e stake nella posizione del mercato non verificati su dati reali | P2 | BLOCKED | RC-P01 | #61 |
| FU-R02-B | Un ordine REAL si risolve solo in modalità REAL, che con LIVE spento non si può scegliere | P2 | COVERED_BY_EXISTING_CARD | RC-Q01 | #71 |
| FU-R02-C | Il settlement chiude un ordine anche se la casa non dice quanto è stato abbinato | P2 | VERIFIED | RC-C03 | #32 |
| FU-R02-D | Al piazzamento un esito chiuso è salvato anche se manca la quantità abbinata | P2 | VERIFIED | RC-C02 | #15 |
| FU-R02-E | Magic Markets: un ordine aperto diventa LAPSED quando la lettura fallisce | P2 | VERIFIED | RC-C03 | #32 |
| FU-C02-A | Betfair: ordine con residuo aperto non più restituito dalla casa, riga in attesa senza segnalazione | P2 | VERIFIED | RC-C03 | #32 |
| FU-C02-B | 96EX: ordine senza parte abbinata all'ultima lettura, poi abbinato e liquidato ad app chiusa, mai liquidato qui | P2 | VERIFIED | RC-C03 | #32 |
| FU-C02-C | Notifica Telegram: un ordine abbinato in parte mostra solo la stake richiesta | P3 | COVERED_BY_EXISTING_CARD | RC-M01 | #55 |
| FU-C03-A | Scritture diverse dagli ordini fuori dal lock tra processi | P3 | COVERED_BY_EXISTING_CARD | RC-N02 | #57 |
| FU-C03-B | Liquidazione avviata da dentro il lock degli ordini: aspetta sé stessa | P3 | VERIFIED | RC-C04 | #33 |
| FU-C03-C | File del database perso mentre l'app è aperta: ordini persi alla chiusura | P2 | VERIFIED | RC-C04 | #33 |
| FU-C04-A | Copie del database fatte prima dell'aggiornamento: contengono ancora token e vecchi messaggi | P3 | COVERED_BY_EXISTING_CARD | RC-N02 | #57 |
| FU-C04-B | Token nel percorso di un indirizzo non riconoscibile dalla forma | P3 | COVERED_BY_EXISTING_CARD | RC-Q01 | #71 |
| FU-C04-C | Annullare una richiesta di ripristino già confermata | P3 | COVERED_BY_EXISTING_CARD | RC-Q01 | #71 |
| FU-D01-A | LAY reale su Magic Markets: convertire quota, stake, limiti, esito e recupero | P1 | COVERED_BY_EXISTING_CARD | RC-H11 | #47 |
| FU-D01-B | Ordini paper su Betional sempre rifiutati: id della partita e id della casa diversi | P2 | VERIFIED | RC-D04 | #38 |
| FU-D01-C | Magic Markets: conversione del prezzo di `against` non confermata con risposte reali | P2 | BLOCKED | RC-P06 | #66 |
| FU-D01-D | Magic Markets: quale età misurare per i prezzi nella simulazione | P2 | VERIFIED | RC-D05 | #39 |
| FU-D02-A | BetDEX: formato di mercati e prezzi non confermato con risposte reali | P2 | BLOCKED | RC-P09 | #69 |
| FU-D02-B | BetDEX: ritardo degli ordini dal vivo non applicato nella simulazione | P2 | VERIFIED | RC-D05 | #39 |
| FU-D03-A | 4casters: formato del book v2 non confermato con risposte reali | P2 | BLOCKED | RC-P07 | #67 |
| FU-D03-B | 4casters/Golazo: il prezzo del segnale, arrotondato a due decimali, può non prendere la migliore offerta | P2 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-D03-C | 4casters/Golazo: il segnale conta le offerte proprie e quelle di prova | P3 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-D03-D | 4casters/Golazo: ritardo dal vivo e minimo del book non applicati nella simulazione | P2 | VERIFIED | RC-D05 | #39 |
| FU-D03-E | 4casters/Golazo: l'handicap dal vivo non è sempre bloccato nel segnale | P2 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-D04-A | 96EX: formato dei livelli di prezzo non confermato con messaggi reali | P2 | BLOCKED | RC-P04 | #64 |
| FU-D04-B | Betional: formato dei livelli di prezzo non confermato con risposte reali | P2 | BLOCKED | RC-P03 | #63 |
| FU-D04-C | 96EX e Betional: ritardo degli ordini dal vivo e stake minimo non applicati nella simulazione | P2 | VERIFIED | RC-D05 | #39 |
| FU-D05-A | 96EX: ritardo degli ordini dal vivo non pubblicato prima dell'ordine | P2 | BLOCKED | RC-P04 | #64 |
| FU-D05-B | Magic Markets: ritardo degli ordini dal vivo non pubblicato | P2 | BLOCKED | RC-P06 | #66 |
| FU-D05-C | Commissione per conto non distinguibile su Betfair, Betional, 96EX e Magic Markets | P2 | COVERED_BY_EXISTING_CARD | RC-L01 | #54 |
| FU-D05-D | 4casters/Golazo: ordine REAL di 10 USD esatti trattato come sotto il minimo del book | P3 | COVERED_BY_EXISTING_CARD | RC-H12 | #48 |
| FU-G03-A | Registratore mai usato su una sessione reale | P2 | BLOCKED | RC-G06 | #76 |
| FU-G03-B | Traffico di worker, riquadri di altri siti e altre schede non registrato | P2 | RESOLVED | RC-G04 | #41 |
| FU-G03-C | Segreto ripetuto in un testo libero e mai visto con un nome | P2 | RESOLVED | RC-G04 | #41 |
| FU-G03-D | Indirizzi con un numero di versione e nomi di mercato | P3 | COVERED_BY_EXISTING_CARD | RC-G06 | #76 |
| FU-G04-A | Schemi delle case scritti dal codice e mai confrontati con risposte vere | P2 | BLOCKED | RC-G06 | #76 |
| FU-G04-B | Blocco per cambio di formato visibile solo nel log e nell'ordine rifiutato | P3 | COVERED_BY_EXISTING_CARD | RC-M01 | #55 |

Totale voci: **129**. Per stato: COVERED_BY_EXISTING_CARD 59, BLOCKED 17, WAITING_EXTERNAL 1, RESOLVED 3, VERIFIED 48, NOT_APPLICABLE 1. Per priorità: P0 1, P1 12, P2 67, P3 49.

## 3. Schede delle voci

### FU-G01-M

- **Titolo:** Gestione manuale assistita degli ordini incerti (opzione 3 di M-2)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Decisione del proprietario su M-2 della PR #83 (opzione 1 attuata, opzione 3 esclusa da RC-G01); revisione #83 giro 1 M-2
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/83#issuecomment-7896573941
- **Commit di riferimento:** 2598f57
- **Provider o componente:** Comune: ExecutionEngine, storage, IPC/UI, audit
- **Descrizione tecnica:** Le righe UNKNOWN/PENDING non risolvibili automaticamente bloccano per sempre il reinvio e restano nell'esposizione; manca un percorso operatore con evidenze, conferma esplicita e audit persistente.
- **Impatto funzionale:** Bot bloccato da esposizione fantasma
- **Impatto finanziario potenziale:** Esposizione sottostimata o sovrastimata; nessuna cancellazione arbitraria ammessa
- **Impatto sulla sicurezza:** Nessuno diretto
- **Gravità:** ALTA
- **Priorità:** P1 — integrità dell'esposizione, prerequisito operativo di ogni uso REAL
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-R02 (DT-019): pannello «Ordens a verificar», due passaggi, evidenza della casa in sola lettura o dichiarazione motivata, registro append-only `order_resolutions`, riapertura, nessuna cancellazione di righe
- **Dipendenze:** RC-C01, RC-H05, RC-R01
- **Issue:** #89
- **Scheda:** RC-R02
- **PR prevista:** #104
- **Test richiesti:** T-R02-01…08
- **Criteri di accettazione:** Sezione 34 di RC-R02
- **Certificazione richiesta:** Livello 1 (unit/mock) + artefatto installato; nessun REAL
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-R02; tests/execution/orderResolution.test.ts (T-R02-01, 02, 05, 07, 08), tests/api/AppOrchestratorRealGate.test.ts (IPC), harness `rc-r02-inprocess.cjs` 27/27; controprova su main
- **Commit finale:** 66a3a47 (squash della PR #104)
- **Revisione indipendente:** Giro 4 APPROVED su `664ebd0` (#104, commento 7947241791)
- **Data di chiusura:** 22/12/2026

### FU-G01-B

- **Titolo:** Righe REJECTED legacy senza evidenza non bloccano il reinvio
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #83 giro 2, o-3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/83#issuecomment-7903600126
- **Commit di riferimento:** 2598f57
- **Provider o componente:** ExecutionEngine (blocksDuplicateResend), storage
- **Descrizione tecnica:** Righe REJECTED senza id esterno scritte prima di RC-G01, potenzialmente da esiti ambigui, consentono un nuovo invio della stessa identità.
- **Impatto funzionale:** Nessuno oggi (LIVE OFF)
- **Impatto finanziario potenziale:** Potenziale secondo ordine reale su database con storico REAL precedente alla #83
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2 — rischio solo con storico REAL legacy, verificabile in sola lettura
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-R02 (DT-019): la migrazione 024, con backup verificato, marca le righe REAL REJECTED senza numero della casa trovate dallo storico iniziale; la marca blocca il reinvio e la rimozione, i dati finanziari non cambiano
- **Dipendenze:** RC-C01
- **Issue:** #89
- **Scheda:** RC-R02
- **PR prevista:** #104
- **Test richiesti:** T-R02-06
- **Criteri di accettazione:** Nessuna riclassificazione automatica; righe inventariate e marcate; 0 reinvii
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-R02; tests/execution/orderResolution.test.ts (T-R02-06); controprova su main
- **Commit finale:** 66a3a47 (squash della PR #104)
- **Revisione indipendente:** Giro 4 APPROVED su `664ebd0` (#104, commento 7947241791)
- **Data di chiusura:** 22/12/2026

### FU-G01-C

- **Titolo:** Eccezione in una lettura pre-invio → UNKNOWN permanente
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #83 giro 1 o-4 e giro 2 o-2
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/83#issuecomment-7903600126
- **Commit di riferimento:** 2598f57
- **Provider o componente:** BetDEX prices, 4casters loadBook, Magic createBetslip/waitForQuote, Betfair implyMarket
- **Descrizione tecnica:** Un'eccezione prima della chiamata di invio produce UNKNOWN anche quando il codice dimostra che nulla è partito.
- **Impatto funzionale:** Righe fantasma che bloccano il bot
- **Impatto finanziario potenziale:** Esposizione fantasma
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-R02 (DT-019): il gate REAL conta le richieste d'ordine consentite; un'eccezione senza alcuna richiesta è NOT_SENT `PRE_SEND_ERROR`, dopo una richiesta resta UNKNOWN; un ordine tardivo dello stesso piazzamento è bloccato
- **Dipendenze:** RC-G01, RC-H04, RC-H05
- **Issue:** #89
- **Scheda:** RC-R02
- **PR prevista:** #104
- **Test richiesti:** T-R02-01, test per provider
- **Criteri di accettazione:** Eccezione read-only → NOT_SENT con 0 POST; eccezione dopo l'invio → UNKNOWN
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-R02; tests/execution/preSendException.test.ts e killSwitchProviders.test.ts (T-R02-09, tutte le case); controprova su main
- **Commit finale:** 66a3a47 (squash della PR #104)
- **Revisione indipendente:** Giro 4 APPROVED su `664ebd0` (#104, commento 7947241791)
- **Data di chiusura:** 22/12/2026

### FU-G01-F

- **Titolo:** Citare la fonte del modello betslip/ordine Magic nella scheda
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #83 giro 2, o-4
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/83#issuecomment-7903600126
- **Commit di riferimento:** 2598f57
- **Provider o componente:** Magic Markets (documentazione)
- **Descrizione tecnica:** Il revisore chiedeva di citare la fonte ufficiale del modello betslip/ordine; il §10 della #83 lo assegnava a RC-H03.
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-H03: DT-005 cita la documentazione ufficiale (llms-full.txt, sha256 15cd4184…8bd9); revisione #87 giro 2 APPROVED
- **Dipendenze:** —
- **Issue:** #22
- **Scheda:** RC-H03
- **PR prevista:** #87
- **Test richiesti:** —
- **Criteri di accettazione:** Fonte citata
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** DT-005 in 17-registro-decisioni-tecniche.md
- **Commit finale:** 6798f02
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910994259
- **Data di chiusura:** 21/12/2026

### FU-G01-D

- **Titolo:** Indentazione irregolare in ExecutionEngine
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #83 giro 2, o-5
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/83#issuecomment-7903600126
- **Commit di riferimento:** 2598f57
- **Provider o componente:** src/execution/ExecutionEngine.ts
- **Descrizione tecnica:** Solo stile.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Il lint in CI di RC-Q04 rileva e corregge lo stile; nessuna PR dedicata
- **Dipendenze:** RC-Q04
- **Issue:** #74
- **Scheda:** RC-Q04
- **PR prevista:** PR di RC-Q04
- **Test richiesti:** T-Q04-*
- **Criteri di accettazione:** Lint PASS
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-G01-E

- **Titolo:** «Rifiuto certo dal provider» non implementato per la maggior parte dei provider
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #83 giro 1, o-3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/83#issuecomment-7896573941
- **Commit di riferimento:** 2598f57
- **Provider o componente:** src/execution/placeResultStatus.ts CERTAIN_REJECTION_CODES
- **Descrizione tecnica:** Senza codici di rifiuto documentati ogni rifiuto reale resta UNKNOWN (fail-closed). Magic Markets: due codici documentati aggiunti da RC-H03. 4casters/Golazo (RC-H04): la documentazione degli errorType non garantisce che l'ordine non sia entrato, quindi nessun codice aggiunto (FU-H04-B → RC-H12). 96EX (RC-H05): API interna del sito senza documentazione pubblica degli errori, insieme dei codici certi vuoto (DT-008).
- **Impatto funzionale:** Rifiuti reali non distinguibili da esiti incerti
- **Impatto finanziario potenziale:** Nessuno (fail-closed)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Ogni scheda H del provider aggiunge i codici documentati con conferma del lookup (RC-H03 fatto per Magic; RC-H04 verificato per 4casters/Golazo: nessun codice con garanzia documentata, prosegue in RC-H12 con FU-H04-B; RC-H05 verificato per 96EX: nessuna documentazione, insieme vuoto, PR #93)
- **Dipendenze:** Documentazione ufficiale dei codici
- **Issue:** #43–#49, #81
- **Scheda:** RC-H06…H13, RC-NP03
- **PR prevista:** PR delle schede indicate
- **Test richiesti:** T-H0x per provider
- **Criteri di accettazione:** Codice documentato + lookup negativo → REJECTED; resto UNKNOWN
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H01-A

- **Titolo:** ENDPOINT_NOT_EXECUTED irraggiungibile e senza test
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #85 giro 2, r-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/85#issuecomment-7904986020
- **Commit di riferimento:** 9dc14a8
- **Provider o componente:** Betfair BetfairApiExecutor
- **Descrizione tecnica:** Con l'ordine attuale degli endpoint il ramo non è raggiungibile; serve un test se l'ordine cambia.
- **Impatto funzionale:** Nessuno oggi (fail-closed)
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H06, che modifica l'executor (test di regressione legato all'ordine degli endpoint)
- **Dipendenze:** RC-G05
- **Issue:** #43
- **Scheda:** RC-H06
- **PR prevista:** PR di RC-H06
- **Test richiesti:** T-H06-FU-01 (registro 18 §4)
- **Criteri di accettazione:** Test che fallisce se un endpoint REST precede un JSON-RPC senza ENDPOINT_NOT_EXECUTED
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H01-B

- **Titolo:** Gli harness in-process non contano esattamente le POST
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #85 giro 2, r-2; confermato da M-1 della #87
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/85#issuecomment-7904986020
- **Commit di riferimento:** 9dc14a8
- **Provider o componente:** scripts/certification/rc-h0*-inprocess.cjs
- **Descrizione tecnica:** Gli harness verificavano lo stato ma non il numero esatto di trasmissioni; RC-H03 ha introdotto il conteggio esatto per Magic (harness '=== 1').
- **Impatto funzionale:** Falso PASS possibile sul requisito «un solo invio»
- **Impatto finanziario potenziale:** Indiretto
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Harness versionato con conteggio esatto per tutti i provider in RC-G05; Magic già corretto in #87
- **Dipendenze:** —
- **Issue:** #42
- **Scheda:** RC-G05
- **PR prevista:** PR di RC-G05
- **Test richiesti:** T-G05-FU-01 (registro 18 §4)
- **Criteri di accettazione:** Ogni scenario dell'harness asserisce il numero esatto di POST
- **Certificazione richiesta:** Livello 1 su artefatto
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H01-C

- **Titolo:** Harness di certificazione solo Linux
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #85 giro 2, r-3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/85#issuecomment-7904986020
- **Commit di riferimento:** 9dc14a8
- **Provider o componente:** Harness di certificazione
- **Descrizione tecnica:** Cartella dati fittizia fissa in /tmp.
- **Impatto funzionale:** Nessuno (uso su Agent37)
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Portabilità dell'harness in RC-G05
- **Dipendenze:** —
- **Issue:** #42
- **Scheda:** RC-G05
- **PR prevista:** PR di RC-G05
- **Test richiesti:** T-G05-FU-02
- **Criteri di accettazione:** Harness eseguito anche su Windows CI
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H01-D

- **Titolo:** Lookup Betfair per customerRef
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Rapporto §10 della #85; DT-003
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/4#issuecomment-7905251449
- **Commit di riferimento:** 9dc14a8
- **Provider o componente:** Betfair
- **Descrizione tecnica:** Documentazione ufficiale inaccessibile (HTTP 403, G-02): nessun lookup verificato; UNKNOWN permanente dopo esito incerto e al riavvio.
- **Impatto funzionale:** UNKNOWN non risolvibili automaticamente
- **Impatto finanziario potenziale:** Esposizione bloccata
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P1 per il REAL
- **Stato:** BLOCKED
- **Motivazione dello stato:** Documentazione ufficiale inaccessibile (G-02); lettura reale non autorizzata. Risoluzione assistita nel frattempo con RC-R02
- **Dipendenze:** G-02, RC-R02
- **Issue:** #43, #61
- **Scheda:** RC-H06, RC-P01
- **PR prevista:** PR di RC-H06
- **Test richiesti:** T-H06-FU-02 (BLOCKED fino alla documentazione); T-R02-03 per la risoluzione assistita; poi L4 in RC-P01
- **Criteri di accettazione:** Lookup implementato solo con documentazione verificata
- **Certificazione richiesta:** Livello 4 condizionato
- **Autorizzazioni esterne:** Accesso alla documentazione ufficiale; autorizzazione read-only (RC-P01)
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H01-E

- **Titolo:** Sito BR: un errore non di protocollo sul primo endpoint rende UNKNOWN tutti gli ordini
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #85 giro 1, o-4
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/85#issuecomment-7904576063
- **Commit di riferimento:** 9dc14a8
- **Provider o componente:** Betfair BR
- **Descrizione tecnica:** Se il primo endpoint BR risponde con errori diversi dai codici JSON-RPC di protocollo, nessun ordine raggiunge l'endpoint funzionante (comportamento fail-closed documentato).
- **Impatto funzionale:** Ordini BR sempre UNKNOWN in quello scenario
- **Impatto finanziario potenziale:** Nessuno (nessun doppio invio)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** WAITING_EXTERNAL
- **Motivazione dello stato:** Serve evidenza reale autorizzata degli errori BR
- **Dipendenze:** RC-P01
- **Issue:** #61
- **Scheda:** RC-P01
- **PR prevista:** PR di RC-P01
- **Test richiesti:** Osservazione read-only reale
- **Criteri di accettazione:** Classificazione degli errori BR documentata
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H02-A

- **Titolo:** Istantanea Betional con HTTP 401/403 → NOT_SENT SESSION_UNAVAILABLE prima della POST
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #86 giro 1, o-2 (registrazione confermata nel giro 2)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/86#issuecomment-7905490703
- **Commit di riferimento:** 3936b73
- **Provider o componente:** Betional BetionalProvider
- **Descrizione tecnica:** Oggi la POST parte anche se la GET read-only pre-invio risponde 401/403; un esito incerto successivo diventa un UNKNOWN non identificabile. Significato unico di questo ID (vedi FU-H02-B per il riavvio).
- **Impatto funzionale:** UNKNOWN non riconciliabili evitabili
- **Impatto finanziario potenziale:** Indiretto
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H07 (sessioni Betional) come estensione dichiarata
- **Dipendenze:** RC-G01
- **Issue:** #44
- **Scheda:** RC-H07
- **PR prevista:** PR di RC-H07
- **Test richiesti:** T-H07-FU-01
- **Criteri di accettazione:** 401/403 sull'istantanea → NOT_SENT, 0 POST; 5xx/timeout → comportamento documentato
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H02-B

- **Titolo:** Betional: nessuna riconciliazione al riavvio (assenza di riferimento del cliente)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Rapporto §10 della #86 (dove era stato etichettato per errore FU-H02-A); DT-004 rischi
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/86#issuecomment-7906189636
- **Commit di riferimento:** 3936b73
- **Provider o componente:** Betional
- **Descrizione tecnica:** Senza riferimento del cliente l'ordine non è identificabile dopo un riavvio; la riga resta UNKNOWN e va verificata a mano.
- **Impatto funzionale:** UNKNOWN permanenti dopo riavvio
- **Impatto finanziario potenziale:** Esposizione bloccata
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P1 per il REAL
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** La risoluzione assistita è fatta in RC-R02 (DT-019): lettura per numero dell'ordine con mercato, selezione, lato e stake uguali, oppure dichiarazione motivata. Resta in RC-H07 la valutazione di un lookup per attributi dopo il riavvio; verifica reale in RC-P03
- **Dipendenze:** RC-H07
- **Issue:** #44
- **Scheda:** RC-H07
- **PR prevista:** PR di RC-H07
- **Test richiesti:** T-R02-03; riavvio con riga UNKNOWN → nessun reinvio (già coperto da betionalUncertainRestart)
- **Criteri di accettazione:** Nessun reinvio; risoluzione solo con evidenza o conferma registrata
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H02-C

- **Titolo:** Ordine Betional adottato e parzialmente abbinato → ACCEPTED con residuo non tracciato
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #86 giro 2, o-6
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/86#issuecomment-7905678862
- **Commit di riferimento:** 3936b73
- **Provider o componente:** Betional BetionalProvider (finalizeOffer), betStatusFromBetional; storage
- **Descrizione tecnica:** La riga persistita ACCEPTED non porta il residuo aperto; il residuo può abbinarsi in seguito senza essere contabilizzato. Semantica preesistente (anche per PERSIST parziale).
- **Impatto funzionale:** Stato incompleto della posizione
- **Impatto finanziario potenziale:** Esposizione sottostimata del residuo aperto
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P1 — esposizione
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C02 (DT-020): la riga conserva quantità abbinata, quota abbinata e residuo aperto; l'esposizione è abbinato più residuo, anche dopo un riavvio
- **Dipendenze:** RC-C01
- **Issue:** #15, #44
- **Scheda:** RC-C02, RC-H07
- **PR prevista:** #105
- **Test richiesti:** T-C02-FU-01
- **Criteri di accettazione:** Parziale adottato → quantità abbinata e residua persistite separatamente; esposizione = abbinato + residuo aperto; riavvio coerente
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C02; tests/execution/matchedQuantities.test.ts (T-C02-FU-01); controprova su main
- **Commit finale:** aecae35 (squash della PR #105)
- **Revisione indipendente:** Giro 4 APPROVED su `466fc7e` (#105, commento 7950657528)
- **Data di chiusura:** 22/12/2026

### FU-H02-D

- **Titolo:** Ipotesi limit=30 e lista ordini non filtrata
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #86 giro 1, o-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/86#issuecomment-7905490703
- **Commit di riferimento:** 3936b73
- **Provider o componente:** Betional betionalOrders
- **Descrizione tecnica:** La completezza dell'istantanea presuppone che il server rispetti limit=30 e non filtri per stato.
- **Impatto funzionale:** Possibile adozione di un ordine preesistente
- **Impatto finanziario potenziale:** Limitato (nessuna cancellazione automatica)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con lettura reale (T&C 7.3, G-03)
- **Dipendenze:** RC-P03
- **Issue:** #63
- **Scheda:** RC-P03
- **PR prevista:** PR di RC-P03
- **Test richiesti:** Verifica read-only della lista
- **Criteri di accettazione:** Ipotesi confermata o codice adattato
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione dell'operatore (G-03)
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H02-E

- **Titolo:** Adozione di un ordine identico altrui tra istantanea e lookup (rischio residuo M-1 #86)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #86 giro 1, M-1; mitigazione verificata nel giro 2
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/86#issuecomment-7905678862
- **Commit di riferimento:** 3936b73
- **Provider o componente:** Betional
- **Descrizione tecnica:** Senza riferimento del cliente il rischio non è eliminabile; mitigato: nessuna cancellazione automatica di un ordine adottato.
- **Impatto funzionale:** Attribuzione errata possibile
- **Impatto finanziario potenziale:** Limitato
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Mitigazione (nessuna cancellazione automatica di un ordine adottato) implementata e VERIFICATA nella #86 (giro 2 APPROVED c7905678862, harness 10/10, mutazione M-1). Il rischio residuo NON è eliminabile senza riferimento del cliente: resta tracciato qui. La sua misura richiede la lettura reale della lista (RC-P03, BLOCKED per T&C 7.3); prima di qualsiasi uso REAL la sua accettazione è una decisione del proprietario (§13.7), da sottoporre nel piano RC-P10
- **Dipendenze:** RC-P03, RC-P10
- **Issue:** #63, #70
- **Scheda:** RC-P03, RC-P10
- **PR prevista:** PR di RC-P03
- **Test richiesti:** Verifica read-only della lista e della finestra di adozione
- **Criteri di accettazione:** Rischio misurato e accettato o eliminato prima di qualsiasi uso REAL
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione dell'operatore (G-03); decisione del proprietario sul rischio residuo
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H02-F

- **Titolo:** Righe «Test» ed «Evidenze» di DT-004 ferme al giro 1
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #86 giro 2, o-5
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/86#issuecomment-7905678862
- **Commit di riferimento:** 3936b73
- **Provider o componente:** Documentazione (registro 17)
- **Descrizione tecnica:** Conteggi 57/70 invece di 58/72; evidenze da annotare.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto nella PR #87 e verificato dal revisore (giro 1 o-5)
- **Dipendenze:** —
- **Issue:** #22
- **Scheda:** RC-H03
- **PR prevista:** #87
- **Test richiesti:** —
- **Criteri di accettazione:** DT-004 coerente
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** DT-004 aggiornato nella PR #87
- **Commit finale:** 6798f02
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910994259
- **Data di chiusura:** 21/12/2026

### FU-H03-A

- **Titolo:** Magic Markets: riconciliazione al riavvio degli ordini UNKNOWN via tracked/{uuid}
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #87 giro 1, o-4; DT-005
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910789315
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Magic Markets: OrderReferenceLookup, scheduler REAL
- **Descrizione tecnica:** Esiste l'endpoint ufficiale read-only, ma al riavvio la riconciliazione resta unsupported; la riga UNKNOWN non viene reinviata (test magicUncertainRestart).
- **Impatto funzionale:** UNKNOWN Magic non risolti automaticamente
- **Impatto finanziario potenziale:** Esposizione bloccata
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P1
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-R01 (PR #94): MagicMarketsProvider è un lookup REAL e il selettore dello scheduler REAL di AppOrchestrator lo usa per Magic Markets; 404, errori e ordini non attribuibili lasciano la riga UNKNOWN; mai un reinvio, una chiusura o un REJECTED dedotto da un'assenza. Revisione #94 giro 2 APPROVED sullo SHA finale
- **Dipendenze:** RC-H03
- **Issue:** #88
- **Scheda:** RC-R01
- **PR prevista:** #94
- **Test richiesti:** T-R01-01…06
- **Criteri di accettazione:** Sezione 34 di RC-R01
- **Certificazione richiesta:** Livello 1 su artefatto; REAL in RC-P06
- **Autorizzazioni esterne:** G-04 per il REAL
- **Evidenze della risoluzione:** tests/magicmarkets/magicRestartReconcile.test.ts (T-R01-01, 02, 04, 05, 06), tests/magicmarkets/magicCrashRestart.test.ts (T-R01-03, processo figlio terminato dopo la POST), tests/api/realOrderReconciliationTarget.test.ts; controprova su main e mutazioni 12/12; harness scripts/certification/rc-r01-inprocess.cjs 11/11 (bundle di main 2/11); CI PR 6/6 e post-merge Linux 50874232252 / Windows 50874232340 PASS; Agent37 39/0 sullo SHA finale (c7923043197)
- **Commit finale:** 179de76
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/94#issuecomment-7922747362
- **Data di chiusura:** 21/12/2026

### FU-H03-B

- **Titolo:** MagicApi ripeteva fino a 3 POST /v2/orders/ dopo errore di trasporto
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #87 giro 1, M-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910789315
- **Commit di riferimento:** 553d96a
- **Provider o componente:** Magic Markets (MagicApi, MagicMarketsProvider, test, documentazione)
- **Descrizione tecnica:** Retry interno di request() sulla POST dell'ordine; poteva generare un REJECTED errato su un ordine reale.
- **Impatto funzionale:** Vedi descrizione
- **Impatto finanziario potenziale:** Doppio invio o REJECTED errato
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** ALTA
- **Priorità:** P0
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto in 3cb4e64, revisione indipendente giro 2 APPROVED, CI 6/6, Agent37 37/0, merge 6798f02
- **Dipendenze:** —
- **Issue:** #22
- **Scheda:** RC-H03
- **PR prevista:** #87
- **Test richiesti:** tests/magicmarkets/*
- **Criteri di accettazione:** Vedi revisione giro 2
- **Certificazione richiesta:** Livello 1 su artefatto
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** Opzione singleAttempt; test HTTP magicHttpUncertain; harness '=== 1'
- **Commit finale:** 6798f02
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910994259
- **Data di chiusura:** 21/12/2026

### FU-H03-C

- **Titolo:** Chiave API assente tra betslip e ordine → UNKNOWN invece di NOT_SENT
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #87 giro 1, o-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910789315
- **Commit di riferimento:** 553d96a
- **Provider o componente:** Magic Markets (MagicApi, MagicMarketsProvider, test, documentazione)
- **Descrizione tecnica:** status 0 senza invio indistinguibile da un errore di trasporto.
- **Impatto funzionale:** Vedi descrizione
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto in 3cb4e64, revisione indipendente giro 2 APPROVED, CI 6/6, Agent37 37/0, merge 6798f02
- **Dipendenze:** —
- **Issue:** #22
- **Scheda:** RC-H03
- **PR prevista:** #87
- **Test richiesti:** tests/magicmarkets/*
- **Criteri di accettazione:** Vedi revisione giro 2
- **Certificazione richiesta:** Livello 1 su artefatto
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** notSent → NOT_SENT SESSION_UNAVAILABLE con test
- **Commit finale:** 6798f02
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910994259
- **Data di chiusura:** 21/12/2026

### FU-H03-D

- **Titolo:** 404 senza envelope trattato come ordine assente
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #87 giro 1, o-2
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910789315
- **Commit di riferimento:** 553d96a
- **Provider o componente:** Magic Markets (MagicApi, MagicMarketsProvider, test, documentazione)
- **Descrizione tecnica:** Con un rifiuto 400 documentato poteva produrre REJECTED su un 404 di proxy.
- **Impatto funzionale:** Vedi descrizione
- **Impatto finanziario potenziale:** Doppio invio o REJECTED errato
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P1
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto in 3cb4e64, revisione indipendente giro 2 APPROVED, CI 6/6, Agent37 37/0, merge 6798f02
- **Dipendenze:** —
- **Issue:** #22
- **Scheda:** RC-H03
- **PR prevista:** #87
- **Test richiesti:** tests/magicmarkets/*
- **Criteri di accettazione:** Vedi revisione giro 2
- **Certificazione richiesta:** Livello 1 su artefatto
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** Assenza solo con 404 e codice not_found, con test
- **Commit finale:** 6798f02
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910994259
- **Data di chiusura:** 21/12/2026

### FU-H03-F

- **Titolo:** Titoli di test e frasi oltre il livello di evidenza (Magic)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #87 giro 1, o-5
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910789315
- **Commit di riferimento:** 553d96a
- **Provider o componente:** Magic Markets (MagicApi, MagicMarketsProvider, test, documentazione)
- **Descrizione tecnica:** Affermazioni «no duplicate possible», «um só POST» prima della correzione.
- **Impatto funzionale:** Vedi descrizione
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto in 3cb4e64, revisione indipendente giro 2 APPROVED, CI 6/6, Agent37 37/0, merge 6798f02
- **Dipendenze:** —
- **Issue:** #22
- **Scheda:** RC-H03
- **PR prevista:** #87
- **Test richiesti:** tests/magicmarkets/*
- **Criteri di accettazione:** Vedi revisione giro 2
- **Certificazione richiesta:** Livello 1 su artefatto
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** Titoli e documentazione corretti
- **Commit finale:** 6798f02
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910994259
- **Data di chiusura:** 21/12/2026

### FU-H03-E

- **Titolo:** take_only: ordine Magic recuperato dal lookup chiuso con attesa ricalcolata dal recupero
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #87 giro 1, o-3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/87#issuecomment-7910789315
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Magic Markets (MagicMarketsProvider, take_only)
- **Descrizione tecnica:** Per un ordine take_only recuperato dal lookup ancora open, l'attesa prima di POST orders/{id}/close/ parte dal recupero e non dall'invio: la durata effettiva supera quella richiesta al più del tempo di polling (circa 3 s). La chiusura riguarda solo un ordine provato come nostro dal request_uuid.
- **Impatto funzionale:** Ordine aperto qualche secondo più del richiesto
- **Impatto finanziario potenziale:** Limitato: esposizione aperta più a lungo di circa 3 s
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Nella #87 è stato DOCUMENTATO come rischio residuo in DT-005, non corretto (giro 2 c7910994259: «DOCUMENTATO»). È correggibile tecnicamente calcolando l'attesa dall'istante di invio: integrato nella scheda RC-H11 (completamento del contratto Magic)
- **Dipendenze:** RC-H03
- **Issue:** #47
- **Scheda:** RC-H11
- **PR prevista:** PR di RC-H11
- **Test richiesti:** T-H11-FU-01
- **Criteri di accettazione:** Attesa di take_only calcolata dall'invio anche per un ordine recuperato dal lookup
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H04-A

- **Titolo:** 4casters/Golazo: la riconciliazione REAL al riavvio non può confermare un ordine trovato
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H04 (#23); documentazione ufficiale docs.4casters.io (place-order, get-bet-by-user-reference, openapi.json, introduzione REST), letta il 21/12/2026
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/23
- **Commit di riferimento:** a592d49
- **Provider o componente:** FourcastersProvider.findOrdersByClientReference, OrderReconciliationService
- **Descrizione tecnica:** findOrdersByClientReference restituisce gameID/userReference, bookmaker, account e stato, ma non eventId, marketId, selectionId, lato e stake richiesta: matchesExactly in modalità REAL li esige, quindi un ordine trovato al riavvio dà sempre «mismatch» e la riga resta UNKNOWN (fail-closed, nessun reinvio). L'esito incerto è comunque risolto nella stessa esecuzione dal lookup di RC-H04.
- **Impatto funzionale:** UNKNOWN 4casters/Golazo non risolti automaticamente dopo un riavvio
- **Impatto finanziario potenziale:** Esposizione bloccata (nessun doppio invio)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P1 — integrità dell'esposizione, prerequisito del REAL
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H12 (completamento del contratto 4casters: posizioni e storico forniscono i campi di identità). Nel frattempo l'operatore può risolverlo dal pannello di RC-R02 (DT-019), con la nostra referenza
- **Dipendenze:** RC-H04
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-01
- **Criteri di accettazione:** Ordine trovato al riavvio con identità completa (evento, mercato, selezione, lato, stake) → riconciliato; identità incompleta → UNKNOWN
- **Certificazione richiesta:** Livello 1; REAL read-only in RC-P07
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H04-B

- **Titolo:** 4casters/Golazo: errorType per ordine senza garanzia documentata di non inserimento
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H04 (#23); documentazione ufficiale docs.4casters.io (place-order, get-bet-by-user-reference, openapi.json, introduzione REST), letta il 21/12/2026
- **URL:** https://docs.4casters.io/pages/rest/orders/place-order.md
- **Commit di riferimento:** a592d49
- **Provider o componente:** FourcastersProvider.placeBet, CERTAIN_REJECTION_CODES
- **Descrizione tecnica:** Gli errorType documentati (validation_error, rejected_liability, rejected_order_type_rules, system_error) non dichiarano che l'ordine non è entrato; system_error è «transient/internal». RC-H04 non aggiunge codici certi: un errore per ordine resta REJECTED senza evidenza e l'engine lo persiste UNKNOWN (esposizione trattenuta).
- **Impatto funzionale:** Rifiuti reali trattenuti come UNKNOWN
- **Impatto finanziario potenziale:** Nessuno (fail-closed); esposizione sovrastimata
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H12: un codice entra in CERTAIN_REJECTION_CODES solo con garanzia documentata e lookup negativo, come per Magic (RC-H03)
- **Dipendenze:** RC-H04
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-02
- **Criteri di accettazione:** Codice documentato con garanzia + lookup per userReference vuoto → REJECTED con evidenza; altrimenti UNKNOWN
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H04-C

- **Titolo:** 4casters/Golazo: durata massima dei lookup dopo un esito incerto
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H04 (#23); documentazione ufficiale docs.4casters.io (place-order, get-bet-by-user-reference, openapi.json, introduzione REST), letta il 21/12/2026
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/23
- **Commit di riferimento:** a592d49
- **Provider o componente:** FourcastersApi.request (GET con 2 retry e timeout 20 s), FourcastersProvider
- **Descrizione tecnica:** I 4 lookup temporizzati di RC-H04 (2 s + 3 × 3 s) usano la GET del client, che ripete fino a 2 volte con timeout di 20 s: nel caso peggiore la placeBet resta in attesa per alcuni minuti prima di restituire UNKNOWN. Nessun rischio di doppio invio.
- **Impatto funzionale:** Esecuzione della strategia bloccata più a lungo nel caso peggiore
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H12 (paginazione e gestione delle risposte del contratto 4casters)
- **Dipendenze:** RC-H04
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-03
- **Criteri di accettazione:** Durata totale dei lookup limitata e documentata; superato il limite → UNKNOWN
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H04-D

- **Titolo:** 4casters/Golazo: presenza di userReference nelle righe di getBetByUserReference non verificata sul servizio reale
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H04 (#23); documentazione ufficiale docs.4casters.io (place-order, get-bet-by-user-reference, openapi.json, introduzione REST), letta il 21/12/2026
- **URL:** https://docs.4casters.io/pages/rest/user/get-bet-by-user-reference.md
- **Commit di riferimento:** a592d49
- **Provider o componente:** FourcastersProvider (verifica d'identità delle righe)
- **Descrizione tecnica:** La verifica d'identità di RC-H04 esige userReference sulle righe unmatched/matched (documentato nell'OpenAPI: UnmatchedOrder, MatchedBet) e accetta righe graded senza userReference purché non contraddicano tipo e partita. Se il servizio reale non lo restituisse, ogni ordine trovato resterebbe UNKNOWN (fail-closed).
- **Impatto funzionale:** Ordini trovati non adottati
- **Impatto finanziario potenziale:** Nessuno (fail-closed)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con lettura reale autorizzata (scheda condizionata RC-P07); nessun accesso reale autorizzato
- **Dipendenze:** RC-P07
- **Issue:** #67
- **Scheda:** RC-P07
- **PR prevista:** PR di RC-P07
- **Test richiesti:** T-P07-02
- **Criteri di accettazione:** Campo userReference osservato sulle righe reali, o verifica d'identità adattata con evidenza
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente (RC-P07)
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H04-E

- **Titolo:** 4casters: rejected_order_too_small non compare tra gli errorType documentati
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H04 (#23); documentazione ufficiale docs.4casters.io (place-order, get-bet-by-user-reference, openapi.json, introduzione REST), letta il 21/12/2026; revisione indipendente giro 1 della PR #92, M-1
- **URL:** https://docs.4casters.io/pages/rest/orders/place-order.md
- **Commit di riferimento:** e51ce5a
- **Provider o componente:** FourcastersProvider.placeBet (rifiuto rejected_order_too_small)
- **Descrizione tecnica:** Fino a e51ce5a il provider, dopo rejected_order_too_small, reinviava come fillAndKill con lo stesso userReference dopo un solo lookup vuoto (revisione #92 giro 1, M-1). Il valore non è nello schema ErrorType documentato e la recusa non garantisce che nulla sia entrato: RC-H04 rimuove il reinvio. L'errore segue il ramo comune degli errori per ordine (REJECTED senza evidenza → persistito UNKNOWN dall'engine, 1 solo POST). Il controllo preventivo FOURCASTERS_MIN_BOOK_COUNTERPART invia già come «só tomar» sotto il minimo, quindi il caso è raro. Resta da stabilire con fonte documentata se il valore esiste e se è un rifiuto certo.
- **Impatto funzionale:** Ordine sotto il minimo eventualmente rifiutato trattenuto UNKNOWN invece del ripiego automatico; un nuovo invio solo dall'utente dopo la riconciliazione
- **Impatto finanziario potenziale:** Nessuno (nessun reinvio automatico; esposizione trattenuta)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Reinvio rimosso in RC-H04 (DT-007); la classificazione del valore con fonte documentata è integrata nella scheda RC-H12 insieme a FU-H04-B
- **Dipendenze:** RC-H04, FU-H04-B
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-04
- **Criteri di accettazione:** Nessun reinvio automatico dopo rejected_order_too_small; REJECTED con evidenza solo se il valore è documentato con garanzia di non inserimento e il lookup è vuoto, altrimenti UNKNOWN
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H04-F

- **Titolo:** 4casters: HTTP 401/403 al place con API key trattato come esito incerto
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione indipendente giro 1 della PR #92, o-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/92#issuecomment-7919724005
- **Commit di riferimento:** e51ce5a
- **Provider o componente:** FourcastersProvider.placeBet, FourcastersApi.request
- **Descrizione tecnica:** Con autenticazione per API key un 401/403 sulla POST /session/v3/place arriva dopo l'invio: la documentazione non garantisce che la richiesta non sia stata elaborata, quindi RC-H04 lo tratta come gli altri esiti non ok (lookup per userReference, poi UNKNOWN se non risolto), mai NOT_SENT. Con chiave non valida anche i lookup falliscono e l'ordine resta UNKNOWN (fail-closed, nessun reinvio).
- **Impatto funzionale:** Ordini con chiave scaduta o revocata trattenuti UNKNOWN invece di NOT_SENT SESSION_UNAVAILABLE
- **Impatto finanziario potenziale:** Nessuno (fail-closed); esposizione sovrastimata fino alla riconciliazione
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H12: NOT_SENT dopo 401/403 solo con garanzia documentata che l'autenticazione precede l'elaborazione
- **Dipendenze:** RC-H04
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-05
- **Criteri di accettazione:** 401/403 al place con API key → NOT_SENT solo con fonte documentata; altrimenti UNKNOWN dopo il lookup, 1 solo POST
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H05-A

- **Titolo:** 96EX: nessuna riconciliazione al riavvio degli ordini UNKNOWN
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H05 (#24); codice di Ex96Provider/Ex96Session su main 83aa5cd; nessuna documentazione pubblica dell'API interna 96EX (famiglia browser autenticato, AGENTS.md §3.2; termini da verificare, RC-H05 §36)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/24
- **Commit di riferimento:** 83aa5cd
- **Provider o componente:** Ex96Provider (nessun findOrdersByClientReference), OrderReconciliationService
- **Descrizione tecnica:** Il corpo di placeBets non porta un riferimento del cliente restituito dalla lista delle offerte (betUuid casuale, non presente nelle righe osservate): dopo un riavvio una riga UNKNOWN 96EX è riportata «unsupported» e resta UNKNOWN (fail-closed, nessun reinvio). L'esito incerto è risolto solo nella stessa esecuzione dal lookup per attributi di RC-H05.
- **Impatto funzionale:** UNKNOWN 96EX non risolti automaticamente dopo un riavvio
- **Impatto finanziario potenziale:** Esposizione bloccata (nessun doppio invio)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P1 per il REAL
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-R02 (DT-019): l'ordine 96EX si legge con il suo numero nelle offerte aperte e in quelle chiuse degli ultimi 7 giorni e si attribuisce solo se mercato, selezione, lato e stake coincidono; altrimenti dichiarazione motivata
- **Dipendenze:** RC-H05, RC-C01
- **Issue:** #89
- **Scheda:** RC-R02
- **PR prevista:** #104
- **Test richiesti:** T-R02-03; riavvio con riga UNKNOWN → nessun reinvio (già coperto da ex96UncertainRestart)
- **Criteri di accettazione:** Riga UNKNOWN 96EX risolta solo con evidenza read-only e conferma dell'operatore; mai reinvio
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-R02; tests/execution/orderEvidence.test.ts (T-R02-03); controprova su main
- **Commit finale:** 66a3a47 (squash della PR #104)
- **Revisione indipendente:** Giro 4 APPROVED su `664ebd0` (#104, commento 7947241791)
- **Data di chiusura:** 22/12/2026

### FU-H05-B

- **Titolo:** 96EX: adozione di un'offerta identica altrui tra istantanea e lookup (rischio residuo)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H05 (#24); codice di Ex96Provider/Ex96Session su main 83aa5cd; nessuna documentazione pubblica dell'API interna 96EX (famiglia browser autenticato, AGENTS.md §3.2; termini da verificare, RC-H05 §36)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/24
- **Commit di riferimento:** 83aa5cd
- **Provider o componente:** Ex96Provider.resolveUncertainPlacement, ex96Uncertain.findNewEx96Offer
- **Descrizione tecnica:** Senza riferimento del cliente l'offerta creata da un invio incerto si riconosce solo per attributi (mercato, selezione, lato, quota, stake) e per assenza dall'istantanea pre-invio. Un'offerta identica creata nella finestra di pochi secondi da un'altra fonte (inserimento manuale, altra istanza sullo stesso conto, oppure un'offerta di un invio precedente dello stesso bot rimasto UNKNOWN che compare in lista in ritardo, dopo l'istantanea — revisione #93 o-4) può essere adottata; due candidate → UNKNOWN. Mitigazione implementata: nessuna cancellazione automatica di un'offerta adottata.
- **Impatto funzionale:** Attribuzione errata possibile
- **Impatto finanziario potenziale:** Limitato (nessuna operazione mutativa su un'offerta non provata)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Rischio non eliminabile senza riferimento del cliente; la misura richiede la lettura reale della lista (RC-P04, condizionata, nessun accesso reale autorizzato). Prima di qualsiasi uso REAL l'accettazione è una decisione del proprietario (§13.7) da sottoporre nel piano RC-P10
- **Dipendenze:** RC-P04, RC-P10
- **Issue:** #64, #70
- **Scheda:** RC-P04, RC-P10
- **PR prevista:** PR di RC-P04
- **Test richiesti:** T-P04-01; verifica read-only della lista e della finestra di adozione
- **Criteri di accettazione:** Rischio misurato e accettato o eliminato prima di qualsiasi uso REAL
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente (RC-P04); decisione del proprietario sul rischio residuo
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H05-C

- **Titolo:** 96EX: ipotesi sulla lista myBets (pagina di 50, last/totalElements, filtri) non verificate sul servizio reale
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H05 (#24); codice di Ex96Provider/Ex96Session su main 83aa5cd; nessuna documentazione pubblica dell'API interna 96EX (famiglia browser autenticato, AGENTS.md §3.2; termini da verificare, RC-H05 §36)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/24
- **Commit di riferimento:** 83aa5cd
- **Provider o componente:** ex96Uncertain.readEx96OfferList / ex96OfferSnapshot
- **Descrizione tecnica:** L'istantanea è considerata completa solo con forma riconosciuta (array o pagina con content), meno di 50 righe, nessuna pagina successiva dichiarata (last false o totalElements maggiore) e offerId su ogni riga. Si presume che betsType=unmatched e betsType=matched includano ogni offerta aperta o abbinata e che il server rispetti size=50. Se la lista fosse filtrata o ordinata diversamente, un'offerta preesistente esclusa dall'istantanea potrebbe essere adottata (stessa mitigazione: nessuna cancellazione) o una nuova non comparire (UNKNOWN, sicuro). Dal giro 1 della #106 (c7953175461): non è verificato nemmeno se la lista delle liquidate divida un'offerta in più voci; RC-C03 le somma solo se coerenti. Una lista di 50 righe può nascondere altre voci: in quel caso un ordine non è chiuso a zero, ma un risultato può riguardare solo le voci visibili.
- **Impatto funzionale:** Adozione o mancata adozione dipendente da ipotesi non verificate
- **Impatto finanziario potenziale:** Limitato
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con lettura reale autorizzata (scheda condizionata RC-P04); nessun accesso reale autorizzato
- **Dipendenze:** RC-P04
- **Issue:** #64
- **Scheda:** RC-P04
- **PR prevista:** PR di RC-P04
- **Test richiesti:** T-P04-01, T-P04-02
- **Criteri di accettazione:** Forma, paginazione e filtri della lista osservati sul servizio reale, o istantanea adattata con evidenza
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente (RC-P04)
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H05-D

- **Titolo:** 96EX: istantanea pre-invio con HTTP 401/403 non ferma l'invio
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H05 (#24); codice di Ex96Provider/Ex96Session su main 83aa5cd; nessuna documentazione pubblica dell'API interna 96EX (famiglia browser autenticato, AGENTS.md §3.2; termini da verificare, RC-H05 §36)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/24
- **Commit di riferimento:** 83aa5cd
- **Provider o componente:** Ex96Provider.placeBet (snapshotOffers)
- **Descrizione tecnica:** Se la GET dell'istantanea risponde 401/403 la sessione è probabilmente scaduta, ma RC-H05 invia comunque la POST (l'istantanea è solo marcata incompleta) e un esito incerto resta UNKNOWN senza lookup. Fermare prima come NOT_SENT SESSION_UNAVAILABLE ridurrebbe gli UNKNOWN; serve evidenza che 401/403 sulla lista implichi il rifiuto della POST. Analogo di FU-H02-A per Betional.
- **Impatto funzionale:** UNKNOWN evitabili con sessione scaduta
- **Impatto finanziario potenziale:** Nessuno (fail-closed)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H08 (sessione 96EX: 401/403 e sessione scaduta, T-H08-03)
- **Dipendenze:** RC-H05
- **Issue:** #45
- **Scheda:** RC-H08
- **PR prevista:** PR di RC-H08
- **Test richiesti:** T-H08-FU-01
- **Criteri di accettazione:** 401/403 sull'istantanea → NOT_SENT SESSION_UNAVAILABLE con 0 POST, solo con evidenza; altrimenti comportamento attuale
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H05-E

- **Titolo:** 96EX: helper legacy dell'esito incerto non più usati dal provider
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Preverifica della PR di RC-H05 (#24); codice di Ex96Provider/Ex96Session su main 83aa5cd; nessuna documentazione pubblica dell'API interna 96EX (famiglia browser autenticato, AGENTS.md §3.2; termini da verificare, RC-H05 §36)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/24
- **Commit di riferimento:** 83aa5cd
- **Provider o componente:** src/ex96/ex96OrderConfirm.ts (isPlaceEvaluateTimeout, matchPlaceTimeoutOffer, placeTimeoutLocalFromRequest), src/ex96/index.ts
- **Descrizione tecnica:** RC-H05 sostituisce il recupero basato sul testo dell'errore (isPlaceEvaluateTimeout) e sul confronto permissivo matchPlaceTimeoutOffer (lato predefinito, tolleranza 0,05 su quota e stake) con l'istantanea e il confronto rigoroso di ex96Uncertain. Gli helper restano esportati e coperti dai test esistenti, ma nessun percorso del provider li usa: un uso futuro reintrodurrebbe l'adozione permissiva.
- **Impatto funzionale:** Codice morto con semantica permissiva
- **Impatto finanziario potenziale:** Nessuno oggi (non usato)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H08 (completamento del contratto 96EX): rimozione o allineamento al confronto rigoroso
- **Dipendenze:** RC-H05
- **Issue:** #45
- **Scheda:** RC-H08
- **PR prevista:** PR di RC-H08
- **Test richiesti:** T-H08-FU-02
- **Criteri di accettazione:** Helper rimossi o allineati a matchesEx96Offer, con test; nessun uso permissivo
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-H05-F

- **Titolo:** 96EX: durata massima dell'istantanea e dei lookup dopo un esito incerto
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione indipendente giro 1 della PR #93, o-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/93#issuecomment-7921078262
- **Commit di riferimento:** da0e93c
- **Provider o componente:** Ex96Provider.placeBet / resolveUncertainPlacement, Ex96Session.requestJson (timeout predefinito 20 s)
- **Descrizione tecnica:** L'istantanea pre-invio e i 4 lookup usano requestJson con il timeout predefinito di 20 s: nel caso peggiore (GET bloccate) placeBet resta in attesa per circa 2 minuti tenendo il lock di esecuzione degli ordini prima di restituire UNKNOWN. Nessun rischio di doppio invio. Analogo di FU-H04-C per 4casters.
- **Impatto funzionale:** Esecuzione delle strategie bloccata più a lungo nel caso peggiore
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H08 (completamento del contratto 96EX: gestione delle risposte e dei tempi della sessione)
- **Dipendenze:** RC-H05
- **Issue:** #45
- **Scheda:** RC-H08
- **PR prevista:** PR di RC-H08
- **Test richiesti:** T-H08-FU-03
- **Criteri di accettazione:** Durata totale di istantanea e lookup limitata e documentata; superato il limite → UNKNOWN, 1 solo POST
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-R01-A

- **Titolo:** Magic Markets: ordine purgato upstream (tracked 404 dopo alcuni giorni) → UNKNOWN permanente
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** PR di RC-R01 (#88), limiti dichiarati in DT-009
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/88
- **Commit di riferimento:** c5cc4b1
- **Provider o componente:** MagicMarketsProvider.findOrdersByClientReference, OrderReconciliationService
- **Descrizione tecnica:** La documentazione ufficiale indica che GET /v2/orders/tracked/{uuid}/ è disponibile per «several days» dopo il piazzamento, finché l'ordine non è purgato upstream. Una riga UNKNOWN non riconciliata in quella finestra (app spenta, chiave assente, errori ripetuti) riceve poi 404 per sempre: 404 non prova l'assenza, quindi la riga resta UNKNOWN (fail-closed) e blocca il reinvio della stessa identità. Inoltre (revisione #94 giro 1, o-4) la riga viene interrogata ogni 15 s senza limite di età, sotto il lock di esecuzione: impatto trascurabile per poche righe (budget ufficiale 1200 richieste/minuto per conto), ma RC-R02 deve prevedere un limite o un backoff per le righe che rispondono sempre 404.
- **Impatto funzionale:** UNKNOWN Magic permanenti dopo la finestra di conservazione
- **Impatto finanziario potenziale:** Esposizione bloccata (nessun doppio invio)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-R02 (DT-019): dopo 15 minuti l'attesa tra i lookup senza esito cresce da 1 minuto a 1 ora; l'ordine purgato si legge con il suo numero (`GET /v2/orders/{id}/`) o si chiude con una dichiarazione motivata
- **Dipendenze:** RC-R01, RC-C01
- **Issue:** #89
- **Scheda:** RC-R02
- **PR prevista:** #104
- **Test richiesti:** T-R02-03
- **Criteri di accettazione:** Riga UNKNOWN Magic con tracked 404 risolta solo con evidenza read-only (lettura dell'ordine per id o storico) e conferma registrata; mai reinvio
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-R02; tests/execution/preSendException.test.ts (attesa), orderEvidence.test.ts (T-R02-03); controprova su main
- **Commit finale:** 66a3a47 (squash della PR #104)
- **Revisione indipendente:** Giro 4 APPROVED su `664ebd0` (#104, commento 7947241791)
- **Data di chiusura:** 22/12/2026

### FU-R01-B

- **Titolo:** Magic Markets: nessun identificativo di conto; una riga non porta la chiave con cui è stata inviata
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** PR di RC-R01 (#88), limiti dichiarati in DT-009
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/88
- **Commit di riferimento:** c5cc4b1
- **Provider o componente:** MagicMarketsProvider.accountKey, storage (bets)
- **Descrizione tecnica:** L'API ufficiale non espone un id di conto: tracked/{uuid} è limitato alla chiave in uso e l'accountKey di riconciliazione è un'etichetta fissa («magicmarkets:configured-api-key»), mai derivata dalla chiave. La tabella bets non registra il conto per riga. Se l'utente sostituisce la chiave con quella di un altro conto, gli ordini inviati con la chiave precedente rispondono 404 e restano UNKNOWN (fail-closed, nessuna attribuzione errata: un request_uuid casuale non è condiviso tra conti).
- **Impatto funzionale:** UNKNOWN non risolti dopo un cambio di chiave
- **Impatto finanziario potenziale:** Esposizione bloccata (nessun doppio invio)
- **Impatto sulla sicurezza:** Nessuno: nessun materiale della chiave è usato come identità
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-R02 (DT-019): ogni cambio della chiave Magic è registrato (`account_changes`) e gli ordini inviati prima sono segnalati nel pannello; nessuna attribuzione automatica. I cambi avvenuti prima di questa versione non sono noti
- **Dipendenze:** RC-C01
- **Issue:** #89
- **Scheda:** RC-R02
- **PR prevista:** #104
- **Test richiesti:** T-R02-03
- **Criteri di accettazione:** Una riga Magic UNKNOWN di un conto non più configurato è riconoscibile e risolvibile solo con evidenza e conferma; nessuna attribuzione automatica
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-R02; tests/execution/orderResolution.test.ts, tests/api/AppOrchestratorCredentials.test.ts (T-R02-03); controprova su main
- **Commit finale:** 66a3a47 (squash della PR #104)
- **Revisione indipendente:** Giro 4 APPROVED su `664ebd0` (#104, commento 7947241791)
- **Data di chiusura:** 22/12/2026

### FU-R01-C

- **Titolo:** Magic Markets: comportamento reale di tracked/{uuid} non verificato (forma, campi, finestra di conservazione)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** PR di RC-R01 (#88), limiti dichiarati in DT-009
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/88
- **Commit di riferimento:** c5cc4b1
- **Provider o componente:** MagicApi.getTrackedOrder, magicOrderRecovery
- **Descrizione tecnica:** La mappatura usa lo schema ufficiale (order_type, bet_type, sport, want_stake, event_info.event_id, bets[].event_id, status, close_reason): presenza effettiva dei campi, valori di order_type e status, finestra di conservazione e risposta per un ordine di un altro conto non sono verificati sul servizio reale. Un campo assente o diverso lascia la riga UNKNOWN (fail-closed). Tolleranze dell'attribuzione da confermare (revisione #94 giro 1, o-3): order_type assente è accettato benché lo schema lo dichiari obbligatorio; want_stake in forma non array (stringa o oggetto con amount) è accettato senza controllo della valuta. Restano richiesti il request_uuid univoco generato dall'app e l'uguaglianza dello stake entro 0,01.
- **Impatto funzionale:** Riconciliazione reale non certificata
- **Impatto finanziario potenziale:** Nessuno (fail-closed)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con lettura reale autorizzata (RC-P06, condizionata a G-04: ToS 27.1/5.7); nessun accesso a conti reali autorizzato
- **Dipendenze:** RC-P06, G-04
- **Issue:** #66
- **Scheda:** RC-P06
- **PR prevista:** PR di RC-P06
- **Test richiesti:** T-P06-01…04
- **Criteri di accettazione:** Schema di tracked/{uuid} confermato in sola lettura o codice adattato; finestra di conservazione documentata; tolleranze su order_type assente e want_stake non array confermate o rimosse
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione del proprietario per la lettura reale (G-04)
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-R01-D

- **Titolo:** Magic Markets: ordine partial_void con parte abbinata classificato VOIDED dal refresh (esposizione abbinata persa)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione indipendente della PR #94 (RC-R01), giro 1, o-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/94#issuecomment-7922299891
- **Commit di riferimento:** d5d717e
- **Provider o componente:** magicOrderStatus.classifyMagicOrder, SettlementService.refreshMagicOrders, magicOrderRecovery.magicRecoveryStatus
- **Descrizione tecnica:** classifyMagicOrder classifica un ordine partial_void con riempimento come VOIDED, e refreshMagicOrders (ogni 10 s in REAL) lo applica anche alle righe ACCEPTED recuperate da RC-R01: la parte abbinata esce dall'esposizione prima della liquidazione. Il recupero di RC-R01 restituisce ACCEPTED, ma lo stato finale segue classifyMagicOrder al refresh successivo; anche il percorso di piazzamento (RC-H03) persiste VOIDED. Difetto preesistente, non introdotto da RC-R01; corretto nel perimetro delle quantità abbinate.
- **Impatto funzionale:** Stato VOIDED per un ordine parzialmente abbinato
- **Impatto finanziario potenziale:** Esposizione reale sottostimata per la parte abbinata di un partial_void (solo REAL; oggi LIVE OFF)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** ALTA
- **Priorità:** P1
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C02 (DT-020): `partial_void` con parte abbinata è ACCEPTED in piazzamento, recupero e refresh; senza parte leggibile è UNKNOWN al piazzamento e il refresh lascia la riga com'è
- **Dipendenze:** RC-C01, RC-R01
- **Issue:** #15
- **Scheda:** RC-C02
- **PR prevista:** #105
- **Test richiesti:** T-C02-FU-02
- **Criteri di accettazione:** Un ordine Magic partial_void con parte abbinata mantiene l'esposizione abbinata fino alla liquidazione, in piazzamento, recupero (RC-R01) e refresh; classificazione coerente tra classifyMagicOrder e magicRecoveryStatus
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C02; tests/execution/matchedQuantities.test.ts (T-C02-FU-02), tests/magicmarkets; controprova su main
- **Commit finale:** aecae35 (squash della PR #105)
- **Revisione indipendente:** Giro 4 APPROVED su `466fc7e` (#105, commento 7950657528)
- **Data di chiusura:** 22/12/2026

### FU-N03-A

- **Titolo:** Lock di avvio: PID riassegnato o EPERM/EACCES/EBUSY permanente → attesa fino a 120 s, poi initialized false
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Revisione #80, o-2; rapporto §10 della #80
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/80#issuecomment-7891401488
- **Commit di riferimento:** 221d3d3
- **Provider o componente:** src/storage/index.ts (openbot.db.order.lock)
- **Descrizione tecnica:** Fail-closed, nessuna perdita di dati; avvio ritardato o fallito su Windows in condizioni anomale. Un'unica osservazione (13-conteggio la divideva in due voci).
- **Impatto funzionale:** Avvio ritardato/fallito
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato in RC-N02 (avvio, autostart e aggiornamento senza perdita su Linux/Windows) per la diagnosi e il messaggio all'utente; RC-M01 riceve l'evento di avvio fallito per la notifica. Un cambio del contratto del lock richiede decisione tecnica registrata e, se incompatibile, il proprietario (§13.7)
- **Dipendenze:** RC-N01
- **Issue:** #57, #55
- **Scheda:** RC-N02 (principale), RC-M01
- **PR prevista:** PR di RC-N02
- **Test richiesti:** T-N02-FU-02
- **Criteri di accettazione:** Lock stale con PID riassegnato e EPERM permanente simulato → diagnosi chiara e tempo di avvio documentato; nessuna perdita di dati
- **Certificazione richiesta:** Livello 1 + CI Windows
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-N03-B

- **Titolo:** Commento e2e impreciso e processi figli non terminati al timeout
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Revisione #80, o-3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/80#issuecomment-7891401488
- **Commit di riferimento:** 221d3d3
- **Provider o componente:** tests/execution/OrderExecutionReconciliation.e2e.test.ts
- **Descrizione tecnica:** Il commento dice «bounded by this test timeout»; i figli sono limitati dal timeout del test figlio.
- **Impatto funzionale:** Nessuno (solo test)
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato in RC-O01 (end-to-end SIM), che riscrive la suite e2e
- **Dipendenze:** —
- **Issue:** #59
- **Scheda:** RC-O01
- **PR prevista:** PR di RC-O01
- **Test richiesti:** T-O01-FU-01
- **Criteri di accettazione:** afterEach termina i figli; commento corretto
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-N03-C

- **Titolo:** Il test «fresh install» del lock non è una controprova
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Revisione #80, o-4
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/80#issuecomment-7891401488
- **Commit di riferimento:** 221d3d3
- **Provider o componente:** tests StorageInitializeLock
- **Descrizione tecnica:** Il test passa anche sul codice precedente.
- **Impatto funzionale:** Copertura insufficiente
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato in RC-N02 (aggiornamento e installazione senza perdita)
- **Dipendenze:** RC-N01
- **Issue:** #57
- **Scheda:** RC-N02
- **PR prevista:** PR di RC-N02
- **Test richiesti:** T-N02-FU-01
- **Criteri di accettazione:** Test che fallisce senza l'ordine mkdir → lock
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-N03-D

- **Titolo:** Durate di coda del lock sotto carico non riportate nel corpo della PR
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Revisione #80, o-5
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/80#issuecomment-7891401488
- **Commit di riferimento:** 221d3d3
- **Provider o componente:** Documentazione della PR #80
- **Descrizione tecnica:** Completezza del corpo della PR.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** RESOLVED
- **Motivazione dello stato:** Dati riportati nell'errata del 21/12/2026 sulla #80 (c7911931059): il rapporto §10 originale non li conteneva (rilievo o-4 della revisione della PR straordinaria)
- **Dipendenze:** —
- **Issue:** #16
- **Scheda:** RC-N03
- **PR prevista:** #80
- **Test richiesti:** —
- **Criteri di accettazione:** Dato riportato
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** Errata sulla #80 con i dati del job inject (run 50652606268, job 156297328895): https://github.com/zarbopiero963-droid/Openbot_/issues/80#issuecomment-7911931059. Il rapporto §10 originale (c7895914281) non li riportava
- **Commit finale:** 221d3d3 (codice); dati annotati il 21/12/2026
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/80#issuecomment-7891401488
- **Data di chiusura:** 21/12/2026

### FU-B01-A

- **Titolo:** Login utente accodato a un auto-relogin in corso → fail-closed
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Revisione #77, o-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/77#issuecomment-7890031537
- **Commit di riferimento:** c236bc8
- **Provider o componente:** Betfair BetfairLoginService
- **Descrizione tecnica:** L'utente deve ripetere il login.
- **Impatto funzionale:** UX
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da RC-B05 e verificato dalla revisione indipendente prima del merge
- **Dipendenze:** RC-B01
- **Issue:** #29
- **Scheda:** RC-B05
- **PR prevista:** #100
- **Test richiesti:** T-B05-FU-01
- **Criteri di accettazione:** Login utente durante auto-relogin gestito senza ripetizione o con messaggio chiaro
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** `tests/browser/betfairLoginDuringAutoRelogin.test.ts` (T-B05-FU-01): il login dell'utente attende quello automatico, ne riceve l'esito o un messaggio che invita a riprovare; nessun secondo login parte da solo; DT-015
- **Commit finale:** `790080e` (PR #100)
- **Revisione indipendente:** Giro 4 APPROVED su `dbd1ac2` (c7936413293)
- **Data di chiusura:** 22/12/2026

### FU-B01-B

- **Titolo:** Epoca di beginUserLogin non azzerata (latente)
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Revisione #77, o-2
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/77#issuecomment-7890031537
- **Commit di riferimento:** c236bc8
- **Provider o componente:** BrowserManager, BetfairBrowser.loginWithBrowser
- **Descrizione tecnica:** Oggi irraggiungibile; se diventasse raggiungibile, un login non-utente potrebbe togliere il blocco geolocalizzazione.
- **Impatto funzionale:** Nessuno oggi
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Latente (D-GEO-1)
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da RC-B05 e verificato dalla revisione indipendente prima del merge
- **Dipendenze:** RC-B01
- **Issue:** #29
- **Scheda:** RC-B05
- **PR prevista:** #100
- **Test richiesti:** T-B05-FU-02
- **Criteri di accettazione:** Login utente fallito + login non-utente → blocco mantenuto
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** `tests/browser/betfairLoginDuringAutoRelogin.test.ts` (T-B05-FU-02): `endUserLogin` azzera l'epoca anche se il login fallisce o solleva un errore; DT-015
- **Commit finale:** `790080e` (PR #100)
- **Revisione indipendente:** Giro 4 APPROVED su `dbd1ac2` (c7936413293)
- **Data di chiusura:** 22/12/2026

### FU-B01-C

- **Titolo:** Auto-relogin partito prima del blocco termina senza togliere il blocco
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Revisione #77, o-3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/77#issuecomment-7890031537
- **Commit di riferimento:** c236bc8
- **Provider o componente:** Betfair
- **Descrizione tecnica:** Osservazione coerente con l'invariante.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** NOT_APPLICABLE
- **Motivazione dello stato:** Il revisore descrive un comportamento corretto, nessuna azione richiesta (c7890031537 o-3)
- **Dipendenze:** —
- **Issue:** #18
- **Scheda:** RC-B01
- **PR prevista:** #77
- **Test richiesti:** —
- **Criteri di accettazione:** —
- **Certificazione richiesta:** —
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** 21/12/2026

### FU-B01-D

- **Titolo:** Chrome esterno: rimuovere --disable-blink-features=AutomationControlled e l'esclusione di --enable-automation
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Issue #78
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/78
- **Commit di riferimento:** 85de300
- **Provider o componente:** src/browser/externalChrome.ts
- **Descrizione tecnica:** Impostazioni che nascondono l'automazione (AGENTS.md §3.2).
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Conformità
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da RC-B05 e verificato dalla revisione indipendente prima del merge
- **Dipendenze:** RC-B01
- **Issue:** #78, #29
- **Scheda:** RC-B05
- **PR prevista:** #100
- **Test richiesti:** T-B05-*
- **Criteri di accettazione:** Argomenti di avvio senza flag che nascondono l'automazione, con controprova
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** `tests/browser/houseChrome.test.ts` (argomenti effettivi delle tre case, controprova sul bundle di `c34acad`; rifiuto della casa, corretto dopo la revisione 1 della #100, B-1…B-4) e `scripts/certification/rc-b05-electron.cjs` sull'app pacchettizzata; rimosso anche lo switch dell'app; DT-015
- **Commit finale:** `790080e` (PR #100)
- **Revisione indipendente:** Giro 4 APPROVED su `dbd1ac2` (c7936413293)
- **Data di chiusura:** 22/12/2026

### FU-NP06-A

- **Titolo:** Validatore Combo per le gambe corsa
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Revisione #82 giro 3, o-7
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/82#issuecomment-7896220627
- **Commit di riferimento:** b99b417
- **Provider o componente:** Next Play Combo
- **Descrizione tecnica:** Le gambe corsa non hanno side né partita: regola da verificare.
- **Impatto funzionale:** Validazione Combo
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Scheda RC-NP06
- **Dipendenze:** RC-NP04
- **Issue:** #81
- **Scheda:** RC-NP06
- **PR prevista:** PR di RC-NP06
- **Test richiesti:** T-NP06-*
- **Criteri di accettazione:** Gambe corsa validate
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-UI-A

- **Titolo:** Testo Golazo in HousePicker «Usuário e senha» → «API Key» (I-17)
- **Data di individuazione:** 20/12/2026
- **Fonte originale:** Registro I, I-17
- **URL:** docs/reconciliation/04-registri-A-I.md
- **Commit di riferimento:** —
- **Provider o componente:** UI HousePicker
- **Descrizione tecnica:** Cosmetico, coerente con I-01.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Scheda RC-Q01
- **Dipendenze:** RC-O01
- **Issue:** #71
- **Scheda:** RC-Q01
- **PR prevista:** PR di RC-Q01
- **Test richiesti:** T-Q01-*
- **Criteri di accettazione:** Testo corretto
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-CI-NSIS

- **Titolo:** Crash dell'installer NSIS 0.1.0 (0xC0000005) in windows-install-smoke
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** 13-conteggio; log dei job; rapporti §10 #85
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/4#issuecomment-7905251449
- **Commit di riferimento:** 179de76
- **Provider o componente:** CI Windows (passo «Install 0.1.0 and upgrade to 0.1.1»)
- **Descrizione tecnica:** 5 occorrenze su 161 run «Windows packages»: 49512431077, 49514776216, 49562850662 (15/12), 50746825986 tentativo 1, 50751818084 tentativo 1 (21/12). Avviene prima dell'esecuzione del codice OpenBot.
- **Impatto funzionale:** Gate Windows non deterministico
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Causa individuata con dump WER (DT-010): template multiUser.nsh di electron-builder < 26.12.0 legge 16 KiB dalla stringa di SHGetKnownFolderPath; packaging Windows su electron-builder 26.12.1. Verificato dalla revisione indipendente della #95 (giro 2 APPROVED su 1c83244, squash 76d9dc0)
- **Dipendenze:** —
- **Issue:** #90
- **Scheda:** RC-R03
- **PR prevista:** #95
- **Test richiesti:** T-R03-01…05
- **Criteri di accettazione:** Sezione 34 di RC-R03
- **Certificazione richiesta:** CI Windows
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** Run diagnostici 50876426736 (26.0.12: 4/300 crash, System.dll+0x1581) e 50882230016 (26.12.1: 0/500 installazioni, 0/500 upgrade, 0/500 disinstallazioni); tests/ci/windowsPackaging.test.ts (T-R03-03, T-R03-04, versione); T-R03-05: run 50906183516 (26.12.1), dati utente intatti 1000/1000 e 0/500 anomalie; cumulativo 0/1000 installazioni da zero; T-R03-03: run Windows 50915070031 (CI della PR), 50915086404 e 50915099729 (workflow_dispatch) su 1c83244, tutti success al primo tentativo; post-merge 50917569038 success
- **Commit finale:** 76d9dc0
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/95#issuecomment-7929095792
- **Data di chiusura:** 21/12/2026

### FU-R03-A

- **Titolo:** Versioni di electron-builder diverse tra packaging Linux (26.0.12) e Windows (26.12.1)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** PR di RC-R03 (#90), DT-010
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/90
- **Commit di riferimento:** 179de76
- **Provider o componente:** package.json (package:linux, package:windows), packaging deb/AppImage
- **Descrizione tecnica:** RC-R03 aggiorna solo il packaging Windows a electron-builder 26.12.1 per la correzione del template NSIS; il packaging Linux resta su 26.0.12 per non cambiare un artefatto certificato su Agent37 senza necessità. Due versioni della stessa toolchain aumentano il costo di manutenzione.
- **Impatto funzionale:** Nessuno immediato
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N02 (aggiornamento senza perdita di configurazioni, packaging AppImage), che verifica comunque deb e AppImage su Linux e Agent37
- **Dipendenze:** RC-N01
- **Issue:** #57
- **Scheda:** RC-N02
- **PR prevista:** PR di RC-N02
- **Test richiesti:** T-N02-FU-03
- **Criteri di accettazione:** Una sola versione fissata di electron-builder per Linux e Windows, oppure motivazione registrata; deb e AppImage verificati in CI e su Agent37 con la versione scelta
- **Certificazione richiesta:** CI Linux e Windows, Agent37
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-R03-B

- **Titolo:** npx electron-builder senza lockfile: dipendenze transitive risolte a ogni build
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** PR #95 (RC-R03), run workflow_dispatch 50912600690 e 50912614312
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/95
- **Commit di riferimento:** 1e37439
- **Provider o componente:** package.json (package:linux, package:windows), CI di packaging
- **Descrizione tecnica:** I comandi di packaging usano npx --yes electron-builder@X: la versione di electron-builder è fissata, ma le sue dipendenze transitive no e vengono risolte all'ultima versione pubblicata a ogni build. Il 21/12/2026 due run sono falliti con 404 sul tarball di ip-address@10.7.8, pubblicato pochi minuti prima e non ancora propagato. Oltre all'instabilità, un pacchetto transitivo appena pubblicato (anche malevolo) entrerebbe subito negli artefatti di rilascio.
- **Impatto funzionale:** Fallimenti transitori del packaging
- **Impatto finanziario potenziale:** Nessuno diretto
- **Impatto sulla sicurezza:** Rischio di filiera sugli artefatti di installazione (nessuna credenziale coinvolta)
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N02 insieme a FU-R03-A: electron-builder come dipendenza di sviluppo bloccata in package-lock.json (npm ci) invece di npx, per Linux e Windows
- **Dipendenze:** RC-N01
- **Issue:** #57
- **Scheda:** RC-N02
- **PR prevista:** PR di RC-N02
- **Test richiesti:** T-N02-FU-04
- **Criteri di accettazione:** Il packaging usa electron-builder e le sue dipendenze dal lockfile (npm ci), senza risoluzioni a runtime; un test statico rifiuta npx con risoluzione delle dipendenze nei comandi di packaging
- **Certificazione richiesta:** CI Linux e Windows, Agent37
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B02-A

- **Titolo:** Notifica Telegram dell'attivazione del kill switch
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** PR di RC-B02 (#25), DT-011
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/25
- **Commit di riferimento:** 76d9dc0
- **Provider o componente:** src/execution/killSwitch.ts, src/telegram
- **Descrizione tecnica:** L'attivazione (manuale, automatica o da un altro processo) ferma il bot ed è mostrata nella UI, nei log e nello stato persistito, ma non viene notificata fuori dall'applicazione: in uso non presidiato l'operatore può accorgersene tardi e gli ordini aperti restano sulla casa.
- **Impatto funzionale:** Arresto non notificato fuori dall'app
- **Impatto finanziario potenziale:** Indiretto: ordini aperti non seguiti dall'operatore
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-M01, che introduce la supervisione e le notifiche degli eventi operativi
- **Dipendenze:** —
- **Issue:** #55
- **Scheda:** RC-M01
- **PR prevista:** PR di RC-M01
- **Test richiesti:** T-M01-FU-01
- **Criteri di accettazione:** Una notifica per attivazione, con il motivo e senza segreti; un errore di Telegram non ritarda né impedisce il blocco
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B02-B

- **Titolo:** Sessione 4casters/Golazo legacy scaduta: il 401 al place o al cancel attiva il kill switch
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** PR di RC-B02 (#25), DT-011
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/25
- **Commit di riferimento:** 76d9dc0
- **Provider o componente:** src/fourcasters/FourcastersApi.ts (login utente e password)
- **Descrizione tecnica:** Con il login legacy il token può scadere tra due operazioni. La POST place è inviata una sola volta (RC-H04), quindi un 401 per token scaduto attiva il kill switch (AUTH_INVALID) e richiede lo sblocco manuale. È fail closed ma riduce la disponibilità. Con la API Key il problema non esiste.
- **Impatto funzionale:** Arresto del bot per sessione scaduta
- **Impatto finanziario potenziale:** Nessuno (nessun ordine inviato in più)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H12 (uso singolo di 4casters e autenticazione), dopo la verifica della durata documentata del token
- **Dipendenze:** RC-H04
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-06
- **Criteri di accettazione:** Sessione rinnovata prima dell'invio, 1 solo POST; attivazione solo se il rifiuto riguarda un token appena rinnovato
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B04-A

- **Titolo:** Esposizione REAL: prezzo limite, prezzo inviato e residuo non conservati
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-B04 (#27), DT-013
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/27
- **Commit di riferimento:** 2466d98
- **Provider o componente:** src/storage/index.ts (tabella bets), src/execution/ExecutionEngine.ts
- **Descrizione tecnica:** Le righe REAL hanno una sola quantità e una sola quota. Per un LAY abbinato in parte a una quota migliore il residuo aperto conta alla quota abbinata; per un ordine take_only con esito incerto conta la quota del segnale, non quella inviata. La riconciliazione aggiorna quota e quantità solo in SIM, quindi il valore resta errato fino alla liquidazione (O-1 della revisione #98 giro 1). L'esposizione usata dai limiti può quindi essere inferiore a quella reale. L'ordine stesso non supera mai il limite: l'adapter controlla il prezzo inviato.
- **Impatto funzionale:** Limiti di esposizione meno precisi in questi due casi
- **Impatto finanziario potenziale:** Esposizione LAY sottostimata fino alla liquidazione
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P1 — integrità dell'esposizione, prerequisito del REAL
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C02 (DT-020): il prezzo inviato è salvato prima dell'invio; abbinato alla sua quota, residuo e ordini incerti al prezzo inviato, anche dopo riavvio e riconciliazione
- **Dipendenze:** RC-C01
- **Issue:** #15
- **Scheda:** RC-C02
- **PR prevista:** #105
- **Test richiesti:** T-C02-FU-03
- **Criteri di accettazione:** Esposizione = abbinato alla quota abbinata + residuo alla quota limite; righe incerte al prezzo inviato, anche dopo il riavvio e dopo la riconciliazione
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C02; tests/execution/matchedQuantities.test.ts (T-C02-FU-03), harness `rc-c02-inprocess.cjs` 22/22; controprova su main
- **Commit finale:** aecae35 (squash della PR #105)
- **Revisione indipendente:** Giro 4 APPROVED su `466fc7e` (#105, commento 7950657528)
- **Data di chiusura:** 22/12/2026

### FU-B04-B

- **Titolo:** Limiti operativi non modificabili dalla UI
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-B04 (#27), DT-013
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/27
- **Commit di riferimento:** 2466d98
- **Provider o componente:** src/ui/pages/SettingsPage.tsx
- **Descrizione tecnica:** I sei limiti sono mostrati in sola lettura: per cambiarli occorre modificare le impostazioni salvate. La UI deve permetterne la modifica con validazione.
- **Impatto funzionale:** L'utente resta ai valori predefiniti
- **Impatto finanziario potenziale:** Nessuno diretto (valori predefiniti attivi)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-Q01 (interfaccia)
- **Dipendenze:** RC-B04
- **Issue:** #71
- **Scheda:** RC-Q01
- **PR prevista:** PR di RC-Q01
- **Test richiesti:** T-Q01-FU-01
- **Criteri di accettazione:** Modifica validata nel processo principale e applicata al primo ordine successivo
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B04-C

- **Titolo:** Limiti aggregati per casa e non per conto
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-B04 (#27), DT-013
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/27
- **Commit di riferimento:** 2466d98
- **Provider o componente:** src/storage/index.ts (tabella bets senza colonna conto)
- **Descrizione tecnica:** La tabella bets non registra il conto. Esposizione e risultato del giorno sono sommati per casa e modalità: con più conti della stessa casa i limiti di esposizione sono più severi, ma l'utile di un conto può coprire la perdita di un altro nel limite di perdita giornaliera.
- **Impatto funzionale:** Limiti non distinti per conto
- **Impatto finanziario potenziale:** Perdita giornaliera di un conto oltre il limite, coperta dall'utile di un altro
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-I02 (posizioni e riconciliazione), che introduce l'esposizione per conto
- **Dipendenze:** RC-B04
- **Issue:** #53
- **Scheda:** RC-I02
- **PR prevista:** PR di RC-I02
- **Test richiesti:** T-I02-FU-01
- **Criteri di accettazione:** Esposizione e perdita del giorno calcolate per conto; nessuna compensazione tra conti
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B04-D

- **Titolo:** Betfair: ordine LAPSED o CANCELLED con parte abbinata fuori dall'esposizione
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della PR #98 giro 1, O-2 (commento 7933083703)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/98#issuecomment-7933083703
- **Commit di riferimento:** 2466d98
- **Provider o componente:** src/execution/SettlementService.ts (mapOrderSnapshotToStatus), src/betfair/responseParser.ts (classifyBetfairOrder)
- **Descrizione tecnica:** Un ordine Betfair chiuso come LAPSED o CANCELLED dopo un abbinamento parziale ha matchedStake maggiore di zero, ma mapOrderSnapshotToStatus ignora la quantità: la riga diventa LAPSED o CANCELLED, con risultato 0, e la parte abbinata esce dall'esposizione e dalla perdita del giorno. 96EX gestisce già il caso (mapOfferState). Comportamento preesistente.
- **Impatto funzionale:** Scommessa abbinata registrata come chiusa senza esito
- **Impatto finanziario potenziale:** Esposizione e perdita del giorno sottostimate per la parte abbinata
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P1 — integrità dell'esposizione, prerequisito del REAL
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C02 (DT-020): un ordine Betfair LAPSED o CANCELLED con parte abbinata resta ACCEPTED fino alla liquidazione
- **Dipendenze:** RC-C01
- **Issue:** #15
- **Scheda:** RC-C02
- **PR prevista:** #105
- **Test richiesti:** T-C02-FU-04
- **Criteri di accettazione:** La parte abbinata resta ACCEPTED con la quantità e la quota abbinate fino alla liquidazione; LAPSED o CANCELLED solo con abbinato zero
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C02; tests/execution/matchedQuantities.test.ts (T-C02-FU-04), harness `rc-c02-inprocess.cjs` 22/22; controprova su main
- **Commit finale:** aecae35 (squash della PR #105)
- **Revisione indipendente:** Giro 4 APPROVED su `466fc7e` (#105, commento 7950657528)
- **Data di chiusura:** 22/12/2026

### FU-A01-A

- **Titolo:** Avvio senza rete: l'auto-avvio del bot non viene ripetuto
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-A01 (#28), DT-014
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/28
- **Commit di riferimento:** 64207d7
- **Provider o componente:** src/api/AppOrchestrator.ts (selectBookmaker), src/auth/AuthManager.ts (restoreSession)
- **Descrizione tecnica:** La sospensione vale solo per una sessione già autorizzata. Se la prima verifica dopo l'avvio fallisce per un errore transitorio la sessione resta non autorizzata: la verifica periodica la recupera, ma l'auto-avvio del bot, tentato una sola volta, non viene ripetuto. Comportamento preesistente.
- **Impatto funzionale:** Dopo un riavvio del computer senza rete il bot in SIM resta fermo fino all'intervento dell'utente
- **Impatto finanziario potenziale:** Nessuno (nessun ordine)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-M01 (supervisione H24 e bootstrap asincrono)
- **Dipendenze:** RC-A01
- **Issue:** #55
- **Scheda:** RC-M01
- **PR prevista:** PR di RC-M01
- **Test richiesti:** T-M01-FU-02
- **Criteri di accettazione:** Dopo il ritorno della rete il bot con auto-avvio parte una sola volta, solo in SIM; mai in REAL
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B05-A

- **Titolo:** Chrome che segnala l'automazione non propone di salvare la password
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR #100 (RC-B05, #29), DT-015
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/29
- **Commit di riferimento:** c34acad
- **Provider o componente:** src/browser/externalChrome.ts, src/betional/BetionalSession.ts, src/ex96/Ex96Session.ts
- **Descrizione tecnica:** Con `--enable-automation`, predefinito e ripristinato dalla #78, Chrome non mostra la richiesta di salvataggio della password. Il login automatico legge i campi compilati da Chrome: restano usabili le password già salvate nel profilo e quelle digitate al momento, ma i messaggi «salve a senha no Chrome» indicano un passo non più proposto dalla pagina. Comportamento di Chrome dedotto dal suo codice pubblico, non provato con una pagina reale.
- **Impatto funzionale:** Un nuovo utente deve digitare le credenziali a ogni login o aggiungerle dalla pagina password di Chrome
- **Impatto finanziario potenziale:** Nessuno (nessun ordine senza sessione)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N01
- **Dipendenze:** RC-B05
- **Issue:** #56
- **Scheda:** RC-N01
- **PR prevista:** PR di RC-N01
- **Test richiesti:** T-N01-FU-01
- **Criteri di accettazione:** Percorso di salvataggio provato con Chrome reale su una pagina locale; messaggi allineati
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Decisione del proprietario del 20/12/2026 (#78): non reintrodurre opzioni che nascondono l'automazione
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B05-B

- **Titolo:** User agent fisso «Chrome/120 su Windows» nelle pagine Betfair
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR #100 (RC-B05, #29), DT-015
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/29
- **Commit di riferimento:** c34acad
- **Provider o componente:** src/browser/externalChrome.ts, src/betfair/betfairSite.ts
- **Descrizione tecnica:** Il Chrome esterno di Betfair dichiara una versione e un sistema fissi, diversi da quelli reali. Comportamento preesistente, serviva a ottenere il sito desktop. Non nasconde l'automazione, che la pagina legge da `navigator.webdriver`, ma dà un'identità non corretta.
- **Impatto funzionale:** Possibili incoerenze del sito con versioni recenti di Chrome
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Basso: identità del browser non corretta
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N01
- **Dipendenze:** RC-B05
- **Issue:** #56
- **Scheda:** RC-N01
- **PR prevista:** PR di RC-N01
- **Test richiesti:** T-N01-FU-02
- **Criteri di accettazione:** User agent predefinito del browser installato, o motivazione registrata
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B05-C

- **Titolo:** Fuse Electron non configurati: il pacchetto accetta --inspect, NODE_OPTIONS e ELECTRON_RUN_AS_NODE
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR #100 (RC-B05, #29), DT-015
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/29
- **Commit di riferimento:** c34acad
- **Provider o componente:** package.json (electron-builder), pacchetti Linux e Windows
- **Descrizione tecnica:** Chi può già avviare programmi come l'utente può aprire il debugger del processo principale o usare il binario come Node. DevTools e menu non bastano a impedirlo. Le certificazioni sull'artefatto usano oggi proprio questi due accessi: la chiusura richiede un metodo di prova alternativo.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Indiretto: un programma locale ostile può controllare l'app
- **Impatto sulla sicurezza:** Medio, solo con accesso locale all'account dell'utente
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N02
- **Dipendenze:** RC-B05
- **Issue:** #57
- **Scheda:** RC-N02
- **PR prevista:** PR di RC-N02
- **Test richiesti:** T-N02-FU-05
- **Criteri di accettazione:** Fuse chiusi nei pacchetti, con certificazione dell'artefatto ancora possibile
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B05-D

- **Titolo:** Motivo del login non confermato attribuito a una richiesta non collegata
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della PR #100, giro 2, o-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/100#issuecomment-7936335342
- **Commit di riferimento:** 2bfcbcc
- **Provider o componente:** src/browser/chromeLaunch.ts (watchProviderAccess, assertLoginNotRefused)
- **Descrizione tecnica:** Se il login non è confermato e, dopo l'invio delle credenziali, la casa ha rifiutato (403, 429, 451) una richiesta non GET non collegata, per esempio telemetria, il motivo mostrato è il rifiuto della casa e non l'errore reale. Gli indirizzi di login reali non sono verificabili a livello 1.
- **Impatto funzionale:** Messaggio impreciso; i login automatici si fermano fino a un'azione dell'utente
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno (effetto prudente)
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N01; osservazione non bloccante secondo il revisore
- **Dipendenze:** RC-B05
- **Issue:** #56
- **Scheda:** RC-N01
- **PR prevista:** PR di RC-N01
- **Test richiesti:** T-N01-FU-03
- **Criteri di accettazione:** Il rifiuto è attribuito solo alla richiesta delle credenziali, o motivazione registrata
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B05-E

- **Titolo:** Betfair: richieste da una pagina rifiutata se lo stato è ancora connected
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della PR #100, giro 2, o-2
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/100#issuecomment-7936335342
- **Commit di riferimento:** 2bfcbcc
- **Provider o componente:** src/browser/externalChrome.ts (fetchJson)
- **Descrizione tecnica:** Per Betfair il blocco agisce sullo stato della sessione. Se è l'utente a portare Chrome su una pagina rifiutata mentre lo stato è ancora `connected`, letture e ordini possono partire da quella pagina, come prima di RC-B05. Betional e 96EX controllano invece ogni richiesta.
- **Impatto funzionale:** Richieste destinate a fallire
- **Impatto finanziario potenziale:** Basso: gli esiti incerti sono gestiti da RC-H01, senza secondo invio
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N01; osservazione non bloccante secondo il revisore
- **Dipendenze:** RC-B05
- **Issue:** #56
- **Scheda:** RC-N01
- **PR prevista:** PR di RC-N01
- **Test richiesti:** T-N01-FU-04
- **Criteri di accettazione:** Nessuna richiesta parte da una pagina rifiutata; l'ordine non partito è NOT_SENT
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B06-A

- **Titolo:** Token negli indirizzi CSV delle dicas salvati in chiaro nel database
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-B06 (#30), DT-016
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/30
- **Commit di riferimento:** 790080e
- **Provider o componente:** src/tips, impostazioni nel database
- **Descrizione tecnica:** L'indirizzo di una fonte di dicas può contenere un token. È già nascosto nei log, ma resta scritto per intero nelle impostazioni nel database locale e quindi nei suoi backup.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno diretto
- **Impatto sulla sicurezza:** Medio: chi copia il database o un backup ottiene il token della fonte
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C04 (DT-022): nel database resta la forma senza token; l'indirizzo intero è cifrato dal sistema, in memoria o fornito all'avvio. Le copie fatte prima dell'aggiornamento non cambiano: FU-C04-A. Un token nel percorso senza una forma riconoscibile resta scritto: FU-C04-B
- **Dipendenze:** RC-B06
- **Issue:** #33
- **Scheda:** RC-C04
- **PR prevista:** #107
- **Test richiesti:** T-C04-FU-01
- **Criteri di accettazione:** Nessun token in chiaro nel database e nei backup; fonti esistenti ancora utilizzabili
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C04; tests/storage/oldSecrets.test.ts (T-C04-FU-01), harness `rc-c04-inprocess.cjs` 19/19
- **Commit finale:** 9d4a318 (squash della PR #107)
- **Revisione indipendente:** Giro 3 APPROVED su `d225d7f` (#107, commento 7958267521)
- **Data di chiusura:** 22/12/2026

### FU-B06-B

- **Titolo:** Cookie delle sessioni di Chrome su Linux senza portachiavi
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-B06 (#30), DT-016
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/30
- **Commit di riferimento:** 790080e
- **Provider o componente:** src/browser/chromeLaunch.ts, profili Chrome delle case
- **Descrizione tecnica:** Senza portachiavi anche Chrome protegge i cookie dei propri profili con una password pubblica. OpenBot non legge né copia quei cookie, ma i profili delle case restano nella cartella dell'utente.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Indiretto: chi copia il profilo può riusare una sessione della casa
- **Impatto sulla sicurezza:** Medio, solo con accesso ai file dell'utente
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N01
- **Dipendenze:** RC-B06
- **Issue:** #56
- **Scheda:** RC-N01
- **PR prevista:** PR di RC-N01
- **Test richiesti:** T-N01-FU-05
- **Criteri di accettazione:** Permessi dei profili limitati al loro utente e avviso su Linux senza portachiavi
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B06-C

- **Titolo:** Token Futodds nell'intestazione: verifica con il servizio reale
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-B06 (#30), DT-016
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/30
- **Commit di riferimento:** 790080e
- **Provider o componente:** src/futodds/FutoddsApi.ts
- **Descrizione tecnica:** La documentazione di Futodds mostra `Authorization: Bearer` su un endpoint dello stesso servizio; i tre endpoint usati da OpenBot non hanno una scheda dettagliata. Se uno accettasse solo il parametro nell'indirizzo, il token verrebbe rifiutato finché l'operatore non imposta `FUTODDS_TOKEN_IN_URL=true`.
- **Impatto funzionale:** Possibile rifiuto del token dopo l'aggiornamento, con soluzione documentata
- **Impatto finanziario potenziale:** Nessuno: senza autorizzazione Futodds il bot non parte
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-E01
- **Dipendenze:** RC-B06
- **Issue:** #13
- **Scheda:** RC-E01
- **PR prevista:** PR di RC-E01
- **Test richiesti:** T-E01-FU-01
- **Criteri di accettazione:** Esito registrato per ciascun endpoint
- **Certificazione richiesta:** Livello 4 (sola lettura)
- **Autorizzazioni esterne:** Autorizzazione del proprietario a usare il token reale
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B06-D

- **Titolo:** Messaggi già scritti nel database da versioni precedenti con una credenziale in chiaro
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della PR #101, giro 2 (R-1)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/101#issuecomment-7938075797
- **Commit di riferimento:** 39ee6b6
- **Provider o componente:** src/storage (bets.status_message, tip_sources.last_error, kill switch)
- **Descrizione tecnica:** Dalla PR di RC-B06 i testi dei provider sono oscurati prima di essere scritti. Le righe scritte prima restano come erano nel database e nei backup; l'interfaccia le mostra oscurate.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno diretto
- **Impatto sulla sicurezza:** Medio: chi copia il database o un backup può leggere una credenziale ripetuta in un vecchio errore
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C04 (DT-022): migrazione 026 con copia verificata, file riscritto per intero. Le copie fatte prima dell'aggiornamento non cambiano: FU-C04-A
- **Dipendenze:** RC-B06
- **Issue:** #33
- **Scheda:** RC-C04
- **PR prevista:** #107
- **Test richiesti:** T-C04-FU-02
- **Criteri di accettazione:** Righe esistenti oscurate con una migrazione reversibile e un backup verificato, senza altre modifiche; nessuna copia in chiaro nei backup nuovi
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C04; tests/storage/oldSecrets.test.ts (T-C04-FU-02), harness `rc-c04-inprocess.cjs` 19/19
- **Commit finale:** 9d4a318 (squash della PR #107)
- **Revisione indipendente:** Giro 3 APPROVED su `d225d7f` (#107, commento 7958267521)
- **Data di chiusura:** 22/12/2026

### FU-B06-E

- **Titolo:** Log dell'app portable Windows non raccolti né controllati per i segreti
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della PR #101, giro 2 (R-1)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/101#issuecomment-7938075797
- **Commit di riferimento:** 39ee6b6
- **Provider o componente:** .github/workflows/windows-packages.yml
- **Descrizione tecnica:** Il passo che avvia l'app portable non ne conserva i log. La ricerca di segreti di T-B06-03 copre i file del portable e i log dell'app installata, che contiene lo stesso codice, ma non i log del portable.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno diretto
- **Impatto sulla sicurezza:** Basso: il codice che scrive i log è lo stesso dell'app installata, controllata
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N02
- **Dipendenze:** RC-B06
- **Issue:** #57
- **Scheda:** RC-N02
- **PR prevista:** PR di RC-N02
- **Test richiesti:** T-N02-FU-06
- **Criteri di accettazione:** Log del portable raccolti nella CI Windows e controllati, oppure motivo tecnico registrato
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B06-F

- **Titolo:** La rimozione di una credenziale attende la verifica in corso; richieste Magic senza tempo massimo
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della PR #101, giro 2 (R-1, N-2)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/101#issuecomment-7938075797
- **Commit di riferimento:** 39ee6b6
- **Provider o componente:** src/api/AppOrchestrator.ts (changeCredential), src/magicmarkets/MagicApi.ts
- **Descrizione tecnica:** Le modifiche alla stessa credenziale sono eseguite una alla volta. Le richieste Magic Markets non hanno un tempo massimo esplicito: se il servizio resta bloccato durante una verifica, «Remover» attende la fine.
- **Impatto funzionale:** La rimozione può tardare se il servizio non risponde
- **Impatto finanziario potenziale:** Nessuno diretto
- **Impatto sulla sicurezza:** Basso: ritarda la rimozione di una chiave dal dispositivo
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-M01
- **Dipendenze:** RC-B06
- **Issue:** #55
- **Scheda:** RC-M01
- **PR prevista:** PR di RC-M01
- **Test richiesti:** T-M01-FU-03
- **Criteri di accettazione:** Tempo massimo sulle sole letture Magic; la rimozione termina entro quel tempo; per gli ordini nessun nuovo invio e nessun cambio di esito (AGENTS.md §4)
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-B06-G

- **Titolo:** Aggiornamento del riquadro «Credenciais neste computador» senza test automatico dell'interfaccia
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della PR #101, giro 2 (R-1)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/101#issuecomment-7938075797
- **Commit di riferimento:** 39ee6b6
- **Provider o componente:** src/ui/pages/SettingsPage.tsx
- **Descrizione tecnica:** Il riquadro ricarica lo stato dopo ogni salvataggio o rimozione nei pannelli delle case e di Telegram. Verificato leggendo il codice: il progetto non ha test dei componenti React.
- **Impatto funzionale:** Uno stato non aggiornato potrebbe tornare senza essere rilevato
- **Impatto finanziario potenziale:** Nessuno diretto
- **Impatto sulla sicurezza:** Nessuno: riguarda solo la visualizzazione
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-Q01
- **Dipendenze:** RC-B06
- **Issue:** #71
- **Scheda:** RC-Q01
- **PR prevista:** PR di RC-Q01
- **Test richiesti:** T-Q01-FU-02
- **Criteri di accettazione:** Un test automatico modifica una credenziale e controlla lo stato mostrato nel riquadro, senza segreti nella pagina
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-C01-A

- **Titolo:** Storico degli ordini rimossi, del kill switch, del LIVE e delle modalità non mostrato nell'interfaccia
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-C01 (#31), DT-018
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/31
- **Commit di riferimento:** 66380ca
- **Provider o componente:** src/ui/pages/HistoryPage.tsx
- **Descrizione tecnica:** Il pulsante «Eventos» mostra la storia degli ordini presenti nella pagina. Gli eventi degli ordini rimossi con «Limpar visíveis» e quelli di kill switch, LIVE e modalità restano nel database (`order_events`) ma nessuna pagina li mostra.
- **Impatto funzionale:** L'operatore deve aprire una copia del database per leggerli
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-Q01
- **Dipendenze:** RC-C01
- **Issue:** #71
- **Scheda:** RC-Q01
- **PR prevista:** PR di RC-Q01
- **Test richiesti:** T-Q01-FU-03
- **Criteri di accettazione:** Una vista di sola lettura elenca questi eventi, con filtro per ordine e per data
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-C01-B

- **Titolo:** Crescita del database per lo storico append-only: durata delle scritture nel funzionamento H24
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-C01 (#31), DT-018
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/31
- **Commit di riferimento:** 66380ca
- **Provider o componente:** src/storage/database.ts
- **Descrizione tecnica:** Gli eventi non scadono mai (requisito di RC-C01) e sql.js riscrive l'intero file a ogni modifica. I dettagli scadono dopo 365 giorni. Con molti ordini al giorno il file cresce e ogni scrittura, anche quella che precede l'invio di un ordine, rallenta. Misure della revisione 1 della #103 (una per caso, tre passaggi di stato per ordine): 20.000 ordini 13,5 → 42,1 ms (file 5,2 → 15,9 MB); 60.000 ordini 25,0 → 141,9 ms (15,3 → 47,9 MB). `runTransaction` esporta il database due volte per scrittura.
- **Impatto funzionale:** Scritture più lente dopo mesi di uso continuo
- **Impatto finanziario potenziale:** Basso: un invio ritardato usa la stessa quota limite; nessun doppio invio
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-M01
- **Dipendenze:** RC-C01
- **Issue:** #55
- **Scheda:** RC-M01
- **PR prevista:** PR di RC-M01
- **Test richiesti:** T-M01-FU-04
- **Criteri di accettazione:** Durata di una scrittura misurata con lo storico simulato di un anno, soglia dichiarata e avviso o soluzione se superata
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-C01-C

- **Titolo:** Eventi scritti dai timer di cancellazione fuori dal lock tra processi
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #103, giro 2, o-10
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/103#issuecomment-7942275470
- **Commit di riferimento:** 56e7de4
- **Provider o componente:** src/execution/orderAudit.ts, src/storage/index.ts
- **Descrizione tecnica:** I timer di scadenza (BetDEX, 4casters/Golazo) e il settlement scrivono senza il lock degli ordini: riscrivono il file dalla copia in memoria. Con due processi sullo stesso database potrebbero cancellare dal disco un ordine appena salvato dall'altro. Per il settlement il difetto esisteva già. Anche in un solo processo il settlement scrive senza ricontrollare lo stato letto prima dell'attesa: può sovrascrivere una risoluzione dell'operatore confermata nel frattempo (revisione della #104, o-4); vince la risposta della casa e l'evento resta.
- **Impatto funzionale:** Solo con due processi sullo stesso database; l'app ammette una sola istanza
- **Impatto finanziario potenziale:** Basso: un ordine perso dal disco non sarebbe più riconosciuto come duplicato
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C03 (DT-021): settlement ed eventi dei provider scrivono sotto il lock, dopo aver ricaricato il file. Il settlement non scrive se la riga è cambiata dopo la sua lettura. Una cancellazione attende la registrazione al massimo 250 ms, poi parte.
- **Dipendenze:** RC-C01
- **Issue:** #32
- **Scheda:** RC-C03
- **PR prevista:** #106
- **Test richiesti:** T-C03-FU-01
- **Criteri di accettazione:** Due processi: la cancellazione di un timer non elimina l'ordine salvato dall'altro processo, e parte senza attendere il lock; il settlement non sovrascrive una risoluzione applicata dopo la sua lettura
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C03; tests/execution/settlementLock.test.ts (T-C03-01, T-C03-FU-01, due processi reali), harness `rc-c03-inprocess.cjs` 19/19; controprova su main
- **Commit finale:** cf5dfc9 (squash della PR #106)
- **Revisione indipendente:** Giro 4 APPROVED su `05d47cc` (#106, commento 7955942919)
- **Data di chiusura:** 22/12/2026

### FU-C01-D

- **Titolo:** Margine ridotto del limite di 15 minuti di windows-install-smoke
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** CI della PR #103, run 51006058155, primo tentativo
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/actions/runs/51006058155
- **Commit di riferimento:** 1c471d4
- **Provider o componente:** .github/workflows/windows-packages.yml (`timeout-minutes: 15`)
- **Descrizione tecnica:** Il job costruisce due versioni dell'installer e prova installazione, aggiornamento e rimozione. Su un runner lento le due build hanno richiesto 417 e 360 secondi, contro 145–210 nelle 11 esecuzioni precedenti, e il limite ha annullato il job. Il secondo tentativo è riuscito.
- **Impatto funzionale:** Gate Windows rosso senza un difetto del codice
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N02 (packaging e aggiornamento)
- **Dipendenze:** RC-N01
- **Issue:** #57
- **Scheda:** RC-N02
- **PR prevista:** PR di RC-N02
- **Test richiesti:** T-N02-FU-07
- **Criteri di accettazione:** Dieci esecuzioni consecutive senza annullamenti per tempo, durata massima sotto l'80% del limite; nessuna prova rimossa
- **Certificazione richiesta:** CI Windows
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-R02-A

- **Titolo:** Betfair: nomi dei campi di lato e stake nella posizione del mercato non verificati su dati reali
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-R02 (#89), DT-019
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/89
- **Commit di riferimento:** 3bbde81
- **Provider o componente:** src/betfair/responseParser.ts (findBetfairPositionOrder)
- **Descrizione tecnica:** L'evidenza Betfair richiede mercato, selezione, lato e stake dell'ordine. Le risposte già note al codice portano numero, stato e quantità abbinate; per lato e stake si leggono `side`, `size`, `sizePlaced` e `priceSize`, nomi non confermati da una risposta reale. Se mancano, l'evidenza è rifiutata. Lo stesso vale per la quantità abbinata (`sizeMatched`, `matchedSize`) di un ordine annullato o scaduto.
- **Impatto funzionale:** L'operatore Betfair potrebbe dover usare la dichiarazione motivata
- **Impatto finanziario potenziale:** Nessuno: un campo mancante non è mai accettato, nemmeno la quantità abbinata di un ordine chiuso (corretto dopo la revisione della #104, B-1)
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con lettura reale autorizzata (scheda condizionata RC-P01)
- **Dipendenze:** RC-P01
- **Issue:** #61
- **Scheda:** RC-P01
- **PR prevista:** PR di RC-P01
- **Test richiesti:** T-P01-02
- **Criteri di accettazione:** Campi osservati su una risposta reale, o lettura adattata con evidenza
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente (RC-P01)
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-R02-B

- **Titolo:** Un ordine REAL si risolve solo in modalità REAL, che con LIVE spento non si può scegliere
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-R02 (#89), DT-019
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/89
- **Commit di riferimento:** 3bbde81
- **Provider o componente:** src/execution/OrderResolutionService.ts, src/api/AppOrchestrator.ts, pannello operatore
- **Descrizione tecnica:** T-R02-08 vieta alla procedura in SIMULATION di toccare righe REAL. Con LIVE spento la modalità REAL è possibile solo se era la modalità predefinita salvata (ripristinata all'avvio, senza abilitare ordini). Chi ha spento LIVE e lavora in SIMULATION vede l'ordine REAL incerto ma non può risolverlo.
- **Impatto funzionale:** Risoluzione rimandata; l'esposizione resta contata
- **Impatto finanziario potenziale:** Nessuno (prudente)
- **Impatto sulla sicurezza:** Non deve spingere l'operatore ad attivare LIVE solo per registrare un esito
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-Q01 (interfaccia operatore)
- **Dipendenze:** RC-R02
- **Issue:** #71
- **Scheda:** RC-Q01
- **PR prevista:** PR di RC-Q01
- **Test richiesti:** T-Q01-FU-04
- **Criteri di accettazione:** Con LIVE spento un ordine REAL incerto si risolve con un percorso esplicito, separato dalle righe SIM e senza alcuna operazione mutativa
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-R02-C

- **Titolo:** Il settlement chiude un ordine anche se la casa non dice quanto è stato abbinato
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #104, giri 1 (B-1, parte preesistente) e 3 (punto 1)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/104#issuecomment-7945873024
- **Commit di riferimento:** f18a5b6
- **Provider o componente:** src/execution/SettlementService.ts (Betfair, Betional, 96EX, Magic Markets, 4casters, Golazo)
- **Descrizione tecnica:** Il settlement usa per una quantità abbinata assente gli stessi valori predefiniti (zero) che RC-R02 ha tolto da evidenza e riconciliazione. Eseguito su 4casters: una riga `matched` senza `bet` porta un ordine ACCEPTED a LAPSED (`classifyFourcastersBets`). Per le altre case letto nel codice. BetDEX è già corretto in RC-R02. Le parti abbinate presenti ma ignorate sono in FU-B04-D (Betfair) e FU-R01-D (Magic Markets). Difetto presente prima di RC-R02. 4casters: anche quando una riga abbinata senza importo resta l'unica, l'ordine diventa LAPSED (o-1 della revisione #105, giro 2).
- **Impatto funzionale:** Un ordine abbinato può risultare chiuso senza abbinamento
- **Impatto finanziario potenziale:** Medio: la parte abbinata non è contata nei limiti
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C03 (DT-021): un ordine REAL chiuso senza quantità abbinata resta com'è, per ogni casa, con un solo avviso; 4casters e Golazo: righe abbinate senza importo → UNKNOWN
- **Dipendenze:** RC-R02
- **Issue:** #32
- **Scheda:** RC-C03
- **PR prevista:** #106
- **Test richiesti:** T-C03-FU-02
- **Criteri di accettazione:** Con la quantità assente la riga resta com'è, per ogni casa
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C03; tests/execution/settlementLock.test.ts (T-C03-FU-02), harness `rc-c03-inprocess.cjs` 19/19; controprova su main
- **Commit finale:** cf5dfc9 (squash della PR #106)
- **Revisione indipendente:** Giro 4 APPROVED su `05d47cc` (#106, commento 7955942919)
- **Data di chiusura:** 22/12/2026

### FU-R02-D

- **Titolo:** Al piazzamento un esito chiuso è salvato anche se manca la quantità abbinata
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #104, giro 3, punto 2
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/104#issuecomment-7946893920
- **Commit di riferimento:** 1f5bd0e
- **Provider o componente:** Adattatori Magic Markets, Betional, 4casters e Golazo (placeBet)
- **Descrizione tecnica:** Magic Markets (LAPSED o CANCELLED), Betional (cancelled) e 4casters/Golazo (LAPSED se la risposta non ha né `matched` né `unmatched`) restituiscono un esito chiuso con `success: true` anche senza quantità abbinata, e il motore lo salva come chiuso. In Betional, dopo una cancellazione riuscita, la quantità è quella letta prima della cancellazione. Letto nel codice, non eseguito. Difetto presente prima di RC-R02.
- **Impatto funzionale:** Un ordine abbinato può risultare chiuso senza abbinamento
- **Impatto finanziario potenziale:** Medio: la parte abbinata non è contata nei limiti
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C02 (DT-020): esito chiuso senza quantità utilizzabile → UNKNOWN con un solo invio; Betional rilegge l'ordine dopo la cancellazione
- **Dipendenze:** RC-R02
- **Issue:** #15
- **Scheda:** RC-C02
- **PR prevista:** #105
- **Test richiesti:** T-C02-FU-05
- **Criteri di accettazione:** Esito chiuso senza quantità utilizzabile: UNKNOWN, riconciliato in sola lettura e mai reinviato; in Betional la quantità è riletta dopo la cancellazione
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C02; tests/execution/matchedQuantities.test.ts (T-C02-FU-05); controprova su main
- **Commit finale:** aecae35 (squash della PR #105)
- **Revisione indipendente:** Giro 4 APPROVED su `466fc7e` (#105, commento 7950657528)
- **Data di chiusura:** 22/12/2026

### FU-R02-E

- **Titolo:** Magic Markets: un ordine aperto diventa LAPSED quando la lettura fallisce
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #104, giro 3, punto 3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/104#issuecomment-7946893920
- **Commit di riferimento:** 1f5bd0e
- **Provider o componente:** src/execution/SettlementService.ts, src/magicmarkets/MagicApi.ts
- **Descrizione tecnica:** Una riga UNMATCHED più vecchia di 6 minuti diventa LAPSED se `getOrder` non dà risposta. `getOrder` restituisce lo stesso valore per qualunque errore, non solo per il 404. Letto nel codice, non eseguito. Difetto presente prima di RC-R02.
- **Impatto funzionale:** Un errore di rete può far risultare chiuso un ordine ancora aperto
- **Impatto finanziario potenziale:** Medio: l'ordine aperto non è contato nei limiti
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C03 (DT-021): né un errore di lettura né un 404 cambiano la riga; il 404 è distinto dagli altri errori e, come evidenza per l'operatore, vuol dire «non trovato»
- **Dipendenze:** RC-R02
- **Issue:** #32
- **Scheda:** RC-C03
- **PR prevista:** #106
- **Test richiesti:** T-C03-FU-03
- **Criteri di accettazione:** Un errore di lettura non cambia mai la riga; un 404 è distinto dagli altri errori e la sua gestione è documentata
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C03; tests/execution/settlementLock.test.ts (T-C03-FU-03); controprova su main
- **Commit finale:** cf5dfc9 (squash della PR #106)
- **Revisione indipendente:** Giro 4 APPROVED su `05d47cc` (#106, commento 7955942919)
- **Data di chiusura:** 22/12/2026

### FU-C02-A

- **Titolo:** Betfair: ordine con residuo aperto non più restituito dalla casa, riga in attesa senza segnalazione
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-C02 (#15), DT-020
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/15
- **Commit di riferimento:** 66a3a47
- **Provider o componente:** src/execution/SettlementService.ts, betSettlementMath.ts (settledPosition)
- **Descrizione tecnica:** Se all'ultima lettura una parte dell'ordine era ancora aperta, RC-C02 non calcola il risultato dal punteggio: solo la casa sa quanto è stato abbinato alla fine. Se Betfair non restituisce più l'ordine, la riga resta ACCEPTED e contata nell'esposizione. Il pannello «Ordens a verificar» mostra solo gli ordini incerti, quindi l'operatore non la vede né può chiuderla. Lo stesso vale per una riga con una parte già abbinata che la casa poi dichiara chiusa per zero: le due risposte si contraddicono, RC-C02 non cambia la riga e lo scrive solo nel log. E per una riga di cui la casa non ha mai dato la quantità o la quota abbinata, o la cui liquidazione arriva senza risultato. Betfair: un ordine CANCELLED con `sizeMatched` zero e `sizeVoided` maggiore di zero è un annullamento, ma `sizeVoided` non è letto (o-2 della revisione #105, giro 2). Dal giro 4 della #105 (c7950657528): BetDEX `Won` con residuo zero e scambi incompleti, o con scambi per più di quanto dichiarato, lascia la riga in attesa.
- **Impatto funzionale:** Riga in attesa senza limite di tempo
- **Impatto finanziario potenziale:** Nessuno: l'esposizione resta contata (prudente), ma riduce i limiti disponibili
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C03 (DT-021): una riga REAL aperta oltre il termine normale compare in «Ordens a verificar» e l'operatore dice come è finita, con le due fasi di RC-R02. Le quantità contraddittorie non si indovinano.
- **Dipendenze:** RC-C02
- **Issue:** #32
- **Scheda:** RC-C03
- **PR prevista:** #106
- **Test richiesti:** T-C03-FU-04
- **Criteri di accettazione:** Riga segnalata all'operatore e risolvibile; nessun risultato calcolato su una quantità presunta
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C03; tests/execution/settlementLock.test.ts (T-C03-FU-04), harness `rc-c03-inprocess.cjs` 19/19; controprova su main
- **Commit finale:** cf5dfc9 (squash della PR #106)
- **Revisione indipendente:** Giro 4 APPROVED su `05d47cc` (#106, commento 7955942919)
- **Data di chiusura:** 22/12/2026

### FU-C02-B

- **Titolo:** 96EX: ordine senza parte abbinata all'ultima lettura, poi abbinato e liquidato ad app chiusa, mai liquidato qui
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #105, giro 1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/105#issuecomment-7948705470
- **Commit di riferimento:** f6aab75
- **Provider o componente:** src/storage/index.ts (getUnsettedBets), src/execution/SettlementService.ts
- **Descrizione tecnica:** Osservazione o-1. Il controllo di liquidazione esclude le righe UNMATCHED. RC-C02 include quelle con una parte abbinata nota. Se all'ultima lettura nulla era abbinato, e l'offerta si abbina e si liquida mentre l'applicazione è chiusa, 96EX la restituisce solo nella lista delle liquidate, che per quella riga non viene letta. Preesistente. Inoltre una voce CANCELLED con abbinato zero non chiude una riga PENDING, UNKNOWN o ACCEPTED di cui la quantità non è nota: resta esposta, benché il dato basti a dire che nulla è stato abbinato (o-3 della revisione #105, giro 3).
- **Impatto funzionale:** Riga UNMATCHED senza limite di tempo, risultato mancante
- **Impatto finanziario potenziale:** Nessuno: l'esposizione resta contata (prudente), ma riduce i limiti disponibili
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C03 (DT-021): le righe UNMATCHED di 96EX entrano nella liquidazione; una voce CANCELLED o LAPSED con abbinato zero chiude la riga
- **Dipendenze:** RC-C02
- **Issue:** #32
- **Scheda:** RC-C03
- **PR prevista:** #106
- **Test richiesti:** T-C03-FU-05
- **Criteri di accettazione:** Riga liquidata con il risultato e la quantità della casa; un'offerta chiusa senza abbinamento diventa CANCELLED o LAPSED
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C03; tests/execution/settlementLock.test.ts (T-C03-FU-05); controprova su main
- **Commit finale:** cf5dfc9 (squash della PR #106)
- **Revisione indipendente:** Giro 4 APPROVED su `05d47cc` (#106, commento 7955942919)
- **Data di chiusura:** 22/12/2026

### FU-C02-C

- **Titolo:** Notifica Telegram: un ordine abbinato in parte mostra solo la stake richiesta
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #105, giro 1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/105#issuecomment-7948705470
- **Commit di riferimento:** f6aab75
- **Provider o componente:** src/telegram/telegramTemplate.ts
- **Descrizione tecnica:** Osservazione o-5. Il modello del messaggio ha solo la stake richiesta: dopo un abbinamento parziale l'operatore non vede quanto è stato abbinato. Lo storico lo mostra.
- **Impatto funzionale:** Notifica incompleta
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-M01, che riguarda le notifiche
- **Dipendenze:** RC-C02
- **Issue:** #55
- **Scheda:** RC-M01
- **PR prevista:** PR di RC-M01
- **Test richiesti:** T-M01-FU-05
- **Criteri di accettazione:** Il messaggio di un ordine REAL abbinato in parte indica la quantità abbinata; se non è nota lo dice
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-C03-A

- **Titolo:** Scritture diverse dagli ordini fuori dal lock tra processi
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-C03 (#32), DT-021
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/32
- **Commit di riferimento:** aecae35
- **Provider o componente:** src/storage/index.ts, src/storage/database.ts
- **Descrizione tecnica:** RC-C03 porta sotto il lock le scritture sugli ordini, compresa la pulizia dello storico. Impostazioni, strategie, partite e valutazioni riscrivono ancora il file dalla copia in memoria, senza lock: con due processi sullo stesso database possono togliere dal disco un ordine appena salvato dall'altro. L'applicazione ammette una sola istanza, quindi serve che quel blocco non funzioni o che la cartella dati sia condivisa.
- **Impatto funzionale:** Solo con due processi sullo stesso database
- **Impatto finanziario potenziale:** Basso: un ordine perso dal disco non sarebbe più riconosciuto come duplicato
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N02, che tratta già il lock di avvio (FU-N03-A): la soluzione è impedire un secondo processo, non mettere sotto lock ogni scrittura
- **Dipendenze:** RC-C03
- **Issue:** #57
- **Scheda:** RC-N02
- **PR prevista:** PR di RC-N02
- **Test richiesti:** T-N02-FU-08
- **Criteri di accettazione:** Un secondo processo sullo stesso database non parte, o non può togliere un ordine salvato dall'altro
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-C03-B

- **Titolo:** Liquidazione avviata da dentro il lock degli ordini: aspetta sé stessa
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #106, giro 3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/106#issuecomment-7955358476
- **Commit di riferimento:** 176bed6
- **Provider o componente:** src/storage/index.ts (applySettlement, withOrderExecutionLock)
- **Descrizione tecnica:** `applySettlement` prende il lock senza riconoscere quello già tenuto dal chiamante, come fa invece `underLock`: l'attesa scade dopo 120 s. Oggi nessun chiamante di `settleOpenBets` o `refreshUnmatchedBets` tiene il lock (verificato dal revisore): è un vincolo per le modifiche future.
- **Impatto funzionale:** Nessuno oggi
- **Impatto finanziario potenziale:** Nessuno oggi
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C04 (DT-022): `applySettlement` riconosce il lock già tenuto dal chiamante
- **Dipendenze:** RC-C03
- **Issue:** #33
- **Scheda:** RC-C04
- **PR prevista:** #107
- **Test richiesti:** T-C04-FU-03
- **Criteri di accettazione:** Una scrittura della liquidazione avviata da dentro il lock termina subito, senza rilasciarlo prima del tempo
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C04; tests/execution/settlementLock.test.ts (T-C04-FU-03)
- **Commit finale:** 9d4a318 (squash della PR #107)
- **Revisione indipendente:** Giro 3 APPROVED su `d225d7f` (#107, commento 7958267521)
- **Data di chiusura:** 22/12/2026

### FU-C03-C

- **Titolo:** File del database perso mentre l'app è aperta: ordini persi alla chiusura
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #106, giro 3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/106#issuecomment-7955358476
- **Commit di riferimento:** 176bed6
- **Provider o componente:** src/storage/database.ts, src/storage/index.ts
- **Descrizione tecnica:** Dopo RC-C03 un file assente non è più sostituito da uno vuoto mentre l'app è aperta: ordini ed esposizione restano in memoria, in sola lettura. Alla chiusura però la copia non è salvata, e il riavvio crea un database vuoto. Preesistente: prima la perdita era immediata.
- **Impatto funzionale:** Storico e ordini aperti persi dopo il riavvio
- **Impatto finanziario potenziale:** Medio: gli ordini REAL aperti non sarebbero più contati nei limiti né riconosciuti come duplicati
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-C04 (DT-022): ad app aperta i dati in memoria sono salvati in una copia e il kill switch è attivato; all'avvio un database assente con copie esistenti attiva il kill switch e avvisa
- **Dipendenze:** RC-C03
- **Issue:** #33
- **Scheda:** RC-C04
- **PR prevista:** #107
- **Test richiesti:** T-C04-FU-04
- **Criteri di accettazione:** Con il file perso, l'operatore è avvisato e può salvare o ripristinare gli ordini; un riavvio non parte da un database vuoto senza avviso
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-C04; tests/storage/backup.test.ts (T-C04-FU-04), harness `rc-c04-inprocess.cjs` 19/19
- **Commit finale:** 9d4a318 (squash della PR #107)
- **Revisione indipendente:** Giro 3 APPROVED su `d225d7f` (#107, commento 7958267521)
- **Data di chiusura:** 22/12/2026

### FU-C04-A

- **Titolo:** Copie del database fatte prima dell'aggiornamento: contengono ancora token e vecchi messaggi
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-C04 (#33), DT-022
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/33
- **Commit di riferimento:** cf5dfc9
- **Provider o componente:** src/storage (openbot.db.pre-*.bak)
- **Descrizione tecnica:** La migrazione 026 toglie token e credenziali dal database, ma non dalle copie già esistenti né da quella verificata che la precede. Eliminarle da sé sarebbe distruttivo (§6). Oggi la guida dice all'utente di farlo; l'interfaccia le elenca, senza offrirne l'eliminazione.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno diretto
- **Impatto sulla sicurezza:** Basso: chi copia quei file può leggere un token vecchio; prima lo leggeva anche nel database
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-N02, che tratta l'aggiornamento senza perdita di dati
- **Dipendenze:** RC-C04
- **Issue:** #57
- **Scheda:** RC-N02
- **PR prevista:** PR di RC-N02
- **Test richiesti:** T-N02-FU-09
- **Criteri di accettazione:** L'utente può eliminare quelle copie dall'interfaccia, con una conferma; nessuna eliminazione automatica
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-C04-B

- **Titolo:** Token nel percorso di un indirizzo non riconoscibile dalla forma
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #107, giro 1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/107#issuecomment-7957459778
- **Commit di riferimento:** b23a879
- **Provider o componente:** src/tips/tipUrl.ts, pagina Gerenciar Dicas
- **Descrizione tecnica:** Un token nel percorso è riconosciuto dalla forma: un pezzo lungo che mescola cifre e lettere, o più pezzi così. Una sequenza corta, o una parola di sole lettere minuscole, è uguale a un nome e resta scritta nel database e nelle copie.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Basso: chi copia il database legge un token di quella forma
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-Q01, che lavora sull'interfaccia
- **Dipendenze:** RC-C04
- **Issue:** #71
- **Scheda:** RC-Q01
- **PR prevista:** PR di RC-Q01
- **Test richiesti:** T-Q01-FU-05
- **Criteri di accettazione:** Al salvataggio l'utente vede l'indirizzo come sarà scritto e può indicare che contiene un token
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-C04-C

- **Titolo:** Annullare una richiesta di ripristino già confermata
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #107, giro 1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/107#issuecomment-7957459778
- **Commit di riferimento:** b23a879
- **Provider o componente:** src/ui/components/BackupSection.tsx, src/storage/index.ts
- **Descrizione tecnica:** Dopo la conferma l'applicazione si chiude entro un secondo e il ripristino avviene al prossimo avvio. Nell'interfaccia non c'è modo di annullarlo; i dati attuali restano comunque in una copia `pre-restore`, ripristinabile.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-Q01, che lavora sull'interfaccia
- **Dipendenze:** RC-C04
- **Issue:** #71
- **Scheda:** RC-Q01
- **PR prevista:** PR di RC-Q01
- **Test richiesti:** T-Q01-FU-06
- **Criteri di accettazione:** Finché l'applicazione è aperta, l'utente può annullare la richiesta; al riavvio i dati non cambiano
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D01-A

- **Titolo:** LAY reale su Magic Markets: convertire quota, stake, limiti, esito e recupero
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D01 (#35), DT-023
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/35
- **Commit di riferimento:** 9d4a318
- **Provider o componente:** src/magicmarkets (placeBet, magicSettlement, magicOrderRecovery), src/execution (limiti)
- **Descrizione tecnica:** Il prezzo di `against` è la quota della scommessa stessa, non la quota LAY; la stake è il rischio. Fino a RC-C04 l'adapter inviava la quota e la stake LAY senza convertirle. RC-D01 converte quota e quantità nei segnali e nel simulatore e in REAL rifiuta il LAY prima dell'invio. Restano da convertire l'invio, la quota chiesta prima dell'invio, l'abbinato, il recupero, il risultato e i limiti. Le righe LAY reali scritte da versioni precedenti hanno quota e stake della casa, quelle nuove avranno i valori convertiti: vanno distinte. Fino ad allora una di quelle righe si chiude solo con il risultato dato dalla casa o dichiarato dall'operatore (B-1 e B-3 della revisione della #108); i limiti di quel risultato dichiarato (`checkedResult`) ora valgono per la scommessa stessa e vanno rivisti con la conversione.
- **Impatto funzionale:** Il LAY su Magic non è disponibile in REAL
- **Impatto finanziario potenziale:** Nessun nuovo ordine, perché è rifiutato. Per le righe LAY reali già nel database l'esposizione aperta è sbagliata: `against` a 1,50 con stake 20 conta 10 invece di 20, e a 3,00 con stake 10 conta 20 invece di 10: sotto quota 2,00 i limiti la sottostimano, sopra la sovrastimano
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** ALTA
- **Priorità:** P1
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H11, che completa gli ordini Magic Markets; nel frattempo il LAY è rifiutato
- **Dipendenze:** RC-D01
- **Issue:** #47
- **Scheda:** RC-H11
- **PR prevista:** PR di RC-H11
- **Test richiesti:** T-H11-FU-02
- **Criteri di accettazione:** Un LAY dell'applicazione e la scommessa inviata hanno lo stesso rischio e la stessa vincita, a meno dell'arrotondamento dichiarato, dall'invio alla liquidazione; le righe precedenti contano il rischio vero e non sono convertite due volte; altrimenti il rifiuto resta
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D01-B

- **Titolo:** Ordini paper su Betional sempre rifiutati: id della partita e id della casa diversi
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D01 (#35), DT-023
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/35
- **Commit di riferimento:** 9d4a318
- **Provider o componente:** src/betional/BetionalProvider.ts (getMarketData), src/execution/SimulationOrderAdapter.ts:122
- **Descrizione tecnica:** Il simulatore rifiuta uno snapshot il cui evento non è quello dell'ordine. Betional restituisce il proprio id, mentre l'ordine porta l'id della partita Futodds: i due non coincidono mai quando la partita è collegata. Letto nel codice, non ancora provato con un test.
- **Impatto funzionale:** La simulazione su Betional rifiuta gli ordini
- **Impatto finanziario potenziale:** Nessuno: il rifiuto è fail-closed
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-D04 (DT-026): lo snapshot porta l'id della partita Futodds collegata; se le partite collegate non sono esattamente una, l'ordine è rifiutato
- **Dipendenze:** RC-D01
- **Issue:** #38
- **Scheda:** RC-D04
- **PR prevista:** PR di RC-D04
- **Test richiesti:** T-D04-FU-01
- **Criteri di accettazione:** Un ordine paper su Betional è valutato sui prezzi della sua partita; uno snapshot di un'altra partita resta rifiutato
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-D04; tests/betional/betionalSnapshot.test.ts (T-D04-FU-01), harness `rc-d04-inprocess.cjs` 28/28; con il codice di `main` l'ordine è rifiutato
- **Commit finale:** `71d1940` (PR #111)
- **Revisione indipendente:** giro 2 APPROVED su `07470df` (commento 7964118294)
- **Data di chiusura:** 22/12/2026

### FU-D01-C

- **Titolo:** Magic Markets: conversione del prezzo di `against` non confermata con risposte reali
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #108, giro 1 (B-2); DT-023
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/108#issuecomment-7959637174
- **Commit di riferimento:** 44ef12b
- **Provider o componente:** src/magicmarkets/magicOffers.ts
- **Descrizione tecnica:** La conversione in quota LAY e il significato di `max` come stake della scommessa stessa vengono dalla documentazione ufficiale. Nessuna risposta reale li ha confermati.
- **Impatto funzionale:** I prezzi LAY simulati su Magic non sono certificati
- **Impatto finanziario potenziale:** Nessuno: il LAY reale è rifiutato
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con lettura reale autorizzata (RC-P06, condizionata a G-04: ToS 27.1/5.7); nessun accesso a conti reali autorizzato
- **Dipendenze:** RC-P06, G-04
- **Issue:** #66
- **Scheda:** RC-P06
- **PR prevista:** PR di RC-P06
- **Test richiesti:** T-P06-FU-01
- **Criteri di accettazione:** Significato di prezzo e `max` confermato in sola lettura, oppure codice corretto; prima di togliere il rifiuto del LAY reale
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione del proprietario per la lettura reale (G-04)
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D01-D

- **Titolo:** Magic Markets: quale età misurare per i prezzi nella simulazione
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della #108, giro 1 (B-2); DT-023
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/108#issuecomment-7959637174
- **Commit di riferimento:** 44ef12b
- **Provider o componente:** src/magicmarkets (getMarketData), simulatore
- **Descrizione tecnica:** RC-D05 prevede una soglia di 5 s sull'età dello snapshot. `updated_ts` è un'altra cosa: dice, al minuto, da quanto il prezzo non cambia, e si può azzerare a un riavvio della casa. Applicargli 5 s rifiuterebbe quasi tutti i prezzi validi. L'età va misurata dall'istante della lettura, tenendo conto del ritardo della casa, fino a circa 4 s. Per i prezzi fermi da ore, che secondo la casa possono non essere più disponibili, serve una regola a parte.
- **Impatto funzionale:** Oggi un prezzo fermo da ore è accettato in simulazione
- **Impatto finanziario potenziale:** Nessuno diretto: riguarda la simulazione
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-D05 (DT-027): l'età si conta dalla richiesta, con i 4 s dichiarati dalla casa; `updated_ts` non rifiuta un prezzo, e l'ordine segnala un prezzo fermo da oltre 2 ore
- **Dipendenze:** RC-D01
- **Issue:** #39
- **Scheda:** RC-D05
- **PR prevista:** PR di RC-D05
- **Test richiesti:** T-D05-FU-01
- **Criteri di accettazione:** La soglia approvata di 5 s si applica all'età della lettura; `updated_ts` è trattato con una regola propria, scritta e provata
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-D05; tests/magicmarkets/magicSnapshot.test.ts e tests/execution/simulationRealism.test.ts (T-D05-FU-01)
- **Commit finale:** `75c733b` (PR #112)
- **Revisione indipendente:** giro 3 APPROVED su `d864c53` (commento 7967148684)
- **Data di chiusura:** 22/12/2026

### FU-D02-A

- **Titolo:** BetDEX: formato di mercati e prezzi non confermato con risposte reali
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D02 (#36), DT-024
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/36
- **Commit di riferimento:** 19587f8
- **Provider o componente:** src/betdex (getMarketData)
- **Descrizione tecnica:** Lo snapshot segue l'OpenAPI 0.1, le FAQ e gli esempi della Stream API. Non sono confermati con una risposta della casa: il testo di `currencyId` (il codice chiede che contenga «USDC»), la presenza costante di `suspended`, `published` e `status`, e il verso di `side` nella risposta REST, dedotto dall'esempio della Stream API.
- **Impatto funzionale:** Se il formato è diverso, la simulazione su BetDEX rifiuta gli ordini
- **Impatto finanziario potenziale:** Nessuno: riguarda la simulazione, e un campo che manca porta al rifiuto
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con la sandbox ufficiale gratuita (RC-P09), non ancora disponibile, o con una lettura reale, non autorizzata
- **Dipendenze:** RC-P09
- **Issue:** #69
- **Scheda:** RC-P09
- **PR prevista:** PR di RC-P09
- **Test richiesti:** T-P09-FU-01
- **Criteri di accettazione:** Campi e verso confermati in sola lettura, oppure codice corretto
- **Certificazione richiesta:** Livello 3
- **Autorizzazioni esterne:** Chiave della sandbox ufficiale gratuita
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D02-B

- **Titolo:** BetDEX: ritardo degli ordini dal vivo non applicato nella simulazione
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D02 (#36), DT-024
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/36
- **Commit di riferimento:** 19587f8
- **Provider o componente:** src/betdex, src/execution/SimulationOrderAdapter.ts
- **Descrizione tecnica:** Dal vivo BetDEX trattiene un ordine per circa 5 s (`inPlayDelay` del mercato) prima di abbinarlo. Il simulatore lo abbina subito ai prezzi letti.
- **Impatto funzionale:** Dal vivo la simulazione può abbinare a prezzi che dopo il ritardo non ci sarebbero più
- **Impatto finanziario potenziale:** Nessuno diretto: i risultati simulati possono essere migliori di quelli reali
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-D05 (DT-027): dal vivo l'ordine paper aspetta `inPlayDelay` e si abbina sui prezzi riletti dopo
- **Dipendenze:** RC-D02
- **Issue:** #39
- **Scheda:** RC-D05
- **PR prevista:** PR di RC-D05
- **Test richiesti:** T-D05-FU-02
- **Criteri di accettazione:** Dal vivo l'ordine paper è valutato dopo il ritardo pubblicato dal mercato, oppure il limite è dichiarato all'utente
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-D05; tests/betdex/betdexSnapshot.test.ts e tests/execution/simulationRealism.test.ts (T-D05-FU-02), harness `rc-d05-inprocess.cjs` 22/22
- **Commit finale:** `75c733b` (PR #112)
- **Revisione indipendente:** giro 3 APPROVED su `d864c53` (commento 7967148684)
- **Data di chiusura:** 22/12/2026

### FU-D03-A

- **Titolo:** 4casters: formato del book v2 non confermato con risposte reali
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D03 (#37), DT-025
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/37
- **Commit di riferimento:** 2263594
- **Provider o componente:** src/fourcasters (getMarketData)
- **Descrizione tecnica:** Lo snapshot segue l'OpenAPI 1.0.0 e gli esempi ufficiali. Non sono confermati con una risposta della casa: il segno di `spread` nel formato piatto (il codice lo tratta come la linea della squadra puntata, come le chiavi del formato annidato), la presenza costante di `gameID`, `market`, `side`, `OU`, `total` e `participantID`, il significato di `mockOrder`, e `isMarketOpen`, che la documentazione non elenca. Anche `sumUntaken` va confermato con una quota negativa: gli esempi ufficiali con quota positiva (+330, +104, +120) confermano che è il rischio di chi prende l'offerta, ma l'unico con quota negativa (price-feed, −145, `sumUntaken` 250, `bet` 250) non torna con nessuna conversione, e l'OpenAPI lo descrive come «win amount».
- **Impatto funzionale:** Se un campo manca, la simulazione rifiuta l'ordine; se il segno dello spread è opposto, gli handicap simulati usano la linea sbagliata
- **Impatto finanziario potenziale:** Nessuno: riguarda la simulazione
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con una lettura reale autorizzata (RC-P07): non esiste una sandbox. Per Golazo la stessa verifica spetta a RC-P08, dopo RC-H13
- **Dipendenze:** RC-P07
- **Issue:** #67
- **Scheda:** RC-P07
- **PR prevista:** PR di RC-P07
- **Test richiesti:** T-P07-FU-01
- **Criteri di accettazione:** Campi confermati in sola lettura confrontando i due formati, oppure codice corretto
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente (RC-P07)
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D03-B

- **Titolo:** 4casters/Golazo: il prezzo del segnale, arrotondato a due decimali, può non prendere la migliore offerta
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D03 (#37), DT-025
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/37
- **Commit di riferimento:** 2263594
- **Provider o componente:** src/fourcasters/FourcastersProvider.ts (resolveMarketSelection, pickOrderOdds)
- **Descrizione tecnica:** Il segnale arrotonda a due decimali il prezzo della migliore offerta. Se l'arrotondamento è a favore, l'ordine limite parte con una quota americana migliore di quella offerta e resta nel book: −179 (1,5587) diventa 1,56, cioè −178. Succede in 140 quote americane su 601 (tra −400 e +400) per BACK e in 156 per LAY. Il simulatore fa lo stesso. «Só tomar» invece in REAL prende l'offerta, limitato solo dalla fascia della strategia, mentre il simulatore applica il prezzo del segnale. Il comportamento REAL c'era già.
- **Impatto funzionale:** Ordini che non si abbinano subito, benché il segnale nasca da un'offerta disponibile; in «só tomar» la simulazione può dare LAPSED dove il REAL abbinerebbe
- **Impatto finanziario potenziale:** Occasioni perse; nessun prezzo peggiore di quello richiesto
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H12: cambia l'invio degli ordini, escluso da RC-D03
- **Dipendenze:** RC-D03
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-07
- **Criteri di accettazione:** Un ordine senza tick di svantaggio può prendere l'offerta da cui nasce; stessa regola in REAL e in SIM
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D03-C

- **Titolo:** 4casters/Golazo: il segnale conta le offerte proprie e quelle di prova
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D03 (#37), DT-025
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/37
- **Commit di riferimento:** 2263594
- **Provider o componente:** src/fourcasters/fourcastersMarkets.ts (toLevels)
- **Descrizione tecnica:** L'OpenAPI indica le offerte del chiamante (`createdBy`) e quelle con `mockOrder`. Lo snapshot del simulatore le esclude; il segnale e la scelta del prezzo di «só tomar» leggono il formato annidato e le contano. Il difetto c'era già.
- **Impatto funzionale:** Il segnale può mostrare il prezzo della propria offerta
- **Impatto finanziario potenziale:** Basso: un ordine REAL può partire con un prezzo che nessun altro offre; resta il limite della fascia della strategia
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H12: cambia l'invio degli ordini, escluso da RC-D03
- **Dipendenze:** RC-D03
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-08
- **Criteri di accettazione:** Segnale e ordine calcolati senza offerte proprie e di prova
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D03-D

- **Titolo:** 4casters/Golazo: ritardo dal vivo e minimo del book non applicati nella simulazione
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D03 (#37), DT-025
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/37
- **Commit di riferimento:** 2263594
- **Provider o componente:** src/fourcasters, src/execution/SimulationOrderAdapter.ts
- **Descrizione tecnica:** Dal vivo 4casters trattiene un ordine per il tempo indicato da `liveDelayMs` prima di abbinarlo; il simulatore lo abbina subito. Inoltre un ordine il cui resto darebbe meno di 10 USD alla controparte parte in REAL come «só tomar», mentre nel simulatore il resto rimane aperto.
- **Impatto funzionale:** Dal vivo la simulazione può abbinare a prezzi che dopo il ritardo non ci sarebbero più; un resto piccolo resta aperto
- **Impatto finanziario potenziale:** Nessuno diretto: i risultati simulati possono essere migliori di quelli reali
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-D05 (DT-027): dal vivo l'ordine paper aspetta `liveDelayMs`; se la controparte rischierebbe meno di 10 USD sull'intero ordine, il resto non resta nel book
- **Dipendenze:** RC-D03
- **Issue:** #39
- **Scheda:** RC-D05
- **PR prevista:** PR di RC-D05
- **Test richiesti:** T-D05-FU-03
- **Criteri di accettazione:** L'ordine paper dal vivo è valutato dopo il ritardo pubblicato e il minimo del book è applicato, oppure i limiti sono dichiarati all'utente
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-D05; tests/fourcasters/fourcastersSnapshot.test.ts e tests/execution/simulationRealism.test.ts (T-D05-FU-03)
- **Commit finale:** `75c733b` (PR #112)
- **Revisione indipendente:** giro 3 APPROVED su `d864c53` (commento 7967148684)
- **Data di chiusura:** 22/12/2026

### FU-D03-E

- **Titolo:** 4casters/Golazo: l'handicap dal vivo non è sempre bloccato nel segnale
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente giro 1 della PR #110 (RC-D03), B-1
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/110#issuecomment-7962858210
- **Commit di riferimento:** 2263594
- **Provider o componente:** src/fourcasters/FourcastersProvider.ts (resolveMarketSelection)
- **Descrizione tecnica:** L'handicap dal vivo è bloccato perché non è confermato se la linea conta i gol già segnati. Il segnale riconosce come dal vivo solo il gioco figlio `*-LIVE`: con `live: true` sul gioco del 1° tempo o su quello principale il segnale è dato. Lo snapshot del simulatore lo rifiuta (corretto in RC-D03). Il difetto del segnale c'era già.
- **Impatto funzionale:** Possibile segnale su un handicap dichiarato bloccato
- **Impatto finanziario potenziale:** Una scommessa REAL su una linea dal significato non confermato; REAL è spento
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H12: cambia il segnale e l'invio, esclusi da RC-D03
- **Dipendenze:** RC-D03
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-09
- **Criteri di accettazione:** Nessun segnale di handicap su un gioco dal vivo, di qualunque tipo
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D04-A

- **Titolo:** 96EX: formato dei livelli di prezzo non confermato con messaggi reali
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D04 (#38), DT-026
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/38
- **Commit di riferimento:** d9c0597
- **Provider o componente:** src/ex96/ex96Parser.ts (buildExecutableMarket)
- **Descrizione tecnica:** I messaggi di 96EX non sono documentati. Il codice prende ogni messaggio come il book completo del mercato, con i livelli in `bdatb` e `bdatl`, e `amount` come stake di chi punta anche per LAY. Non è confermato se la casa mandi anche aggiornamenti parziali, quanti livelli pubblichi, se `bdatb` comprenda liquidità ricavata da altri esiti, e se `marketDefinition.status` arrivi sempre dopo l'iscrizione. Lo script della pagina conserva `marketDefinition` tra un messaggio e l'altro, ma non `bettingEnabled`, `enabled` e `locked`: se la casa li manda solo quando cambiano, un aggiornamento di soli prezzi riapre il mercato (revisione della #111, o-3).
- **Impatto funzionale:** Con messaggi parziali la simulazione vedrebbe meno liquidità; senza lo stato rifiuterebbe gli ordini
- **Impatto finanziario potenziale:** Nessuno: riguarda la simulazione
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con una lettura reale autorizzata; termini 96EX da verificare
- **Dipendenze:** RC-D04
- **Issue:** #64
- **Scheda:** RC-P04
- **PR prevista:** PR di RC-P04
- **Test richiesti:** T-P04-FU-01
- **Criteri di accettazione:** Formato confermato in sola lettura, oppure codice corretto
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente e termini di 96EX
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D04-B

- **Titolo:** Betional: formato dei livelli di prezzo non confermato con risposte reali
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D04 (#38), DT-026
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/38
- **Commit di riferimento:** d9c0597
- **Provider o componente:** src/betional/betionalMarkets.ts (buildExecutableBetionalMarket)
- **Descrizione tecnica:** Le risposte di Betional non sono documentate. Non sono confermati: i valori di `status` del mercato (il codice accetta solo «open» e quelli equivalenti già ammessi dal simulatore) e del runner (accettati «open» e «active», oppure campo assente; `null` è rifiutato), e `availableAmount` come stake di chi punta anche per LAY.
- **Impatto funzionale:** Con altri valori di `status` la simulazione rifiuta l'ordine; con un altro significato della quantità i LAY simulati si abbinano per importi sbagliati
- **Impatto finanziario potenziale:** Nessuno: riguarda la simulazione
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con una lettura autorizzata: Betional è BLOCKED fino all'autorizzazione dell'operatore (T&C 7.3)
- **Dipendenze:** RC-D04
- **Issue:** #63
- **Scheda:** RC-P03
- **PR prevista:** PR di RC-P03
- **Test richiesti:** T-P03-FU-01
- **Criteri di accettazione:** Formato confermato in sola lettura, oppure codice corretto
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione dell'operatore Betional
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D04-C

- **Titolo:** 96EX e Betional: ritardo degli ordini dal vivo e stake minimo non applicati nella simulazione
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D04 (#38), DT-026
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/38
- **Commit di riferimento:** d9c0597
- **Provider o componente:** src/ex96, src/betional, src/execution/SimulationOrderAdapter.ts
- **Descrizione tecnica:** Dal vivo le due case trattengono un ordine prima di abbinarlo: Betional pubblica `inPlayDelayMs` nel mercato (visto 5000), 96EX restituisce `betDelay` solo nella risposta all'invio. Il simulatore abbina subito. Inoltre il simulatore non applica lo stake minimo delle due case, che in REAL è controllato solo in `placeBet`: un ordine paper da 0,10 su Betional è accettato (revisione della #111, o-4).
- **Impatto funzionale:** Dal vivo la simulazione può abbinare a prezzi che dopo il ritardo non ci sarebbero più; accetta importi che la casa rifiuterebbe
- **Impatto finanziario potenziale:** Nessuno diretto: i risultati simulati possono essere migliori di quelli reali
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Risolto in RC-D05 (DT-027): Betional: `inPlayDelayMs` e minimo di 1 USD applicati. 96EX: minimo della casa applicato; il ritardo non è pubblicato, il limite è dichiarato nelle impostazioni e nell'ordine (FU-D05-A)
- **Dipendenze:** RC-D04
- **Issue:** #39
- **Scheda:** RC-D05
- **PR prevista:** PR di RC-D05
- **Test richiesti:** T-D05-FU-04
- **Criteri di accettazione:** L'ordine paper dal vivo è valutato dopo il ritardo della casa e lo stake sotto il minimo è rifiutato, oppure i limiti sono dichiarati all'utente
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** PR di RC-D05; tests/betional/betionalSnapshot.test.ts, tests/ex96/ex96Snapshot.test.ts e tests/execution/simulationRealism.test.ts (T-D05-FU-04)
- **Commit finale:** `75c733b` (PR #112)
- **Revisione indipendente:** giro 3 APPROVED su `d864c53` (commento 7967148684)
- **Data di chiusura:** 22/12/2026

### FU-D05-A

- **Titolo:** 96EX: ritardo degli ordini dal vivo non pubblicato prima dell'ordine
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D05 (#39), DT-027
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/39
- **Commit di riferimento:** 71d1940
- **Provider o componente:** src/ex96/ex96Parser.ts (buildExecutableMarket)
- **Descrizione tecnica:** 96EX restituisce `betDelay` solo nella risposta all'invio di un ordine. Nei dati che l'app legge non c'è: il simulatore abbina subito, più l'eventuale latenza scelta dall'utente, e lo scrive nel messaggio dell'ordine.
- **Impatto funzionale:** Dal vivo la simulazione può abbinare a prezzi che dopo un ritardo non ci sarebbero più; l'ordine lo segnala
- **Impatto finanziario potenziale:** Nessuno diretto: riguarda la simulazione
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con una lettura reale autorizzata; termini 96EX da verificare
- **Dipendenze:** RC-D05
- **Issue:** #64
- **Scheda:** RC-P04
- **PR prevista:** PR di RC-P04
- **Test richiesti:** T-P04-FU-02
- **Criteri di accettazione:** Ritardo trovato e applicato, oppure confermato non pubblicato
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente e termini di 96EX
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D05-B

- **Titolo:** Magic Markets: ritardo degli ordini dal vivo non pubblicato
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D05 (#39), DT-027
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/39
- **Commit di riferimento:** 71d1940
- **Provider o componente:** src/magicmarkets/MagicMarketsProvider.ts (getMarketData)
- **Descrizione tecnica:** La documentazione di `GET /v2/offers/` dice se la partita è in corso (`in_running`), non quanto un ordine viene trattenuto. Il simulatore abbina subito, più l'eventuale latenza scelta dall'utente, e lo scrive nel messaggio dell'ordine.
- **Impatto funzionale:** Dal vivo la simulazione può abbinare a prezzi che dopo un ritardo non ci sarebbero più; l'ordine lo segnala
- **Impatto finanziario potenziale:** Nessuno diretto: riguarda la simulazione
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Verificabile solo con una lettura reale autorizzata (G-04)
- **Dipendenze:** RC-D05
- **Issue:** #66
- **Scheda:** RC-P06
- **PR prevista:** PR di RC-P06
- **Test richiesti:** T-P06-FU-02
- **Criteri di accettazione:** Ritardo trovato e applicato, oppure confermato non pubblicato
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D05-C

- **Titolo:** Commissione per conto non distinguibile su Betfair, Betional, 96EX e Magic Markets
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-D05 (#39), DT-027
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/39
- **Commit di riferimento:** 71d1940
- **Provider o componente:** src/betfair, src/betional, src/ex96, src/magicmarkets (commissionAccount)
- **Descrizione tecnica:** La commissione per conto usa l'identificativo che l'adapter conosce: un'impronta del wallet di BetDEX, l'id dell'utente di 4casters e Golazo. Per le altre quattro case l'app non legge un identificativo del conto: vale la commissione della casa.
- **Impatto funzionale:** Con due conti della stessa casa e commissioni diverse, il P&L simulato usa per entrambi quella della casa
- **Impatto finanziario potenziale:** Nessuno diretto: riguarda la simulazione
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-L01, che riguarda saldo e commissioni
- **Dipendenze:** RC-D05
- **Issue:** #54
- **Scheda:** RC-L01
- **PR prevista:** PR di RC-L01
- **Test richiesti:** T-L01-FU-01
- **Criteri di accettazione:** Ogni ordine è liquidato con la commissione del suo conto, oppure il limite è dichiarato all'utente
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-D05-D

- **Titolo:** 4casters/Golazo: ordine REAL di 10 USD esatti trattato come sotto il minimo del book
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della PR #112 (RC-D05), o-5
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/112#issuecomment-7965739755
- **Commit di riferimento:** d92c814
- **Provider o componente:** src/fourcasters/FourcastersProvider.ts (rischio e quota americana arrotondati per difetto)
- **Descrizione tecnica:** Il percorso REAL arrotonda per difetto il rischio e la quota americana prima di confrontare il minimo di 10 USD a carico della controparte. Al limite, per esempio LAY 10 a 2,16, l'ordine diventa «só tomar», benché la guida dichiari valido `stake ≥ 10`. Il simulatore non arrotonda. Su 540.000 combinazioni provate dal revisore ne differiscono 372, quasi tutte LAY con stake 10.
- **Impatto funzionale:** Al limite del minimo il resto di un ordine REAL non resta nel book, mentre nella simulazione sì
- **Impatto finanziario potenziale:** Nessuna perdita: il resto non viene abbinato
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H12, che riguarda gli ordini 4casters; il percorso REAL è fuori dall'ambito di RC-D05
- **Dipendenze:** RC-D05
- **Issue:** #48
- **Scheda:** RC-H12
- **PR prevista:** PR di RC-H12
- **Test richiesti:** T-H12-FU-10
- **Criteri di accettazione:** REAL e simulazione danno lo stesso esito al limite del minimo, e la guida lo descrive
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-G03-A

- **Titolo:** Registratore mai usato su una sessione reale
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-G03 (#40), DT-028
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/40
- **Commit di riferimento:** 75c733b
- **Provider o componente:** src/browser/networkRedaction.ts, tests/fixtures/network
- **Descrizione tecnica:** Il registratore è provato con eventi simulati e con un Chromium vero su un sito locale. I nomi dei campi con dati personali usati davvero da Betfair, Betional e 96EX non sono confermati, e le fixture sono sintetiche.
- **Impatto funzionale:** Il formato reale può differire dalle fixture
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Un campo personale con un nome non previsto resterebbe leggibile nel file, che resta sul computer dell'utente
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Serve una registrazione di sola lettura autorizzata; per Betional anche il permesso della casa (T&C 7.3)
- **Dipendenze:** RC-G03
- **Issue:** #76
- **Scheda:** RC-G06
- **PR prevista:** PR di RC-G06
- **Test richiesti:** T-G06-FU-01
- **Criteri di accettazione:** Registrazione reale riletta: 0 segreti e 0 dati personali; differenze con le fixture corrette
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-G03-B

- **Titolo:** Traffico di worker, riquadri di altri siti e altre schede non registrato
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-G03 (#40), DT-028
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/40
- **Commit di riferimento:** 75c733b
- **Provider o componente:** src/browser/networkCapture.ts
- **Descrizione tecnica:** La sessione DevTools segue la scheda della casa e i riquadri dello stesso sito, come quello di `ex.96ex.one`. Non segue i worker, i riquadri di un altro sito, che hanno un processo proprio, né le altre schede.
- **Impatto funzionale:** Un catalogo costruito dalla registrazione può essere incompleto
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** RESOLVED
- **Motivazione dello stato:** Limite indicato nel file, come previsto dal criterio di accettazione
- **Dipendenze:** RC-G03
- **Issue:** #41
- **Scheda:** RC-G04
- **PR prevista:** PR di RC-G04
- **Test richiesti:** T-G04-FU-01
- **Criteri di accettazione:** Traffico registrato, oppure limite indicato nel file
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** Il file dice in `notRecorded` che cosa non contiene e il catalogo lo riporta (T-G04-FU-01, `tests/schema/catalog.test.ts`, `tests/browser/networkRecorder.test.ts`)
- **Commit finale:** commit della PR di RC-G04
- **Revisione indipendente:** revisione indipendente della PR di RC-G04
- **Data di chiusura:** 23/12/2026

### FU-G03-C

- **Titolo:** Segreto ripetuto in un testo libero e mai visto con un nome
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-G03 (#40), DT-028
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/40
- **Commit di riferimento:** 75c733b
- **Provider o componente:** src/browser/networkRedaction.ts
- **Descrizione tecnica:** Un segreto è riconosciuto dal nome del campo, dalla forma o perché già visto nella stessa registrazione. Una password corta digitata prima dell'avvio, e poi ripetuta dalla casa in una frase, non ha nessuno dei tre segni.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Caso raro; il file resta sul computer dell'utente e la guida chiede di rileggerlo prima di inviarlo
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** RESOLVED
- **Motivazione dello stato:** I testi liberi sono segnalati; la rilettura resta di una persona
- **Dipendenze:** RC-G03
- **Issue:** #41
- **Scheda:** RC-G04
- **PR prevista:** PR di RC-G04
- **Test richiesti:** T-G04-FU-02
- **Criteri di accettazione:** I testi liberi sono segnalati per la rilettura prima di diventare fixture o catalogo
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** `textsToReview` elenca i testi liberi, anche nei frame, nei percorsi e nei nomi dei parametri; la suite rifiuta una fixture con un testo non riletto (T-G04-FU-02, `tests/schema/catalog.test.ts`)
- **Commit finale:** commit della PR di RC-G04
- **Revisione indipendente:** revisione indipendente della PR di RC-G04
- **Data di chiusura:** 23/12/2026

### FU-G03-D

- **Titolo:** Indirizzi con un numero di versione e nomi di mercato
- **Data di individuazione:** 23/12/2026
- **Fonte originale:** Revisione indipendente giro 4 della #113 (commento 7972739637), o-14 e o-15
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/113#issuecomment-7972739637
- **Commit di riferimento:** eb374d5
- **Provider o componente:** src/browser/networkRedaction.ts
- **Descrizione tecnica:** In `/customer/api/v2/9912345` il numero di versione interrompe il legame con il nome personale e l'identificativo resta leggibile. In `/customer/v1/multi-market/…` è oscurata una parola del percorso, e in `["City",47972]` il numero.
- **Impatto funzionale:** Qualche nome di percorso o numero in meno nella registrazione
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Un identificativo del conto potrebbe restare leggibile in un indirizzo di questa forma; nessun indirizzo usato oggi da OpenBot la ha
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-G06: gli indirizzi veri si vedono solo con la prima registrazione reale
- **Dipendenze:** RC-G03, FU-G03-A
- **Issue:** #76
- **Scheda:** RC-G06
- **PR prevista:** PR di RC-G06
- **Test richiesti:** T-G06-FU-02
- **Criteri di accettazione:** Conto oscurato; nome del percorso e numero della selezione leggibili
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-G04-A

- **Titolo:** Schemi delle case scritti dal codice e mai confrontati con risposte vere
- **Data di individuazione:** 23/12/2026
- **Fonte originale:** PR di RC-G04 (#41), DT-029
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/41
- **Commit di riferimento:** ecc4495
- **Provider o componente:** src/schema/registry.ts
- **Descrizione tecnica:** I campi richiesti vengono dai lettori del codice, non da traffico osservato. Alcuni indirizzi di Betfair e la cancellazione di Betional sono noti ma la loro risposta non è controllata. Il blocco sta in memoria: un riavvio lo toglie. Un campo che il codice non richiede, o un valore dello stesso tipo con un altro significato, non è rilevato. Nella risposta di un ordine 96EX il mercato è riconosciuto da una cifra nella chiave, senza confronto con quello richiesto. Un rifiuto con campi non previsti (`errors`, `details`, `error` come oggetto) blocca fino al riavvio. Un catalogo Betfair con `results` vuoto e il contenitore rinominato vale come evento senza mercati: nessun rischio di mercato sbagliato, ma il cambio non è segnalato (revisione #114, giro 3, o-1 e o-3).
- **Impatto funzionale:** Se una casa risponde in una forma valida ma non prevista, gli ordini REAL verso quella casa restano bloccati
- **Impatto finanziario potenziale:** Nessuna perdita se il blocco è ingiustificato. Un cambio non rilevato può invece lasciare un ordine senza esito leggibile
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** BLOCKED
- **Motivazione dello stato:** Serve una registrazione di sola lettura autorizzata, la stessa di FU-G03-A
- **Dipendenze:** RC-G04, FU-G03-A
- **Issue:** #76
- **Scheda:** RC-G06
- **PR prevista:** PR di RC-G06
- **Test richiesti:** T-G06-FU-03
- **Criteri di accettazione:** Schemi confrontati con una registrazione reale per ogni casa autorizzata; differenze corrette con una nuova versione
- **Certificazione richiesta:** Livello 4
- **Autorizzazioni esterne:** Autorizzazione read-only dell'utente
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-G04-B

- **Titolo:** Blocco per cambio di formato visibile solo nel log e nell'ordine rifiutato
- **Data di individuazione:** 23/12/2026
- **Fonte originale:** Revisione indipendente giro 1 della #114 (commento 7983121295), o-6
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/114#issuecomment-7983121295
- **Commit di riferimento:** a94bb52
- **Provider o componente:** src/schema/SchemaGuard.ts, interfaccia e notifiche
- **Descrizione tecnica:** Quando una casa cambia il formato delle risposte, le capability diventano BLOCKED e gli ordini sono rifiutati, ma né il motore né l'interfaccia leggono quello stato: l'utente lo vede solo nel log o nel motivo dell'ordine rifiutato.
- **Impatto funzionale:** Il bot può restare senza inviare ordini a una casa prima che l'utente se ne accorga
- **Impatto finanziario potenziale:** Occasioni mancate, nessuna perdita diretta
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-M01, che riguarda supervisione e notifiche
- **Dipendenze:** RC-G04
- **Issue:** #55
- **Scheda:** RC-M01
- **PR prevista:** PR di RC-M01
- **Test richiesti:** T-M01-FU-06
- **Criteri di accettazione:** Una notifica per blocco e una per sblocco, con casa e campo, senza valori
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-G02-A

- **Titolo:** Saldo e mercati: una lettura fallita non si distingue da «nessun dato»
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-G02 (#34), DT-017
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/34
- **Commit di riferimento:** 790080e
- **Provider o componente:** getBalance e getMarkets di tutti gli adapter
- **Descrizione tecnica:** `getBalance` restituisce l'ultimo valore letto, o 0, anche se la lettura fallisce o la sessione manca; `getMarkets` restituisce `[]` se l'evento non è collegato o la lettura fallisce. L'errore finisce solo nel log. Dalla PR di RC-G02 un catalogo 96EX non letto non resta più in memoria: con la casa in errore ogni nuova risoluzione ripete le due letture; valutare un'attesa breve (revisione #102, giro 2, n-1).
- **Impatto funzionale:** Saldo mostrato e usato per lo stake in percentuale non aggiornato o a zero
- **Impatto finanziario potenziale:** Medio: uno stake in percentuale del saldo usa il valore vecchio; con saldo 0 non parte nulla. I limiti operativi di RC-B04 restano attivi
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H06; comportamento preesistente, fuori dall'ambito di RC-G02
- **Dipendenze:** RC-G02
- **Issue:** #43
- **Scheda:** RC-H06
- **PR prevista:** PR di RC-H06
- **Test richiesti:** T-H06-FU-03
- **Criteri di accettazione:** Lettura fallita → ProviderError o dato marcato come non aggiornato, in tutti gli adapter
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-G02-B

- **Titolo:** Betional: lettura pubblica degli eventi senza tempo massimo
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** PR di RC-G02 (#34), DT-017
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/34
- **Commit di riferimento:** 790080e
- **Provider o componente:** src/betional/BetionalProvider.ts (fetchEvent)
- **Descrizione tecnica:** La lettura dell'evento usa `fetch` senza un tempo massimo proprio. Il SIM ha un limite di 3 secondi; la risoluzione del mercato per una strategia attende invece quello predefinito della piattaforma.
- **Impatto funzionale:** Una strategia può attendere a lungo se il servizio non risponde
- **Impatto finanziario potenziale:** Basso: l'ordine parte solo dopo la lettura
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-H07; comportamento preesistente, fuori dall'ambito di RC-G02
- **Dipendenze:** RC-G02
- **Issue:** #44
- **Scheda:** RC-H07
- **PR prevista:** PR di RC-H07
- **Test richiesti:** T-H07-FU-02
- **Criteri di accettazione:** Servizio che non risponde → DATA_UNAVAILABLE entro un tempo documentato
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-G02-C

- **Titolo:** Harness RC-H01…H05 rossi dal blocco LIVE di RC-B03
- **Data di individuazione:** 22/12/2026
- **Fonte originale:** Revisione indipendente della PR #102, giro 1, o-3
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/pull/102#issuecomment-7939319884
- **Commit di riferimento:** 790080e
- **Provider o componente:** scripts/certification/rc-h01…h05-inprocess.cjs
- **Descrizione tecnica:** I cinque harness simulano un invio senza aprire prima il gate LIVE introdotto da RC-B03: l'invio è fermato e gli scenari sull'esito incerto falliscono (6, 9, 9, 10 e 11 FAIL, uguali su `790080e`). È già successo a `rc-b02`, corretto con la #100. Non girano in CI.
- **Impatto funzionale:** Gli scenari di esito incerto non si possono ripetere sull'artefatto
- **Impatto finanziario potenziale:** Indiretto: i test unitari e di integrazione degli stessi scenari restano verdi in CI
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Integrato nella scheda RC-G05, che versiona gli harness; preesistente
- **Dipendenze:** RC-B03
- **Issue:** #42
- **Scheda:** RC-G05
- **PR prevista:** PR di RC-G05
- **Test richiesti:** T-G05-FU-04
- **Criteri di accettazione:** Tutti gli harness in scripts/certification PASS sul bundle corrente, eseguiti in CI
- **Certificazione richiesta:** Livello 1
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-A37-A

- **Titolo:** Script Agent37 fuori repository e gestione manuale dello spazio disco
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Run Agent37 della #86 (ENOSPC)
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/86#issuecomment-7905615984
- **Commit di riferimento:** 3936b73
- **Provider o componente:** Agent37
- **Descrizione tecnica:** Gli script agent37-rc-h0*.sh non sono versionati; le directory run vanno rimosse a mano (ENOSPC osservato).
- **Impatto funzionale:** Riproducibilità delle evidenze
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** COVERED_BY_EXISTING_CARD
- **Motivazione dello stato:** Harness Agent37 versionato in RC-G05; risorse disco in RC-M02
- **Dipendenze:** —
- **Issue:** #42, #58
- **Scheda:** RC-G05, RC-M02
- **PR prevista:** PR di RC-G05
- **Test richiesti:** T-G05-FU-03
- **Criteri di accettazione:** Script versionato con controllo dello spazio libero e pulizia automatica
- **Certificazione richiesta:** Agent37
- **Autorizzazioni esterne:** Nessuna
- **Evidenze della risoluzione:** —
- **Commit finale:** —
- **Revisione indipendente:** —
- **Data di chiusura:** —

### FU-GOV-A

- **Titolo:** Conferma del proprietario della trascrizione del mandato del 21/12/2026
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #84 giro 2, o-8
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/84#issuecomment-7903989774
- **Commit di riferimento:** 1331345
- **Provider o componente:** Governance
- **Descrizione tecnica:** La trascrizione del mandato (c7903954209) era dell'implementatore.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Il mandato supplementare del proprietario del 21/12/2026, trascritto integralmente nella #4 (c7911910123), «integra tutte le disposizioni precedentemente approvate, compresa l'autonomia decisionale permanente prevista da AGENTS.md §13». Limite: proprietario e agente pubblicano con lo stesso account, quindi anche questa è una trascrizione dell'agente del messaggio ricevuto in sessione. Verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** —
- **Criteri di accettazione:** Conferma registrata
- **Certificazione richiesta:** —
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** Trascrizione integrale del mandato supplementare: https://github.com/zarbopiero963-droid/Openbot_/issues/4#issuecomment-7911910123
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-GOV-B

- **Titolo:** Priorità di ripresa di una PR sbloccata (BLOCKED)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #84 giro 2, o-9
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/84#issuecomment-7903989774
- **Commit di riferimento:** 1331345
- **Provider o componente:** AGENTS.md §13.6
- **Descrizione tecnica:** §13.6 stabilisce che la PR sbloccata resta in bozza finché nessun'altra PR di lavoro è attiva, ma non dice se riprende subito o secondo l'ordine cronologico.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Disposizione del proprietario del 21/12/2026 («APPROVAZIONE DEFINITIVA FU-GOV-B»), trascritta nella #4 (c7912414086) con la sua provenienza; integrata in AGENTS.md §13.6, nel Registro A (A-GOV-12) e in DT-006 dalla PR di RC-H04 (estensione documentale dichiarata, autorizzata dalla disposizione stessa). VERIFIED: revisione indipendente giro 2 APPROVED sullo SHA mergiato della #92 (c7919947223)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** PR #92 (RC-H04, #23)
- **Test richiesti:** Controllo automatico dei registri
- **Criteri di accettazione:** Regola in AGENTS.md §13.6, Registro A, DT-006 e #4
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** Proprietario (disposizione del 21/12/2026)
- **Evidenze della risoluzione:** Disposizione: https://github.com/zarbopiero963-droid/Openbot_/issues/4#issuecomment-7912414086; AGENTS.md §13.6; Registro A A-GOV-12; DT-006
- **Commit finale:** 83aa5cd (squash della #92, 21/12/2026; annotato dalla PR di RC-H05)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/92#issuecomment-7919947223
- **Data di chiusura:** 21/12/2026

### FU-GOV-C

- **Titolo:** Motivazione del nuovo registro 17 da annotare
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Revisione #84 giro 2, o-10
- **URL:** https://github.com/zarbopiero963-droid/Openbot_/issues/84#issuecomment-7903989774
- **Commit di riferimento:** 1331345
- **Provider o componente:** 17-registro-decisioni-tecniche.md
- **Descrizione tecnica:** Da annotare alla prossima modifica del registro.
- **Impatto funzionale:** Nessuno
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Annotata in DT-002 dalla #91; verificata dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri
- **Criteri di accettazione:** DT-002 completo
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** DT-002 aggiornato
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-DOC-A

- **Titolo:** Evidenze finali di DT-002 non annotate
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Censimento dei follow-up del 21/12/2026
- **URL:** docs/reconciliation/18-follow-up-register.md
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Documentazione e issue
- **Descrizione tecnica:** DT-002 chiedeva di annotare esito e CI alla prossima PR che modifica il registro; le #85 e #86 non l'hanno fatto.
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da la PR straordinaria di riconciliazione dei follow-up (#91); verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri (tests/docs)
- **Criteri di accettazione:** Registri e issue coerenti
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** DT-002: APPROVED c7903989774 su 80dd8cc, merge 1331345
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-DOC-B

- **Titolo:** Registri 04 e 07 con stati superati dopo RC-B01, RC-N03, RC-H02, RC-H03
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Censimento dei follow-up del 21/12/2026
- **URL:** docs/reconciliation/18-follow-up-register.md
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Documentazione e issue
- **Descrizione tecnica:** D-GEO-1, N2, D-WIN-1, D-AMB-2, A-GOV-03, A-N2, A-SEQ, A-GOV-04 non aggiornati.
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da la PR straordinaria di riconciliazione dei follow-up (#91); verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri (tests/docs)
- **Criteri di accettazione:** Registri e issue coerenti
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** Stati aggiornati con PR e merge
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-DOC-C

- **Titolo:** Corpo della Issue #4 fermo all'aggiornamento 4 del 20/12/2026
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Censimento dei follow-up del 21/12/2026
- **URL:** docs/reconciliation/18-follow-up-register.md
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Documentazione e issue
- **Descrizione tecnica:** Totali, sequenza, PR e follow-up superati.
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da la PR straordinaria di riconciliazione dei follow-up (#91); verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri (tests/docs)
- **Criteri di accettazione:** Registri e issue coerenti
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** Corpo riscritto dopo il merge con copia del precedente archiviata nel repository
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-DOC-D

- **Titolo:** Livello di evidenza «SIM / livello 2» attribuito all'harness in-process
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Censimento dei follow-up del 21/12/2026
- **URL:** docs/reconciliation/18-follow-up-register.md
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Documentazione e issue
- **Descrizione tecnica:** AGENTS.md §5: l'harness con trasporto simulato è livello 1 eseguito sull'artefatto installato.
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** MEDIA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da la PR straordinaria di riconciliazione dei follow-up (#91); verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri (tests/docs)
- **Criteri di accettazione:** Registri e issue coerenti
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** Errata pubblicate sulla #86 e sulla #87 (c7911271766); regola in AGENTS.md §14 e nel registro
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-DOC-E

- **Titolo:** Rapporto §10 della #83 non dichiarava pollReconcileLookup inutilizzato e il «rifiuto certo» NOT IMPLEMENTED
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Censimento dei follow-up del 21/12/2026
- **URL:** docs/reconciliation/18-follow-up-register.md
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Documentazione e issue
- **Descrizione tecnica:** Richiesta della revisione #83 giro 1 (o-1, o-3).
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da la PR straordinaria di riconciliazione dei follow-up (#91); verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri (tests/docs)
- **Criteri di accettazione:** Registri e issue coerenti
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** Precisazione pubblicata sulla #19 (c7911652989) nel commento di chiusura, e FU-G01-E registrato
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-DOC-F

- **Titolo:** Issue #18, #19, #20, #21 aperte dopo i merge
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Censimento dei follow-up del 21/12/2026
- **URL:** docs/reconciliation/18-follow-up-register.md
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Documentazione e issue
- **Descrizione tecnica:** Le PR #77, #83, #85, #86 non contenevano Closes; la #18 non aveva rapporto §10.
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P2
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da la PR straordinaria di riconciliazione dei follow-up (#91); verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri (tests/docs)
- **Criteri di accettazione:** Registri e issue coerenti
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** Rapporto §10 sulla #18 e chiusura motivata delle quattro issue; regola «Closes #n» in AGENTS.md §14
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-DOC-G

- **Titolo:** FU-H02-A usato con due significati
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Censimento dei follow-up del 21/12/2026
- **URL:** docs/reconciliation/18-follow-up-register.md
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Documentazione e issue
- **Descrizione tecnica:** Il §10 della #86 usava FU-H02-A per il riavvio Betional.
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da la PR straordinaria di riconciliazione dei follow-up (#91); verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri (tests/docs)
- **Criteri di accettazione:** Registri e issue coerenti
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** FU-H02-B assegnato; errata sulla #86, #21 e #4
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-DOC-H

- **Titolo:** Conteggi e storico superati (13-conteggio, README, 16-nextplay §13.6, issue #30, piè di pagina delle schede)
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Censimento dei follow-up del 21/12/2026
- **URL:** docs/reconciliation/18-follow-up-register.md
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Documentazione e issue
- **Descrizione tecnica:** Valori fotografati a date precedenti senza indicazione; issue #30 non allineata alla scheda RC-B06.
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da la PR straordinaria di riconciliazione dei follow-up (#91); verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri (tests/docs)
- **Criteri di accettazione:** Registri e issue coerenti
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** Conteggi aggiornati e controllo automatico in CI; issue #30 aggiornata
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

### FU-DOC-I

- **Titolo:** Mappatura sfalsata delle osservazioni della #80 e citazioni ambigue o-N senza giro
- **Data di individuazione:** 21/12/2026
- **Fonte originale:** Censimento dei follow-up del 21/12/2026
- **URL:** docs/reconciliation/18-follow-up-register.md
- **Commit di riferimento:** 6798f02
- **Provider o componente:** Documentazione e issue
- **Descrizione tecnica:** 13-conteggio descriveva o-2…o-5 della #80 in modo sfalsato; «o-1…o-5 della #83» senza giro.
- **Impatto funzionale:** Tracciabilità
- **Impatto finanziario potenziale:** Nessuno
- **Impatto sulla sicurezza:** Nessuno
- **Gravità:** BASSA
- **Priorità:** P3
- **Stato:** VERIFIED
- **Motivazione dello stato:** Corretto da la PR straordinaria di riconciliazione dei follow-up (#91); verificato dalla revisione indipendente della #91 (giro 3 APPROVED su b7fa0a9, albero identico allo squash)
- **Dipendenze:** —
- **Issue:** #4
- **Scheda:** —
- **PR prevista:** la PR straordinaria di riconciliazione dei follow-up (#91)
- **Test richiesti:** Controllo automatico dei registri (tests/docs)
- **Criteri di accettazione:** Registri e issue coerenti
- **Certificazione richiesta:** Documentale
- **Autorizzazioni esterne:** —
- **Evidenze della risoluzione:** ID univoci FU-* con PR, giro e commento in questo registro
- **Commit finale:** a592d49 (squash della #91, 21/12/2026; annotato dalla PR di RC-H04)
- **Revisione indipendente:** https://github.com/zarbopiero963-droid/Openbot_/issues/91#issuecomment-7912077494
- **Data di chiusura:** 21/12/2026

## 4. Test integrati nelle schede esistenti dai follow-up

Test aggiunti al Test Master Plan (`10-test-master-plan.md` §FU) e alle schede di destinazione. Ogni test è responsabilità della PR della scheda indicata.

| Test | Follow-up | Scheda | Obiettivo | Controprova |
|---|---|---|---|---|
| T-H06-FU-01 | FU-H01-A | RC-H06 | Un endpoint REST prima di un JSON-RPC senza ENDPOINT_NOT_EXECUTED fa fallire il test | Il test fallisce invertendo l'ordine degli endpoint senza la classificazione |
| T-G05-FU-01 | FU-H01-B | RC-G05 | Ogni scenario dell'harness asserisce il numero esatto di POST | Un retry iniettato fa fallire lo scenario |
| T-G05-FU-02 | FU-H01-C | RC-G05 | Harness eseguibile su Windows (cartella dati da `os.tmpdir()`) | Il job Windows fallisce con il percorso fisso |
| T-G05-FU-03 | FU-A37-A | RC-G05 | Script Agent37 versionato: controllo dello spazio libero e pulizia della cartella run | Spazio insufficiente simulato → BLOCKED, non PASS |
| T-G05-FU-04 | FU-G02-C | RC-G05 | Tutti gli harness versionati eseguiti in CI sul bundle corrente | Con il gate LIVE chiuso gli harness RC-H01…H05 falliscono (test rosso) |
| T-H06-FU-02 | FU-H01-D | RC-H06 | Lookup Betfair per customerRef implementato solo con lo schema ufficiale verificato | BLOCKED finché la documentazione (G-02) non è accessibile; mai PASS senza documentazione |
| T-H06-FU-03 | FU-G02-A | RC-H06 | Saldo e mercati: lettura fallita distinta da nessun dato | Con il codice di RC-G02 la lettura fallita restituisce 0 o [] (test rosso) |
| T-H11-FU-01 | FU-H03-E | RC-H11 | Attesa di take_only calcolata dall'invio anche per un ordine recuperato dal lookup | Sul codice attuale l'attesa parte dal recupero |
| T-H07-FU-01 | FU-H02-A | RC-H07 | 401/403 sull'istantanea Betional → NOT_SENT SESSION_UNAVAILABLE con 0 POST | Sul codice attuale la POST parte (test rosso) |
| T-H07-FU-02 | FU-G02-B | RC-H07 | Lettura degli eventi Betional con un tempo massimo | Senza limite la risposta bloccata non termina (test rosso) |
| T-C02-FU-01 | FU-H02-C | RC-C02 | Ordine adottato parzialmente abbinato: quantità abbinata e residua persistite; esposizione corretta dopo riavvio | Sul codice attuale il residuo non è persistito |
| T-N02-FU-02 | FU-N03-A | RC-N02 | Lock stale con PID riassegnato / EPERM permanente simulato: diagnosi e tempo di avvio documentati, nessuna perdita di dati | Senza diagnosi l'utente vede solo initialized false |
| T-O01-FU-01 | FU-N03-B | RC-O01 | I processi figli e2e vengono terminati in afterEach | Un figlio appeso resta vivo senza la correzione |
| T-N02-FU-01 | FU-N03-C | RC-N02 | Il test «fresh install» fallisce se il lock precede mkdir | Ordine invertito → test rosso |
| T-B05-FU-01 | FU-B01-A | RC-B05 | Login utente durante auto-relogin: esito chiaro senza ripetizione silenziosa | Comportamento attuale: fail-closed muto |
| T-B05-FU-02 | FU-B01-B | RC-B05 | Login utente fallito seguito da login non-utente: blocco geolocalizzazione mantenuto | Epoca non azzerata → blocco rimosso |
| T-H12-FU-01 | FU-H04-A | RC-H12 | Riconciliazione REAL al riavvio di un ordine 4casters/Golazo trovato, con identità completa (evento, mercato, selezione, lato, stake) | Sul codice di RC-H04 l'esito è «mismatch» |
| T-H12-FU-02 | FU-H04-B | RC-H12 | errorType 4casters → REJECTED con evidenza solo con garanzia documentata e lookup vuoto | Senza garanzia documentata il test esige UNKNOWN |
| T-H12-FU-03 | FU-H04-C | RC-H12 | Durata totale dei lookup dopo un esito incerto limitata e documentata | GET bloccate simulate: placeBet oltre il limite → test rosso |
| T-H12-FU-04 | FU-H04-E | RC-H12 | rejected_order_too_small: nessun reinvio automatico; REJECTED con evidenza solo con fonte documentata e lookup vuoto | Sul codice di e51ce5a parte un secondo POST fillAndKill (test rosso) |
| T-H12-FU-05 | FU-H04-F | RC-H12 | 401/403 al place con API key → NOT_SENT solo con garanzia documentata, altrimenti UNKNOWN con 1 POST | Classificazione NOT_SENT senza fonte → test rosso |
| T-H08-FU-01 | FU-H05-D | RC-H08 | 401/403 sull'istantanea 96EX → NOT_SENT SESSION_UNAVAILABLE con 0 POST, solo con evidenza | Sul codice di RC-H05 la POST parte (test rosso) |
| T-H08-FU-02 | FU-H05-E | RC-H08 | Helper legacy dell'esito incerto 96EX rimossi o allineati al confronto rigoroso | Un'adozione con lato mancante o tolleranza 0,05 fa fallire il test |
| T-H08-FU-03 | FU-H05-F | RC-H08 | Durata totale dell'istantanea e dei lookup 96EX limitata e documentata | GET bloccate simulate: placeBet oltre il limite → test rosso |
| T-N02-FU-07 | FU-C01-D | RC-N02 | windows-install-smoke entro il limite di tempo in dieci esecuzioni consecutive | Con il limite di 15 minuti un runner lento annulla il job |
| T-Q01-FU-04 | FU-R02-B | RC-Q01 | Ordine REAL incerto risolto con LIVE spento, senza operazioni mutative | Con il codice di RC-R02 la risoluzione chiede la modalità REAL |
| T-C03-FU-02 | FU-R02-C | RC-C03 | Settlement: ordine chiuso con quantità abbinata assente, per ogni casa | Con il codice di RC-R02 una riga 4casters abbinata senza `bet` diventa LAPSED |
| T-C02-FU-05 | FU-R02-D | RC-C02 | Piazzamento: esito chiuso senza quantità abbinata, per Magic Markets, Betional, 4casters e Golazo | Con il codice di RC-R02 la riga è salvata come chiusa |
| T-C03-FU-03 | FU-R02-E | RC-C03 | Magic Markets: lettura fallita di un ordine aperto da più di 6 minuti | Con il codice di RC-R02 la riga diventa LAPSED |
| T-C03-FU-04 | FU-C02-A | RC-C03 | Riga REAL con residuo aperto non più restituita dalla casa: segnalata e risolvibile | Con il codice di RC-C02 la riga resta ACCEPTED senza segnalazione |
| T-C03-FU-05 | FU-C02-B | RC-C03 | 96EX: offerta abbinata e liquidata ad app chiusa | Con il codice di RC-C02 la riga resta UNMATCHED |
| T-M01-FU-05 | FU-C02-C | RC-M01 | Notifica di un ordine REAL abbinato in parte | Con il codice di RC-C02 il messaggio mostra solo la stake richiesta |
| T-N02-FU-08 | FU-C03-A | RC-N02 | Scritture diverse dagli ordini con due processi sullo stesso database | Con il codice di RC-C03 l'ordine sparisce dal file |
| T-C04-FU-03 | FU-C03-B | RC-C04 | Liquidazione avviata da dentro il lock degli ordini: aspetta sé stessa | Con il codice di RC-C03 la liquidazione resta in attesa fino alla scadenza |
| T-C04-FU-04 | FU-C03-C | RC-C04 | File del database perso mentre l'app è aperta: ordini persi alla chiusura | Con il codice di RC-C03 il riavvio parte da un database vuoto senza avviso |
| T-N02-FU-09 | FU-C04-A | RC-N02 | Copie fatte prima dell'aggiornamento, con testi non oscurati | Con il codice di RC-C04 l'interfaccia non segnala quelle copie |
| T-Q01-FU-05 | FU-C04-B | RC-Q01 | Token nel percorso di un indirizzo non riconoscibile dalla forma | Con il codice di RC-C04 l'utente non vede che cosa resta scritto |
| T-Q01-FU-06 | FU-C04-C | RC-Q01 | Annullare una richiesta di ripristino già confermata | Con il codice di RC-C04 la richiesta non si può annullare |
| T-H11-FU-02 | FU-D01-A | RC-H11 | LAY reale su Magic: quota, stake, limiti, esito e recupero convertiti | Con il codice di RC-D01 il LAY è rifiutato |
| T-D04-FU-01 | FU-D01-B | RC-D04 | Ordine paper su Betional con id Futodds e Betional diversi | Con il codice attuale l'ordine è rifiutato |
| T-P06-FU-01 | FU-D01-C | RC-P06 | Prezzo di `against` nelle risposte reali | Con il prezzo letto come quota LAY i due lati non sono coerenti |
| T-D05-FU-01 | FU-D01-D | RC-D05 | Età dei prezzi di Magic Markets | Con 5 s applicati a `updated_ts` quasi ogni prezzo è rifiutato |
| T-P09-FU-01 | FU-D02-A | RC-P09 | Formato reale di mercati e prezzi BetDEX | Con i lati scambiati il book risulta incrociato |
| T-D05-FU-02 | FU-D02-B | RC-D05 | Ritardo degli ordini dal vivo di BetDEX nel simulatore | Con il codice di RC-D02 l'ordine è abbinato subito |
| T-P07-FU-01 | FU-D03-A | RC-P07 | Formato reale del book 4casters | Con il segno dello spread opposto le offerte dei due formati non coincidono |
| T-H12-FU-07 | FU-D03-B | RC-H12 | Prezzo dell'ordine 4casters uguale alla migliore offerta | Con il codice di RC-D03 l'ordine parte a −178 e non prende l'offerta a −179 |
| T-H12-FU-08 | FU-D03-C | RC-H12 | Offerte proprie e di prova nel segnale 4casters | Con il codice di RC-D03 il segnale usa il prezzo della propria offerta |
| T-D05-FU-03 | FU-D03-D | RC-D05 | Ritardo dal vivo e minimo del book 4casters nel simulatore | Con il codice di RC-D03 l'ordine è abbinato subito e il resto rimane |
| T-H12-FU-09 | FU-D03-E | RC-H12 | Handicap 4casters dal vivo nel segnale REAL | Con il codice di RC-D03 il segnale è dato |
| T-P04-FU-01 | FU-D04-A | RC-P04 | Formato reale dei livelli 96EX | Con aggiornamenti parziali i livelli del messaggio non sono quelli della pagina |
| T-P03-FU-01 | FU-D04-B | RC-P03 | Formato reale dei livelli Betional | Con un altro valore di `status` del runner le offerte sono scartate |
| T-D05-FU-04 | FU-D04-C | RC-D05 | Ritardo dal vivo e stake minimo di 96EX e Betional nel simulatore | Con il codice di RC-D04 l'ordine è abbinato subito |
| T-P04-FU-02 | FU-D05-A | RC-P04 | Ritardo degli ordini dal vivo di 96EX | Con il codice di RC-D05 l'ordine è abbinato senza ritardo, con l'avviso |
| T-P06-FU-02 | FU-D05-B | RC-P06 | Ritardo degli ordini dal vivo di Magic Markets | Con il codice di RC-D05 l'ordine è abbinato senza ritardo, con l'avviso |
| T-L01-FU-01 | FU-D05-C | RC-L01 | Commissione del conto per Betfair, Betional, 96EX e Magic Markets | Con il codice di RC-D05 vale la commissione della casa per entrambi i conti |
| T-H12-FU-10 | FU-D05-D | RC-H12 | Minimo di 10 USD 4casters al limite, REAL e simulazione | Con il codice di RC-D05 LAY 10 a 2,16 è «só tomar» in REAL e resta nel book in simulazione |
| T-G06-FU-01 | FU-G03-A | RC-G06 | Registrazione di una sessione reale | Con un nome di campo sconosciuto un dato personale resta leggibile |
| T-G04-FU-01 | FU-G03-B | RC-G04 | Traffico fuori dalla scheda principale | Con il codice di RC-G03 il traffico manca senza un avviso nel file |
| T-G04-FU-02 | FU-G03-C | RC-G04 | Segreto ripetuto in un testo libero e mai visto con un nome | Con il codice di RC-G03 il testo resta leggibile, senza segnalazione |
| T-G06-FU-02 | FU-G03-D | RC-G06 | Indirizzi con un numero di versione e nomi di mercato | Con il codice di RC-G03 il conto resta leggibile dopo `/customer/api/v2/` |
| T-G06-FU-03 | FU-G04-A | RC-G06 | Schemi confrontati con risposte vere | Con uno schema sbagliato gli ordini resterebbero bloccati senza un cambio della casa |
| T-M01-FU-06 | FU-G04-B | RC-M01 | Notifica del blocco per cambio di formato | Con il codice di RC-G04 il blocco si vede solo nel log e nell'ordine rifiutato |

## 5. Manutenzione

- Ogni PR aggiorna questo registro prima del merge per i follow-up che genera o chiude (AGENTS.md §14).
- I follow-up emersi dopo il merge si registrano al primo checkpoint e nella PR successiva.
- La tabella di riepilogo (§2) e le schede (§3) devono coincidere: lo verifica il controllo automatico.
