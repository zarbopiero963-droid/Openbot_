# 17 — Registro permanente delle decisioni tecniche

Registro istituito da AGENTS.md §13.5 (mandato del proprietario del 21/12/2026). Raccoglie le decisioni tecniche significative prese **autonomamente dall'agente** nel perimetro della roadmap approvata.

Le decisioni del proprietario non vengono duplicate qui: restano nel Registro A (`04-registri-A-I.md`) e nella Issue #4. Quando una voce attua un'autorizzazione del proprietario, la cita con il riferimento al commento e la tiene distinta dalle scelte autonome. Non si attribuiscono al proprietario decisioni che non ha espresso personalmente.

Origine delle decisioni:
- **AUT** = decisione autonoma dell'agente;
- **PROP** = autorizzazione esplicita del proprietario, citata solo come base.

## DT-001 — Attuazione di M-2 (RC-G01): rifiuti certamente precedenti all'invio

| Campo | Contenuto |
|---|---|
| Data | 21/12/2026 |
| Issue / PR | #19 / #83 (merge `2598f57`) |
| Base PROP | Il proprietario ha scelto l'opzione 1 su M-2: marcatore tipizzato, "mai inviato" solo con certezza dimostrabile dal codice, mai dal testo dell'errore né da un errore di rete, UNKNOWN/PENDING in assenza di evidenza. Il proprietario ha anche escluso l'opzione 3 da questa PR. |
| Problema | I rifiuti locali che precedono la chiamata di invio venivano persistiti come UNKNOWN permanenti. Bloccavano esposizione e reinvio pur essendo certamente mai trasmessi. |
| Alternative (AUT) | (a) stringa libera nel campo reason; (b) insieme chiuso di reason tipizzate e validate a runtime; (c) classificazione nell'engine in base al tipo di eccezione. |
| Decisione (AUT) | (b): `NotSentReason`, `notSentRejection()` e `NOT_SENT_REASONS`, applicati solo ai ritorni che precedono l'invio. Inoltre: NOT_SENT con un `betId` esterno è contraddittorio e diventa UNKNOWN. Il betslip di Magic Markets è una richiesta di quota (QUOTE_REFUSED). Sono state aggiunte guardie locali su importo non finito o ≤ 0 (Magic, 4casters, BetDEX, Betfair) e sull'importo arrotondato a zero (BetDEX). La reference 4casters incoerente diventa un NOT_SENT pre-invio invece di un'eccezione. |
| Motivazione | Una reason tipizzata e validata non può nascere dal testo di un errore. Le guardie impediscono di trasmettere ordini con importo invalido (§13.4, principi 1–3). Tutto ciò che segue l'invio resta fail-closed. |
| Rischi residui | o-1: il fallback multi-endpoint di Betfair, che va a RC-H01. o-2: un'eccezione in una lettura pre-invio produce UNKNOWN prudente, da trattare in FU-G01-M. o-3: le righe REJECTED legacy senza evidenza non bloccano il reinvio (limite noto). |
| Test | 75 test per provider e categoria; 11 test di engine (riavvio, concorrenza, tentativo precedente incerto). Controprove: 51 test falliti misurati dall'implementatore con i soli adapter di `69acf1d` e i file nuovi di M-2; 54 misurati dal revisore indipendente con tutta la `src/` di `69acf1d`. I due perimetri sono diversi e le misure non si contraddicono. Inoltre 5 mutazioni mirate rilevate. |
| Evidenze | Checkpoint PR #83 7903563453; revisione indipendente APPROVED, commento 7903600126; CI PR 6/6 success su `e694a26`. |
| Follow-up | FU-G01-M (gestione manuale assistita degli ordini incerti, opzione 3), registrato in `13-conteggio-pr.md`. |

## DT-002 — Coerenza di AGENTS.md §13 con le sezioni esistenti

