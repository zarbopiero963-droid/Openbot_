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
| Evidenze | PR RC-H01, CI e revisione indipendente (da annotare al merge). |
| Follow-up | Lookup per `customerRef` → RC-P01/RC-P02 (read-only autorizzato) o FU-G01-M. |
