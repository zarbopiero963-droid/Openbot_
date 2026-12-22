# 19 — Matrice delle capability degli adapter

La tabella è generata da `tests/contract/providerContract.test.ts` a partire da `capabilities()` di ogni adapter; la suite fallisce se il documento non è aggiornato. Per riscriverla: `UPDATE_CAPABILITY_MATRIX=1 npx vitest run tests/contract`.

- **SUPPORTED**: la funzione è nell'adapter e ha una prova nella suite. Livello di evidenza 1 (mock deterministici, AGENTS.md §5): non è una certificazione con la casa reale, né in SIM, né in sandbox.
- **UNSUPPORTED**: la funzione manca. Il metodo comune lancia `UnsupportedCapability`; non restituisce mai un risultato vuoto.
- **BLOCKED**: manca una condizione esterna.

Golazo usa lo stesso adapter di 4casters; la compatibilità del servizio non è verificata (RC-H13).

<!-- generata:inizio -->
| Capability | betfair | betional | ex96 | betdex | magicmarkets | fourcasters | golazo | SIM |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `balance` | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | UNSUPPORTED |
| `markets` | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | UNSUPPORTED |
| `executableSnapshot` | SUPPORTED | SUPPORTED | SUPPORTED | UNSUPPORTED | SUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED |
| `placeOrder` | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED |
| `cancelOrder` | UNSUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | UNSUPPORTED |
| `openOrders` | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED |
| `orderHistory` | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED |
| `orderStatus` | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | UNSUPPORTED |
| `referenceLookup` | BLOCKED | UNSUPPORTED | UNSUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED |
| `settledResult` | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | SUPPORTED | UNSUPPORTED |

- betfair · `cancelOrder`: cancelamento não implementado
- betfair · `openOrders`: lista de ordens abertas não implementada
- betfair · `orderHistory`: histórico não implementado
- betfair · `referenceLookup`: documentação oficial da consulta por customerRef inacessível
- betional · `openOrders`: lista de ordens abertas não implementada
- betional · `orderHistory`: histórico não implementado
- betional · `referenceLookup`: a ordem é enviada sem referência própria
- ex96 · `openOrders`: lista de ordens abertas não implementada
- ex96 · `orderHistory`: histórico não implementado
- ex96 · `referenceLookup`: consulta por referência não implementada
- betdex · `executableSnapshot`: preços e quantidades executáveis não implementados
- betdex · `openOrders`: lista de ordens abertas não implementada
- betdex · `orderHistory`: histórico não implementado
- magicmarkets · `executableSnapshot`: preços com até cerca de 4 s de atraso (documentação oficial)
- magicmarkets · `placeOrder`: só apostas a favor em REAL: a aposta contra ainda não é enviada
- magicmarkets · `openOrders`: lista de ordens abertas não implementada
- magicmarkets · `orderHistory`: histórico não implementado
- fourcasters · `executableSnapshot`: preços e quantidades executáveis não implementados
- fourcasters · `openOrders`: lista de ordens abertas não implementada
- fourcasters · `orderHistory`: histórico não implementado
- fourcasters · `referenceLookup`: ainda não usada na recuperação automática
- golazo · `executableSnapshot`: preços e quantidades executáveis não implementados
- golazo · `openOrders`: lista de ordens abertas não implementada
- golazo · `orderHistory`: histórico não implementado
- golazo · `referenceLookup`: ainda não usada na recuperação automática
- SIM · `balance`: lido do banco local, fora do adapter SIM
- SIM · `markets`: lido do adapter da casa
- SIM · `executableSnapshot`: lido do adapter da casa
- SIM · `cancelOrder`: feito pelo ExecutionEngine no banco local (cancelSimulationOrder), ainda sem botão no app
- SIM · `openOrders`: lido do banco local, fora do adapter SIM
- SIM · `orderHistory`: lido do banco local, fora do adapter SIM
- SIM · `orderStatus`: lido do banco local, fora do adapter SIM
- SIM · `settledResult`: calculado pelo SettlementService com o placar e a comissão
<!-- generata:fine -->
