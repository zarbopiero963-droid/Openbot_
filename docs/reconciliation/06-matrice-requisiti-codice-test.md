# 06 — Matrice requisiti → codice → test

La catena completa (REQUISITO → FONTE → CODICE → INTERFACCIA → TEST → EVIDENZA → STATO → PR) è nel **Registro A** (`04-registri-A-I.md`).

Ogni lacuna del Registro C e ogni difetto aperto del Registro D ha una scheda di destinazione.

## Copertura (numeratore/denominatore)

- Requisiti del Registro A con uno stato: 30/30.
- Requisiti non completi con destinazione (scheda o punti successivi della sequenza): 26/26. I 4 completi senza PR residua sono A-GOV-01, A-GOV-11, A-R1A e A-SEC-DEP.
- Voci del Registro C con PR di destinazione: 15/15.
- Voci del Registro D APERTE, PARZIALI, ACCETTATE, DA DECIDERE o BLOCCATE con PR di destinazione: 28/28 (dopo la revisione 1: aggiunti D-AMB-6, D-LOW-1, D-LOW-2, D-GOL-KEY). Criterio del denominatore: difetti singoli con PR di destinazione; sono escluse la riga riepilogativa D-CR-OK (contabilità CodeRabbit, non un difetto) e D-WIN-1 (evidenza di N2, già conteggiata tramite #16/RC-N03). Contando tutte le righe con destinazione si ottengono 30/30: nessuna voce è priva di destinazione.
  - Le voci CORRETTE, RETTIFICATE, MITIGATE e i limiti documentati sono senza PR per definizione.
- Voci del Registro I con decisione: 16/16.
- Schede con test propri nelle sezioni 21–25: 62/62. Test del Test Master Plan presenti nella rispettiva scheda: 244/244 (verifica automatica; 217 prima della disposizione finale del 20/12/2026).
- Test con criterio misurabile definitivo: 244/244. Le 5 soglie prima PROPOSTE sono state approvate dal proprietario il 20/12/2026 e i test con soglia approvata sono ora 7/244 (T-C04-02, T-D05-02, T-D05-03, T-D05-04, T-M02-01, T-M02-02, T-M02-03; T-D05-04 nuovo, limite esatto 5 s); criteri iniziali non modificabili autonomamente, non PASS prima dell’esecuzione.
- Nota: la prima versione dichiarava 25/25 requisiti con destinazione; la revisione 1 (M-3) ha rilevato che il requisito UNAE era coperto solo in parte. Ora è coperto da RC-G03..G06.
