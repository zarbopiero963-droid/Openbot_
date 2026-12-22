import type { Bookmaker, CapabilityDeclaration, ProviderCapabilities, ProviderCapability } from '@bolt-types/index'

/** Every ProviderCapability, for the declarations and the contract suite. */
export const PROVIDER_CAPABILITIES: readonly ProviderCapability[] = [
  'balance',
  'markets',
  'executableSnapshot',
  'placeOrder',
  'cancelOrder',
  'openOrders',
  'orderHistory',
  'orderStatus',
  'referenceLookup',
  'settledResult'
]

export type ProviderErrorKind =
  /** The adapter cannot do it: nothing was asked to the provider. */
  | 'UNSUPPORTED_CAPABILITY'
  /** The user has not supplied the credential yet. */
  | 'NOT_CONFIGURED'
  /** No usable session with the provider. */
  | 'NOT_CONNECTED'
  /** The provider did not accept the login, or could not be asked. */
  | 'LOGIN_FAILED'
  /** The provider answered, and what was asked is not in its answer. */
  | 'NOT_FOUND'
  /** The provider gave no usable answer: nothing is known about what was asked. */
  | 'DATA_UNAVAILABLE'

/** Error of an adapter. `kind` is for the code, the message for the user. Never an order outcome (RC-G01). */
export class ProviderError extends Error {
  constructor(readonly kind: ProviderErrorKind, message: string) {
    super(message)
    this.name = 'ProviderError'
  }
}

/** Thrown in place of an empty result, which would read as "the provider has none" (AGENTS.md §4). */
export class UnsupportedCapability extends ProviderError {
  constructor(readonly provider: Bookmaker | 'simulation', readonly capability: ProviderCapability, reason = '') {
    super('UNSUPPORTED_CAPABILITY', `${provider}: função não disponível (${capability})${reason && ` — ${reason}`}`)
    this.name = 'UnsupportedCapability'
  }
}

type Unavailable = Omit<CapabilityDeclaration, 'status'> & { status: Exclude<CapabilityDeclaration['status'], 'SUPPORTED'> }

/** Declares an adapter: what is not listed is implemented. `notes` limits an implemented capability. */
export function declareCapabilities(
  unavailable: Partial<Record<ProviderCapability, Unavailable>>,
  notes: Partial<Record<ProviderCapability, string>> = {}
): ProviderCapabilities {
  return Object.freeze(
    Object.fromEntries(
      PROVIDER_CAPABILITIES.map((capability): [ProviderCapability, CapabilityDeclaration] => [
        capability,
        Object.freeze(unavailable[capability] ?? { status: 'SUPPORTED', ...(notes[capability] ? { note: notes[capability] } : {}) })
      ])
    )
  ) as ProviderCapabilities
}

/** For the methods of an adapter that are not available: always throws. */
export function unsupported(provider: Bookmaker | 'simulation', capability: ProviderCapability, declared: ProviderCapabilities): never {
  throw new UnsupportedCapability(provider, capability, declared[capability].note)
}
