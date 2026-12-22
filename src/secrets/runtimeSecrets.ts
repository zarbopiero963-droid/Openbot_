import { closeSync, constants, fstatSync, openSync, readFileSync } from 'fs'
import { logger } from '@logging/index'
import { redactError, registerSecret } from './redact'

/** Names accepted in the environment (with this prefix) and in the secrets file (with or without it). */
export const RUNTIME_PREFIX = 'OPENBOT_SECRET_'
export const RUNTIME_FILE_VARIABLE = 'OPENBOT_SECRETS_FILE'
export const RUNTIME_SECRET_NAMES = [
  'FUTODDS_TOKEN',
  'MAGIC_API_KEY',
  'BETDEX_WALLET_ID',
  'BETDEX_API_KEY',
  'FOURCASTERS_API_KEY',
  'GOLAZO_API_KEY',
  'TELEGRAM_BOT_TOKEN',
  'TIP_URLS'
] as const
export type RuntimeSecretName = (typeof RUNTIME_SECRET_NAMES)[number]

const MAX_FILE_BYTES = 64 * 1024

function isName(name: string): name is RuntimeSecretName {
  return (RUNTIME_SECRET_NAMES as readonly string[]).includes(name)
}

/** Refuses anything another user of the machine could read or replace. Checked on the opened file. */
export function readSecretsFile(path: string): string {
  if (process.platform === 'win32') {
    throw new Error('arquivo de segredos não aceito no Windows (permissões não verificáveis): salve a credencial em Configurações')
  }
  const file = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(file)
    if (!stat.isFile()) throw new Error('não é um arquivo comum')
    if ((stat.mode & 0o077) !== 0) {
      throw new Error(`permissões ${(stat.mode & 0o777).toString(8).padStart(4, '0')}, exigido 0600 ou mais restrito`)
    }
    if (stat.uid !== process.getuid?.()) throw new Error('o dono do arquivo não é o usuário que executa o OpenBot')
    if (stat.size > MAX_FILE_BYTES) throw new Error('arquivo grande demais')
    return readFileSync(file, 'utf8')
  } finally {
    closeSync(file)
  }
}

/** Credentials supplied by the operator at start-up (headless VPS). Kept in memory, never written by the app. */
export class RuntimeSecrets {
  private values: Map<RuntimeSecretName, string> | null = null

  /** Must run before any other program is started: the variables are removed from the inherited environment. */
  load(env: NodeJS.ProcessEnv = process.env): void {
    const values = new Map<RuntimeSecretName, string>()
    const add = (name: RuntimeSecretName, raw: string): void => {
      const value = raw.trim()
      if (!value) return
      registerSecret(value)
      values.set(name, value)
    }

    const path = env[RUNTIME_FILE_VARIABLE]?.trim()
    if (path) {
      try {
        readSecretsFile(path)
          .split(/\r?\n/)
          .forEach((line, index) => {
            if (!line.trim() || line.trim().startsWith('#')) return
            const separator = line.indexOf('=')
            const name = line.slice(0, Math.max(separator, 0)).trim().replace(RUNTIME_PREFIX, '')
            if (isName(name)) add(name, line.slice(separator + 1).trim().replace(/^(["'])(.*)\1$/, '$2'))
            // The line itself could be a secret: only its number is reported.
            else logger.warning(`Arquivo de segredos: linha ${index + 1} ignorada (nome desconhecido)`, 'Secrets')
          })
      } catch (error) {
        logger.error(`Arquivo de segredos recusado: ${redactError(error)}`, 'Secrets')
      }
    }
    for (const name of RUNTIME_SECRET_NAMES) {
      const variable = RUNTIME_PREFIX + name
      if (env[variable] !== undefined) add(name, env[variable])
      delete env[variable]
    }
    if (values.has('BETDEX_WALLET_ID') !== values.has('BETDEX_API_KEY')) {
      logger.warning('BetDEX: forneça BETDEX_WALLET_ID e BETDEX_API_KEY juntos; só um foi recebido', 'Secrets')
    }
    if (values.size > 0) {
      logger.info(`Credenciais fornecidas pelo ambiente: ${[...values.keys()].join(', ')}`, 'Secrets')
    }
    this.values = values
  }

  get(name: RuntimeSecretName): string | null {
    if (!this.values) this.load()
    return this.values?.get(name) ?? null
  }
}

export const runtimeSecrets = new RuntimeSecrets()
