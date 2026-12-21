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
| Test | 75 test per provider e categoria; 11 test di engine (riavvio, concorrenza, tentativo precedente incerto); controprove: 51 test falliti sugli adapter precedenti e 5 mutazioni mirate rilevate. |
| Evidenze | Checkpoint PR #83 7903563453; revisione indipendente APPROVED, commento 7903600126; CI PR 6/6 success su `e694a26`. |
| Follow-up | FU-G01-M (gestione manuale assistita degli ordini incerti, opzione 3), registrato in `13-conteggio-pr.md`. |

## DT-002 — Coerenza di AGENTS.md §13 con le sezioni esistenti

| Campo | Contenuto |
|---|---|
| Data | 21/12/2026 |
| Issue / PR | #4 / PR straordinaria di governance (fuori numerazione) |
| Base PROP | Mandato del proprietario del 21/12/2026: autorizzazione esplicita a modificare AGENTS.md solo per l'autonomia decisionale tecnica e la continuità della roadmap. |
| Problema | Alcune regole esistenti contraddicevano il mandato: §1 (escalation di ogni ambiguità), §11 (stop per ogni cambio di ambito o fallimento), §12.7 (nessuna estensione di ambito), e la regola di §2 su una sola PR attiva in presenza di schede BLOCKED. |
| Alternative (AUT) | (a) riscrivere le sezioni 1–12; (b) aggiungere la §13 con una clausola di precedenza limitata alle decisioni tecniche e brevi rimandi nelle sezioni in conflitto. |
| Decisione (AUT) | (b): nessun requisito esistente viene rimosso. La §13 prevale solo sulle decisioni puramente tecniche; il 13.7 elenca le materie riservate al proprietario, per cui valgono sempre le sezioni 1–12. Una PR bloccata solo da fattori esterni diventa bozza BLOCKED e non conta più come PR attiva. |
| Motivazione | Minima modifica del testo esistente, con preservazione integrale dei vincoli di sicurezza, finanziari, di revisione e di CI. |
| Rischi residui | Interpretazione del confine tra "tecnico" e "sostanziale": nei casi dubbi si applica il 13.7 (owner). |
| Test | Verifica documentale; revisione indipendente in una nuova sessione. |
| Evidenze | Da completare con l'esito della revisione e della CI della PR. |
| Follow-up | — |
