import type { CredentialStatus } from '@bolt-types/index'

const TEXT = {
  none: 'Não',
  stored: 'Sim (criptografada pelo sistema)',
  memory: 'Só até fechar o OpenBot (não gravada em disco)',
  runtime: 'Fornecida pelo ambiente ao iniciar',
  blocked: 'Bloqueada (sem proteção adequada)'
} as const

export function credentialText(credential: CredentialStatus | null | undefined): string {
  return TEXT[credential?.state ?? 'none']
}

/** A blocked credential can still be removed by the user. */
export function hasCredential(credential: CredentialStatus | null | undefined): boolean {
  return credential !== null && credential !== undefined && credential.state !== 'none'
}

export function CredentialHelp({ credential }: { credential: CredentialStatus | null | undefined }) {
  if (!credential?.help) return null
  return <p className="bolt-settings__feedback bolt-settings__feedback--error">{credential.help}</p>
}