| Campo | Contenuto |
|---|---|
| Data | 21/12/2026 |
| Issue / PR | #4 / PR straordinaria di governance (fuori numerazione) |
| Base PROP | Mandato del proprietario del 21/12/2026: autorizzazione esplicita a modificare AGENTS.md solo per l'autonomia decisionale tecnica e la continuità della roadmap. |
| Problema | Alcune regole esistenti contraddicevano il mandato: §1 (escalation di ogni ambiguità), §11 (stop per ogni cambio di ambito o fallimento), §12.7 (nessuna estensione di ambito), e la regola di §2 su una sola PR attiva in presenza di schede BLOCKED. |
| Alternative (AUT) | (a) riscrivere le sezioni 1–12; (b) aggiungere la §13 con una clausola di precedenza limitata alle decisioni tecniche e brevi rimandi nelle sezioni in conflitto (§1, §2, §11, §12.7). |
| Decisione (AUT) | (b): nessun requisito esistente viene rimosso. La §13 prevale solo sulle decisioni puramente tecniche; il 13.7 elenca le materie riservate al proprietario, per cui valgono sempre le sezioni 1–12. Una PR bloccata solo da fattori esterni diventa bozza BLOCKED e non conta più come PR attiva. |
| Motivazione | Minima modifica del testo esistente, con preservazione integrale dei vincoli di sicurezza, finanziari, di revisione e di CI. |
| Rischi residui | Interpretazione del confine tra "tecnico" e "sostanziale": nei casi dubbi si applica il 13.7 (owner). |
| Test | Verifica documentale; revisione indipendente in una nuova sessione. |
| Evidenze | Mandato integrale nella #4, commento 7903954209. Revisione indipendente giro 1: CHANGES REQUESTED (commento 7903939477; M-1…M-3 e o-1…o-7 corretti in un unico commit). L'esito finale e la CI sullo SHA finale vanno annotati qui alla prossima PR che modifica il registro (§13.8). |
| Follow-up | — |

### DT-002 — Corrispondenza mandato → AGENTS.md §13

Mandato integrale: #4, commento 7903954209 (14 punti).

