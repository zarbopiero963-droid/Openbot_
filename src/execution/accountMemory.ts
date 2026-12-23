/**
 * RC-G05 (UNAE 7): what an adapter remembers of the account in use (balance, limits, prices), kept apart by account.
 * Every reading passes the account: with another one, nothing learned from the previous account is left. A request
 * that was waiting when the account changed still holds the old memory, so its answer cannot reach the new one.
 */
export class AccountMemory<T extends object> {
  private account: string | undefined
  private memory: T

  constructor(private readonly empty: () => T) {
    this.memory = empty()
  }

  of(account: string): T {
    if (account !== this.account) {
      this.account = account
      this.memory = this.empty()
    }
    return this.memory
  }

  forget(): void {
    this.memory = this.empty()
  }
}

/** A house in the browser gives no account number: every sign-in counts as another account. */
export class SignIns {
  private number = 0

  /** To be told every status of the session, before it is replaced. */
  onStatus(previous: string, next: string): void {
    if (next !== previous && (next === 'disconnected' || next === 'expired')) this.number++
  }

  get account(): string {
    return `sign-in-${this.number}`
  }
}
