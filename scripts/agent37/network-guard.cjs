// RC-G05 (T-G05-02): preloaded in every process of a certification (NODE_OPTIONS=--require). A connection or a name
// lookup to anything but this machine is refused and written to OPENBOT_NETWORK_LOG; the certification then fails.
// It covers what goes through Node (net, tls, http, fetch, dns, udp). The window of the application is not Node: the
// installation script isolates it apart. Only the host is written: an address can carry a credential.
'use strict'
const fs = require('fs'), net = require('net'), dns = require('dns'), dgram = require('dgram')
const log = process.env.OPENBOT_NETWORK_LOG
const note = (line) => { if (log) fs.appendFileSync(log, `${line}\n`) }
const LOCAL = /^(localhost|127(\.\d{1,3}){3}|::1|\[::1\]|::ffff:127(\.\d{1,3}){3}|0\.0\.0\.0|::)$/i
const isLocal = (host) => host === undefined || host === null || host === '' || LOCAL.test(String(host))
function refuse(kind, host) {
  note(`BLOCKED ${kind} ${host}`)
  return Object.assign(new Error(`network blocked by the certification: ${kind} ${host}`), { code: 'ENETBLOCKED' })
}

const connect = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...args) {
  // Node calls it with a normalised list as well as with (options) or (port, host).
  const first = Array.isArray(args[0]) ? args[0][0] : args[0]
  const options = first !== null && typeof first === 'object' ? first : { port: first, host: typeof args[1] === 'string' ? args[1] : undefined }
  if (options.path === undefined && !isLocal(options.host)) {
    const error = refuse('connect', options.host)
    process.nextTick(() => this.destroy(error))
    return this
  }
  return connect.apply(this, args)
}

const guardLookups = (target, names, promised) => {
  for (const name of names) {
    const original = target[name]
    if (typeof original !== 'function') continue
    target[name] = function (host, ...rest) {
      if (isLocal(host)) return original.call(this, host, ...rest)
      const error = refuse('dns', host)
      if (promised) return Promise.reject(error)
      const done = rest.at(-1)
      if (typeof done !== 'function') throw error
      process.nextTick(() => done(error))
    }
  }
}
const LOOKUPS = ['lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCname', 'resolveMx', 'resolveNs', 'resolveSrv', 'resolveTxt', 'resolvePtr', 'resolveSoa', 'resolveNaptr', 'reverse']
guardLookups(dns, LOOKUPS, false)
guardLookups(dns.promises, LOOKUPS, true)
guardLookups(dns.Resolver.prototype, LOOKUPS, false)
guardLookups(dns.promises.Resolver.prototype, LOOKUPS, true)

for (const name of ['send', 'connect']) {
  const original = dgram.Socket.prototype[name]
  dgram.Socket.prototype[name] = function (...args) {
    const host = args.find((item, index) => typeof item === 'string' && index > 0)
    if (!isLocal(host)) throw refuse('udp', host)
    return original.apply(this, args)
  }
}
note('ARMED')