| Punto del mandato | Dove è recepito |
|---|---|
| 1. Completamento PR #83 (opzione 1, NEVER_SENT tipizzato, UNKNOWN/PENDING negli ambigui, verifiche) | Procedurale ed eseguito: PR #83, merge `2598f57`, DT-001 |
| 2. PR documentale straordinaria, autorizzazione a modificare AGENTS.md, fuori numerazione | Procedurale: PR #84; intestazione §13; `13-conteggio-pr.md` (riga fuori conteggio) |
| 3. Autonomia decisionale: 8 azioni con alternative multiple; più alternative non bastano per sospendere | 13.1 (le 8 azioni compaiono una per una) |
| 4. 22 decisioni tecniche autorizzate; non chiedere scelte puramente tecniche | 13.2 (tutte le 22 voci, con le precisazioni su schema, dipendenze e suddivisione); 13.1, ultimo punto |
| 5. Revisioni: 6 azioni, indipendenza del revisore, limiti, correzione senza attesa | 13.3 |
| 6. 10 principi in ordine; fail-closed; non verificabile → classificato o disabilitato; mai PASS senza evidenze | 13.4 |
| 7. Registro: 11 campi, riuso dei registri esistenti, distinzione AUT/PROP, nessuna attribuzione impropria | 13.5; questo file (le decisioni del proprietario restano nel Registro A e nella #4) |
| 8. Continuità: 16 passi testuali; nessuna conferma intermedia; completamento = avvio della successiva | 13.6, passi 1–16 (stessa numerazione e ordine del mandato) e punto successivo |
| 9. Blocchi: 5 azioni; BLOCKED → prima scheda indipendente; nessun aggiramento, chiusura artificiale o merge con blocker | 13.6 (blocchi), più la regola della bozza BLOCKED rispetto alla §2 (DT-002, M-3) |
| 10. 13 materie riservate; non riproporre decisioni autorizzate | 13.7 (le 13 voci; alcune accorpate senza perdita: "finanziarie o budget", "obiettivi o roadmap") |
| 11. Continuità tra sessioni: 9 voci; checkpoint persistente se manca la ripresa automatica | 13.8 (le 9 voci) più §12 invariato |
| 12. 17 vincoli permanenti | 13.9 (tutte le voci; "nessuna scommessa reale" e "nessuna operazione finanziaria reale" in una sola riga) |
| 13. Verifica della PR AGENTS.md (coerenza, revisione, CI, merge, post-merge, #4) | Procedurale: questa PR, revisione indipendente in una nuova sessione, checkpoint nella #4 |
| 14. Sequenza A–F | Procedurale: checkpoint #4 7903891840; `13-conteggio-pr.md` (prossima scheda RC-H01) |

## DT-003 — RC-H01: quando un endpoint Betfair successivo è ammesso

| Campo | Contenuto |
|---|---|
| Data | 21/12/2026 |
| Issue / PR | #20 / #85 |
| Origine | AUT (AGENTS.md §13.1–13.2). Base: scheda RC-H01 approvata (§14: "endpoint successivi ammessi solo se l'errore precedente prova il mancato invio"). |
| Problema | Definire con certezza quali risposte provano che la chiamata non è stata eseguita. La documentazione ufficiale Betfair non è accessibile (HTTP 403, Registro G). |
| Alternative | (a) nessun fallback: qualsiasi risposta ferma la catena; (b) fallback su HTTP 404/405; (c) fallback solo sugli errori di protocollo JSON-RPC 2.0 −32700/−32600/−32601, con status HTTP ricevuto, su tutte le chiamate del lotto e **solo per gli attempt JSON-RPC**: dopo la revisione #85, M-1, un endpoint REST non è mai provato non eseguito. |
| Decisione | (c). La specifica pubblica JSON-RPC 2.0 definisce questi codici come chiamata non eseguita. (b) è scartata perché un gateway può rispondere 404 dopo l'elaborazione, quindi non è una prova. Nessuna classificazione si basa sul testo del messaggio. Un unico trasporto per ogni POST mutativa. `customerRef` obbligatorio dal `clientReference`. Successo senza `betId` → PENDING. Dati di posizione usati solo con lo stesso `betId`. |
| Motivazione | §13.4, principi 1–3: nessun doppio ordine. Preserva il fallback per gli endpoint che non esistono sul sito BR. |
| Rischi residui | Più esiti UNKNOWN sul sito BR se il primo endpoint risponde con errori diversi dai codici di protocollo. Il lookup per `customerRef` non è disponibile (BLOCKED, documentazione HTTP 403): UNKNOWN permanente fino a FU-G01-M o a una scheda di lookup verificata (RC-P01/RC-P02). |
| Test | `tests/betfair/betfairSingleSend.test.ts` e `betfairUncertainRestart.test.ts`. Controprova: i test nuovi falliscono sul codice di `main` `1331345`; i test M-1 falliscono su `56e06a3`. Harness in-process `scripts/certification/rc-h01-inprocess.cjs` sul bundle compilato. |
| Mappatura della scheda (AUT) | T-H01-04 («errore pre-invio provato, sessione assente → fallback consentito e registrato») è **reinterpretato**. La sessione assente è già fermata da `BetfairProvider` con NOT_SENT, prima di qualsiasi endpoint, per cui non esiste un fallback da registrare. L'unico errore provato non eseguito che consente il fallback è l'errore di protocollo JSON-RPC su un endpoint JSON-RPC; il test lo copre e verifica la registrazione nel log. T-H01-05 copre i 4 «primi invii incerti» raggiungibili per ciascuno dei 3 trasporti: endpoint BR 0–2 ed endpoint globale sul sito internazionale. `etx-json-rpc-aping` e l'endpoint globale non sono più raggiungibili sul sito BR dopo una risposta REST. |
| Evidenze | PR #85, merge `9dc14a8` (squash di `d91797e`). Revisione indipendente: giro 1 CHANGES REQUESTED (M-1, commento 7904576063), giro 2 APPROVED su `d91797e` (commento 7904986020). CI PR 6/6 success su `d91797e`. Agent37 v3 37 PASS / 0 FAIL (commento 7904961239). |
| Follow-up | Lookup per `customerRef` → RC-P01/RC-P02 (read-only autorizzato) o FU-G01-M. |

## DT-004 — RC-H02: come identificare l'ordine Betional dopo un esito incerto

| Campo | Contenuto |
|---|---|
| Data | 21/12/2026 |
| Issue / PR | #21 / PR RC-H02 |
| Origine | AUT (AGENTS.md §13.1–13.2). Base: scheda RC-H02 approvata (§14: lookup per mercato/selezione/lato/stake/quota/finestra temporale con match rigoroso; ambiguità → UNKNOWN). |
| Problema | Betional non accetta un riferimento del cliente nel corpo dell'ordine e non ha API pubblica documentata (Registro F): l'ordine creato da un invio incerto si può riconoscere solo dai suoi attributi. Un ordine identico già esistente (stessa strategia ripetuta, inserimento manuale) verrebbe scambiato per il nostro. Non esiste un campo temporale con evidenza (nessun campo di data nei dati osservati né nel codice), quindi una «finestra temporale» basata sull'orario non è verificabile. |
| Alternative | (a) solo UNKNOWN, nessun lookup; (b) match upstream I-03 (campi assenti accettati, tolleranza 0,05 su stake e quota); (c) match rigoroso più una finestra basata su un campo orario dell'ordine; (d) match rigoroso più **istantanea degli id prima dell'invio**: è nostro solo un ordine assente dall'istantanea. |
| Decisione | (d). Prima della POST unica, una GET `/api/orders?limit=30` (endpoint interno già usato dall'upstream I-03, stessa famiglia di `/api/orders?ids=` già in uso) registra gli id esistenti. L'istantanea è valida solo se la risposta ha una forma riconosciuta (array o `{offers}`), è più corta della pagina (30) e ogni riga ha un id. Dopo un esito incerto (qualsiasi `!ok`, oppure `ok` senza l'ordine): fino a 3 GET a 1,2 s; si adotta l'ordine solo se **esattamente uno** corrisponde con evento, mercato, runner e lato presenti e uguali, stake entro 0,005 e quota uguale a quelle inviate, e non è nell'istantanea. Istantanea incompleta, più candidati, candidato senza id, lista non riconosciuta o vuota → UNKNOWN. Un ordine adottato dal lookup **non viene mai cancellato automaticamente** (revisione #86, M-1): se è aperto e la strategia non chiede PERSIST resta UNMATCHED e tracciato, perché la sua identità non è provata da un riferimento del cliente. La cancellazione automatica resta solo per un ordine confermato dalla risposta alla POST. Mai una seconda POST; mai REJECTED per un errore HTTP (RC-G01 M-2). (c) è scartata perché nessun campo orario ha evidenza (§3.2: non inventare); (b) per la permissività; (a) perché la scheda chiede il lookup. |
| Motivazione | §13.4, principi 1–3: nessun doppio ordine e nessuna operazione mutativa su un ordine non provato; fail-closed. |
| Mappatura della scheda (AUT) | La «finestra temporale» della scheda (§14) è **sostituita** dall'istantanea pre-invio: nessun campo orario degli ordini Betional ha evidenza, mentre l'assenza dall'istantanea completa è una prova di novità verificabile. T-H02-04 («riconciliato al lookup») è coperto dall'adozione rigorosa; la cancellazione automatica di un ordine adottato è esclusa (M-1). |
| Rischi residui | **Adozione di un ordine altrui (revisione #86, M-1).** Un ordine identico creato tra l'istantanea e il lookup da un'altra fonte (inserimento manuale, un'altra istanza sullo stesso conto, un ordine UNKNOWN precedente di un'altra strategia che compare in ritardo nella lista) può essere adottato: il suo id viene associato alla riga e il suo esito alla strategia. Il rischio è limitato a una finestra di pochi secondi e a un ordine con gli stessi evento, mercato, runner, lato, stake e quota; con due candidati la scelta è ambigua → UNKNOWN. Mitigazione implementata: nessuna cancellazione automatica di un ordine adottato, quindi nessuna operazione mutativa su un ordine non provato. La verifica resta all'operatore (messaggio «Confira em Minhas apostas»). **Ipotesi da verificare in RC-P03 (o-1):** la completezza «meno di 30 righe» presuppone che il server rispetti `limit=30` e non filtri la lista (per esempio per stato); se la lista fosse filtrata, un ordine preesistente escluso dall'istantanea ma presente nel lookup potrebbe essere adottato (stessa mitigazione: nessuna cancellazione). Una GET in più prima di ogni invio reale (latenza). Con più di 29 ordini in lista l'istantanea è incompleta e l'esito incerto resta UNKNOWN. Se la lista non è ordinata dal più recente, l'ordine nuovo può non comparire → UNKNOWN (sicuro). Un ordine Betional con stato `failed` letto dopo l'invio resta persistito UNKNOWN: nessun codice di rifiuto certo è documentato (`CERTAIN_REJECTION_CODES.betional` vuoto). Nessun lookup per riferimento del cliente: dopo un riavvio la riconciliazione resta `unsupported` (UNKNOWN permanente, procedura operatore o FU-G01-M). Lettura reale della lista non verificata: RC-P03 (BLOCKED, T&C 7.3). |
| Test | `tests/betional/betionalUncertain.test.ts` (T-H02-01…05, negativi, matrice di fault injection 4 × 5, helper) e `tests/betional/betionalUncertainRestart.test.ts` (engine e storage reali, riavvio). Controprova sulla head finale `e9b4034` (misura ripetuta per o-5 della revisione #86, giro 2): 58 test su 72 falliscono con il `BetionalProvider` di `main` `9dc14a8`. Il valore 57/70 era stato misurato su `14c4810`, prima dei test aggiunti per M-1. Mutazioni sulle guardie (istantanea incompleta, tolleranza stake, ordine preesistente, pagina piena, forma non riconosciuta, controllo nel provider, evento assente): 7/7 rilevate su `14c4810`. Harness in-process `scripts/certification/rc-h02-inprocess.cjs` sull'artefatto Linux di `e9b4034` installato su Agent37: 10/10; controprova sul bundle di `main` 1/9. |
| Evidenze | PR #86, squash `3936b73` dalla head `e9b4034`. Revisione indipendente: giro 1 CHANGES REQUESTED (commento 7905490703, M-1), giro 2 APPROVED su `e9b4034` (commento 7905678862). CI PR 6/6; post-merge Linux 50758849563 e Windows 50758850183 success al primo tentativo. Agent37 36 PASS / 0 FAIL (commento 7905999134). Rapporto §10: #86, commento 7906189636. |
| Follow-up | Lettura REAL read-only della lista ordini e verifica dell'ipotesi su `limit` e filtri → RC-P03 (condizionata). Gestione manuale assistita → FU-G01-M. FU-H02-A (o-2 della revisione #86): un'istantanea con HTTP 401/403 potrebbe fermare l'invio come `NOT_SENT SESSION_UNAVAILABLE` prima della POST; non implementato (oggi si invia e un esito incerto resta UNKNOWN), da valutare con le schede di sessione Betional. o-6 (revisione #86, giro 2): un ordine adottato dal lookup e parzialmente abbinato diventa ACCEPTED e il residuo aperto non è tracciato. È la semantica preesistente del flusso Betional; da valutare con FU-G01-M. |

## DT-005 — RC-H03: request_uuid stabile e lookup Magic Markets per un esito incerto

| Campo | Contenuto |
|---|---|
| Data | 21/12/2026 |
| Issue / PR | #22 / PR RC-H03 |
| Origine | AUT (AGENTS.md §13.1–13.2). Base: scheda RC-H03 approvata (request_uuid stabile, lookup `tracked/{uuid}`, D-AMB-2, I-04), contratto RC-G01 e decisione M-2 del proprietario (#83, opzione 1). |
| Problema | Il provider generava un `request_uuid` nuovo a ogni chiamata, scollegato dal riferimento salvato dall'engine prima dell'invio. Qualsiasi esito non `ok` o senza `order_id` diventava REJECTED. Il client riconosceva l'idempotenza con HTTP 409, mentre la documentazione ufficiale (`https://magicmarkets.com/llms-full.txt`, copia di lavoro sha256 `15cd4184…8bd9`) documenta 400 `order_already_created` con `data.order_id`. Esiste un endpoint ufficiale di sola lettura, `GET /v2/orders/tracked/{uuid}/` (200 con l'ordine, 404 se non esiste, 400 se l'UUID non è valido). |
| Alternative | (a) solo UNKNOWN, nessun lookup; (b) nuovo POST con lo stesso UUID per sfruttare l'idempotenza documentata; (c) lookup di sola lettura su `tracked/{uuid}` con l'UUID persistito; (d) lookup per attributi nella lista degli ordini, come per Betional. |
| Decisione | (c). Il `request_uuid` è il riferimento del cliente persistito dall'engine. `createClientReference()` restituisce un UUID; un riferimento esadecimale a 32 cifre viene normalizzato nella forma con trattini; un riferimento non valido → `NOT_SENT CLIENT_REFERENCE_INVALID`, prima di qualsiasi chiamata al betslip. Il client riconosce `order_already_created` dal codice (400 documentato, 409 per compatibilità) e legge l'ordine indicato. Se `order_id` manca dopo l'unico POST: fino a 3 lookup `tracked/{uuid}` a 1,5 s. Ordine trovato → flusso normale con quell'ordine (stato, fill, cancellazione già esistenti). REJECTED solo con un rifiuto documentato (HTTP 400 `validation_error` o `no_available_customer_credit`) confermato da 404 su **ogni** lookup; il codice è registrato in `CERTAIN_REJECTION_CODES.magicmarkets`. Ogni altro caso (trasporto, 5xx, 401/403, codice sconosciuto, `order_already_created` senza lettura dell'ordine, lookup in errore, lookup misti) → UNKNOWN senza `betId`, con il `request_uuid` nel messaggio per l'operatore. I retry di trasporto interni del client riusano lo stesso UUID: per documentazione non possono creare un secondo ordine. (b) è scartata perché un secondo POST dopo un esito incerto è vietato da AGENTS.md §4, anche se idempotente. (d) è scartata perché esiste un identificatore ufficiale. (a) è scartata perché la scheda chiede il lookup. |
| Motivazione | §13.4, principi 1–3 e 5: nessun doppio ordine, uso dell'API ufficiale documentata, fail-closed; un rifiuto diventa certo solo con evidenza documentata e verificata. |
| Mappatura della scheda (AUT) | T-H03-01 → UNKNOWN e un solo POST per 16 esiti incerti. T-H03-02 → ordine con id: comportamento invariato. T-H03-03 → lookup 404 senza rifiuto documentato: UNKNOWN. T-H03-04 → ordine recuperato dal lookup nella stessa esecuzione. La riconciliazione al riavvio con `tracked/{uuid}` (implementare `OrderReferenceLookup` e lo scheduler REAL per Magic) **non** è in questa scheda: al riavvio la riconciliazione resta `unsupported` e la riga UNKNOWN non viene reinviata (follow-up FU-H03-A). |
| Rischi residui | Il comportamento reale di `tracked/{uuid}` e dei codici di errore non è verificato: solo documentazione e mock (livello 1). La certificazione REAL è condizionata e BLOCKED (ToS 27.1/5.7, RC-P06). Un ordine creato ma non ancora visibile al terzo lookup resta UNKNOWN (sicuro). Un 404 con codice diverso da `not_found` è trattato come errore di lookup (prudente). |
| Test | `tests/magicmarkets/magicUncertainOrder.test.ts` (61: UUID stabile, T-H03-01…04, negativi, mappatura degli stati, matrice di fault injection 5 × 4), `tests/magicmarkets/magicApiOrders.test.ts` (10: client HTTP con fetch simulato, 400/409 `order_already_created`, tracked 200/404/400/5xx, retry con lo stesso UUID), `tests/magicmarkets/magicUncertainRestart.test.ts` (engine e storage reali, riavvio), più `providerNotSentContract` e `placeResultStatus`. Controprova: 55 test su 178 falliscono con `MagicMarketsProvider`, `MagicApi` e `placeResultStatus` di `main` `3936b73`. Mutazioni mirate: 6/6 rilevate (rifiuto senza conferma del lookup, rifiuto con status diverso da 400, lookup in errore trattato come assente, guardia del riferimento, 404/400 del tracked, riconoscimento di `order_already_created`). Harness in-process `scripts/certification/rc-h03-inprocess.cjs` sul bundle compilato, con `MagicApi` e `MagicMarketsProvider` reali e `fetch` simulato: 10/10; controprova sul bundle di `main` `3936b73`: 2/10 (passano solo il 409 già gestito e la risposta ok invariata). Suite completa: 819 PASS / 1 skipped (baseline `main`: 746 / 1). |
| Evidenze | PR RC-H03, CI e revisione indipendente (da annotare al merge). |
| Follow-up | FU-H03-A: riconciliazione al riavvio degli ordini Magic UNKNOWN tramite `tracked/{uuid}` (`OrderReferenceLookup` e scheduler REAL), da collocare con FU-G01-M; REAL BLOCKED (ToS 27.1/5.7). Certificazione REAL read-only → RC-P06 (condizionata). |
